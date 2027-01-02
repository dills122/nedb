/**
 * Way data is stored for this database
 *
 * This version is the browser version and uses [localforage]{@link https://github.com/localForage/localForage} which chooses the best option depending on user browser (IndexedDB then WebSQL then localStorage).
 * @module storageBrowser
 * @see module:storage
 * @see module:storageReactNative
 * @private
 */

const localforage = require('localforage')
const { crc32 } = require('./customUtils.js')
const { createChangedError } = require('../../lib/utils.js')

// Configure localforage to display NeDB name for now. Would be a good idea to let user use his own app name
const store = localforage.createInstance({
  name: 'NeDB',
  storeName: 'nedbdata'
})

/**
 * Wait for an operation of localforage. It can fail without giving a reason, but the caller needs an error.
 * @param {Promise<*>} promise
 * @return {Promise<*>}
 * @private
 */
const withReasonAsync = async promise => {
  try {
    return await promise
  } catch (err) {
    throw err || new Error("The browser's storage failed without giving a reason")
  }
}

/**
 * Run a task while no other tab, and no other datastore of this tab, can run one for the same filename. It is needed if data is
 * read and then written back or removed, otherwise what the others write in between is lost, or comes back.
 *
 * Browsers without the Web Locks API, or which don't offer it because the page isn't served over HTTPS, get no such protection.
 * @param {string} filename
 * @param {AsyncFunction} task Must not wait for another `withLockAsync` or `appendFileAsync` of the same filename, not even
 * through a serialization hook: that one would wait for the task to finish.
 * @return {Promise<*>} Result of the task. If the browser refuses the lock, rejects without running the task
 * @alias module:storageBrowser.withLockAsync
 * @async
 */
const withLockAsync = async (filename, task) => {
  const locks = globalThis.navigator?.locks
  if (!locks) return task()
  return locks.request(`nedb:${filename}`, () => task()) // 2.1.0 uses the same name
}

/**
 * Returns Promise<true> if file exists.
 *
 * @param {string} file
 * @return {Promise<boolean>}
 * @async
 * @alias module:storageBrowser.existsAsync
 */
const existsAsync = async file => {
  const value = await withReasonAsync(store.getItem(file))
  return value !== null // Even if value is undefined, localforage returns null
}

/**
 * Moves the item from one path to another.
 * @param {string} oldPath
 * @param {string} newPath
 * @return {Promise<void>}
 * @alias module:storageBrowser.renameAsync
 * @async
 */
const renameAsync = async (oldPath, newPath) => {
  const value = await withReasonAsync(store.getItem(oldPath))
  if (value === null) await withReasonAsync(store.removeItem(newPath))
  else {
    await withReasonAsync(store.setItem(newPath, value))
    await withReasonAsync(store.removeItem(oldPath))
  }
}

/**
 * Saves the item at given path. It doesn't need a lock, since the value is replaced in one operation.
 * @param {string} file
 * @param {string} data
 * @param {object} [options]
 * @return {Promise<void>}
 * @alias module:storageBrowser.writeFileAsync
 * @async
 */
const writeFileAsync = async (file, data, options) => {
  // Options do not matter in browser setup
  await withReasonAsync(store.setItem(file, data))
}

/**
 * Get the size of the item at given path. Nothing tells which one it is, so there is no `id`.
 * @param {string} filename
 * @return {Promise<?{size: number, id: null}>} `null` if the item is missing or empty
 * @alias module:storageBrowser.getStateAsync
 * @async
 */
const getStateAsync = async filename => {
  const { length } = await readFileAsync(filename)
  return length > 0 ? { size: length, id: null } : null
}

/**
 * Tell whether the item at given path is as it was left.
 * @param {string} filename
 * @param {{size: number, crc: number}} expected
 * @return {Promise<boolean>}
 * @alias module:storageBrowser.isUnchangedAsync
 * @async
 */
const isUnchangedAsync = async (filename, { size, crc }) => {
  const contents = await readFileAsync(filename)
  return contents.length === size && crc32(contents) === crc
}

/**
 * Append to the item at given path, under the lock of {@link module:storageBrowser.withLockAsync}. Unlike in Node.js, it is also
 * written if the rest is gone. If the item has another size than expected, the data start a new line.
 * @function
 * @param {string} filename
 * @param {string} toAppend
 * @param {object} [options] Only `expected` matters in browser setup
 * @param {{size: number, crc: number}} [options.expected] How the item was left
 * @return {Promise<{size: number, id: null, crc: number, isChanged: boolean, isGone: boolean}>} See {@link module:storage.appendFileAsync}
 * @alias module:storageBrowser.appendFileAsync
 * @async
 */
const appendFileAsync = (filename, toAppend, { expected } = {}) => withLockAsync(filename, async () => {
  const contents = await readFileAsync(filename)
  const isChanged = expected !== undefined && contents.length !== expected.size
  const isGone = isChanged && contents === '' && !await existsAsync(filename) // It is also empty without any documents
  const startsLine = isChanged && contents !== '' && !contents.endsWith('\n') && !toAppend.startsWith('\n')
  const end = startsLine ? '\n' + toAppend : toAppend
  await writeFileAsync(filename, contents + end)
  return { size: contents.length + end.length, id: null, crc: crc32(end, expected?.crc), isChanged, isGone }
})

/**
 * Copies the item at one path to another one.
 * @param {string} from
 * @param {string} to Fails if it exists
 * @param {number} [mode]
 * @return {Promise<void>}
 * @alias module:storageBrowser.copyFileAsync
 * @async
 */
const copyFileAsync = async (from, to, mode) => {
  // The mode does not matter in browser setup
  if (await existsAsync(to)) throw new Error(`${to} exists already`)
  await writeFileAsync(to, await readFileAsync(from))
}

/**
 * Read data at given path.
 * @function
 * @param {string} filename
 * @param {object} [options]
 * @return {Promise<string>} Empty if there is none
 * @alias module:storageBrowser.readFileAsync
 * @async
 */
const readFileAsync = async (filename, options) => {
  // Options do not matter in browser setup
  return (await withReasonAsync(store.getItem(filename))) || ''
}

/**
 * Async version of {@link module:storageBrowser.unlink}.
 * @function
 * @param {string} filename
 * @return {Promise<void>}
 * @async
 * @alias module:storageBrowser.unlink
 */
const unlinkAsync = async filename => {
  await withReasonAsync(store.removeItem(filename))
}

/**
 * Shim for {@link module:storage.mkdirAsync}, nothing to do, no directories will be used on the browser.
 * @function
 * @param {string} path
 * @param {object} [options]
 * @return {Promise<void|string>}
 * @alias module:storageBrowser.mkdirAsync
 * @async
 */
const mkdirAsync = (path, options) => Promise.resolve()

/**
 * Shim for {@link module:storage.ensureParentDirectoryExistsAsync}, nothing to do, no directories will be used on the browser.
 * @function
 * @param {string} file
 * @param {number} [mode]
 * @return {Promise<void|string>}
 * @alias module:storageBrowser.ensureParentDirectoryExistsAsync
 * @async
 */
const ensureParentDirectoryExistsAsync = async (file, mode) => Promise.resolve()

/**
 * Shim for {@link module:storage.ensureDatafileIntegrityAsync}, nothing to do, no data corruption possible in the browser.
 * @param {string} filename
 * @return {Promise<void>}
 * @alias module:storageBrowser.ensureDatafileIntegrityAsync
 */
const ensureDatafileIntegrityAsync = (filename) => Promise.resolve()

/**
 * Fully write or rewrite the datafile, immune to crashes during the write operation (data will not be lost)
 * * @param {string} filename
 * @param {Iterable<string>|AsyncIterable<string>} lines A line feed is added to each item, which can be several lines. If it
 * throws, the datafile stays as it was
 * @param {object} [modes]
 * @param {function(): Promise<boolean>} [isOursAsync] See {@link module:storage.crashSafeWriteFileLinesAsync}
 * @return {Promise<{size: number, id: null, crc: number}>}
 * @alias module:storageBrowser.crashSafeWriteFileLinesAsync
 */
const crashSafeWriteFileLinesAsync = async (filename, lines, modes, isOursAsync = async () => true) => {
  // The modes do not matter in browser setup
  let contents = ''
  for await (const line of lines) contents += line + '\n'
  // Once is enough, since nothing is written before. Each time, all of the item is read
  if (!await isOursAsync()) throw createChangedError(filename)
  await writeFileAsync(filename, contents)
  return { size: contents.length, id: null, crc: crc32(contents) }
}

// Interface
module.exports.existsAsync = existsAsync

module.exports.getStateAsync = getStateAsync

module.exports.isUnchangedAsync = isUnchangedAsync

module.exports.renameAsync = renameAsync

module.exports.writeFileAsync = writeFileAsync

module.exports.copyFileAsync = copyFileAsync

module.exports.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync

module.exports.appendFileAsync = appendFileAsync

module.exports.readFileAsync = readFileAsync

module.exports.unlinkAsync = unlinkAsync

module.exports.withLockAsync = withLockAsync

module.exports.mkdirAsync = mkdirAsync

module.exports.ensureDatafileIntegrityAsync = ensureDatafileIntegrityAsync

module.exports.ensureParentDirectoryExistsAsync = ensureParentDirectoryExistsAsync
