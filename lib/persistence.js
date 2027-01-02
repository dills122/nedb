const { CheckReader, MAX_DAMAGED_LINES, getCheckLine, parseCheckLine } = require('./checks.js')
const customUtils = require('./customUtils.js')
const { readLines } = require('./lines.js')
const model = require('./model.js')
const storage = require('./storage.js')
const { createChangedError, defer, describeChange, getIndexName, isDate, deprecate } = require('./utils.js')
const warn = require('./warnings.js')

const DEFAULT_DIR_MODE = 0o755

// A rewrite makes and writes this many lines at once, or fewer if they have this many characters. A string can't have more than about
// 500 million
const MAX_BLOCK_LINES = 1000
const MAX_BLOCK_SIZE = 16 * 1024 * 1024

// How often a load reads the datafile, if something else changes it each time
const MAX_READS = 3

// For the warning about a damaged datafile
const NOT_REPAIRED = 'This load didn\'t repair it, since something else has changed it meanwhile.'

/**
 * Tell whether several datastores can use one datafile, as the tabs of a browser do. What the others save is normal there.
 * @return {boolean}
 * @private
 */
const isShared = () => !storage.readFileStream // Only Node.js has it

/**
 * Everything a line of the datafile can stand for. An editor on Windows can add a carriage return at the end of each line,
 * and a byte order mark at the start of the file, which ends up in the middle if files are joined. But a serialization hook
 * can also return these characters, so the line comes first as it is, and last without any of them.
 * @param {string} line
 * @return {string[]}
 * @private
 */
const getCandidates = line => {
  const candidates = [line]
  if (line.endsWith('\r')) candidates.push(line.slice(0, -1))
  if (line.startsWith('\uFEFF')) candidates.push(...candidates.map(candidate => candidate.slice(1)))
  return candidates
}

/**
 * Tell whether a line which could be read shows that NeDB has written the file. A later version can use other keys that start
 * with `$$`.
 * @param {*} line What the line contains, except for `null`
 * @return {boolean}
 * @private
 */
const isOwnLine = line => isDate(line) || Object.keys(line).some(key => key === '_id' || key.startsWith('$$')) // `$$date` was made into a date

/**
 * Tell whether a line is `{}` or `[]`, so nothing is lost without it.
 * @param {*} line What the line contains, except for `null`
 * @return {boolean}
 * @private
 */
const isEmpty = line => typeof line === 'object' && Object.keys(line).length === 0

/**
 * Say how many lines are damaged, and where.
 * @param {checkReport} report
 * @return {string}
 * @private
 */
const describeDamage = ({ damaged, damagedLines }) => {
  const count = damaged === 1 ? '1 line was' : `${damaged} lines were`
  const places = `${damagedLines.length === 1 ? 'line' : 'lines'} ${damagedLines.join(', ')}`
  const isShortened = damagedLines.length === MAX_DAMAGED_LINES
  return `${count} changed, unreadable or missing (see ${places}${isShortened ? `, the first ${MAX_DAMAGED_LINES}` : ''}; a missing line has the number of the line with its checksum)`
}

/**
 * Get a short reason why something has failed, for a message which must not contain anything of the documents.
 * @param {*} err A hook can fail without giving an error
 * @return {string}
 * @private
 */
const getReason = err => {
  const code = (err?.errorOnFsync ?? err?.errorOnClose ?? err)?.code
  return (typeof code === 'string' ? code : err?.name) || 'unknown reason' // Errors of browsers have a number there, which can be 0
}

/**
 * What the datafile holds as far as a datastore knows, see {@link fileState}.
 * @typedef expectedState
 * @property {number} size
 * @property {?string} id
 * @property {number} crc
 * @property {Buffer} [end] What is left after that of a save which has failed, and couldn't be cut off again. Another load can also have
 * removed it
 * @property {boolean} [isAnyPart] Whether any part of `end` can be there, since nothing could tell how much it is
 * @property {boolean} [isChanged] Whether something else has changed it. That stays, whatever is saved after that
 * @property {boolean} [isReported] Whether there was a warning about that
 * @property {boolean} [wasGone] Whether it was missing or empty at the last look, although it should have contents, or had the ones of
 * something else before
 * @private
 */

/**
 * Make one index of all that are on the same fields, since older versions could write several of them.
 * @param {Iterable<rawIndex>} indexes Can be changed
 * @return {Object.<string, rawIndex>} With their names as keys
 * @private
 */
const mergeIndexes = indexes => {
  const indexesByName = new Map()
  for (const options of indexes) {
    // Up to our 2.1.0, a list was the path to a single field
    if (Array.isArray(options.fieldName)) {
      // For a nested field, its expiry never worked. It must not start to delete documents now
      if (options.fieldName.length > 1) delete options.expireAfterSeconds
      options.fieldName = options.fieldName.join('.')
      options.wasList = true // Removing the index by its name has no effect on this line of the datafile
    }

    const other = indexesByName.get(options.fieldName)
    if (other) {
      // There could be an index on the same path as a string, too. The one which replaces both refuses what one of them did
      const uniques = [other, options].filter(({ unique }) => unique)
      options.unique = uniques.length > 0
      options.sparse = (options.unique ? uniques : [other, options]).every(({ sparse }) => sparse)
      options.expireAfterSeconds = options.expireAfterSeconds ?? other.expireAfterSeconds
      options.wasList = options.wasList || other.wasList
    }
    indexesByName.set(options.fieldName, options)
  }
  return Object.fromEntries(indexesByName)
}

/**
 * Under the hood, NeDB's persistence uses an append-only format, meaning that all
 * updates and deletes actually result in lines added at the end of the datafile,
 * for performance reasons. The database is automatically compacted (i.e. put back
 * in the one-line-per-document format) every time you load each database within
 * your application, unless it already is.
 *
 * Each save starts with a line that has a checksum for each of its other lines. A rewritten datafile has such a line before every
 * 1,000 lines, or earlier if the lines are long. Loading compares them.
 *
 * Persistence handles the compaction exposed in the Datastore {@link Datastore#compactDatafileAsync},
 * {@link Datastore#setAutocompactionInterval}.
 *
 * Since version 3.0.0, using {@link Datastore#persistence} methods manually is deprecated.
 *
 * No other operation can happen during a compaction. Most projects don't need more
 * than the one at loading.
 *
 * Loading leaves out the last save if it was cut short, and lines which can't be
 * read, as long as they aren't more than the option `corruptAlertThreshold` allows.
 * The compaction after it copies the datafile first, and then removes both from it.
 * Lines which were changed but can still be read are kept. All of this is reported
 * with a `warning` event.
 *
 * If something else has changed the datafile, such as another program, a compaction
 * is refused, since it would delete these changes. Saves are still added to the file.
 *
 * Compaction forces the OS to physically flush the data to disk, while appends to
 * the datafile don't: the OS decides when it writes these. So a crash of the whole
 * system, or a power failure, can lose the last changes, but not the ones which
 * were there at the last compaction. A crash of only your program doesn't lose
 * saves which were reported as successful.
 */
class Persistence {
  /**
   * Create a new Persistence object for database options.db
   * @param {Datastore} options.db
   * @param {Number} [options.corruptAlertThreshold] Optional, threshold after which an alert is thrown if too many lines can't be read.
   * With 0, for any damage
   * @param {serializationHook} [options.afterSerialization] Hook you can use to transform data after it was serialized and
   * before it is written to disk. It must not return a line break (`\n`), or the save fails.
   * @param {serializationHook} [options.beforeDeserialization] Inverse of `afterSerialization`.
   * @param {boolean} [options.testSerializationHooks=true] Whether the first load checks on random strings that one hook is
   * the inverse of the other. If it isn't, the load fails without touching the datafile, and the next one checks again.
   * @param {object} [options.modes] Modes to use for FS permissions. Will not work on Windows.
   * @param {number} [options.modes.fileMode] Mode to use for files, less what the umask removes. Without it, an existing
   * datafile keeps its permissions, and a new one gets 0o644.
   * @param {number} [options.modes.dirMode=0o755] Mode to use for directories.
   */
  constructor (options) {
    this.db = options.db
    this.inMemoryOnly = this.db.inMemoryOnly
    this.filename = this.db.filename
    this.corruptAlertThreshold = options.corruptAlertThreshold !== undefined ? options.corruptAlertThreshold : 0.1
    // A copy, the caller's object stays as it is. null counts as not given, Node.js would use its own defaults for it
    this.modes = {
      fileMode: options.modes?.fileMode ?? undefined,
      dirMode: options.modes?.dirMode ?? DEFAULT_DIR_MODE
    }
    if (
      !this.inMemoryOnly &&
      this.filename &&
      this.filename.charAt(this.filename.length - 1) === '~'
    ) throw new Error('The datafile name can\'t end with a ~, which is reserved for crash safe backup files')

    // After serialization and before deserialization hooks with some basic sanity checks
    if (
      options.afterSerialization &&
      !options.beforeDeserialization
    ) throw new Error('Serialization hook defined but deserialization hook undefined, cautiously refusing to start NeDB to prevent dataloss')
    if (
      !options.afterSerialization &&
      options.beforeDeserialization
    ) throw new Error('Serialization hook undefined but deserialization hook defined, cautiously refusing to start NeDB to prevent dataloss')

    // Not wrapped, a promise for each line makes saving and loading slower. _toLine and _parseLine handle synchronous hooks
    this.afterSerialization = options.afterSerialization || (x => x)
    this.beforeDeserialization = options.beforeDeserialization || (x => x)
    this._hasHooks = Boolean(options.beforeDeserialization)
    /**
     * Whether a load still has to check that one hook is the inverse of the other.
     * @type {boolean}
     * @private
     */
    this._mustTestHooks = this._hasHooks && options.testSerializationHooks !== false
    /**
     * Whether what the datafile holds is known, since a load has succeeded and the database wasn't dropped after that. Unlike
     * `executor.ready`, it only changes when it is the turn of `dropDatabase`. Without a datafile, it is always `true`.
     * @type {boolean}
     */
    this.isLoaded = this.inMemoryOnly
    /**
     * Whether a load has read the datafile, but hasn't ended yet. It would miss an index which is created or removed in memory now.
     * @type {boolean}
     */
    this.isEndingLoad = false
    /**
     * How many calls of dropDatabaseAsync wait for their turn.
     * @type {number}
     */
    this.waitingDrops = 0
    /**
     * Whether the datafile didn't end with a line feed when it was read, and nothing was written since. What is written next must
     * not land on that line.
     * @type {boolean}
     * @private
     */
    this._hasUnfinishedLine = false
    /**
     * Whether the datafile can differ from memory, which has everything that was confirmed. The next save then rewrites it instead of
     * appending to it.
     * @type {boolean}
     * @private
     */
    this._mustRewrite = false
    /**
     * The names of the indexes which can differ between the datafile and memory. There are only some while `_mustRewrite` is set.
     * @type {Set<string>}
     * @private
     */
    this._unsavedIndexes = new Set()
    /**
     * Whether something in the datafile is damaged, or its last save is unfinished, and it wasn't replaced since. Every rewrite copies
     * it first.
     * @type {boolean}
     * @private
     */
    this._mustCopy = false
    /**
     * What the last load has found in the datafile, until a warning can tell what of that is wrong.
     * @type {?checkReport}
     * @private
     */
    this._unreported = null
    /**
     * What the datafile holds as far as this datastore knows, which is the same as memory. At first, that is nothing.
     * @type {expectedState}
     * @private
     */
    this._expected = { size: 0, id: null, crc: 0 }
  }

  /**
   * Turn a serialized document or index, or a check line, into a line of the datafile, without its line feed. Every line which is
   * written has to come from here. Only returns a promise if the hook does.
   * @param {string} serialized
   * @return {string|Promise<string>}
   * @private
   */
  _toLine (serialized) {
    const toText = written => {
      // Converted as writing it would, since a hook can return an object which only converts to the string, like crypto-js does
      const line = `${written}`
      // The rest of the line would be read as a line of its own, and neither part could be read back
      if (line.includes('\n')) throw new Error('afterSerialization must not return a line break, the document would be lost')
      return line
    }

    const written = this.afterSerialization(serialized)
    return typeof written?.then === 'function' ? Promise.resolve(written).then(toText) : toText(written)
  }

  /**
   * Put the check line before some lines of the datafile.
   * @param {string} kind See {@link module:checks.getCheckLine}
   * @param {Array<string|Buffer>} lines
   * @return {Promise<Array<string|Buffer>>} All of them
   * @private
   */
  async _addCheckLineAsync (kind, lines) {
    // It goes through the hook, too. Otherwise older versions couldn't read it, and it would show how many lines belong together
    const checkLine = await this._toLine(getCheckLine(kind, lines))
    return [checkLine, ...lines]
  }

  /**
   * Get all indexes as a rewrite saves them.
   * @return {Array.<{$$indexCreated: rawIndex}>}
   * @private
   */
  _getSavedIndexes () {
    const indexNames = Object.keys(this.db.indexes).filter(indexName => indexName !== '_id') // datastore.js always creates that one
    return indexNames.map(indexName => ({ $$indexCreated: this.db._getIndexOptions(indexName) }))
  }

  /**
   * Get all documents and indexes as lines of the datafile. Each block is only made when it is asked for, so that the whole file is
   * never in memory.
   * @return {AsyncGenerator<string|Buffer>} Blocks of lines, each without its last line feed
   * @private
   */
  async * _getBlocks () {
    let lines = []
    let size = 0
    for (const item of this.db.getAllData().concat(this._getSavedIndexes())) {
      const line = await this._toLine(model.serialize(item))
      lines.push(customUtils.encodeLine(line))
      size += line.length
      if (lines.length < MAX_BLOCK_LINES && size < MAX_BLOCK_SIZE) continue

      yield customUtils.joinLines(await this._addCheckLineAsync('$$block', lines))
      lines = []
      size = 0
    }
    if (lines.length > 0) yield customUtils.joinLines(await this._addCheckLineAsync('$$block', lines))
  }

  /**
   * Refuse to go on if what the hooks write couldn't be read back. Does nothing after it has passed once.
   * @return {Promise<void>}
   * @private
   */
  async _testHooksAsync () {
    if (!this._mustTestHooks) return

    // One of each length, since a hook can fail for some lengths only
    const strings = Array.from({ length: 29 }, (_, i) => customUtils.uid(i + 1))
    await Promise.all(strings.map(async string => {
      const line = await this._toLine(string)
      if (await this.beforeDeserialization(line) !== string) {
        throw new Error('beforeDeserialization is not the reverse of afterSerialization, cautiously refusing to start NeDB to prevent dataloss')
      }
    }))
    this._mustTestHooks = false
  }

  /**
   * Compact the datafile, so that no other browser tab can save meanwhile. Internal version without using the
   * {@link Datastore#executor} of {@link Datastore#compactDatafileAsync}, use it instead.
   * @return {Promise<void>}
   * @private
   */
  async compactAsync () {
    if (this.inMemoryOnly) return
    await storage.withLockAsync(this.filename, () => this.persistCachedDatabaseAsync())
  }

  /**
   * Rewrite the datafile with what is in memory. Needs the lock of {@link module:storageBrowser.withLockAsync}.
   * @return {Promise<void>} Rejects with the `errorType` `datafileChanged` if that would delete what something else has written
   * @private
   */
  async persistCachedDatabaseAsync () {
    if (this.inMemoryOnly) return
    if (this._mustCopy && !await this._isOursAsync()) throw createChangedError(this.filename)
    const copy = this._mustCopy ? await this._copyDatafileAsync() : null

    let state
    try {
      state = await storage.crashSafeWriteFileLinesAsync(this.filename, this._getBlocks(), this.modes, () => this._isOursAsync())
    } catch (err) {
      if (err?.datafileReplaced) this._onReplaced(err.datafileReplaced, copy) // A hook can fail without giving a reason
      else if (copy) await this._discardCopyAsync(copy, err)
      throw err
    }
    this._onReplaced(state, copy)
    this._emitCompactionDone()
  }

  /**
   * Delete a copy after the rewrite which it was made for has failed. The datafile is still there, and each save tries again, so the
   * copies would fill the disk. But if something else has replaced the datafile meanwhile, or is about to, the copy can be the only one
   * which has what was there, so it stays, and a warning tells its name.
   * @param {string} copy
   * @param {*} reason Why the rewrite has failed
   * @return {Promise<void>}
   * @private
   */
  async _discardCopyAsync (copy, reason) {
    try { // The caller needs to know why the rewrite failed, not what fails here
      if (reason?.errorType === 'datafileChanged' || !await storage.isUnchangedAsync(this.filename, this._expected)) {
        this._warnAboutDamage(copy, NOT_REPAIRED)
      } else {
        await storage.unlinkAsync(copy)
      }
    } catch (_) {}
  }

  /**
   * Tell whether the datafile can be replaced without deleting what something else has written to it. This looks at the file, and takes
   * note of what it finds: `isChanged` and `wasGone` of {@link expectedState}.
   * @return {Promise<boolean>}
   * @private
   */
  async _isOursAsync () {
    const expected = this._expected
    // Then nothing of others can be lost, and memory can have the only copy. But a browser tab must not bring back a datastore which
    // another one has dropped
    let isGone = !isShared() && !await storage.getStateAsync(this.filename)
    // A load reads an empty file again, since another program can have removed all documents meanwhile
    if (isGone && this.isEndingLoad) isGone = !await storage.existsAsync(this.filename)
    expected.wasGone = isGone && (expected.size > 0 || Boolean(expected.isChanged))
    if (isGone) return true

    if (!expected.isChanged) expected.isChanged = !await storage.isUnchangedAsync(this.filename, expected)
    return !expected.isChanged
  }

  /**
   * Take note that a rewrite has replaced the datafile.
   * @param {fileState} state
   * @param {?string} copy Name of the copy of the datafile as it was before, if one was made
   * @private
   */
  _onReplaced (state, copy) {
    const { wasGone } = this._expected
    this._expected = state
    if (wasGone) warn(this.db, 'changed-elsewhere', `The datafile ${this.filename} was missing or empty, so something else has moved, deleted or emptied it. It was written again, with everything that this datastore has in memory.`)
    this._onSaved(copy)
  }

  /**
   * Report that something else has changed the datafile, but only once until the next load.
   * @param {boolean} [isGone = false] Whether it was missing, and only has what was saved after that
   * @private
   */
  _warnAboutChange (isGone = false) {
    if (this._expected.isReported) return
    this._expected.isReported = true
    const change = isGone
      ? `The datafile ${this.filename} was missing, for example because another tab has dropped the datastore. Only what is saved from now on is in it.`
      : `${describeChange(this.filename)} This datastore may not have these changes.`
    const consequence = this._mustRewrite ? 'saves fail, and it isn\'t compacted' : 'saves are added to the file, but it isn\'t compacted'
    warn(this.db, 'changed-elsewhere', `${change} Until you load it again, ${consequence}.`)
  }

  /**
   * Take note that the datafile holds the same as memory, and nothing else.
   * @param {?string} copy Name of the copy of the datafile as it was before, if one was made
   * @private
   */
  _onSaved (copy) {
    this._hasUnfinishedLine = false
    this._mustCopy = false
    this._mustRewrite = false
    this._unsavedIndexes.clear()
    this.db._requestedIndexes.clear()
    this._warnAboutDamage(copy)
  }

  /**
   * Keep a copy of the datafile, before a rewrite removes what shows how it was damaged.
   * @return {Promise<?string>} Name of the copy, `null` if the datafile is gone, so that there is nothing to keep
   * @private
   */
  async _copyDatafileAsync () {
    if (!await storage.getStateAsync(this.filename)) return null
    const name = `${this.filename}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}` // Windows doesn't allow `:`
    let copy = name
    // With a `~`, it is one which isn't complete, perhaps because another program is writing it now
    for (let i = 2; await storage.existsAsync(copy) || await storage.existsAsync(`${copy}~`); i += 1) copy = `${name}-${i}`
    await storage.copyFileAsync(this.filename, copy, this.modes.fileMode)
    return copy
  }

  /**
   * Tell the listeners that the datafile is compact now.
   * @private
   */
  _emitCompactionDone () {
    try {
      this.db.emit('compaction.done')
    } catch (error) {
      defer(() => { throw error }) // Within the promise, it would look as if the load or the compaction had failed
    }
  }

  /**
   * Tell whether a rewrite would write the same again, so that a load can leave the datafile as it is. Memory already holds what was
   * read. All of this has to be certain: a needless rewrite only takes time, but a missing one can leave unencrypted documents in the
   * datafile, or lose an index.
   * @param {contents} contents
   * @return {Promise<boolean>}
   * @private
   */
  async _isCompactAsync ({ data, indexes, dataLength, report }) {
    const toText = indexes => indexes.map(index => model.serialize(index)).sort().join('\n')
    const savedIndexes = Object.values(indexes).map(options => ({ $$indexCreated: options }))

    return !this._hasHooks && // An app which starts to encrypt, or changes its key, expects that nothing old stays readable
      this.modes.fileMode === undefined && // Only a rewrite applies it
      report.isPlain && !this._mustCopy && !this._hasUnfinishedLine &&
      dataLength === data.length + savedIndexes.length && // Each line is the only one of its document or index
      toText(savedIndexes) === toText(this._getSavedIndexes()) &&
      // An interrupted rewrite has left this, and a later load would take it for the datafile if that is gone. A rewrite removes it
      !await storage.existsAsync(`${this.filename}~`)
  }

  /**
   * @see Datastore#compactDatafile
   * @deprecated
   * @param {NoParamCallback} [callback = () => {}]
   * @see Persistence#compactDatafileAsync
   */
  compactDatafile (callback) {
    deprecate(_callback => this.db.compactDatafile(_callback), '@dills1220/nedb: calling Datastore#persistence#compactDatafile is deprecated, please use Datastore#compactDatafile, it will be removed in the next major version.')(callback)
  }

  /**
   * @see Datastore#setAutocompactionInterval
   * @deprecated
   */
  setAutocompactionInterval (interval) {
    deprecate(_interval => this.db.setAutocompactionInterval(_interval), '@dills1220/nedb: calling Datastore#persistence#setAutocompactionInterval is deprecated, please use Datastore#setAutocompactionInterval, it will be removed in the next major version.')(interval)
  }

  /**
   * @see Datastore#stopAutocompaction
   * @deprecated
   */
  stopAutocompaction () {
    deprecate(() => this.db.stopAutocompaction(), '@dills1220/nedb: calling Datastore#persistence#stopAutocompaction is deprecated, please use Datastore#stopAutocompaction, it will be removed in the next major version.')()
  }

  /**
   * Persist new state for the given newDocs (can be insertion, update or removal)
   * Use an append-only format
   *
   * Do not use directly, it should only used by a {@link Datastore} instance.
   * @param {document[]} newDocs Can be empty if no doc was updated/removed
   * @return {Promise}
   * @private
   */
  async persistNewStateAsync (newDocs) {
    if (this.inMemoryOnly || newDocs.length === 0) return
    if (this._mustRewrite) return this._rewriteToSaveAsync()

    const lines = []
    for (const doc of newDocs) lines.push(customUtils.encodeLine(await this._toLine(model.serialize(doc))))

    const toPersist = [...await this._addCheckLineAsync('$$batch', lines), ''] // The last line needs a line feed, too
    // If only a part of that line was written, it counts as corrupt from now on. It isn't cut off, since something else can have
    // finished it in the meantime
    if (this._hasUnfinishedLine) toPersist.unshift('')
    let result
    try {
      result = await storage.appendFileAsync(this.filename, customUtils.joinLines(toPersist), { encoding: 'utf8', mode: this.modes.fileMode, expected: this._expected })
    } catch (err) {
      if (err.isEndUnknown) {
        // A part of this save can be there, or all of it, but it is undone in memory
        this._mustRewrite = true
        Object.assign(this._expected, err.left)
        if (err.isChanged) this._expected.isChanged = true
      }
      throw err
    }
    const { size, id, crc, isChanged, isGone } = result
    if (isGone && !isShared()) return this._rewriteToSaveAsync() // Nothing was written
    this._hasUnfinishedLine = false
    this._expected = { size, id, crc, isChanged: this._expected.isChanged || isChanged, isReported: this._expected.isReported }
    // Other browser tabs may save, but if everything is gone, the datafile only has this save now
    if (this._expected.isChanged && (isGone || !isShared())) this._warnAboutChange(isGone)
  }

  /**
   * Save a change which was already made in memory by rewriting the whole datafile.
   * @return {Promise<void>} If it rejects, the datafile is still the previous one
   * @private
   */
  async _rewriteToSaveAsync () {
    try {
      await this.compactAsync()
    } catch (err) {
      // Only flushing the folder has failed, and appending wouldn't flush anything either
      if (!err?.datafileReplaced) throw err
    }
  }

  /**
   * @typedef rawIndex
   * @property {string} fieldName
   * @property {boolean} [unique]
   * @property {boolean} [sparse]
   * @property {?number} [expireAfterSeconds]
   * @property {boolean} [wasList] Whether the datafile has a list as `fieldName`, as up to our 2.1.0
   */

  /**
   * Parse one line of the datafile. Only returns a promise if the hook does, and never throws or rejects, so that no
   * rejection is left unhandled while the lines before this one are being awaited.
   * @param {string[]} candidates What the line can stand for. The first one which can be read is used
   * @param {number} [i] Which one to start with
   * @return {?document|Promise<?document>} null if the line can't be read
   * @private
   */
  _parseLine (candidates, i = 0) {
    const onFailure = () => i + 1 < candidates.length ? this._parseLine(candidates, i + 1) : null
    const parse = serialized => {
      const text = `${serialized}` // A hook can return an object which converts to the string, or null
      return parseCheckLine(text) ?? model.deserialize(text) ?? onFailure()
    }

    try {
      const serialized = this.beforeDeserialization(candidates[i])
      if (typeof serialized?.then !== 'function') return parse(serialized)
      return Promise.resolve(serialized).then(parse).catch(onFailure)
    } catch (e) {
      return onFailure()
    }
  }

  /**
   * Tell whether a line can only be read because the hook ignores its zero bytes, as one for Base64 does, or stops at the first one, as
   * one for hex does. Other hooks can write zero bytes themselves.
   * @param {string} line
   * @return {Promise<boolean>}
   * @private
   */
  async _ignoresZerosAsync (line) {
    const readAsync = async part => {
      try {
        return `${await this.beforeDeserialization(part)}`
      } catch (_) {
        return null
      }
    }
    const text = await readAsync(line)
    return text !== null && (text === await readAsync(line.split('\0').join('')) || text === await readAsync(line.slice(0, line.indexOf('\0'))))
  }

  /**
   * What a datafile holds.
   * @typedef contents
   * @property {document[]} data
   * @property {Object.<string, rawIndex>} indexes With their names as keys
   * @property {number} dataLength How many lines count, which are all except check lines, empty lines and those of an unfinished save
   * @property {checkReport} report
   * @property {fileState} [state] The size and the checksum of what was read, and which file it was
   * @private
   */

  /**
   * Turn the text of a datafile into the corresponding documents and indexes, and remember how it ends.
   * @param {Iterable<string>|AsyncIterable<string>} chunks Text of the datafile, cut anywhere
   * @return {Promise<contents>}
   * @private
   */
  async _parseAsync (chunks) {
    const docs = new Map()
    const indexes = new Map()
    let corruptItems = 0
    let dataLength = 0
    let hasOwnLine = false
    let foreignItems = 0 // Lines which can be read, but contain nothing NeDB knows
    let hasUnfinishedLine = false
    let hasEmptyLine = false
    let nbLines = 0

    const reader = new CheckReader(doc => {
      dataLength += 1
      if (doc === null) corruptItems += 1
      else if (doc._id !== undefined) {
        // Different _ids can be the same once converted to strings, e.g. 1 and '1'. Strings don't have to be serialized, which takes
        // long: all others start with `{` here
        const id = typeof doc._id === 'string' ? `"${doc._id}` : model.serialize({ _id: doc._id })
        if (doc.$$deleted === true) docs.delete(id)
        else docs.set(id, doc)
      } else if (doc.$$indexCreated && doc.$$indexCreated.fieldName != null) indexes.set(String(doc.$$indexCreated.fieldName), doc.$$indexCreated)
      else if (typeof doc.$$indexRemoved === 'string' || Array.isArray(doc.$$indexRemoved)) {
        // Version 4.1.2 of @seald-io/nedb wrote the list of fields given to removeIndex, in any order. Up to our 2.1.0, a list was
        // a path, also in $$indexCreated, so it only removes the index which was created with the same one
        const indexName = getIndexName(doc.$$indexRemoved)
        if (!Array.isArray(indexes.get(indexName)?.fieldName)) indexes.delete(indexName)
        indexes.delete(String(doc.$$indexRemoved))
      } else if (!isOwnLine(doc) && !isEmpty(doc)) foreignItems += 1
    }, this._hasHooks)

    for await (const { lines, unfinished } of readLines(chunks)) {
      const parsedLines = []
      for (const line of lines) {
        nbLines += 1
        for (const part of unfinished ? reader.splitEnd(line) : [line]) {
          const candidates = getCandidates(part)
          if (candidates.includes('')) hasEmptyLine = true
          // Starts the hooks of all these lines, so they can run in parallel
          else parsedLines.push({ candidates, lineNumber: nbLines, parsed: this._parseLine(candidates) })
        }
      }
      if (unfinished) hasUnfinishedLine = true

      for (const { candidates, lineNumber, parsed } of parsedLines) {
        const doc = parsed instanceof Promise ? await parsed : parsed
        hasOwnLine = hasOwnLine || (doc !== null && isOwnLine(doc))

        // A last line which was only partly written doesn't count. But loading rewrites the file, which would empty one that never
        // was a datafile. Without hooks, what a crash leaves of a first line starts with `{`, or with NUL after a power cut. And
        // JSON escapes `\r`, so a line which contains it is several lines of another system
        const line = candidates[0]
        const text = candidates[candidates.length - 1]
        const isUnfinished = unfinished && (hasOwnLine || this._hasHooks || (['{', '\0'].includes(text[0]) && !text.includes('\r')))
        // A line which has its checksum is as it was written. So this only costs time for check lines, and for lines without one
        const hidesDamage = this._hasHooks && !isUnfinished && line.includes('\0') && !reader.isListed(line) && await this._ignoresZerosAsync(line)
        reader.add(candidates, doc, lineNumber, isUnfinished, hidesDamage)
      }
    }
    const report = reader.end()
    if (hasEmptyLine) report.isPlain = false

    // Also if this is refused, now or later. If only reading fails, what was known before is still right
    this._hasUnfinishedLine = hasUnfinishedLine
    this._mustCopy = report.isSaveUnfinished || report.damaged > 0

    // Our 2.1.0 and version 4.1.2 of @seald-io/nedb also wrote such lines, e.g. `"a"` for `insert('a')`. But without any other
    // line, it's more likely another kind of file, which loading would empty
    if (!hasOwnLine && foreignItems > 0) {
      corruptItems += foreignItems
      dataLength = corruptItems
    }

    // A bit lenient on corruption
    const corruptionRate = dataLength > 0 ? corruptItems / dataLength : 0
    let problem = null
    if (corruptionRate > this.corruptAlertThreshold) {
      problem = `${Math.floor(100 * corruptionRate)}% of the data file is corrupt, more than given corruptAlertThreshold (${Math.floor(100 * this.corruptAlertThreshold)}%)`
    } else if (report.damaged > 0 && this.corruptAlertThreshold <= 0) {
      problem = `The data file is damaged, and the given corruptAlertThreshold is 0: ${describeDamage(report)}`
    }
    if (problem) {
      const error = new Error(`${problem}. Cautiously refusing to start NeDB to prevent dataloss.`)
      error.corruptionRate = corruptionRate
      error.corruptItems = corruptItems
      error.dataLength = dataLength
      throw error
    }

    return { data: Array.from(docs.values()), indexes: mergeIndexes(indexes.values()), dataLength, report }
  }

  /**
   * From a database's raw data, return the corresponding machine understandable collection.
   *
   * Do not use directly, it should only used by a {@link Datastore} instance.
   * @param {string} rawData database file
   * @return {Promise<contents>}
   * @async
   * @private
   */
  async treatRawData (rawData) {
    return this._parseAsync([rawData])
  }

  /**
   * From a database's raw data stream, return the corresponding machine understandable collection
   * Is only used by a {@link Datastore} instance.
   *
   * Is only used in the Node.js version, since [React-Native]{@link module:storageReactNative} &
   * [browser]{@link module:storageBrowser} storage modules don't provide an equivalent of
   * {@link module:storage.readFileStream}.
   *
   * Do not use directly, it should only used by a {@link Datastore} instance.
   * @param {Readable} rawStream
   * @return {Promise<contents>}
   * @async
   * @private
   */
  async treatRawStreamAsync (rawStream) {
    // The stream has to decode the text, since a character can be cut between two chunks
    if (!rawStream.readableEncoding) rawStream.setEncoding('utf8')
    return this._parseAsync(rawStream)
  }

  /**
   * Load the database
   * 1) Read the datafile, or create it if it doesn't exist
   * 2) Create all indexes and fill them with the documents
   * 3) Compact the datafile, unless a rewrite would write the same again
   *
   * If reading fails, or an index refuses the documents, nothing changes. If only the rewrite fails, memory keeps what was read,
   * since that is what the datafile holds. The next save rewrites it if it can differ from memory. If a damaged datafile can't be
   * copied and rewritten, it is the same, but the load succeeds.
   *
   * If something else changes the datafile before the rewrite, all of this starts again, but the third time, the load succeeds without
   * the rewrite. Otherwise a datafile which takes long to read couldn't be loaded while another program saves all the time.
   *
   * Do not use directly as it does not use the [Executor]{@link Datastore.executor}, use {@link Datastore#loadDatabaseAsync} instead.
   * @return {Promise<void>}
   * @private
   */
  async loadDatabaseAsync () {
    // In-memory only datastore
    if (this.inMemoryOnly) {
      this.db._resetIndexes()
      this._endLoading()
      return
    }
    await this._testHooksAsync() // Before anything is created or rewritten
    await Persistence.ensureParentDirectoryExistsAsync(this.filename, this.modes.dirMode)

    const before = { indexes: this.db.indexes, ttlIndexes: this.db.ttlIndexes }
    const { _expected, _mustRewrite, _unsavedIndexes, _unreported } = this
    const dropped = []
    let isReplaced = false
    try {
      // Otherwise what another browser tab saves between the read and the rewrite would be lost. The browser holds the lock of the
      // datafile meanwhile, which each append takes, too. So nothing in here may wait for an append to the same datafile
      await storage.withLockAsync(this.filename, async () => {
        for (let reads = 1; ; reads += 1) {
          const start = Date.now()
          if (await this._readAndRewriteAsync(dropped, reads === MAX_READS)) return
          // Nothing of what was read counts anymore, also if the next reading fails
          Object.assign(this.db, before)
          Object.assign(this, { _expected, _mustRewrite, _unsavedIndexes, _unreported })
          dropped.length = 0
          await this._waitForOtherRewriteAsync(1000 + 2 * (Date.now() - start))
        }
      })
      this._endLoading()
    } catch (err) {
      isReplaced = Boolean(err?.datafileReplaced)
      throw err
    } finally {
      this.isEndingLoad = false
      for (const { indexName, reason } of dropped) {
        if (this.isLoaded || isReplaced) {
          warn(this.db, 'index-dropped', `The index "${indexName}" was dropped: ${reason}`, { indexName })
        } else if (before.indexes[indexName]) {
          // Nothing uses it yet, and the next load tries again to create it
          this.db.indexes[indexName] = before.indexes[indexName]
          if (indexName in before.ttlIndexes) this.db.ttlIndexes[indexName] = before.ttlIndexes[indexName]
        }
      }
    }
  }

  /**
   * Put the contents of the datafile in place of what is in memory, and compact it, unless that would write the same again.
   * @param {Array.<{indexName: string, reason: string}>} dropped Gets the indexes which were left out, also if the rewrite fails
   * @param {boolean} isLastTry Whether the load succeeds without the rewrite if something else has changed the datafile
   * @return {Promise<boolean>} `false` if something else has changed the datafile, so that it has to be read again
   * @private
   */
  async _readAndRewriteAsync (dropped, isLastTry) {
    const contents = await this._readAsync()
    this.isEndingLoad = true
    const { report } = contents
    try {
      dropped.push(...this.db._replaceContents(contents))
    } catch (err) {
      if (report.damaged === 0) throw err
      // Without a line which can't be read, a document can have an old value back, which another one has taken since. This is a new
      // error, since the stack of the other one, which is printed if nobody handles it, would keep its message
      throw Object.assign(new Error(`${err.message}. The datafile is damaged, which can be the reason: ${describeDamage(report)}`), err)
    }
    this._expected = contents.state
    // If the rewrite fails, the datafile still has what was left out or dropped. After an append, an unfinished save would count as
    // damage, and come back. But if it only has old lines, the next save must not replace what another browser tab has saved since
    this._unsavedIndexes = this.db._findUnsavedIndexes(contents.indexes)
    this._mustRewrite = this._mustCopy || this._unsavedIndexes.size > 0
    this._unreported = report
    if (await this._isCompactAsync(contents)) {
      this._onSaved(null)
      this._emitCompactionDone()
      return true
    }
    try {
      await this.persistCachedDatabaseAsync()
      return true
    } catch (err) {
      const isChanged = err?.errorType === 'datafileChanged'
      if (!isChanged && !this._mustCopy) throw err
      if (isChanged && !isLastTry) return false
      // The documents can be read at least. If something else changes the datafile all the time, it is as if it had done so for the
      // last time right after this load
      this._warnAboutDamage(null, isChanged ? NOT_REPAIRED : `The file could not be copied and rewritten (${getReason(err)}), so nothing in it was changed. Each save tries that again, and fails until both work.`)
      // An app which starts to encrypt would otherwise think that nothing in the datafile can be read anymore
      if (isChanged) this._warnAboutChange()
      return true
    }
  }

  /**
   * Let another program finish its rewrite. Otherwise, several which load the datafile at the same time would delete each other's
   * temporary file each time, and none of them could compact the datafile.
   * @param {number} maxTime In milliseconds, since that program can also have crashed
   * @return {Promise<void>}
   * @private
   */
  async _waitForOtherRewriteAsync (maxTime) {
    const end = Date.now() + maxTime
    while (await storage.existsAsync(`${this.filename}~`) && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10))
  }

  /**
   * Tell what the last load has found wrong in the datafile, unless that was done. This has to come once the datafile is replaced, or
   * the load succeeds without that. If it fails, the next one finds the same again.
   * @param {?string} copy Name of the copy of the datafile as it was before
   * @param {string} [failure] A sentence which tells that it couldn't be replaced
   * @private
   */
  _warnAboutDamage (copy, failure) {
    const report = this._unreported
    if (!report) return
    this._unreported = null
    const original = `${copy ? ` The file as it was before is kept as ${copy}.` : ''}${failure ? ` ${failure}` : ''}`

    if (report.isSaveUnfinished) {
      warn(this.db, 'incomplete-save', `The end of ${this.filename} is incomplete, for example after a crash or a power cut. If the last save wasn't written completely, all of it was left out. In a file from an older version of NeDB, only its last line was. Please check which of your last changes are there before you make them again.${original}`, { copy })
    }
    if (report.damaged > 0) {
      warn(this.db, 'damaged', `The datafile ${this.filename} was damaged, or something else has changed it. Before loading, ${describeDamage(report)}. Every document which could be read was kept. Please check your documents, and use a backup if some are missing or wrong.${original}`, { count: report.damaged, lines: report.damagedLines, copy })
    }
  }

  /**
   * Read the datafile, or create it if it doesn't exist.
   * @return {Promise<contents>}
   * @private
   */
  async _readAsync () {
    await storage.ensureDatafileIntegrityAsync(this.filename, this.modes.fileMode)

    if (storage.readFileStream) {
      // Server side
      // Before reading: if the file is replaced in between, its contents are compared later. The other way round, a new file would count
      // as the one which was read
      const id = (await storage.getStateAsync(this.filename))?.id ?? null
      const fileStream = storage.readFileStream(this.filename, {
        encoding: 'utf8',
        mode: this.modes.fileMode,
        highWaterMark: 1024 * 1024 // Hooks run in parallel within a chunk, the default of 64 KB makes slow ones wait too often
      })
      const contents = await this.treatRawStreamAsync(fileStream)
      return { ...contents, state: { size: fileStream.bytesRead, id, crc: fileStream.crc } }
    }
    // Browser
    const rawData = await storage.readFileAsync(this.filename, { encoding: 'utf8', mode: this.modes.fileMode })
    return { ...await this.treatRawData(rawData), state: { size: rawData.length, id: null, crc: customUtils.crc32(rawData) } }
  }

  /**
   * Let the calls run which waited for a load. What was called after dropDatabase has to wait for a load after it.
   * @private
   */
  _endLoading () {
    this.isLoaded = true
    if (this.waitingDrops === 0) this.db.executor.processBuffer()
  }

  /**
   * See {@link Datastore#dropDatabaseAsync}. This function uses {@link Datastore#executor} internally. Decorating this
   * function with an {@link Executor#pushAsync} will result in a deadlock.
   * @return {Promise<void>}
   * @private
   * @see Datastore#dropDatabaseAsync
   */
  async dropDatabaseAsync () {
    this.db.stopAutocompaction() // stop autocompaction
    this.db.executor.ready = false // prevent queuing new tasks
    this.db.executor.resetBuffer() // remove pending buffered tasks
    this.waitingDrops += 1

    // Runs when the ongoing tasks have ended, and before a load which is called after this
    await this.db.executor.pushAsync(async () => {
      this.waitingDrops -= 1
      this.isLoaded = this.inMemoryOnly
      this.db._clear()

      if (this.inMemoryOnly) return
      // Otherwise another browser tab which has just read the contents for an append would write them back
      await storage.withLockAsync(this.filename, async () => {
        // The temporary file of a rewrite goes first: if only that were left, the next load would use it
        for (const filename of [`${this.filename}~`, this.filename]) {
          if (await storage.existsAsync(filename)) await storage.unlinkAsync(filename)
        }
      })
    }, true)
  }

  /**
   * Check if a directory stat and create it on the fly if it is not the case.
   * @param {string} dir
   * @param {number} [mode=0o755]
   * @return {Promise<void>}
   * @private
   */
  static async ensureParentDirectoryExistsAsync (dir, mode = DEFAULT_DIR_MODE) {
    return storage.ensureParentDirectoryExistsAsync(dir, mode)
  }
}

// Interface
module.exports = Persistence
