/**
 * Way data is stored for this database
 *
 * This version is the React-Native version and uses [@react-native-async-storage/async-storage]{@link https://github.com/react-native-async-storage/async-storage}.
 * @module storageReactNative
 * @see module:storageBrowser
 * @see module:storage
 * @private
 */

const AsyncStorage = require('@react-native-async-storage/async-storage').default
const { crc32 } = require('./customUtils.js')
const { createChangedError } = require('../../lib/utils.js')

/**
 * Wait for an operation of AsyncStorage. If it fails without giving a reason, the caller still needs an error.
 * @param {Promise<*>} promise
 * @return {Promise<*>}
 * @private
 */
const withReasonAsync = async promise => {
  try {
    return await promise
  } catch (err) {
    throw err || new Error('AsyncStorage failed without giving a reason')
  }
}

/**
 * Returns Promise<true> if file exists.
 * @param {string} file
 * @return {Promise<boolean>}
 * @async
 * @alias module:storageReactNative.existsAsync
 */
const existsAsync = async file => {
  const value = await withReasonAsync(AsyncStorage.getItem(file))
  return value !== null // Even if value is undefined, AsyncStorage returns null
}

/**
 * Moves the item from one path to another.
 * @param {string} oldPath
 * @param {string} newPath
 * @return {Promise<void>}
 * @alias module:storageReactNative.renameAsync
 * @async
 */
const renameAsync = async (oldPath, newPath) => {
  const value = await withReasonAsync(AsyncStorage.getItem(oldPath))
  if (value === null) await withReasonAsync(AsyncStorage.removeItem(newPath))
  else {
    await withReasonAsync(AsyncStorage.setItem(newPath, value))
    await withReasonAsync(AsyncStorage.removeItem(oldPath))
  }
}

/**
 * Saves the item at given path.
 * @param {string} file
 * @param {string} data
 * @param {object} [options]
 * @return {Promise<void>}
 * @alias module:storageReactNative.writeFileAsync
 * @async
 */
const writeFileAsync = async (file, data, options) => {
  // Options do not matter in react-native setup
  await withReasonAsync(AsyncStorage.setItem(file, data))
}

/**
 * Get the size of the item at given path. Nothing tells which one it is, so there is no `id`.
 * @param {string} filename
 * @return {Promise<?{size: number, id: null}>} `null` if the item is missing or empty
 * @alias module:storageReactNative.getStateAsync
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
 * @alias module:storageReactNative.isUnchangedAsync
 * @async
 */
const isUnchangedAsync = async (filename, { size, crc }) => {
  const contents = await readFileAsync(filename)
  return contents.length === size && crc32(contents) === crc
}

/**
 * Append to the item at given path. Unlike in Node.js, it is also written if the rest is gone. If the item has another size than
 * expected, the data start a new line.
 * @function
 * @param {string} filename
 * @param {string} toAppend
 * @param {object} [options] Only `expected` matters in react-native setup
 * @param {{size: number, crc: number}} [options.expected] How the item was left
 * @return {Promise<{size: number, id: null, crc: number, isChanged: boolean, isGone: boolean}>} See {@link module:storage.appendFileAsync}
 * @alias module:storageReactNative.appendFileAsync
 * @async
 */
const appendFileAsync = async (filename, toAppend, { expected } = {}) => {
  const contents = await readFileAsync(filename)
  const isChanged = expected !== undefined && contents.length !== expected.size
  const isGone = isChanged && contents === '' && !await existsAsync(filename) // It is also empty without any documents
  const startsLine = isChanged && contents !== '' && !contents.endsWith('\n') && !toAppend.startsWith('\n')
  const end = startsLine ? '\n' + toAppend : toAppend
  await writeFileAsync(filename, contents + end)
  return { size: contents.length + end.length, id: null, crc: crc32(end, expected?.crc), isChanged, isGone }
}

/**
 * Copies the item at one path to another one.
 * @param {string} from
 * @param {string} to Fails if it exists
 * @param {number} [mode]
 * @return {Promise<void>}
 * @alias module:storageReactNative.copyFileAsync
 * @async
 */
const copyFileAsync = async (from, to, mode) => {
  // The mode does not matter in react-native setup
  if (await existsAsync(to)) throw new Error(`${to} exists already`)
  await writeFileAsync(to, await readFileAsync(from))
}

/**
 * Read data at given path.
 * @function
 * @param {string} filename
 * @param {object} [options]
 * @return {Promise<string>} Empty if there is none
 * @alias module:storageReactNative.readFileAsync
 * @async
 */
const readFileAsync = async (filename, options) => {
  // Options do not matter in react-native setup
  return (await withReasonAsync(AsyncStorage.getItem(filename))) || ''
}

/**
 * Remove the data at given path.
 * @function
 * @param {string} filename
 * @return {Promise<void>}
 * @async
 * @alias module:storageReactNative.unlinkAsync
 */
const unlinkAsync = async filename => {
  await withReasonAsync(AsyncStorage.removeItem(filename))
}

/**
 * Shim for {@link module:storage.mkdirAsync}, nothing to do, no directories will be used on the react-native.
 * @function
 * @param {string} dir
 * @param {object} [options]
 * @return {Promise<void|string>}
 * @alias module:storageReactNative.mkdirAsync
 * @async
 */
const mkdirAsync = (dir, options) => Promise.resolve()

/**
 * Shim for {@link module:storage.ensureDatafileIntegrityAsync}, nothing to do, no data corruption possible in the react-native.
 * @param {string} filename
 * @return {Promise<void>}
 * @alias module:storageReactNative.ensureDatafileIntegrityAsync
 */
const ensureDatafileIntegrityAsync = (filename) => Promise.resolve()

/**
 * Fully write or rewrite the datafile, immune to crashes during the write operation (data will not be lost)
 * @param {string} filename
 * @param {Iterable<string>|AsyncIterable<string>} lines A line feed is added to each item, which can be several lines. If it
 * throws, the datafile stays as it was
 * @param {object} [modes]
 * @param {function(): Promise<boolean>} [isOursAsync] See {@link module:storage.crashSafeWriteFileLinesAsync}
 * @return {Promise<{size: number, id: null, crc: number}>}
 * @alias module:storageReactNative.crashSafeWriteFileLinesAsync
 */
const crashSafeWriteFileLinesAsync = async (filename, lines, modes, isOursAsync = async () => true) => {
  // The modes do not matter in react-native setup
  let contents = ''
  for await (const line of lines) contents += line + '\n'
  // Once is enough, since nothing is written before. Each time, all of the item is read
  if (!await isOursAsync()) throw createChangedError(filename)
  await writeFileAsync(filename, contents)
  return { size: contents.length, id: null, crc: crc32(contents) }
}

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
 * Shim for {@link module:storageBrowser.withLockAsync}, only runs the task: the storage belongs to a single app. Two
 * datastores with the same filename in that app can still overwrite each other's changes.
 * @param {string} filename
 * @param {AsyncFunction} task
 * @return {Promise<*>} Result of the task
 * @alias module:storageReactNative.withLockAsync
 * @async
 */
const withLockAsync = async (filename, task) => task()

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

module.exports.mkdirAsync = mkdirAsync

module.exports.ensureDatafileIntegrityAsync = ensureDatafileIntegrityAsync

module.exports.ensureParentDirectoryExistsAsync = ensureParentDirectoryExistsAsync

module.exports.withLockAsync = withLockAsync
