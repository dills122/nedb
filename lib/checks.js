/**
 * Lines with the checksums of the lines after them. They show whether a save was written completely, and whether a line was
 * changed later. This only works with text and values: reading, writing and serialization hooks are the task of the caller.
 * @module checks
 * @private
 */
const { crc32 } = require('./customUtils.js')

/**
 * Get the checksum of a line as it is in the datafile, without its line feed.
 * @param {string} line
 * @return {string} 8 hex digits
 * @alias module:checks.getChecksum
 */
const getChecksum = line => crc32(line).toString(16).padStart(8, '0')

/**
 * Make the line to write before some other lines. Documents can't look like it, since their field names can't start with `$`.
 * @param {string} kind `$$batch` for the lines of one save, or `$$block` for a part of a rewritten datafile
 * @param {string[]} lines As they are written, so after the serialization hook. The check line itself still has to go through it
 * @return {string}
 * @alias module:checks.getCheckLine
 */
const getCheckLine = (kind, lines) => JSON.stringify({ [kind]: lines.map(getChecksum) })

/**
 * Parse a line if it is a check line. `model.deserialize` could do it as well, but it looks at each checksum, which takes four times
 * as long.
 * @param {string} serialized After the deserialization hook
 * @return {?object} `null` if it is another line
 * @throws {SyntaxError} If it starts like a check line, but is damaged
 * @alias module:checks.parseCheckLine
 */
const parseCheckLine = serialized => serialized.startsWith('{"$$b') ? JSON.parse(serialized) : null

/**
 * What the check lines of a datafile say about its other lines.
 * @typedef checkReport
 * @property {boolean} isSaveUnfinished Whether the last save wasn't written completely, so that it was left out
 * @property {number} damaged How many lines were changed, can't be read or are missing
 * @property {number[]} damagedLines The line numbers of the first ten. Missing lines have the one of their check line, only once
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
 * is at most the beginning of a line, or zero bytes. Anything else is damage, and then every line which can be read counts.
 */
class CheckReader {
  /**
   * @param {function(*)} apply Called with the value of each line which counts, in the order of the file, and with `null` for one which
   * can't be read. Not called for check lines and for lines of an unfinished save
   */
  constructor (apply) {
    this._apply = apply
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
    this._unreadable = [] // Line numbers
    this._unlisted = [] // Line numbers of lines which can be read
  }

  /**
   * Nothing more comes which the last check line lists.
   * @private
   */
  _finish () {
    this._applyHeld()
    // The checksum of a line which was changed or can't be read is missing, so this counts it once
    const damaged = Math.max(this._nbMissing, this._unreadable.length)
    if (damaged === 0) return

    const lines = [...this._unreadable, ...this._unlisted].slice(0, damaged)
    if (lines.length < damaged) lines.push(this._lineNumber)
    lines.sort((a, b) => a - b)
    const report = this._report
    report.damaged += damaged
    report.damagedLines = [...report.damagedLines, ...lines].slice(0, MAX_DAMAGED_LINES)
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
   * @private
   */
  _isListed (line) {
    return this._checksums.includes(crc32(line))
  }

  /**
   * Add the next line, except for empty ones.
   * @param {string[]} candidates The line as it is in the file, and everything else it can stand for
   * @param {*} value What it contains, `null` if it can't be read
   * @param {number} lineNumber
   * @param {boolean} isUnfinished Whether it is the last one, no line feed follows it, and it can be what is left of a save
   */
  add (candidates, value, lineNumber, isUnfinished) {
    const isSave = Array.isArray(value?.$$batch)
    if ((isSave || Array.isArray(value?.$$block)) && value._id === undefined) {
      this._finish()
      this._start(isSave ? value.$$batch : value.$$block, isSave, lineNumber)
      if (isSave || candidates.length > 1) this._report.isPlain = false
      return
    }

    if (value === null) {
      this._report.isPlain = false
      // If it is listed, it is complete, and only the hook can't read it
      const isCutShort = isUnfinished && !candidates.some(candidate => this._isListed(candidate))
      if (isCutShort && (this._nbMissing === 0 || this._canBeUnfinished)) {
        this._report.isSaveUnfinished = true
        return
      }
      this._unreadable.push(lineNumber)
      this._canBeUnfinished = false
    } else {
      const found = this._find(candidates)
      if (found !== 0 || this._isSave) this._report.isPlain = false
      if (found === -1 && this._nbMissing > 0) this._unlisted.push(lineNumber)
      if (this._missing) this._canBeUnfinished = false
      if (this._canBeUnfinished && this._nbMissing > 0) {
        this._held.push(value)
        return
      }
    }
    this._applyHeld()
    this._apply(value)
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
    const length = [line.length, end, line.length - 1].find(length => this._isListed(line.slice(0, length)))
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
