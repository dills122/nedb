const { EventEmitter } = require('events')
const Cursor = require('./cursor.js')
const customUtils = require('./customUtils.js')
const Executor = require('./executor.js')
const Index = require('./indexes.js')
const model = require('./model.js')
const warn = require('./warnings.js')
const Persistence = require('./persistence.js')
const { isDate, pick, filterIndexNames, getIndexName, uniq, callBack, defer, toError, deprecate } = require('./utils.js')

/**
 * Callback with no parameter
 * @callback NoParamCallback
 * @param {?Error} err
 */

/**
 * String comparison function.
 * ```
 *   if (a < b) return -1
 *   if (a > b) return 1
 *   return 0
 * ```
 * @callback compareStrings
 * @param {string} a
 * @param {string} b
 * @return {number}
 */

/**
 * Callback that returns an Array of documents.
 * @callback MultipleDocumentsCallback
 * @param {?Error} err
 * @param {?document[]} docs
 */

/**
 * Callback that returns a single document.
 * @callback SingleDocumentCallback
 * @param {?Error} err
 * @param {?document} docs
 */

/**
 * Generic async function.
 * @callback AsyncFunction
 * @param {...*} args
 * @return {Promise<*>}
 */

/**
 * Callback with generic parameters.
 * @callback GenericCallback
 * @param {?Error} err
 * @param {...*} args
 */

/**
 * Compaction event. Happens when the Datastore's Persistence has been compacted.
 * It happens after loading, also if the datafile was compact already, and when calling {@link Datastore#compactDatafileAsync}, which
 * is called periodically if you have called {@link Datastore#setAutocompactionInterval}.
 *
 * @event Datastore#event:"compaction.done"
 * @type {undefined}
 */

/**
 * Warning event. Happens when there is a problem which has no callback or promise to go to. If nobody listens, it is printed.
 *
 * @event Datastore#event:"warning"
 * @type {object}
 * @property {string} type `unhandled-error` if a call without a callback failed, or if an expired document couldn't be removed.
 * `index-dropped` if loading left out an index which can't be used anymore. `incomplete-save` if the end of the datafile is incomplete.
 * Then loading left out the last save, or only its last line if an older version wrote it. `damaged` if lines of the datafile were
 * changed, can't be read or are missing. `changed-elsewhere` if something else has changed the datafile while it was loaded here, or if it
 * was missing or empty. In browsers and React Native, only if it was missing, or if an automatic compaction was skipped.
 * @property {string} message Never contains values of documents.
 * @property {?string} filename The datafile, `null` if the datastore is in memory only.
 * @property {string} [operation] With `unhandled-error`, the name of the function, or `expire`.
 * @property {Error} [error] With `unhandled-error`, the error. It can contain values of documents.
 * @property {string} [indexName] With `index-dropped`, the name of the index.
 * @property {number} [count] With `damaged`, the number of lines.
 * @property {number[]} [lines] With `damaged`, the first ten line numbers, as they were before loading. A missing line has the one of
 * the line with its checksum. Lines which someone has added can be among them.
 * @property {?string} [copy] With `incomplete-save` and `damaged`, the name of the copy of the datafile as it was before loading. NeDB
 * doesn't delete it. It is `null` if the datafile couldn't be copied and repaired. Then nothing in it was changed, and all saves fail
 * until both work.
 */

/**
 * Generic document in NeDB.
 * It consists of an Object with anything you want inside.
 * @typedef document
 * @property {?string} [_id] Internal `_id` of the document, which can be `null` or undefined at some points (when not
 * inserted yet for example).
 * @type {object}
 */

/**
 * Nedb query.
 *
 * Each key of a query references a field name, which can use the dot-notation to reference subfields inside nested
 * documents, arrays, arrays of subdocuments and to match a specific element of an array.
 *
 * Each value of a query can be one of the following:
 * - `string`: matches all documents which have this string as value for the referenced field name
 * - `number`: matches all documents which have this number as value for the referenced field name
 * - `Regexp`: matches all documents which have a value that matches the given `Regexp` for the referenced field name
 * - `object`: matches all documents which have this object as deep-value for the referenced field name
 * - Comparison operators: the syntax is `{ field: { $op: value } }` where `$op` is any comparison operator:
 *   - `$lt`, `$lte`: less than, less than or equal
 *   - `$gt`, `$gte`: greater than, greater than or equal
 *   - `$in`: member of. `value` must be an array of values
 *   - `$ne`, `$nin`: not equal, not a member of
 *   - `$exists`: checks whether the document posses the property `field`. `value` should be true or false
 *   - `$regex`: checks whether a string is matched by the regular expression. Contrary to MongoDB, the use of
 *   `$options` with `$regex` is not supported, because it doesn't give you more power than regex flags. Basic
 *   queries are more readable so only use the `$regex` operator when you need to use another operator with it
 *   - `$size`: if the referenced filed is an Array, matches on the size of the array
 *   - `$elemMatch`: matches if at least one array element matches the sub-query entirely
 * - Logical operators: You can combine queries using logical operators:
 *   - For `$or` and `$and`, the syntax is `{ $op: [query1, query2, ...] }`.
 *   - For `$not`, the syntax is `{ $not: query }`
 *   - For `$where`, the syntax is:
 *   ```
 *   { $where: function () {
 *     // object is 'this'
 *     // return a boolean
 *   } }
 *   ```
 * @typedef query
 * @type {Object.<string, *>}
 */

/**
 * Nedb projection.
 *
 * You can give `find` and `findOne` an optional second argument, `projections`.
 * The syntax is the same as MongoDB: `{ a: 1, b: 1 }` to return only the `a`
 * and `b` fields, `{ a: 0, b: 0 }` to omit these two fields. You cannot use both
 * modes at the time, except for `_id` which is by default always returned and
 * which you can choose to omit. You can project on nested documents.
 *
 * To reference subfields, you can use the dot-notation.
 *
 * @typedef projection
 * @type {Object.<string, 0|1>}
 */

/**
 * The `beforeDeserialization` and `afterSerialization` callbacks are hooks which are executed respectively before
 * parsing each line of the datafile and before writing it. They can be used for example to encrypt the Datastore.
 * The `beforeDeserialization` should revert what `afterSerialization` has done.
 * @callback serializationHook
 * @param {string} x
 * @return {string|Promise<string>}
 */

/**
 * Tell whether a document has this field. A path through a list gives `undefined` for the elements without it.
 * @param {document[]} docs
 * @param {string} field
 * @return {boolean}
 * @private
 */
const hasField = (docs, field) => docs.some(doc => [model.getDotValue(doc, field)].flat(Infinity).some(value => value !== undefined))

/**
 * Get the expiry of an index which was read from the datafile. JSON turns Infinity into null, which would expire everything at once.
 * And an index over several fields never expired anything, in the versions which accepted that.
 * @param {string} indexName
 * @param {rawIndex} options
 * @return {number|undefined}
 * @private
 */
const getSavedExpiry = (indexName, { expireAfterSeconds }) => indexName.includes(',') ? undefined : expireAfterSeconds ?? undefined

/**
 * @external EventEmitter
 * @see http://nodejs.org/api/events.html
 */

/**
 * Make an object with names of indexes as keys. It inherits nothing, so that a field can be called `constructor`, for example
 * @param {Object} [entries] What it holds at first
 * @return {Object}
 * @private
 */
const byIndexName = entries => Object.assign(Object.create(null), entries)

/**
 * @class
 * @classdesc The `Datastore` class is the main class of NeDB.
 * @extends external:EventEmitter
 * @emits Datastore#event:"compaction.done"
 * @emits Datastore#event:"warning"
 * @typicalname NeDB
 */
class Datastore extends EventEmitter {
  /**
   * Create a new collection, either persistent or in-memory.
   *
   * If you use a persistent datastore without the `autoload` option, you need to call {@link Datastore#loadDatabase} or
   * {@link Datastore#loadDatabaseAsync} manually. This function fetches the data from datafile and prepares the database.
   * **Don't forget it!** If you use a persistent datastore, no command (insert, find, update, remove) will be executed
   * before it is called, so make sure to call it yourself or use the `autoload` option.
   *
   * Also, if loading fails, all commands registered to the {@link Datastore#executor} afterwards will not be executed.
   * They will be registered and executed, in sequence, only after a successful loading.
   *
   * @param {object|string} options Can be an object or a string. If options is a string, the behavior is the same as in
   * v0.6: it will be interpreted as `options.filename`. **Giving a string is deprecated, and will be removed in the
   * next major version.**
   * @param {string} [options.filename = null] Path to the file where the data is persisted. If left blank, the datastore is
   * automatically considered in-memory only. It cannot end with a `~` which is used in the temporary files NeDB uses to
   * perform crash-safe writes. Not used if `options.inMemoryOnly` is `true`.
   * @param {boolean} [options.inMemoryOnly = false] If set to true, no data will be written in storage. This option has
   * priority over `options.filename`.
   * @param {object} [options.modes] Permissions to use for FS. Only used for Node.js storage module. Will not work on Windows.
   * @param {number} [options.modes.fileMode] Permissions to use for database files, less what the umask removes. Without
   * it, an existing datafile keeps its permissions, and a new one gets 0o644.
   * @param {number} [options.modes.dirMode = 0o755] Permissions to use for directories which NeDB creates, less what the
   * umask removes.
   * @param {boolean} [options.timestampData = false] If set to true, createdAt and updatedAt will be created and
   * populated automatically (if not specified by user)
   * @param {boolean} [options.autoload = false] If used, the database will automatically be loaded from the datafile
   * upon creation (you don't need to call `loadDatabase`). Any command issued before load is finished is buffered and
   * will be executed when load is done. To know when that is, you can either use the `onload` callback, or
   * `this.autoloadPromise`, which resolves (or rejects) then.
   * @param {NoParamCallback} [options.onload] If you use autoloading, this is the handler called after the `loadDatabase`. It
   * takes one `error` argument. If you use autoloading without specifying this handler, and an error happens during
   * load, it is thrown as an uncaught exception, even if you handle the rejection of `this.autoloadPromise`.
   * @param {serializationHook} [options.afterSerialization] Hook you can use to transform data after it was serialized and
   * before it is written to disk. Can be used for example to encrypt data before writing database to disk. This
   * function takes a string as parameter (one line of an NeDB data file) and outputs the transformed string, which
   * must not contain a `\n` character: a save or compaction which meets one fails, and the datafile stays as it was.
   * @param {serializationHook} [options.beforeDeserialization] Inverse of `afterSerialization`. Make sure to include both and
   * not just one, or you risk data loss. For the same reason, make sure both functions are inverses of one another. Some
   * failsafe mechanisms are in place to prevent data loss if you misuse the serialization hooks: NeDB checks that never
   * one is declared without the other, and that they are reverse of one another (see `testSerializationHooks`). In
   * addition, if too much data is detected as corrupt, NeDB will refuse to start as it could mean you're not using the
   * deserialization hook corresponding to the serialization hook used before.
   * @param {number} [options.corruptAlertThreshold = 0.1] Between 0 and 1, defaults to 10%. NeDB will refuse to start
   * if more than this percentage of the lines can't be read, or if none of them is from NeDB. A last line that was only
   * partly written doesn't count. 0 means you don't tolerate any damage, also no lines which were changed or are missing. Only a last
   * save that was cut short, because of a crash, is still ignored. 1 means you don't care, and empties a file which isn't a datafile.
   * @param {compareStrings} [options.compareStrings] If specified, it overrides default string comparison which is not
   * well adapted to non-US characters in particular accented letters. Native `localeCompare` will most of the time be
   * the right choice.
   * @param {boolean} [options.testSerializationHooks=true] Whether the first load checks the serialization hooks, on random
   * strings of 1 to 29 characters, before the datafile is touched. If they aren't reverse of one another, return a line
   * break, throw or reject, the load fails with that error and nothing changes: calls which wait for a load keep waiting,
   * and the next load checks again. In-memory datastores never use the hooks, so they aren't checked.
   */
  constructor (options) {
    super()
    let filename

    // Retrocompatibility with v0.6 and before
    if (typeof options === 'string') {
      deprecate(() => {
        filename = options
        this.inMemoryOnly = false // Default
      }, '@dills1220/nedb: Giving a string to the Datastore constructor is deprecated and will be removed in the next major version. Please use an options object with an argument \'filename\'.')()
    } else {
      options = options || {}
      filename = options.filename
      /**
       * Determines if the `Datastore` keeps data in-memory, or if it saves it in storage. Is not read after
       * instanciation.
       * @type {boolean}
       * @protected
       */
      this.inMemoryOnly = options.inMemoryOnly || false
      /**
       * Determines if the `Datastore` should autoload the database upon instantiation. Is not read after instanciation.
       * @type {boolean}
       * @protected
       */
      this.autoload = options.autoload || false
      /**
       * Determines if the `Datastore` should add `createdAt` and `updatedAt` fields automatically if not set by the user.
       * @type {boolean}
       * @protected
       */
      this.timestampData = options.timestampData || false
    }

    // Determine whether in memory or persistent
    if (!filename || typeof filename !== 'string' || filename.length === 0) {
      /**
       * If null, it means `inMemoryOnly` is `true`. The `filename` is the name given to the storage module. Is not read
       * after instanciation.
       * @type {?string}
       * @protected
       */
      this.filename = null
      this.inMemoryOnly = true
    } else {
      this.filename = filename
    }

    // String comparison function
    /**
     * Overrides default string comparison which is not well adapted to non-US characters in particular accented
     * letters. Native `localeCompare` will most of the time be the right choice
     * @type {compareStrings}
     * @function
     * @protected
     */
    this.compareStrings = options.compareStrings

    // Persistence handling
    /**
     * The `Persistence` instance for this `Datastore`.
     * @type {Persistence}
     */
    this.persistence = new Persistence({
      db: this,
      afterSerialization: options.afterSerialization,
      beforeDeserialization: options.beforeDeserialization,
      corruptAlertThreshold: options.corruptAlertThreshold,
      modes: options.modes,
      testSerializationHooks: options.testSerializationHooks
    })

    // This new executor is ready if we don't use persistence
    // If we do, it will only be ready once loadDatabase is called
    /**
     * The `Executor` instance for this `Datastore`. It is used in all methods exposed by the {@link Datastore},
     * any {@link Cursor} produced by the `Datastore` and by {@link Datastore#compactDatafileAsync} to ensure operations
     * are performed sequentially in the database.
     * @type {Executor}
     * @protected
     */
    this.executor = new Executor()
    if (this.inMemoryOnly) this.executor.ready = true

    /**
     * Indexed by field name, dot notation can be used.
     * _id is always indexed and its tree holds every document
     * @type {Object.<string, Index>}
     * @protected
     */
    this.indexes = byIndexName()
    this.indexes._id = new Index({ fieldName: '_id', unique: true })
    /**
     * Stores the time to live (TTL) of the indexes created. The key represents the field name, the value the number of
     * seconds after which data with this index field should be removed.
     * @type {Object.<string, number>}
     * @protected
     */
    this.ttlIndexes = byIndexName()
    /**
     * The names of the indexes which were created or removed before the first load, and aren't saved yet. Loads take them from memory.
     * @type {Set<string>}
     * @private
     */
    this._requestedIndexes = new Set()
    /**
     * How many index changes wait for their turn.
     * @type {number}
     * @private
     */
    this._waitingIndexChanges = 0
    /**
     * Whether removing an expired document failed, and no document could be removed since.
     * @type {boolean}
     * @private
     */
    this._expireFailed = false

    // Queue a load of the database right away and call the onload handler
    // By default (no onload handler), if there is an error there, no operation will be possible so warn the user by throwing an exception
    if (this.autoload) {
      /**
       * A Promise that resolves when the autoload has finished.
       *
       * The onload callback is not awaited by this Promise, it is started immediately after that.
       * @type {?Promise}
       */
      this.autoloadPromise = this.loadDatabaseAsync()
      const onLoaded = err => {
        try {
          if (options.onload) options.onload(err)
          else if (err) throw err
        } catch (error) {
          defer(() => { throw error }) // Within the promise, it would be an unhandled rejection
        }
      }
      this.autoloadPromise.then(() => onLoaded(null), err => onLoaded(toError(err)))
    } else this.autoloadPromise = null
    /**
     * Interval if {@link Datastore#setAutocompactionInterval} was called.
     * @private
     * @type {null|number}
     */
    this._autocompactionIntervalId = null
  }

  /**
   * Give the outcome of an operation to its callback. Without a callback, a failure is reported as a warning.
   * @param {Promise} promise
   * @param {GenericCallback} [callback] Gets only the error on failure, and only `null` if there is no result
   * @param {string} operation Name of the method which was called
   * @private
   */
  _settle (promise, callback, operation) {
    if (typeof callback === 'function') {
      callBack(promise, (err, result) => {
        if (err) callback(err)
        else if (result === undefined) callback(null)
        else callback(null, result)
      })
    } else promise.catch(err => this._warnFailure(err, operation))
  }

  /**
   * Report a failure that has no callback to go to. The text only contains the kind of error, because the message of an
   * error can contain values of a document.
   * @param {Error} err
   * @param {string} operation
   * @param {string} [description = operation] What failed, in the text of the warning
   * @private
   */
  _warnFailure (err, operation, description = operation) {
    const kind = err?.errorType || err?.code || err?.name
    warn(this, 'unhandled-error', `${description} failed (${kind}) and had no callback to report it to`, { operation, error: err })
  }

  /**
   * Queue a compaction/rewrite of the datafile.
   * It works by rewriting the database file, and compacts it since the cache always contains only the number of
   * documents in the collection while the data file is append-only so it may grow larger.
   *
   * If something else has changed the datafile, this would delete these changes. So it fails with an error whose `errorType` is
   * `datafileChanged`, until {@link Datastore#loadDatabaseAsync} has read them. This can also happen if another datastore, such as the one of
   * another browser tab, has only loaded the datafile, since that compacts it.
   *
   * @return {Promise<void>}
   * @async
   */
  compactDatafileAsync () {
    return this.executor.pushAsync(() => this.persistence.compactAsync())
  }

  /**
   * Callback version of {@link Datastore#compactDatafileAsync}.
   * @param {NoParamCallback} [callback]
   * @see Datastore#compactDatafileAsync
   */
  compactDatafile (callback) {
    this._settle(this.compactDatafileAsync(), callback, 'compactDatafile')
  }

  /**
   * Set automatic compaction every `interval` ms. If something else has changed the datafile, it is skipped, with a
   * {@link Datastore#event:"warning"} which comes once until the next load.
   * @param {Number} interval in milliseconds, with an enforced minimum of 5000 milliseconds
   */
  setAutocompactionInterval (interval) {
    const minInterval = 5000
    if (Number.isNaN(Number(interval))) throw new Error('Interval must be a non-NaN number')
    const realInterval = Math.max(Number(interval), minInterval)

    this.stopAutocompaction()

    this._autocompactionIntervalId = setInterval(() => {
      this.compactDatafile(err => {
        if (err?.errorType === 'datafileChanged') this.persistence._warnAboutChange()
        else if (err) this._warnFailure(err, 'compactDatafile')
      })
    }, realInterval)
  }

  /**
   * Stop autocompaction (do nothing if automatic compaction was not running)
   */
  stopAutocompaction () {
    if (this._autocompactionIntervalId) {
      clearInterval(this._autocompactionIntervalId)
      this._autocompactionIntervalId = null
    }
  }

  /**
   * Callback version of {@link Datastore#loadDatabaseAsync}.
   * @param {NoParamCallback} [callback]
   * @see Datastore#loadDatabaseAsync
   */
  loadDatabase (callback) {
    this._settle(this.loadDatabaseAsync(), callback, 'loadDatabase')
  }

  /**
   * Stops auto-compaction, finishes all queued operations, drops the database both in memory and in storage. Calls which still wait
   * for the first load are forgotten. Copies of a damaged datafile stay in storage.
   * **WARNING**: it is not recommended re-using an instance of NeDB if its database has been dropped, it is
   * preferable to instantiate a new one.
   * @async
   * @return {Promise}
   */
  dropDatabaseAsync () {
    return this.persistence.dropDatabaseAsync() // the executor is exceptionally used by Persistence
  }

  /**
   * Callback version of {@link Datastore#dropDatabaseAsync}.
   * @param {NoParamCallback} [callback]
   * @see Datastore#dropDatabaseAsync
   */
  dropDatabase (callback) {
    this._settle(this.dropDatabaseAsync(), callback, 'dropDatabase')
  }

  /**
   * Load the database from the datafile, and trigger the execution of buffered commands if any.
   *
   * It can be called again to read a datafile that was changed by something else. Indexes which it doesn't have anymore are kept and
   * saved again, and so are the expiries of all indexes. If it can't be read, or if its documents violate a unique index, the
   * documents and the indexes stay as they were. Otherwise the datafile is rewritten, unless it is compact already. If only that fails,
   * they are what was read, and the error is reported.
   *
   * If something else changes the datafile before it is rewritten, it is read again. After the third time, this succeeds without
   * rewriting it, with the warning `changed-elsewhere`. Then it counts as changed, see {@link Datastore#compactDatafileAsync}.
   *
   * If the datafile is damaged or ends with an unfinished save, it is copied before it is rewritten. If one of both fails,
   * loading succeeds, but the datafile stays as it is, and all saves fail until both work.
   *
   * Until this has succeeded for the first time, all other calls wait, except for the ones about indexes.
   * @async
   * @return {Promise}
   */
  loadDatabaseAsync () {
    return this.executor.pushAsync(() => this.persistence.loadDatabaseAsync(), true)
  }

  /**
   * Get an array of all the data in the database.
   * @return {document[]}
   */
  getAllData () {
    return this.indexes._id.getAll()
  }

  /**
   * Reset all currently defined indexes.
   * @param {?document|?document[]} [newData]
   * @private
   */
  _resetIndexes (newData) {
    for (const index of Object.values(this.indexes)) {
      index.reset(newData)
    }
  }

  /**
   * Remove all documents and indexes from memory, and forget which indexes the app has asked for.
   * @private
   */
  _clear () {
    this.indexes = byIndexName({ _id: new Index({ fieldName: '_id', unique: true }) }) // it always has to be there
    this.ttlIndexes = byIndexName()
    this._requestedIndexes.clear()
  }

  /**
   * Put what was read from the datafile in place of all documents and indexes. Indexes which the datafile doesn't have are kept, and
   * the ones which the app has created or removed before loading are taken from memory, too. So is each expiry which memory has.
   * Nothing changes if an index refuses the documents. Only one which version 4.1.2 of @seald-io/nedb accepted is left out instead,
   * unless the datafile has it with other options.
   * @param {{data: document[], indexes: Object.<string, rawIndex>}} contents
   * @return {Array.<{indexName: string, reason: string}>} The indexes which were left out because they can't be used anymore
   * @private
   */
  _replaceContents ({ data, indexes: readIndexes }) {
    const fileIndexes = byIndexName(readIndexes)
    const indexes = byIndexName()
    const ttlIndexes = byIndexName()
    const dropped = []

    for (const indexName of new Set([...Object.keys(this.indexes), ...Object.keys(fileIndexes)])) {
      const current = this.indexes[indexName]
      const fileOptions = fileIndexes[indexName]
      const usesMemory = indexName === '_id' || this._requestedIndexes.has(indexName) || !fileOptions
      const options = usesMemory ? current : fileOptions
      if (!options) continue

      const isCompound = indexName.includes(',')
      if (isCompound && !current && hasField(data, indexName)) {
        dropped.push({ indexName, reason: 'a document has a field with this name, and a field name with a comma now stands for several fields' })
        continue
      }

      const index = new Index(options)
      try {
        index.insert(data)
      } catch (err) {
        // Only if the datafile can't be opened with its own index either, or has none. Otherwise, it would lose that one
        const canBeLeftOut = !fileOptions || (fileOptions.unique && fileOptions.sparse)
        if (!canBeLeftOut || !index.wasValidInSeald(data)) throw err
        dropped.push({ indexName, reason: 'several documents have the same date, the same object or no value there, which version 4.1.2 of @seald-io/nedb allowed in a unique sparse index' })
        continue
      }
      indexes[indexName] = index

      // @seald-io/nedb leaves out the expiry when it rewrites the datafile. So the one in memory wins
      const expireAfterSeconds = this.ttlIndexes[indexName] ?? (usesMemory ? undefined : getSavedExpiry(indexName, fileOptions))
      if (expireAfterSeconds !== undefined) ttlIndexes[indexName] = expireAfterSeconds
    }

    Object.assign(this, { indexes, ttlIndexes })
    return dropped
  }

  /**
   * Compare the indexes with the ones which were read from the datafile. Options which were left out there are off.
   * @param {Object.<string, rawIndex>} readIndexes
   * @return {Set<string>} The names of those which aren't the same, or which only one of them has
   * @private
   */
  _findUnsavedIndexes (readIndexes) {
    const fileIndexes = byIndexName(readIndexes)
    const names = new Set([...Object.keys(this.indexes), ...Object.keys(fileIndexes)])
    names.delete('_id') // That one is never saved
    for (const indexName of names) {
      const index = this.indexes[indexName]
      const saved = fileIndexes[indexName]
      const isSaved = index && saved && !saved.wasList && index.unique === (saved.unique || false) && index.sparse === (saved.sparse || false) &&
        this.ttlIndexes[indexName] === getSavedExpiry(indexName, saved)
      if (isSaved) names.delete(indexName)
    }
    return names
  }

  /**
   * Get the options of an index as they are written to the datafile.
   * @param {string} indexName
   * @return {rawIndex}
   * @private
   */
  _getIndexOptions (indexName) {
    const { fieldName, unique, sparse } = this.indexes[indexName]
    const options = { fieldName, unique, sparse }
    if (this.ttlIndexes[indexName] !== undefined) options.expireAfterSeconds = this.ttlIndexes[indexName]
    return options
  }

  /**
   * Change an index and save that, when it is the turn of this call. If it can't be saved, the previous index is back.
   *
   * Before a load has read the datafile, nothing can be saved. Then the index is changed in memory right away, and the load saves
   * it. But if `dropDatabase` or another index change waits for its turn, this one has to come after it.
   * @param {string} indexName
   * @param {function(): ?object} changeInMemory Returns the line to save, or `null` if there is nothing to save
   * @return {Promise<void>}
   * @private
   */
  async _changeIndexAsync (indexName, changeInMemory) {
    const { persistence } = this
    const request = () => {
      changeInMemory()
      this._requestedIndexes.add(indexName)
    }
    const waits = persistence.isLoaded || persistence.isEndingLoad || persistence.waitingDrops > 0 || this._waitingIndexChanges > 0
    if (!waits) return request()

    this._waitingIndexChanges += 1
    await this.executor.pushAsync(async () => {
      this._waitingIndexChanges -= 1
      if (!persistence.isLoaded) return request()

      const previous = { indexes: byIndexName(this.indexes), ttlIndexes: byIndexName(this.ttlIndexes) }
      const line = changeInMemory()
      // Otherwise the call would succeed, and the next load could still bring back what the datafile has
      if (line === null && !persistence._unsavedIndexes.has(indexName)) return
      try {
        await persistence.persistNewStateAsync([line])
      } catch (err) {
        Object.assign(this, previous)
        if (err?.isEndUnknown) persistence._unsavedIndexes.add(indexName) // The datafile can have the change which is undone here
        throw err
      }
    }, true)
  }

  /**
   * Callback version of {@link Datastore#ensureIndex}.
   * @param {object} options
   * @param {string|string[]} options.fieldName
   * @param {boolean} [options.unique = false]
   * @param {boolean} [options.sparse = false]
   * @param {number} [options.expireAfterSeconds]
   * @param {NoParamCallback} [callback]
   * @see Datastore#ensureIndex
   */
  ensureIndex (options = {}, callback) {
    this._settle(this.ensureIndexAsync(options), callback, 'ensureIndex')
  }

  /**
   * Ensure an index is kept for this field. Same parameters as lib/indexes
   * The index is created and saved after all operations which were called before. If that fails, the index is not kept.
   *
   * If the index already exists, its options don't change. Only `expireAfterSeconds` is added if it has none.
   *
   * Before the database is loaded, nothing is written, and this doesn't wait for a load. The load saves the index. If the datafile
   * already has it with other options, the ones given here replace them, and options which are left out are off. The load fails if
   * the index is unique and the documents of the datafile violate it.
   *
   * While the first load already rewrites the datafile, this waits until the load has ended. Then it is the same as after loading: if
   * the datafile has the index, its options don't change, and only `expireAfterSeconds` is added if it has none.
   * @param {object} options
   * @param {string|string[]} options.fieldName Name of the field to index. Use the dot notation to index a field in a nested
   * document. For a compound index, use an array of field names. Using a comma in a field name is not permitted.
   * @param {boolean} [options.unique = false] Enforce field uniqueness. Note that a unique index will raise an error
   * if you try to index two documents for which the field is not defined.
   * @param {boolean} [options.sparse = false] Don't index documents for which the field is not defined. Use this option
   * along with "unique" if you want to accept multiple documents for which it is not defined.
   * @param {number} [options.expireAfterSeconds] - If set, the created index is a TTL (time to live) index, that will
   * automatically remove documents when the system date becomes larger than the date on the indexed field plus
   * `expireAfterSeconds`. Documents where the indexed field is not specified or not a `Date` object are ignored. Can't be
   * used on a compound index, and is ignored on `_id`.
   * @return {Promise<void>}
   */
  async ensureIndexAsync (options = {}) {
    if (!options.fieldName) {
      const err = new Error('Cannot create an index without a fieldName')
      err.missingFieldName = true
      throw err
    }

    const fields = [].concat(options.fieldName)

    if (fields.some(field => field.includes(','))) {
      throw new Error('Cannot use comma in index fieldName')
    }

    // No document has such a field
    if (fields.some(field => field.split('.').includes('__proto__'))) throw new Error('No field can be called "__proto__"')

    if (options.expireAfterSeconds != null && fields.length > 1) {
      throw new Error('expireAfterSeconds can only be used on an index over a single field')
    }

    const indexName = getIndexName(fields)
    const indexOptions = { ...options, fieldName: indexName }
    await this._changeIndexAsync(indexName, () => this._ensureIndexInMemory(indexOptions))
  }

  /**
   * Create an index in memory, or add an expiry to it, if it isn't there yet.
   * @param {rawIndex} options With the name of the index as `fieldName`
   * @return {?object} The line to save, or `null` if nothing has changed
   * @private
   */
  _ensureIndexInMemory ({ expireAfterSeconds, ...options }) {
    const indexName = options.fieldName
    // If the first load couldn't rewrite the datafile, the indexes which it has read are here. What the app asks for wins over them
    const isReplaced = !this.persistence.isLoaded && !this._requestedIndexes.has(indexName) && indexName !== '_id'
    const exists = this.indexes[indexName] && !isReplaced
    const addsExpiry = expireAfterSeconds != null && indexName !== '_id' && (!exists || this.ttlIndexes[indexName] === undefined)
    if (exists && !addsExpiry) return null

    if (!exists) {
      const index = new Index(options)
      index.insert(this.getAllData())
      this.indexes[indexName] = index
      delete this.ttlIndexes[indexName]
    }
    // We may want to force all options to be persisted including defaults, not just the ones passed the index creation function
    const savedOptions = exists ? this._getIndexOptions(indexName) : options
    if (addsExpiry) {
      this.ttlIndexes[indexName] = expireAfterSeconds // With this implementation index creation is not necessary to ensure TTL but we stick with MongoDB's API here
      savedOptions.expireAfterSeconds = expireAfterSeconds
    }
    return { $$indexCreated: savedOptions }
  }

  /**
   * Callback version of {@link Datastore#removeIndexAsync}.
   * @param {string|string[]} fieldName
   * @param {NoParamCallback} [callback]
   * @see Datastore#removeIndexAsync
   */
  removeIndex (fieldName, callback) {
    this._settle(this.removeIndexAsync(fieldName), callback, 'removeIndex')
  }

  /**
   * Remove an index.
   *
   * It is removed after all operations which were called before. If that can't be saved, the index is kept. Before the database is
   * loaded, nothing is written, and this doesn't wait for a load. The load removes the index. The index of `_id` can't be removed.
   * @param {string|string[]} fieldName Field name of the index to remove. Use the dot notation to remove an index referring to a
   * field in a nested document. For a compound index, use an array of field names, in any order.
   * @return {Promise<void>}
   * @see Datastore#removeIndex
   */
  async removeIndexAsync (fieldName) {
    const indexName = getIndexName(fieldName)
    if (indexName === '_id') throw new Error('The index of _id cannot be removed')

    await this._changeIndexAsync(indexName, () => {
      if (!this.indexes[indexName]) return null
      delete this.indexes[indexName]
      delete this.ttlIndexes[indexName]
      return { $$indexRemoved: indexName }
    })
  }

  /**
   * Add one or several document(s) to all indexes.
   *
   * This is an internal function.
   * @param {document} doc
   * @private
   */
  _addToIndexes (doc) {
    let failingIndex
    let error
    const indexes = Object.values(this.indexes)

    for (let i = 0; i < indexes.length; i += 1) {
      try {
        indexes[i].insert(doc)
      } catch (e) {
        failingIndex = i
        error = e
        break
      }
    }

    // If an error happened, we need to rollback the insert on all other indexes
    if (error) {
      for (let i = 0; i < failingIndex; i += 1) {
        indexes[i].remove(doc)
      }

      throw error
    }
  }

  /**
   * Remove one or several document(s) from all indexes.
   *
   * This is an internal function.
   * @param {document|document[]} doc
   * @private
   */
  _removeFromIndexes (doc) {
    for (const index of Object.values(this.indexes)) {
      index.remove(doc)
    }
  }

  /**
   * Update one or several documents in all indexes.
   *
   * To update multiple documents, oldDoc must be an array of { oldDoc, newDoc } pairs.
   *
   * If one update violates a constraint, all changes are rolled back.
   *
   * This is an internal function.
   * @param {document|Array.<{oldDoc: document, newDoc: document}>} oldDoc Document to update, or an `Array` of
   * `{oldDoc, newDoc}` pairs.
   * @param {document} [newDoc] Document to replace the oldDoc with. If the first argument is an `Array` of
   * `{oldDoc, newDoc}` pairs, this second argument is ignored.
   * @private
   */
  _updateIndexes (oldDoc, newDoc) {
    let failingIndex
    let error
    const indexes = Object.values(this.indexes)

    for (let i = 0; i < indexes.length; i += 1) {
      try {
        indexes[i].update(oldDoc, newDoc)
      } catch (e) {
        failingIndex = i
        error = e
        break
      }
    }

    // If an error happened, we need to rollback the update on all other indexes
    if (error) {
      for (let i = 0; i < failingIndex; i += 1) {
        indexes[i].revertUpdate(oldDoc, newDoc)
      }

      throw error
    }
  }

  /**
   * Save a change which was already made in all indexes. If that fails, undo it there, because the datafile still has the
   * previous documents.
   * @param {document[]} newDocs See {@link Persistence#persistNewStateAsync}
   * @param {document[]} added Documents which the change put into the indexes
   * @param {document[]} removed Documents which the change took out of the indexes
   * @return {Promise<void>}
   * @private
   */
  async _persistOrUndoAsync (newDocs, added, removed) {
    try {
      await this.persistence.persistNewStateAsync(newDocs)
    } catch (err) {
      for (const index of Object.values(this.indexes)) {
        index.remove(added)
        index.restore(removed)
      }
      throw err
    }
  }

  /**
   * Get all candidate documents matching the query, regardless of their expiry status.
   * @param {query} query
   * @return {document[]}
   *
   * @private
   */
  _getRawCandidates (query) {
    const indexNames = Object.keys(this.indexes)

    // STEP 1: get candidates list by checking indexes from most to least frequent usecase. Of several fields, the first one of
    // the query is used, so an app can choose the index by the order of the fields
    // For a basic match

    let usableQuery
    usableQuery = Object.entries(query)
      .find(filterIndexNames(indexNames))
    if (usableQuery) return this.indexes[usableQuery[0]].getMatching(usableQuery[1])

    // For a compound match
    const compoundQueryKeys = indexNames
      .filter(indexName => indexName.indexOf(',') !== -1)
      .map(indexName => indexName.split(','))
      .filter(subIndexNames =>
        Object.entries(query)
          .filter(filterIndexNames(subIndexNames)).length === subIndexNames.length
      )

    if (compoundQueryKeys.length > 0) return this.indexes[compoundQueryKeys[0]].getMatching(pick(query, compoundQueryKeys[0]))

    // For a $in match
    usableQuery = Object.entries(query)
      .find(([k, v]) =>
        !!(query[k] && Object.prototype.hasOwnProperty.call(query[k], '$in')) &&
        indexNames.includes(k)
      )
    if (usableQuery) return this.indexes[usableQuery[0]].getMatching(usableQuery[1].$in)
    // For a comparison match
    usableQuery = Object.entries(query)
      .find(([k, v]) =>
        !!(query[k] && (Object.prototype.hasOwnProperty.call(query[k], '$lt') || Object.prototype.hasOwnProperty.call(query[k], '$lte') || Object.prototype.hasOwnProperty.call(query[k], '$gt') || Object.prototype.hasOwnProperty.call(query[k], '$gte'))) &&
        indexNames.includes(k)
      )
    if (usableQuery) return this.indexes[usableQuery[0]].getBetweenBounds(usableQuery[1])
    // By default, return all the DB data
    return this.getAllData()
  }

  /**
   * Return the list of candidates for a given query
   * Crude implementation for now, we return the candidates given by the first usable index if any
   * We try the following query types, in this order: basic match, $in match, comparison match
   * One way to make it better would be to enable the use of multiple indexes if the first usable index
   * returns too much data. I may do it in the future.
   *
   * Returned candidates will be scanned to find and remove all expired documents. If one can't be removed, they are left
   * out all the same, and the next query tries again.
   *
   * This is an internal function.
   * @param {query} query
   * @param {boolean} [dontExpireStaleDocs = false] If true don't remove stale docs. Useful for the remove function
   * which shouldn't be impacted by expirations.
   * @return {Promise<document[]>} candidates. Must not be changed, it can be the array which an index holds
   * @private
   */
  async _getCandidatesAsync (query, dontExpireStaleDocs = false) {
    // STEP 1: get candidates list by checking indexes from most to least frequent usecase
    const docs = this._getRawCandidates(query)
    if (dontExpireStaleDocs) return docs

    // STEP 2: remove all expired documents
    const validDocs = []
    const expiredDocsIds = []
    const ttlIndexesFieldNames = Object.keys(this.ttlIndexes)

    docs.forEach(doc => {
      const isExpired = ttlIndexesFieldNames.some(fieldName => {
        const date = model.getDotValue(doc, fieldName)
        return isDate(date) && Date.now() > date.getTime() + this.ttlIndexes[fieldName] * 1000
      })
      if (isExpired) expiredDocsIds.push(doc._id)
      else validDocs.push(doc)
    })
    try {
      for (const _id of expiredDocsIds) {
        await this._removeAsync({ _id }, {})
      }
    } catch (err) {
      // Every query would fail the same way, so only the first failure is reported, until a removal works again
      if (!this._expireFailed) this._warnFailure(err, 'expire', 'removing expired documents')
      this._expireFailed = true
    }
    return validDocs
  }

  /**
   * Insert a new document
   * This is an internal function, use {@link Datastore#insertAsync} which has the same signature.
   * @param {document|document[]} newDoc
   * @return {Promise<document|document[]>}
   * @private
   */
  async _insertAsync (newDoc) {
    const preparedDoc = this._prepareDocumentForInsertion(newDoc)
    this._insertInCache(preparedDoc)

    const added = Array.isArray(preparedDoc) ? preparedDoc : [preparedDoc]
    await this._persistOrUndoAsync(added, added, [])
    return model.deepCopy(preparedDoc)
  }

  /**
   * Create a new _id that's not already in use
   * @return {string} id
   * @private
   */
  _createNewId () {
    let attemptId = customUtils.uid(16)
    // Try as many times as needed to get an unused _id. As explained in customUtils, the probability of this ever happening is extremely small, so this is O(1)
    if (this.indexes._id.getMatching(attemptId).length > 0) attemptId = this._createNewId()
    return attemptId
  }

  /**
   * Prepare a document (or array of documents) to be inserted in a database
   * Meaning adds _id and timestamps if necessary on a copy of newDoc to avoid any side effect on user input. With a
   * datafile, its values become what they will be there
   * @param {document|document[]} newDoc document, or Array of documents, to prepare
   * @return {document|document[]} prepared document, or Array of prepared documents
   * @private
   */
  _prepareDocumentForInsertion (newDoc) {
    let preparedDoc

    if (Array.isArray(newDoc)) {
      preparedDoc = []
      newDoc.forEach(doc => {
        if (Array.isArray(doc)) model.checkDocument(doc) // Refuses it. Below, it would be taken for more documents
        preparedDoc.push(this._prepareDocumentForInsertion(doc))
      })
    } else {
      preparedDoc = model.deepCopy(newDoc)
      model.checkDocument(preparedDoc) // Before toSaved, which would make a date of `{ $$date: 5 }`
      if (!this.inMemoryOnly) preparedDoc = model.toSaved(preparedDoc)
      // An index has one entry for each element of an array, so the document would be nowhere
      if (Array.isArray(preparedDoc._id) && preparedDoc._id.length === 0) throw new Error('The _id of a document can\'t be an empty array')
      if (preparedDoc._id === undefined) preparedDoc._id = this._createNewId()
      const now = new Date()
      if (this.timestampData && preparedDoc.createdAt === undefined) preparedDoc.createdAt = now
      if (this.timestampData && preparedDoc.updatedAt === undefined) preparedDoc.updatedAt = now
    }

    return preparedDoc
  }

  /**
   * If newDoc is an array of documents, this will insert all documents in the cache
   * @param {document|document[]} preparedDoc
   * @private
   */
  _insertInCache (preparedDoc) {
    if (Array.isArray(preparedDoc)) this._insertMultipleDocsInCache(preparedDoc)
    else this._addToIndexes(preparedDoc)
  }

  /**
   * If one insertion fails (e.g. because of a unique constraint), roll back all previous
   * inserts and throws the error
   * @param {document[]} preparedDocs
   * @private
   */
  _insertMultipleDocsInCache (preparedDocs) {
    let failingIndex
    let error

    for (let i = 0; i < preparedDocs.length; i += 1) {
      try {
        this._addToIndexes(preparedDocs[i])
      } catch (e) {
        error = e
        failingIndex = i
        break
      }
    }

    if (error) {
      for (let i = 0; i < failingIndex; i += 1) {
        this._removeFromIndexes(preparedDocs[i])
      }

      throw error
    }
  }

  /**
   * Callback version of {@link Datastore#insertAsync}.
   * @param {document|document[]} newDoc
   * @param {SingleDocumentCallback|MultipleDocumentsCallback} [callback]
   * @see Datastore#insertAsync
   */
  insert (newDoc, callback) {
    this._settle(this.insertAsync(newDoc), callback, 'insert')
  }

  /**
   * Insert a new document, or new documents.
   *
   * Values which can't be saved in a datafile are changed, as they are in an update: `NaN`, `Infinity`, invalid dates, and
   * `undefined` in an array become `null`, and fields which are `undefined` are left out. A datastore which is in memory only keeps
   * them.
   * @param {document|document[]} newDoc Document or array of documents to insert.
   * @return {Promise<document|document[]>} The document(s) inserted, as they are in the datastore.
   * @async
   */
  insertAsync (newDoc) {
    return this.executor.pushAsync(() => this._insertAsync(newDoc))
  }

  /**
   * Callback for {@link Datastore#countAsync}.
   * @callback Datastore~countCallback
   * @param {?Error} err
   * @param {?number} count
   */

  /**
   * Callback-version of {@link Datastore#countAsync}.
   * @param {query} query
   * @param {Datastore~countCallback} [callback]
   * @return {Cursor<number>|undefined}
   * @see Datastore#countAsync
   */
  count (query, callback) {
    const cursor = this.countAsync(query)

    if (typeof callback === 'function') callBack(cursor.execAsync(), callback)
    else return cursor
  }

  /**
   * Count all documents matching the query.
   * @param {query} query MongoDB-style query
   * @return {Cursor<number>} count
   * @async
   */
  countAsync (query) {
    return new Cursor(this, query, docs => docs.length)
  }

  /**
   * Callback version of {@link Datastore#findAsync}.
   * @param {query} query
   * @param {projection|MultipleDocumentsCallback} [projection = {}]
   * @param {MultipleDocumentsCallback} [callback]
   * @return {Cursor<document[]>|undefined}
   * @see Datastore#findAsync
   */
  find (query, projection, callback) {
    if (arguments.length === 1) {
      projection = {}
      // callback is undefined, will return a cursor
    } else if (arguments.length === 2) {
      if (typeof projection === 'function') {
        callback = projection
        projection = {}
      } // If not assume projection is an object and callback undefined
    }

    const cursor = this.findAsync(query, projection)

    if (typeof callback === 'function') callBack(cursor.execAsync(), callback)
    else return cursor
  }

  /**
   * Find all documents matching the query.
   * We return the {@link Cursor} that the user can either `await` directly or use to can {@link Cursor#limit} or
   * {@link Cursor#skip} before.
   * @param {query} query MongoDB-style query
   * @param {projection} [projection = {}] MongoDB-style projection
   * @return {Cursor<document[]>}
   * @async
   */
  findAsync (query, projection = {}) {
    const cursor = new Cursor(this, query, docs => docs.map(doc => model.deepCopy(doc)))

    cursor.projection(projection)
    return cursor
  }

  /**
   * @callback Datastore~findOneCallback
   * @param {?Error} err
   * @param {document} doc
   */

  /**
   * Callback version of {@link Datastore#findOneAsync}.
   * @param {query} query
   * @param {projection|SingleDocumentCallback} [projection = {}]
   * @param {SingleDocumentCallback} [callback]
   * @return {Cursor<document>|undefined}
   * @see Datastore#findOneAsync
   */
  findOne (query, projection, callback) {
    if (arguments.length === 1) {
      projection = {}
      // callback is undefined, will return a cursor
    } else if (arguments.length === 2) {
      if (typeof projection === 'function') {
        callback = projection
        projection = {}
      } // If not assume projection is an object and callback undefined
    }

    const cursor = this.findOneAsync(query, projection)

    if (typeof callback === 'function') callBack(cursor.execAsync(), callback)
    else return cursor
  }

  /**
   * Find one document matching the query.
   * We return the {@link Cursor} that the user can either `await` directly or use to can {@link Cursor#skip} before.
   * @param {query} query MongoDB-style query
   * @param {projection} projection MongoDB-style projection
   * @return {Cursor<document>}
   */
  findOneAsync (query, projection = {}) {
    const cursor = new Cursor(this, query, docs => docs.length === 1 ? model.deepCopy(docs[0]) : null)

    cursor.projection(projection).limit(1)
    return cursor
  }

  /**
   * See {@link Datastore#updateAsync} return type for the definition of the callback parameters.
   *
   * **WARNING:** Prior to 3.0.0, `upsert` was either `true` of falsy (but not `false`), it is now always a boolean.
   * `affectedDocuments` could be `undefined` when `returnUpdatedDocs` was `false`, it is now `null` in these cases.
   *
   * **WARNING:** Prior to 1.8.0, the `upsert` argument was not given, it was impossible for the developer to determine
   * during a `{ multi: false, returnUpdatedDocs: true, upsert: true }` update if it inserted a document or just updated
   * it.
   *
   * @callback Datastore~updateCallback
   * @param {?Error} err
   * @param {number} numAffected
   * @param {?document[]|?document} affectedDocuments
   * @param {boolean} upsert
   * @see {Datastore#updateAsync}
   */

  /**
   * Version without the using {@link Datastore~executor} of {@link Datastore#updateAsync}, use it instead.
   *
   * @param {query} query
   * @param {document|update} update
   * @param {Object} options
   * @param {boolean} [options.multi = false]
   * @param {boolean} [options.upsert = false]
   * @param {boolean} [options.returnUpdatedDocs = false]
   * @return {Promise<{numAffected: number, affectedDocuments: document[]|document|null, upsert: boolean}>}
   * @private
   * @see Datastore#updateAsync
   */
  async _updateAsync (query, update, options) {
    const multi = options.multi !== undefined ? options.multi : false
    const upsert = options.upsert !== undefined ? options.upsert : false

    // If upsert option is set, check whether we need to insert the doc
    if (upsert) {
      const cursor = new Cursor(this, query)

      // Need to use an internal function not tied to the executor to avoid deadlock
      const docs = await cursor.limit(1)._execAsync()

      if (docs.length !== 1) {
        let toBeInserted

        try {
          model.checkDocument(update)
          // updateQuery is a simple object with no modifier, use it as the document to insert
          toBeInserted = update
        } catch (e) {
          // updateQuery contains modifiers, use the find query as the base,
          // strip it from all operators and update it according to updateQuery
          toBeInserted = model.modify(model.deepCopy(query, true), update, !this.inMemoryOnly)
        }
        const newDoc = await this._insertAsync(toBeInserted)
        return { numAffected: 1, affectedDocuments: newDoc, upsert: true }
      }
    }
    // Perform the update
    let numReplaced = 0
    let modifiedDoc
    const modifications = []
    let createdAt

    const candidates = await this._getCandidatesAsync(query)
    // Preparing update (if an error is thrown here neither the datafile nor
    // the in-memory indexes are affected)
    for (const candidate of candidates) {
      if (model.match(candidate, query) && (multi || numReplaced === 0)) {
        numReplaced += 1
        if (this.timestampData) { createdAt = candidate.createdAt }
        modifiedDoc = model.modify(candidate, update, !this.inMemoryOnly)
        model.checkDocument(modifiedDoc) // Not in `modify`, which projections use, too
        if (this.timestampData) {
          modifiedDoc.createdAt = createdAt
          modifiedDoc.updatedAt = new Date()
        }
        if (!this.inMemoryOnly) modifiedDoc = model.toSaved(modifiedDoc)
        modifications.push({ oldDoc: candidate, newDoc: modifiedDoc })
      }
    }

    // Change the docs in memory
    this._updateIndexes(modifications)

    // Update the datafile
    const updatedDocs = modifications.map(x => x.newDoc)
    await this._persistOrUndoAsync(updatedDocs, updatedDocs, modifications.map(x => x.oldDoc))
    if (!options.returnUpdatedDocs) return { numAffected: numReplaced, upsert: false, affectedDocuments: null }
    else {
      let updatedDocsDC = []
      updatedDocs.forEach(doc => { updatedDocsDC.push(model.deepCopy(doc)) })
      if (!multi) updatedDocsDC = updatedDocsDC[0]
      return { numAffected: numReplaced, affectedDocuments: updatedDocsDC, upsert: false }
    }
  }

  /**
   * Callback version of {@link Datastore#updateAsync}.
   * @param {query} query
   * @param {document|*} update
   * @param {Object|Datastore~updateCallback} [options|]
   * @param {boolean} [options.multi = false]
   * @param {boolean} [options.upsert = false]
   * @param {boolean} [options.returnUpdatedDocs = false]
   * @param {Datastore~updateCallback} [callback]
   * @see Datastore#updateAsync
   *
   */
  update (query, update, options, callback) {
    if (typeof options === 'function') {
      callback = options
      options = {}
    }
    // The callback gets the three results as separate arguments, or only the error
    const _callback = typeof callback === 'function'
      ? (err, res) => err ? callback(err) : callback(null, res.numAffected, res.affectedDocuments, res.upsert)
      : undefined
    this._settle(this.updateAsync(query, update, options || {}), _callback, 'update')
  }

  /**
   * Update one document matching the query, or all of them with `options.multi`.
   * @param {query} query is the same kind of finding query you use with `find` and `findOne`.
   * @param {document|*} update specifies how the documents should be modified. It is either a new document or a
   * set of modifiers (you cannot use both together, it doesn't make sense!). Using a new document will replace the
   * matched docs. Using a set of modifiers will create the fields they need to modify if they don't exist (except for `$pop`
   * and `$pull`, which fail without an array), and you can apply them to subdocs and elements of arrays. A path through anything
   * else, such as a date, is refused, except for `$unset`. Available field modifiers are `$set` to change a field's value, `$unset` to delete a field,
   * `$inc` to increment a field's value and `$min`/`$max` to change field's value, only if provided value is
   * less/greater than current value. To work on arrays, you have `$push`, `$pop`, `$addToSet`, `$pull`, and the special
   * `$each` and `$slice`.
   * @param {Object} [options = {}] Optional options
   * @param {boolean} [options.multi = false] If true, can update multiple documents
   * @param {boolean} [options.upsert = false] If true, can insert a new document corresponding to the `update` rules if
   * your `query` doesn't match anything. If your `update` is a simple object with no modifiers, it is the inserted
   * document. In the other case, the `query` is stripped from all operator recursively, and the `update` is applied to
   * it.
   * @param {boolean} [options.returnUpdatedDocs = false] (not Mongo-DB compatible) If true and update is not an upsert,
   * will return the array of documents matched by the find query and updated. Updated documents will be returned even
   * if the update did not actually modify them.
   * @return {Promise<{numAffected: number, affectedDocuments: document[]|document|null, upsert: boolean}>}
   * - `upsert` is `true` if and only if the update did insert a document, **cannot be true if `options.upsert !== true`**.
   * - `numAffected` is the number of documents affected by the update or insertion (if `options.multi` is `false` or `upsert` is `true`, cannot exceed `1`);
   * - `affectedDocuments` can be one of the following:
   *    - If `upsert` is `true`, the inserted document;
   *    - If `options.returnUpdatedDocs` is `false`, `null`;
   *    - If `options.returnUpdatedDocs` is `true`:
   *      - If `options.multi` is `false`, the updated document, or `undefined` if nothing matched;
   *      - If `options.multi` is `true`, the array of updated documents.
   * @async
   */
  updateAsync (query, update, options = {}) {
    return this.executor.pushAsync(() => this._updateAsync(query, update, options))
  }

  /**
   * @callback Datastore~removeCallback
   * @param {?Error} err
   * @param {?number} numRemoved
   */

  /**
   * Internal version without using the {@link Datastore#executor} of {@link Datastore#removeAsync}, use it instead.
   *
   * @param {query} query
   * @param {object} [options]
   * @param {boolean} [options.multi = false]
   * @return {Promise<number>}
   * @private
   * @see Datastore#removeAsync
   */
  async _removeAsync (query, options = {}) {
    const multi = options.multi !== undefined ? options.multi : false

    const candidates = await this._getCandidatesAsync(query, true)
    const removedDocs = []

    // Nothing is removed before all documents are matched, since the query can throw on one of them.
    // A document whose _id is an array is a candidate several times, and could only be put back once
    uniq(candidates).forEach(d => {
      if (model.match(d, query) && (multi || removedDocs.length === 0)) removedDocs.push(d)
    })
    this._removeFromIndexes(removedDocs)

    await this._persistOrUndoAsync(removedDocs.map(({ _id }) => ({ $$deleted: true, _id })), [], removedDocs)
    if (removedDocs.length > 0) this._expireFailed = false
    return removedDocs.length
  }

  /**
   * Callback version of {@link Datastore#removeAsync}.
   * @param {query} query
   * @param {object|Datastore~removeCallback} [options={}]
   * @param {boolean} [options.multi = false]
   * @param {Datastore~removeCallback} [cb]
   * @see Datastore#removeAsync
   */
  remove (query, options, cb) {
    if (typeof options === 'function') {
      cb = options
      options = {}
    }
    this._settle(this.removeAsync(query, options || {}), cb, 'remove')
  }

  /**
   * Remove one document matching the query, or all of them with `options.multi`.
   * @param {query} query MongoDB-style query
   * @param {object} [options={}] Optional options
   * @param {boolean} [options.multi = false] If true, can remove multiple documents
   * @return {Promise<number>} How many documents were removed
   * @async
   */
  removeAsync (query, options = {}) {
    return this.executor.pushAsync(() => this._removeAsync(query, options))
  }
}

module.exports = Datastore
