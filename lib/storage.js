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
const { finished } = require('stream/promises')
const { crc32, joinLines, uid } = require('./customUtils.js')
const { createChangedError } = require('./utils.js')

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
 * Node.js' [fsPromises.rename]{@link https://nodejs.org/api/fs.html#fspromisesrenameoldpath-newpath}. But Windows refuses it while one
 * of both files is open, and virus scanners open new files for a moment. So there it is tried again for about a second.
 * @param {string} oldPath
 * @param {string} newPath
 * @param {AsyncFunction} [beforeTryAsync] Called before each try. If it fails, there is none
 * @return {Promise<void>}
 * @alias module:storage.renameAsync
 * @async
 */
const renameAsync = async (oldPath, newPath, beforeTryAsync = async () => {}) => {
  for (let pause = 16; ; pause *= 2) {
    await beforeTryAsync()
    try {
      return await fsPromises.rename(oldPath, newPath)
    } catch (err) {
      const canBeOpen = process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(err.code)
      if (!canBeOpen || pause > 512) throw err
    }
    await new Promise(resolve => setTimeout(resolve, pause))
  }
}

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
 * What tells whether a file is still the same.
 * @typedef fileState
 * @property {number} size In bytes
 * @property {?string} id Stays the same as long as it is the same file on the disk, and no other one gets it. `null` if that isn't known
 * @property {number} [crc] The CRC-32 of its contents
 * @property {Buffer} [end] What a save which has failed has left after that. Another load can also have removed it
 * @property {boolean} [isAnyPart] Whether any part of `end` can be there, since nothing could tell how much it is
 * @private
 */

/**
 * @param {fs.BigIntStats} stats
 * @return {fileState}
 * @private
 */
const toState = ({ size, dev, ino, birthtimeNs }) => {
  let id = `${dev}:${ino}`
  // The number of a deleted file is soon given to a new one, so the time of its creation counts, too. Some file systems don't know it.
  // Windows never does that, but can give a file the time of the one whose name it gets
  if (process.platform !== 'win32') id = birthtimeNs > 0n ? `${id}:${birthtimeNs}` : null
  return { size: Number(size), id }
}

/**
 * Get the size of a file, and which file it is.
 * @param {string} filename
 * @return {Promise<?fileState>} `null` if the file is missing or empty
 * @alias module:storage.getStateAsync
 * @async
 */
const getStateAsync = async filename => {
  let file
  try {
    file = await fsPromises.open(filename, 'r') // On a network drive, what is known without opening it can be out of date
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null
    throw err
  }
  try {
    const state = toState(await file.stat({ bigint: true }))
    return state.size > 0 ? state : null
  } finally {
    await file.close()
  }
}

/**
 * Get the CRC-32 of a file, which is read for that.
 * @param {string} filename
 * @return {Promise<number>}
 * @private
 */
const getChecksumAsync = async filename => {
  const stream = readFileStream(filename, { highWaterMark: 1024 * 1024 })
  await finished(stream.resume())
  return stream.crc
}

/**
 * Tell whether a file is as it was left. Its contents are only read if its size and its number don't tell.
 * @param {string} filename
 * @param {fileState} expected
 * @return {Promise<boolean>}
 * @alias module:storage.isUnchangedAsync
 * @async
 */
const isUnchangedAsync = async (filename, { size, id, crc, end = Buffer.alloc(0), isAnyPart = false }) => {
  const state = await getStateAsync(filename)
  if (!state) return size === 0
  const nbBytes = state.size - size
  const isOwnEnd = nbBytes === 0 || nbBytes === end.length || (isAnyPart && nbBytes > 0 && nbBytes < end.length)
  if (!isOwnEnd) return false
  if (id !== null && state.id === id && end.length === 0) return true
  // For no bytes at all, `zlib.crc32` can forget where it should go on
  return await getChecksumAsync(filename) === (nbBytes > 0 ? crc32(end.subarray(0, nbBytes), crc) : crc)
}

/**
 * @param {string} filename
 * @param {number} size Of the file, at least 1
 * @return {Promise<boolean>}
 * @private
 */
const endsWithLineFeedAsync = async (filename, size) => {
  const file = await fsPromises.open(filename, 'r')
  try {
    const { buffer } = await file.read(Buffer.alloc(1), 0, 1, size - 1)
    return buffer.toString() === '\n'
  } finally {
    await file.close()
  }
}

/**
 * Tell whether a file only has the first bytes of some data after a position, or nothing.
 * @param {string} filename
 * @param {number} start
 * @param {Buffer} bytes
 * @return {Promise<boolean>}
 * @private
 */
const hasOnlyPartOfAsync = async (filename, start, bytes) => {
  const { size } = await fsPromises.stat(filename)
  if (size < start) return false
  const stream = readFileStream(filename, { start })
  await finished(stream.resume())
  return stream.bytesRead <= bytes.length && stream.crc === crc32(bytes.subarray(0, stream.bytesRead))
}

/**
 * What an append has found and left.
 * @typedef appendResult
 * @property {number} size As in {@link fileState}, like the next two
 * @property {?string} id
 * @property {number} crc Only right if the file wasn't changed
 * @property {boolean} isChanged Whether the file wasn't as expected before
 * @property {boolean} isGone Whether it was missing or empty, although it should have contents, or had the ones of something else before
 * @private
 */

/**
 * Append data to a file, or leave the file as it was if that fails: a failed append can have written a part, which the
 * next one would continue, and both lines would be lost. If it can't be cut off again, or if something else has written to the file
 * since, the error has `isEndUnknown`, `isChanged` as below, and `left`, which has the `end` and `isAnyPart` of what is there now.
 *
 * If the file isn't as expected, the data start a new line. If it is gone, nothing is written: the caller has to write all of it again.
 * @param {string} filename
 * @param {string|Buffer} data
 * @param {object|string} [options] See [fsPromises.appendFile]{@link https://nodejs.org/api/fs.html#fspromisesappendfilepath-data-options}.
 * The mode defaults to 0o644.
 * @param {fileState} [options.expected] How the file was left. Without it, it isn't compared. It can have `isChanged`, if something else
 * had changed it before
 * @return {Promise<appendResult>}
 * @alias module:storage.appendFileAsync
 * @async
 */
const appendFileAsync = async (filename, data, options) => {
  const { expected, ...fileOptions } = typeof options === 'string' ? { encoding: options } : { ...options }
  fileOptions.mode = fileOptions.mode ?? DEFAULT_FILE_MODE // Node.js would create the file with 0o666

  let size = 0
  let id = null
  try {
    ({ size, id } = toState(await fsPromises.stat(filename, { bigint: true })))
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }

  let isChanged = false
  if (expected) {
    if (size === 0 && (expected.size > 0 || expected.isChanged)) return { size, id, crc: 0, isChanged: true, isGone: true }
    isChanged = size !== expected.size
    if (!isChanged && size > 0 && id !== expected.id) {
      // Something has copied the file, or this file system doesn't keep the number. Reading the file before each save would take too
      // long, so from now on, only its size counts here
      id = null
      isChanged = expected.id !== null && await getChecksumAsync(filename) !== expected.crc
    }
  }
  let bytes = typeof data === 'string' ? Buffer.from(data, fileOptions.encoding) : data
  const startsLine = isChanged && size > 0 && bytes[0] !== 0x0A && !await endsWithLineFeedAsync(filename, size)
  if (startsLine) bytes = joinLines(['', bytes]) // As text, it could be longer than a string can be

  try {
    await fsPromises.appendFile(filename, bytes, fileOptions)
  } catch (err) {
    if (err.syscall === 'open') throw err // Nothing was written, for example since too many files are open
    try {
      // Something else can have saved or compacted meanwhile. Then the file isn't as expected anymore, whatever `left` says
      if (!await hasOnlyPartOfAsync(filename, size, bytes)) throw err
      await fsPromises.truncate(filename, size)
    } catch (_) { // The caller still needs to know why the append failed, not this
      Object.assign(err, { isEndUnknown: true, isChanged, left: { end: bytes, isAnyPart: true } })
      // Later, the same save of something else would look like the rest of this one. So this looks now how much of it is there
      try {
        const nbBytes = ((await getStateAsync(filename))?.size ?? 0) - size
        err.left = { end: bytes.subarray(0, Math.max(0, nbBytes)), isAnyPart: false }
      } catch (_) {}
    }
    throw err
  }
  return { size: size + bytes.length, id, crc: crc32(bytes, expected?.crc), isChanged, isGone: false }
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
 * Node.js' [fs.createReadStream]{@link https://nodejs.org/api/fs.html#fscreatereadstreampath-options}. The stream also has `crc`, the
 * CRC-32 of the bytes which it has read.
 * @param {string} path
 * @param {Object} [options]
 * @return {fs.ReadStream}
 * @alias module:storage.readFileStream
 */
const readFileStream = (path, options) => {
  // Here, since the stream only passes on text, and bytes which aren't valid UTF-8 are lost there
  const read = (fd, buffer, offset, length, position, callback) => {
    fs.read(fd, buffer, offset, length, position, (err, bytesRead) => {
      if (bytesRead > 0) stream.crc = crc32(buffer.subarray(offset, offset + bytesRead), stream.crc)
      callback(err, bytesRead, buffer)
    })
  }
  const stream = fs.createReadStream(path, { ...options, fs: { open: fs.open, read, close: fs.close } })
  stream.crc = 0
  return stream
}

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
 * @param {string} filename Fails if it exists, since another program can be writing it
 * @param {Iterable<string|Buffer>|AsyncIterable<string|Buffer>} lines A line feed is added to each item. An item
 * can be several lines, which is a lot faster than one by one
 * @param {number} [mode=0o644]
 * @return {Promise<fileState>}
 * @alias module:storage.writeFileLinesAsync
 * @async
 */
const writeFileLinesAsync = async (filename, lines, mode = DEFAULT_FILE_MODE) => {
  let size = 0
  let crc = 0
  let id
  const file = await fsPromises.open(filename, 'wx', mode)
  try {
    for await (const line of lines) {
      for (const bytes of typeof line === 'string' ? [Buffer.from(line + '\n')] : [line, Buffer.from('\n')]) {
        // Usually all of it at once. `fsPromises.writeFile` would write 512 KB at a time, which takes longer
        const writing = file.write(bytes)
        size += bytes.length
        crc = crc32(bytes, crc) // While the system writes, since for large documents, this takes a while, too
        let { bytesWritten } = await writing
        while (bytesWritten < bytes.length) bytesWritten += (await file.write(bytes.subarray(bytesWritten))).bytesWritten
      }
    }
    id = toState(await file.stat({ bigint: true })).id // By its name, it could be the file of another program by now
  } catch (err) {
    try {
      await file.close()
    } catch (_) {} // The caller needs to know why writing failed, not this
    throw err
  }
  await file.close()
  return { size, id, crc }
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
 * Stop reading a file, and wait until it is closed.
 * @param {fs.ReadStream} stream
 * @return {Promise<void>}
 * @private
 */
const closeStreamAsync = async stream => {
  stream.on('error', () => {}) // Whoever reads the file hears of that
  stream.destroy()
  if (!stream.closed) await new Promise(resolve => stream.once('close', resolve))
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
      const contents = fs.createReadStream(from)
      try {
        await copy.writeFile(contents)
      } finally {
        await closeStreamAsync(contents) // If writing fails, it is still open, and Windows couldn't replace the original
      }
      await keepPermissionsAsync(name, original)
      await copy.sync()
    } catch (err) {
      try {
        await copy.close()
      } catch (_) {} // As in writeFileLinesAsync
      throw err
    }
    await copy.close()
    await renameAsync(name, to)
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
 * @param {Iterable<string|Buffer>|AsyncIterable<string|Buffer>} lines See {@link module:storage.writeFileLinesAsync}. If
 * it throws, the datafile stays as it was
 * @param {object} [modes={}]
 * @param {number} [modes.dirMode=0o755]
 * @param {number} [modes.fileMode] Without it, an existing file keeps its permissions, and its owner and group if possible.
 * A new file gets 0o644.
 * @param {function(): Promise<boolean>} [isOursAsync] Tells whether nothing else has changed the datafile, so that it may be replaced.
 * Asked before anything is written, and right before it is replaced. Otherwise, or if another program rewrites it at the same time, this
 * fails with the `errorType` `datafileChanged`
 * @return {Promise<fileState>}
 * @alias module:storage.crashSafeWriteFileLinesAsync
 */
const crashSafeWriteFileLinesAsync = async (filename, lines, modes = {}, isOursAsync = async () => true) => {
  const tempFilename = filename + '~'
  const dirMode = modes.dirMode ?? DEFAULT_DIR_MODE

  if (!await isOursAsync()) throw createChangedError(filename)
  await flushToStorageAsync({ filename: path.dirname(filename), isDir: true, mode: dirMode })

  const exists = await existsAsync(filename)
  if (exists) await flushToStorageAsync({ filename, mode: modes.fileMode })
  const kept = exists && modes.fileMode === undefined ? await fsPromises.stat(filename) : null

  // Writing into a file left over from an earlier failure would keep its permissions
  await fsPromises.rm(tempFilename, { force: true })
  let state = null
  let ownFilename = null
  try {
    state = await writeFileLinesAsync(tempFilename, lines, kept ? kept.mode & 0o600 : modes.fileMode)
    if (kept) await keepPermissionsAsync(tempFilename, kept)
    await flushToStorageAsync({ filename: tempFilename, mode: modes.fileMode })

    // Another program which rewrites the datafile uses the same temporary name, and its file can be incomplete. Under a name which
    // nobody else uses, no other file can take the place of this one after the look at it. With a `~` at the end, it is no datafile.
    // All of a long name wouldn't fit, since most systems allow 255 bytes. 80 characters have at most 240
    const newFilename = path.join(path.dirname(filename), `${path.basename(filename).slice(0, 80)}~${uid(8)}~`)
    await renameAsync(tempFilename, newFilename)
    ownFilename = newFilename
    await renameAsync(ownFilename, filename, async () => {
      if (!await isUnchangedAsync(ownFilename, state)) {
        await renameAsync(ownFilename, tempFilename) // That program still needs it
        throw createChangedError(filename)
      }
      if (!await isOursAsync()) throw createChangedError(filename)
    })
  } catch (err) {
    // Only another program creates or deletes the temporary file meanwhile
    let isTaken = state === null ? err?.code === 'EEXIST' && err.syscall === 'open' : err.code === 'ENOENT'
    // A later load would take what is left for the datafile if that is gone, and a later rewrite would delete it before
    // writing. Memory still holds all documents, so nothing needs it. But if it is the one of another program, that one does
    try {
      if (ownFilename) await fsPromises.rm(ownFilename, { force: true })
      else {
        if (!isTaken) isTaken = state !== null && !await isUnchangedAsync(tempFilename, state)
        if (!isTaken) await fsPromises.rm(tempFilename, { force: true })
      }
    } catch (_) {} // The caller needs to know why the rewrite failed, not this
    throw isTaken ? createChangedError(filename) : err
  }

  try {
    await flushToStorageAsync({ filename: path.dirname(filename), isDir: true, mode: dirMode })
  } catch (err) {
    err.datafileReplaced = state // After any other error, the file is still the previous one
    throw err
  }
  return state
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

module.exports.getStateAsync = getStateAsync

module.exports.isUnchangedAsync = isUnchangedAsync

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
