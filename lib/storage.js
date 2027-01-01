/**
 * Way data is stored for this database.
 * This version is the Node.js version.
 * It's essentially fs, mkdirp and crash safe write and read functions.
 *
 * @see module:storageBrowser
 * @see module:storageReactNative
 * @module storage
 * @private
 */
const fs = require('fs')
const fsPromises = fs.promises
const path = require('path')

const DEFAULT_DIR_MODE = 0o755
const DEFAULT_FILE_MODE = 0o644

/**
 * Returns true if file exists. Rejects if that can't be told, e.g. after an I/O error: a datafile which is taken for missing
 * gets replaced.
 * @param {string} file
 * @return {Promise<boolean>}
 * @async
 * @alias module:storage.existsAsync
 * @see module:storage.exists
 */
const existsAsync = async file => {
  try {
    await fsPromises.access(file, fs.constants.F_OK)
    return true
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false
    throw err
  }
}

/**
 * Node.js' [fsPromises.rename]{@link https://nodejs.org/api/fs.html#fspromisesrenameoldpath-newpath}
 * @function
 * @param {string} oldPath
 * @param {string} newPath
 * @return {Promise<void>}
 * @alias module:storage.renameAsync
 * @async
 */
const renameAsync = fsPromises.rename

/**
 * Node.js' [fsPromises.writeFile]{@link https://nodejs.org/api/fs.html#fspromiseswritefilefile-data-options}.
 * @function
 * @param {string} path
 * @param {string} data
 * @param {object} [options]
 * @return {Promise<void>}
 * @alias module:storage.writeFileAsync
 * @async
 */
const writeFileAsync = fsPromises.writeFile

/**
 * Node.js' [fsPromises.unlink]{@link https://nodejs.org/api/fs.html#fspromisesunlinkpath}.
 * @function
 * @param {string} path
 * @return {Promise<void>}
 * @async
 * @alias module:storage.unlinkAsync
 */
const unlinkAsync = fsPromises.unlink

/**
 * Append data to a file, or leave the file as it was if that fails: a failed append can have written a part, which the
 * next one would continue, and both lines would be lost. If it can't be cut off again, the error has `isEndUnknown`.
 * Nothing else may write to the file at the same time.
 * @param {string} filename
 * @param {string} data
 * @param {object|string} [options] See [fsPromises.appendFile]{@link https://nodejs.org/api/fs.html#fspromisesappendfilepath-data-options}.
 * The mode defaults to 0o644.
 * @return {Promise<void>}
 * @alias module:storage.appendFileAsync
 * @async
 */
const appendFileAsync = async (filename, data, options) => {
  let size = 0
  try {
    size = (await fsPromises.stat(filename)).size
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }

  const fileOptions = typeof options === 'string' ? { encoding: options } : { ...options }
  fileOptions.mode = fileOptions.mode ?? DEFAULT_FILE_MODE // Node.js would create the file with 0o666

  try {
    await fsPromises.appendFile(filename, data, fileOptions)
  } catch (err) {
    try {
      await fsPromises.truncate(filename, size)
    } catch (_) {
      err.isEndUnknown = true // The caller still needs to know why the append failed, not this
    }
    throw err
  }
}

/**
 * Node.js' [fsPromises.readFile]{@link https://nodejs.org/api/fs.html#fspromisesreadfilepath-options}.
 * @function
 * @param {string} path
 * @param {object} [options]
 * @return {Promise<Buffer>}
 * @alias module:storage.readFileAsync
 * @async
 */
const readFileAsync = fsPromises.readFile

/**
 * Node.js' [fs.createReadStream]{@link https://nodejs.org/api/fs.html#fscreatereadstreampath-options}.
 * @function
 * @param {string} path
 * @param {Object} [options]
 * @return {fs.ReadStream}
 * @alias module:storage.readFileStream
 */
const readFileStream = fs.createReadStream

/**
 * Node.js' [fsPromises.mkdir]{@link https://nodejs.org/api/fs.html#fspromisesmkdirpath-options}.
 * @function
 * @param {string} path
 * @param {object} options
 * @return {Promise<void|string>}
 * @alias module:storage.mkdirAsync
 * @async
 */
const mkdirAsync = fsPromises.mkdir

/**
 * Removes file if it exists.
 * @param {string} file
 * @return {Promise<void>}
 * @alias module:storage.ensureFileDoesntExistAsync
 * @async
 */
const ensureFileDoesntExistAsync = async file => {
  if (await existsAsync(file)) await unlinkAsync(file)
}

/**
 * Flush data in OS buffer to storage if corresponding option is set.
 * @param {object|string} options If options is a string, it is assumed that the flush of the file (not dir) called options was requested
 * @param {string} [options.filename]
 * @param {boolean} [options.isDir = false] Optional, defaults to false
 * @param {number} [options.mode = 0o644] Optional, defaults to 0o644
 * @return {Promise<void>}
 * @alias module:storage.flushToStorageAsync
 * @async
 */
const flushToStorageAsync = async (options) => {
  let filename
  let flags
  let mode
  if (typeof options === 'string') {
    filename = options
    flags = 'r+'
    mode = DEFAULT_FILE_MODE
  } else {
    filename = options.filename
    flags = options.isDir ? 'r' : 'r+'
    mode = options.mode !== undefined ? options.mode : DEFAULT_FILE_MODE
  }
  /**
   * Some OSes and/or storage backends (augmented node fs) do not support fsync (FlushFileBuffers) directories,
   * or calling open() on directories at all. Flushing fails silently in this case, supported by following heuristics:
   *  + isDir === true
   *  |-- open(<dir>) -> (err.code === 'EISDIR'): can't call open() on directories (eg. BrowserFS)
   *  `-- fsync(<dir>) -> (errFS.code === 'EPERM' || errFS.code === 'EISDIR'): can't fsync directory: permissions are checked
   *        on open(); EPERM error should only occur on fsync incapability and not for general lack of permissions (e.g. Windows)
   *
   * We can live with this as it cannot cause 100% dataloss except in the very rare event of the first time
   * database is loaded and a crash happens.
   */

  let filehandle, errorOnFsync, errorOnClose
  try {
    filehandle = await fsPromises.open(filename, flags, mode)
  } catch (error) {
    if (error.code === 'EISDIR' && options.isDir) return
    throw error
  }
  try {
    await filehandle.sync()
  } catch (errFS) {
    errorOnFsync = errFS
  }
  try {
    await filehandle.close()
  } catch (errC) {
    errorOnClose = errC
  }
  const isFsyncUnsupported = options.isDir && ['EPERM', 'EISDIR'].includes(errorOnFsync?.code)
  if ((errorOnFsync && !isFsyncUnsupported) || errorOnClose) {
    const e = new Error('Failed to flush to storage')
    e.errorOnFsync = errorOnFsync
    e.errorOnClose = errorOnClose
    throw e
  }
}

/**
 * Fully write or rewrite the datafile. The next item is only asked for once the one before is written.
 * @param {string} filename
 * @param {Iterable<string>|AsyncIterable<string>} lines A line feed is added to each item. An item can be several lines, which is
 * a lot faster than one by one
 * @param {number} [mode=0o644]
 * @return {Promise<void>}
 * @alias module:storage.writeFileLinesAsync
 * @async
 */
const writeFileLinesAsync = (filename, lines, mode = DEFAULT_FILE_MODE) => {
  const addLineFeeds = async function * () {
    for await (const line of lines) yield line + '\n'
  }
  return fsPromises.writeFile(filename, addLineFeeds(), { mode })
}

/**
 * Change the owner and the group of a file to those of another one, as far as the process is allowed to.
 * Otherwise a file which only its owner can read would be lost to him once root has rewritten it.
 * @param {string} filename
 * @param {fs.Stats} wanted
 * @param {fs.Stats} current
 * @return {Promise<void>}
 * @private
 */
const keepOwnerAsync = async (filename, { uid, gid }, current) => {
  if (current.uid === uid && current.gid === gid) return
  try {
    await fsPromises.chown(filename, uid, gid)
  } catch (_) {
    // Without being root, the group can still be one of ours, and the owner may need it to get access
    try {
      await fsPromises.chown(filename, -1, gid)
    } catch (_) {}
  }
}

/**
 * Give a file the permissions of another one, and its owner and group if possible. Until then, only the owner should have access.
 * @param {string} filename
 * @param {fs.Stats} wanted
 * @return {Promise<void>}
 * @private
 */
const keepPermissionsAsync = async (filename, wanted) => {
  await keepOwnerAsync(filename, wanted, await fsPromises.stat(filename))
  const current = await fsPromises.stat(filename)
  let mode = wanted.mode & 0o7777
  // Another group must not get what the old one was allowed to do, only what everyone is
  if (current.gid !== wanted.gid) mode = (mode & ~0o070) | ((mode & 0o007) << 3)
  // Explicitly, since the umask applies when a file is created. Only if needed, since file systems without Unix
  // permissions refuse it
  if ((current.mode & 0o7777) !== mode) await fsPromises.chmod(filename, mode)
}

/**
 * Copy a file, with its owner and group if possible. Until the copy is complete and flushed, its name ends with `~`, so that what a
 * crash leaves doesn't look like a copy.
 * @param {string} from
 * @param {string} to Fails if it exists. If anything else fails, nothing is left there
 * @param {number} [mode=0o7777] The copy gets those of these permissions which the original has
 * @return {Promise<void>}
 * @alias module:storage.copyFileAsync
 * @async
 */
const copyFileAsync = async (from, to, mode = 0o7777) => {
  const original = await fsPromises.stat(from)
  original.mode &= mode
  let name = to + '~'
  const copy = await fsPromises.open(name, 'wx', original.mode & 0o600)
  try {
    try {
      // Another program needs the temporary file first, too. So while it is there, nobody else can make this copy
      if (await existsAsync(to)) throw Object.assign(new Error(`${to} exists already`), { code: 'EEXIST' })
      await copy.writeFile(fs.createReadStream(from))
      await keepPermissionsAsync(name, original)
      await copy.sync()
    } finally {
      await copy.close()
    }
    await fsPromises.rename(name, to)
    name = to
    await flushToStorageAsync({ filename: path.dirname(to), isDir: true })
  } catch (err) {
    try {
      await fsPromises.rm(name, { force: true })
    } catch (_) {} // The caller needs to know why the copy failed, not this
    throw err
  }
}

/**
 * Fully write or rewrite the datafile, immune to crashes during the write operation (data will not be lost).
 * @param {string} filename
 * @param {Iterable<string>|AsyncIterable<string>} lines See {@link module:storage.writeFileLinesAsync}. If it throws, the datafile
 * stays as it was
 * @param {object} [modes={}]
 * @param {number} [modes.dirMode=0o755]
 * @param {number} [modes.fileMode] Without it, an existing file keeps its permissions, and its owner and group if possible.
 * A new file gets 0o644.
 * @return {Promise<void>}
 * @alias module:storage.crashSafeWriteFileLinesAsync
 */
const crashSafeWriteFileLinesAsync = async (filename, lines, modes = {}) => {
  const tempFilename = filename + '~'
  const dirMode = modes.dirMode ?? DEFAULT_DIR_MODE

  await flushToStorageAsync({ filename: path.dirname(filename), isDir: true, mode: dirMode })

  const exists = await existsAsync(filename)
  if (exists) await flushToStorageAsync({ filename, mode: modes.fileMode })
  const kept = exists && modes.fileMode === undefined ? await fsPromises.stat(filename) : null

  // Writing into a file left over from an earlier failure would keep its permissions
  await fsPromises.rm(tempFilename, { force: true })
  try {
    await writeFileLinesAsync(tempFilename, lines, kept ? kept.mode & 0o600 : modes.fileMode)
    if (kept) await keepPermissionsAsync(tempFilename, kept)
    await flushToStorageAsync({ filename: tempFilename, mode: modes.fileMode })

    await fsPromises.rename(tempFilename, filename)
  } catch (err) {
    // A later load would take what is left for the datafile if that is gone, and a later rewrite would delete it before
    // writing. Memory still holds all documents, so nothing needs it
    try {
      await fsPromises.rm(tempFilename, { force: true })
    } catch (_) {} // The caller needs to know why the rewrite failed, not this
    throw err
  }

  try {
    await flushToStorageAsync({ filename: path.dirname(filename), isDir: true, mode: dirMode })
  } catch (err) {
    err.datafileReplaced = true // After any other error, the file is still the previous one
    throw err
  }
}

/**
 * Ensure the datafile contains all the data, even if there was a crash during a full file write.
 * @param {string} filename
 * @param {number} [mode=0o644]
 * @return {Promise<void>}
 * @alias module:storage.ensureDatafileIntegrityAsync
 */
const ensureDatafileIntegrityAsync = async (filename, mode = DEFAULT_FILE_MODE) => {
  const tempFilename = filename + '~'

  const filenameExists = await existsAsync(filename)
  // Write was successful
  if (filenameExists) return

  const oldFilenameExists = await existsAsync(tempFilename)
  // New database
  // Appending nothing never empties a file which is there after all
  if (!oldFilenameExists) await writeFileAsync(filename, '', { encoding: 'utf8', mode, flag: 'a' })
  // Write failed, use old version
  else await renameAsync(tempFilename, filename)
}

/**
 * Check if a file's parent directory exists and create it on the fly if it is not the case.
 * @param {string} filename
 * @param {number} mode
 * @return {Promise<void>}
 * @private
 */
const ensureParentDirectoryExistsAsync = async (filename, mode) => {
  const dir = path.dirname(filename)
  const parsedDir = path.parse(path.resolve(dir))
  // this is because on Windows mkdir throws a permission error when called on the root directory of a volume
  if (process.platform !== 'win32' || parsedDir.dir !== parsedDir.root || parsedDir.base !== '') {
    await mkdirAsync(dir, { recursive: true, mode })
  }
}

/**
 * Shim for {@link module:storageBrowser.withLockAsync}, only runs the task.
 * @param {string} filename
 * @param {AsyncFunction} task
 * @return {Promise<*>} Result of the task
 * @alias module:storage.withLockAsync
 * @async
 */
const withLockAsync = async (filename, task) => task()

// Interface
module.exports.existsAsync = existsAsync

module.exports.renameAsync = renameAsync

module.exports.writeFileAsync = writeFileAsync

module.exports.writeFileLinesAsync = writeFileLinesAsync

module.exports.copyFileAsync = copyFileAsync

module.exports.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync

module.exports.appendFileAsync = appendFileAsync

module.exports.readFileAsync = readFileAsync

module.exports.unlinkAsync = unlinkAsync

module.exports.mkdirAsync = mkdirAsync

module.exports.readFileStream = readFileStream

module.exports.flushToStorageAsync = flushToStorageAsync

module.exports.ensureDatafileIntegrityAsync = ensureDatafileIntegrityAsync

module.exports.ensureFileDoesntExistAsync = ensureFileDoesntExistAsync

module.exports.ensureParentDirectoryExistsAsync = ensureParentDirectoryExistsAsync

module.exports.withLockAsync = withLockAsync
