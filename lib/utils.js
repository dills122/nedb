/**
 * Utility functions for all environments.
 * This replaces the underscore dependency.
 *
 * @module utils
 * @private
 */

/**
 * @callback IterateeFunction
 * @param {*} arg
 * @return {*}
 */

/**
 * Produces a duplicate-free version of the array, using === to test object equality. In particular only the first
 * occurrence of each value is kept. If you want to compute unique items based on a transformation, pass an iteratee
 * function.
 *
 * Heavily inspired by {@link https://underscorejs.org/#uniq}.
 * @param {Array} array
 * @param {IterateeFunction} [iteratee] transformation applied to every element before checking for duplicates. This will not
 * transform the items in the result.
 * @return {Array}
 * @alias module:utils.uniq
 */
const uniq = (array, iteratee) => {
  if (iteratee) return [...(new Map(array.map(x => [iteratee(x), x]))).values()]
  else return [...new Set(array)]
}
/**
 * Returns true if arg is an Object. Note that JavaScript arrays and functions are objects, while (normal) strings
 * and numbers are not.
 *
 * Heavily inspired by {@link https://underscorejs.org/#isObject}.
 * @param {*} arg
 * @return {boolean}
 */
const isObject = arg => typeof arg === 'object' && arg !== null

/**
 * Returns true if d is a Date.
 *
 * Heavily inspired by {@link https://underscorejs.org/#isDate}.
 * @param {*} d
 * @return {boolean}
 * @alias module:utils.isDate
 */
const isDate = d => isObject(d) && Object.prototype.toString.call(d) === '[object Date]'

/**
 * Returns true if re is a RegExp.
 *
 * Heavily inspired by {@link https://underscorejs.org/#isRegExp}.
 * @param {*} re
 * @return {boolean}
 * @alias module:utils.isRegExp
 */
const isRegExp = re => isObject(re) && Object.prototype.toString.call(re) === '[object RegExp]'

/**
 * Return a copy of the object filtered using the given keys.
 *
 * @param {object} object
 * @param {string[]} keys
 * @return {object}
 */
const pick = (object, keys) => {
  return keys.reduce((obj, key) => {
    if (object && Object.prototype.hasOwnProperty.call(object, key)) {
      obj[key] = object[key]
    }
    return obj
  }, {})
}

const filterIndexNames = (indexNames) => ([k, v]) => !!(typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || isDate(v) || v === null) &&
indexNames.includes(k)

/**
 * Returns the name of the index over one or several fields, which doesn't depend on their order.
 *
 * @param {string|string[]} fieldName
 * @return {string}
 * @alias module:utils.getIndexName
 */
const getIndexName = fieldName => [].concat(fieldName).sort().join(',')

/**
 * Run a callback later, outside of the promise chain, so that an error which it throws is an uncaught exception. With
 * `setImmediate`, timers and other events are handled between the callbacks of a long chain, as in 2.1.0, even if nothing
 * waits for the disk. Browsers don't have it.
 * @param {function} fn
 * @alias module:utils.defer
 */
const defer = fn => {
  // Looked up every time, so that tools which replace the timers work
  if (typeof setImmediate === 'function') setImmediate(fn)
  else queueMicrotask(fn)
}

// Not looked up every time: a fake one, which tests can use to control callbacks, would stop all operations
const originalSetImmediate = typeof setImmediate === 'function' ? setImmediate : null

/**
 * Let timers, clicks and other events have their turn. Not with `setTimeout`, which browsers slow down to once a second or
 * less in hidden tabs. Without `setImmediate` and `MessageChannel`, nothing happens.
 * @return {Promise<void>}
 * @alias module:utils.giveWayAsync
 */
const giveWayAsync = () => new Promise(resolve => {
  if (originalSetImmediate) originalSetImmediate(resolve)
  else if (typeof MessageChannel === 'function') {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close() // An open port would keep a process running
      resolve()
    }
    port2.postMessage(null)
  } else resolve()
})

/**
 * Get the error to give to a callback. Without a reason, the callback would take the failure for a success.
 * @param {*} reason What a promise was rejected with
 * @return {*}
 * @alias module:utils.toError
 */
const toError = reason => reason || Object.assign(new Error('Promise was rejected with a falsy value'), { code: 'ERR_FALSY_VALUE_REJECTION', reason })

/**
 * Give the outcome of a promise to a callback. `util.callbackify` isn't used, since outside of Node.js it needs
 * `process.nextTick`, which React Native and many bundlers don't have.
 * @param {Promise} promise
 * @param {GenericCallback} callback Gets `null` and the result, or only the error
 * @alias module:utils.callBack
 */
const callBack = (promise, callback) => {
  promise.then(
    result => defer(() => callback(null, result)),
    reason => defer(() => callback(toError(reason)))
  )
}

/**
 * Say that something else has changed the datafile, which a load does, too.
 * @param {string} filename
 * @return {string}
 * @alias module:utils.describeChange
 */
const describeChange = filename => `Something else has changed the datafile ${filename}. For example, another program, another browser tab or a second datastore with the same filename has saved something, or has loaded the file, which compacts it.`

/**
 * Make the error for a rewrite which would delete what something else has written to the datafile.
 * @param {string} filename
 * @return {Error}
 * @alias module:utils.createChangedError
 */
const createChangedError = filename => {
  const error = new Error(`${describeChange(filename)} It was not rewritten, since that could delete changes. To continue with what is in the file, call loadDatabase again. Or, in Node.js, move the file away to keep what is in memory: the next save writes all of it to a new file.`)
  error.errorType = 'datafileChanged'
  return error
}

// The messages of the deprecations which were already reported
const reportedDeprecations = new Set()

/**
 * Wrap a function so that calling it warns that it is deprecated, once for each message.
 * @param {function} fn
 * @param {string} message
 * @param {string} [code] Code of the deprecation, for Node.js
 * @return {function} Calls `fn` with the same `this` and arguments, and returns its result
 * @alias module:utils.deprecate
 */
const deprecate = (fn, message, code) => function deprecated (...args) {
  if (!reportedDeprecations.has(message)) {
    reportedDeprecations.add(message)
    // Node.js takes care of `--no-deprecation` and its other options. Browser bundlers provide an incomplete `process`,
    // or none
    if (typeof process !== 'undefined' && typeof process.emitWarning === 'function') process.emitWarning(message, 'DeprecationWarning', code, deprecated)
    else console.warn(`DeprecationWarning: ${message}`)
  }
  return fn.apply(this, args)
}

module.exports.defer = defer
module.exports.toError = toError
module.exports.callBack = callBack
module.exports.giveWayAsync = giveWayAsync
module.exports.describeChange = describeChange
module.exports.createChangedError = createChangedError
module.exports.deprecate = deprecate
module.exports.uniq = uniq
module.exports.isDate = isDate
module.exports.isRegExp = isRegExp
module.exports.pick = pick
module.exports.filterIndexNames = filterIndexNames
module.exports.getIndexName = getIndexName
