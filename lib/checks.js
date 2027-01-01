/**
 * Lines with the checksums of the lines after them. They show whether a save was written completely, and whether a line was
 * changed later. This only works with text and values: reading, writing and serialization hooks are the task of the caller.
 * @module checks
 * @private
 */
const { crc32 } = require('./customUtils.js')

/**
 * Get the checksum of a line as it is in the datafile, without its line feed.
 * @param {string|Buffer} line
 * @return {string} 8 hex digits
 * @alias module:checks.getChecksum
 */
const getChecksum = line => crc32(line).toString(16).padStart(8, '0')

/**
 * Make the line to write before some other lines. Documents can't look like it, since their field names can't start with `$`.
 * @param {string} kind `$$batch` for the lines of one save, or `$$block` for a part of a rewritten datafile
 * @param {Array<string|Buffer>} lines As they are written, so after the serialization hook. The check line itself still has to go
 * through it
 * @return {string}
 * @alias module:checks.getCheckLine
 */
const getCheckLine = (kind, lines) => JSON.stringify({ [kind]: lines.map(getChecksum) })

// The check line of a save with one line. Without compaction, there can be as many as documents, and JSON.parse takes longer for them
const SINGLE_SAVE = /^\{"\$\$batch":\["([0-9a-f]{8})"\]\}$/

/**
 * Parse a line if it is a check line. `model.deserialize` could do it as well, but it looks at each checksum, which takes four times
 * as long.
 * @param {string} serialized After the deserialization hook
 * @return {?object} `null` if it is another line
 * @throws {SyntaxError} If it starts like a check line, but is damaged
 * @alias module:checks.parseCheckLine
 */
const parseCheckLine = serialized => {
  if (!serialized.startsWith('{"$$b')) return null
  const checksum = SINGLE_SAVE.exec(serialized)?.[1]
  return checksum ? { $$batch: [checksum] } : JSON.parse(serialized)
}

/**
 * What the check lines of a datafile say about its other lines.
 * @typedef checkReport
 * @property {boolean} isSaveUnfinished Whether the last save wasn't written completely, so that it was left out. Without a check line,
 * that is only its last line
 * @property {number} damaged How many lines were changed, can't be read or are missing
 * @property {number[]} damagedLines Where that is, the first ten line numbers. Missing lines have the one of their check line, only once.
 * If lines were also added, there can be more than were damaged, since nothing tells which ones were changed
 * @property {boolean} isPlain Whether the file has nothing but `$$block` lines and the lines they list, exactly as they were written
 * @private
 */

// Enough to find out what has happened
const MAX_DAMAGED_LINES = 10

/**
 * Compares the lines of a datafile with its check lines, and passes on those which count.
 *
 * A check line lists lines which come before the next check line. They are found in any order, so that a line which was removed by
 * hand doesn't make the ones after it look damaged. Lines which aren't listed count as well: an older version or a person added them.
 *
 * The last save is left out if it was cut short. That is the case if its first lines are as they were written, and after them, there
 * is at most the beginning of a line, or zero bytes. Anything else is damage, and then every line which can be read counts. A file can
 * have both.
 */
class CheckReader {
  /**
   * @param {function(*)} apply Called with the value of each line which counts, in the order of the file, and with `null` for one which
   * can't be read. Not called for check lines, for lines of an unfinished save, and for a last line which was cut off
   * @param {boolean} [hasHooks = false] Whether serialization hooks have read the lines. They can also read some lines which were cut
   * off, such as Base64 without the `=` at its end
   */
  constructor (apply, hasHooks = false) {
    this._apply = apply
    this._hasHooks = hasHooks
    this._report = { isSaveUnfinished: false, damaged: 0, damagedLines: [], isPlain: true }
    this._start([], false, 0)
  }

  /**
   * Go on with the lines after a check line.
   * @param {string[]} checksums
   * @param {boolean} isSave Whether it is a `$$batch` line
   * @param {number} lineNumber
   * @private
   */
  _start (checksums, isSave, lineNumber) {
    this._checksums = checksums.map(checksum => parseInt(checksum, 16)) // Faster than making text of the checksum of each line
    this._isSave = isSave
    this._lineNumber = lineNumber
    this._nbMissing = checksums.length // Listed lines which weren't found yet
    this._missing = null // How many of them have each checksum. Only needed once a line isn't the next one in the list
    this._canBeUnfinished = isSave
    this._held = [] // Values of a save which isn't complete yet
    this._unreadable = [] // Line numbers, also of lines which can only be read because a hook ignores zero bytes
    this._unlisted = [] // Line numbers of lines which can be read
  }

  /**
   * Nothing more comes which the last check line lists.
   * @private
   */
  _finish () {
    this._applyHeld()
    // The checksum of a line which was changed is missing, so this counts it once. It's the same for one which can't be read, but then
    // the line can also have been added
    const nbChanged = Math.min(this._nbMissing, this._unlisted.length)
    const damaged = Math.max(this._nbMissing, nbChanged + this._unreadable.length)
    if (damaged === 0) return

    const lines = [...this._unreadable, ...(nbChanged > 0 ? this._unlisted : [])]
    if (lines.length < damaged) lines.push(this._lineNumber)
    lines.sort((a, b) => a - b)
    const report = this._report
    report.damaged += damaged
    // A check line can be damaged itself, and also have the number of a line which is missing
    report.damagedLines = [...new Set([...report.damagedLines, ...lines])].slice(0, MAX_DAMAGED_LINES)
    report.isPlain = false
  }

  /**
   * @private
   */
  _applyHeld () {
    if (this._held.length === 0) return
    for (const value of this._held) this._apply(value)
    this._held = []
  }

  /**
   * Find the checksum of a line, so that it isn't missing anymore.
   * @param {string[]} candidates
   * @return {number} Which of the candidates has one that was missing, or -1
   * @private
   */
  _find (candidates) {
    if (this._nbMissing === 0) return -1

    if (!this._missing) {
      const position = this._checksums.length - this._nbMissing
      const i = candidates.findIndex(candidate => crc32(candidate) === this._checksums[position])
      if (i !== -1) {
        this._nbMissing -= 1
        return i
      }
      this._missing = new Map()
      for (const checksum of this._checksums.slice(position)) this._missing.set(checksum, (this._missing.get(checksum) ?? 0) + 1)
    }

    return candidates.findIndex(candidate => {
      const checksum = crc32(candidate)
      const count = this._missing.get(checksum) ?? 0
      if (count === 0) return false
      this._missing.set(checksum, count - 1)
      this._nbMissing -= 1
      return true
    })
  }

  /**
   * @param {string} line
   * @return {boolean} Whether the last check line lists it, also if it was found already
   */
  isListed (line) {
    return this._checksums.includes(crc32(line))
  }

  /**
   * Add the next line, except for empty ones.
   * @param {string[]} candidates The line as it is in the file, and everything else it can stand for
   * @param {*} value What it contains, `null` if it can't be read
   * @param {number} lineNumber
   * @param {boolean} isUnfinished Whether it is the last one, no line feed follows it, and it can be what is left of a save
   * @param {boolean} [hidesDamage = false] Whether it can only be read because a hook ignores zero bytes. They can have taken the
   * place of other lines, and nothing else shows that
   */
  add (candidates, value, lineNumber, isUnfinished, hidesDamage = false) {
    const isSave = Array.isArray(value?.$$batch)
    if ((isSave || Array.isArray(value?.$$block)) && value._id === undefined) {
      if (hidesDamage) this._unreadable.push(lineNumber)
      this._finish()
      this._start(isSave ? value.$$batch : value.$$block, isSave, lineNumber)
      if (isSave || candidates.length > 1) this._report.isPlain = false
      return
    }

    if (isUnfinished && this._isCutOff(candidates, value)) {
      this._report.isSaveUnfinished = true
      this._report.isPlain = false
      return
    }

    if (value === null) {
      this._report.isPlain = false
      this._unreadable.push(lineNumber)
      this._canBeUnfinished = false
    } else {
      const found = this._find(candidates)
      if (found !== 0 || this._isSave) this._report.isPlain = false
      if (found === -1 && this._nbMissing > 0) this._unlisted.push(lineNumber)
      else if (found === -1 && hidesDamage) this._unreadable.push(lineNumber)
      if (this._missing) this._canBeUnfinished = false
      if (this._canBeUnfinished && this._nbMissing > 0) {
        this._held.push(value)
        return
      }
    }
    this._applyHeld()
    if (value !== null || !isUnfinished) this._apply(value)
  }

  /**
   * @param {string[]} candidates Of a last line without a line feed
   * @param {*} value
   * @return {boolean} Whether it is the end of an unfinished save, and not damage
   * @private
   */
  _isCutOff (candidates, value) {
    // Then it is complete, and if it can't be read, that is because of the hook
    if (candidates.some(candidate => this.isListed(candidate))) return false

    if (this._canBeUnfinished && this._nbMissing > 0) return value === null || this._hasHooks
    // If other lines already stand for all that is missing, it is the beginning of the next save
    return value === null && this._nbMissing <= this._unlisted.length + this._unreadable.length
  }

  /**
   * Split a last line without a line feed, if it starts with a complete one. Then zero bytes, which a power cut can leave, or something
   * else took the place of the line feed.
   * @param {string} line
   * @return {string[]} The complete line and what follows it, or only the line as it is
   */
  splitEnd (line) {
    let end = line.length
    while (line[end - 1] === '\0') end -= 1
    // A hook can also return zero bytes, so the line comes first as it is
    const length = [line.length, end, line.length - 1].find(length => this.isListed(line.slice(0, length)))
    return length < line.length ? [line.slice(0, length), line.slice(length)] : [line]
  }

  /**
   * Call this after the last line.
   * @return {checkReport}
   */
  end () {
    if (this._canBeUnfinished && this._nbMissing > 0) this._report.isSaveUnfinished = true
    else this._finish()
    return this._report
  }
}

// Interface
module.exports.getChecksum = getChecksum
module.exports.getCheckLine = getCheckLine
module.exports.parseCheckLine = parseCheckLine
module.exports.MAX_DAMAGED_LINES = MAX_DAMAGED_LINES
module.exports.CheckReader = CheckReader
