/*!
 * Includes tree-of-bee:
 *
 * MIT License
 *
 * Copyright (c) 2027 Dylan Steele
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * compare.js comes from NeDB, which has the same license and its own copyright
 * notice. You find that notice in the file itself.
 *
 * Includes events:
 *
 * MIT
 *
 * Copyright Joyent, Inc. and other Node contributors.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a
 * copy of this software and associated documentation files (the
 * "Software"), to deal in the Software without restriction, including
 * without limitation the rights to use, copy, modify, merge, publish,
 * distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the
 * following conditions:
 *
 * The above copyright notice and this permission notice shall be included
 * in all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
 * OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
 * MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
 * NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 * OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
 * USE OR OTHER DEALINGS IN THE SOFTWARE.
 */
(function webpackUniversalModuleDefinition(root, factory) {
	if(typeof exports === 'object' && typeof module === 'object')
		module.exports = factory();
	else if(typeof define === 'function' && define.amd)
		define([], factory);
	else if(typeof exports === 'object')
		exports["Nedb"] = factory();
	else
		root["Nedb"] = factory();
})(globalThis, () => {
return /******/ (() => { // webpackBootstrap
/******/ 	var __webpack_modules__ = ({

/***/ 491
(module) {

/**
 * Utility functions that need to be reimplemented for each environment.
 * This is the version for the browser & React-Native
 * @module customUtilsBrowser
 * @private
 */

/**
 * Taken from the crypto-browserify module
 * https://github.com/dominictarr/crypto-browserify
 * NOTE: Math.random() does not guarantee "cryptographic quality" but we actually don't need it
 * @param {number} size in bytes
 * @return {Array<number>}
 */
const randomBytes = size => {
  const bytes = new Array(size)

  for (let i = 0, r; i < size; i++) {
    if ((i & 0x03) === 0) r = Math.random() * 0x100000000
    bytes[i] = r >>> ((i & 0x03) << 3) & 0xff
  }

  return bytes
}

/**
 * Taken from the base64-js module
 * https://github.com/beatgammit/base64-js/
 * @param {Array} uint8
 * @return {string}
 */
const byteArrayToBase64 = uint8 => {
  const lookup = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const extraBytes = uint8.length % 3 // if we have 1 byte left, pad 2 bytes
  let output = ''
  let temp

  const tripletToBase64 = num => lookup[num >> 18 & 0x3F] + lookup[num >> 12 & 0x3F] + lookup[num >> 6 & 0x3F] + lookup[num & 0x3F]

  // go through the array every three bytes, we'll deal with trailing stuff later
  for (let i = 0, length = uint8.length - extraBytes; i < length; i += 3) {
    temp = (uint8[i] << 16) + (uint8[i + 1] << 8) + (uint8[i + 2])
    output += tripletToBase64(temp)
  }

  // pad the end with zeros, but make sure to not forget the extra bytes
  if (extraBytes === 1) {
    temp = uint8[uint8.length - 1]
    output += lookup[temp >> 2]
    output += lookup[(temp << 4) & 0x3F]
    output += '=='
  } else if (extraBytes === 2) {
    temp = (uint8[uint8.length - 2] << 8) + (uint8[uint8.length - 1])
    output += lookup[temp >> 10]
    output += lookup[(temp >> 4) & 0x3F]
    output += lookup[(temp << 2) & 0x3F]
    output += '='
  }

  return output
}

/**
 * Return a random alphanumerical string of length len
 * There is a very small probability (less than 1/1,000,000) for the length to be less than len
 * (il the base64 conversion yields too many pluses and slashes) but
 * that's not an issue here
 * The probability of a collision is extremely small (need 3*10^12 documents to have one chance in a million of a collision)
 * See http://en.wikipedia.org/wiki/Birthday_problem
 * @param {number} len
 * @return {string}
 * @alias module:customUtilsNode.uid
 */
const uid = len => byteArrayToBase64(randomBytes(Math.ceil(Math.max(8, len * 2)))).replace(/[+/]/g, '').slice(0, len)

// For each byte, what it changes in the checksum
const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte
  for (let i = 0; i < 8; i++) crc = crc & 1 ? 0xEDB88320 ^ (crc >>> 1) : crc >>> 1
  return crc
})

/**
 * Get the CRC-32 of a text, the same as `zlib.crc32` of Node.js. React Native doesn't always have a `TextEncoder`, so this makes the
 * bytes of UTF-8 itself.
 * @param {string} text Its bytes in UTF-8 count. Half a surrogate pair counts as U+FFFD, which is what gets written for it
 * @param {number} [start = 0] The result for the text before this one, to go on from there
 * @return {number}
 * @alias module:customUtilsBrowser.crc32
 */
const crc32 = (text, start = 0) => {
  let crc = ~start
  const addByte = byte => { crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8) }

  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i)
    if (code >= 0xD800 && code < 0xE000) {
      code = text.codePointAt(i)
      if (code > 0xFFFF) i++ // It takes two places in the string
      else code = 0xFFFD
    }

    if (code < 0x80) addByte(code)
    else {
      if (code < 0x800) addByte(0xC0 | (code >> 6))
      else {
        if (code < 0x10000) addByte(0xE0 | (code >> 12))
        else {
          addByte(0xF0 | (code >> 18))
          addByte(0x80 | ((code >> 12) & 0x3F))
        }
        addByte(0x80 | ((code >> 6) & 0x3F))
      }
      addByte(0x80 | (code & 0x3F))
    }
  }
  return ~crc >>> 0
}

/**
 * Shim for {@link module:customUtilsNode.encodeLine}, lines stay text.
 * @param {string} line
 * @return {string}
 * @alias module:customUtilsBrowser.encodeLine
 */
const encodeLine = line => line

/**
 * Put a line feed between lines.
 * @param {string[]} lines
 * @return {string}
 * @alias module:customUtilsBrowser.joinLines
 */
const joinLines = lines => lines.join('\n')

module.exports.uid = uid
module.exports.crc32 = crc32
module.exports.encodeLine = encodeLine
module.exports.joinLines = joinLines


/***/ },

/***/ 580
(module, __unused_webpack_exports, __webpack_require__) {

/**
 * Way data is stored for this database
 *
 * This version is the browser version and uses [localforage]{@link https://github.com/localForage/localForage} which chooses the best option depending on user browser (IndexedDB then WebSQL then localStorage).
 * @module storageBrowser
 * @see module:storage
 * @see module:storageReactNative
 * @private
 */

const localforage = __webpack_require__(790)
const { crc32 } = __webpack_require__(491)
const { createChangedError } = __webpack_require__(976)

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


/***/ },

/***/ 500
(module, __unused_webpack_exports, __webpack_require__) {

var __webpack_unused_export__;
/**
 * Lines with the checksums of the lines after them. They show whether a save was written completely, and whether a line was
 * changed later. This only works with text and values: reading, writing and serialization hooks are the task of the caller.
 * @module checks
 * @private
 */
const { crc32 } = __webpack_require__(491)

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
__webpack_unused_export__ = getChecksum
module.exports.getCheckLine = getCheckLine
module.exports.parseCheckLine = parseCheckLine
module.exports.MAX_DAMAGED_LINES = MAX_DAMAGED_LINES
module.exports.CheckReader = CheckReader


/***/ },

/***/ 411
(module, __unused_webpack_exports, __webpack_require__) {

const model = __webpack_require__(488)

/**
 * Has a callback
 * @callback Cursor~mapFn
 * @param {document[]} res
 * @return {*|Promise<*>}
 */

/**
 * Manage access to data, be it to find, update or remove it.
 *
 * It extends `Promise` so that its methods (which return `this`) are chainable & awaitable.
 * @extends Promise
 */
class Cursor {
  /**
   * Create a new cursor for this collection.
   * @param {Datastore} db - The datastore this cursor is bound to
   * @param {query} query - The query this cursor will operate on
   * @param {Cursor~mapFn} [mapFn] - Handler to be executed after cursor has found the results and before the callback passed to find/findOne/update/remove
   */
  constructor (db, query, mapFn) {
    /**
     * @protected
     * @type {Datastore}
     */
    this.db = db
    /**
     * @protected
     * @type {query}
     */
    this.query = query || {}
    /**
     * The handler to be executed after cursor has found the results.
     * @type {Cursor~mapFn}
     * @protected
     */
    if (mapFn) this.mapFn = mapFn
    /**
     * @see Cursor#limit
     * @type {undefined|number}
     * @private
     */
    this._limit = undefined
    /**
     * @see Cursor#skip
     * @type {undefined|number}
     * @private
     */
    this._skip = undefined
    /**
     * @see Cursor#sort
     * @type {undefined|Object.<string, number>}
     * @private
     */
    this._sort = undefined
    /**
     * @see Cursor#projection
     * @type {undefined|Object.<string, number>}
     * @private
     */
    this._projection = undefined
  }

  /**
   * Set a limit to the number of results for the given Cursor.
   * @param {Number} limit
   * @return {Cursor} the same instance of Cursor, (useful for chaining).
   */
  limit (limit) {
    this._limit = limit
    return this
  }

  /**
   * Skip a number of results for the given Cursor.
   * @param {Number} skip
   * @return {Cursor} the same instance of Cursor, (useful for chaining).
   */
  skip (skip) {
    this._skip = skip
    return this
  }

  /**
   * Sort results of the query for the given Cursor.
   * @param {Object.<string, number>} sortQuery - sortQuery is { field: order }, field can use the dot-notation, order is 1 for ascending and -1 for descending
   * @return {Cursor} the same instance of Cursor, (useful for chaining).
   */
  sort (sortQuery) {
    this._sort = sortQuery
    return this
  }

  /**
   * Add the use of a projection to the given Cursor.
   * @param {Object.<string, number>} projection - MongoDB-style projection. {} means take all fields. Then it's { key1: 1, key2: 1 } to take only key1 and key2
   * { key1: 0, key2: 0 } to omit only key1 and key2. Except _id, you can't mix takes and omits.
   * @return {Cursor} the same instance of Cursor, (useful for chaining).
   */
  projection (projection) {
    this._projection = projection
    return this
  }

  /**
   * Apply the projection.
   *
   * This is an internal function. You should use {@link Cursor#execAsync} or {@link Cursor#exec}.
   * @param {document[]} candidates
   * @return {document[]}
   * @private
   */
  _project (candidates) {
    const res = []
    let action

    if (this._projection === undefined || Object.keys(this._projection).length === 0) {
      return candidates
    }

    const keepId = this._projection._id !== 0
    const { _id, ...rest } = this._projection
    this._projection = rest

    // Check for consistency
    const keys = Object.keys(this._projection)
    keys.forEach(k => {
      if (action !== undefined && this._projection[k] !== action) throw new Error('Can\'t both keep and omit fields except for _id')
      action = this._projection[k]
    })

    // What a field contains is kept with it. To set it once more isn't always possible. And no field is called `__proto__`
    const kept = keys.filter(k => !k.split('.').includes('__proto__') && !keys.some(other => k.startsWith(`${other}.`)))

    // Do the actual projection
    candidates.forEach(candidate => {
      let toPush
      if (action === 1) { // pick-type projection
        toPush = { $set: {} }
        kept.forEach(k => {
          toPush.$set[k] = model.getDotValue(candidate, k)
          if (toPush.$set[k] === undefined) delete toPush.$set[k]
        })
        toPush = model.modify({}, toPush)
      } else { // omit-type projection
        toPush = { $unset: {} }
        keys.forEach(k => { toPush.$unset[k] = true })
        toPush = model.modify(candidate, toPush)
      }
      if (keepId) toPush._id = candidate._id
      else delete toPush._id
      res.push(toPush)
    })

    return res
  }

  /**
   * Get all matching elements
   * Will return pointers to matched elements (shallow copies), returning full copies is the role of find or findOne
   * This is an internal function, use execAsync which uses the executor
   * @return {document[]|Promise<*>}
   * @private
   */
  async _execAsync () {
    let res = []
    let added = 0
    let skipped = 0

    const candidates = await this.db._getCandidatesAsync(this.query)

    for (const candidate of candidates) {
      if (model.match(candidate, this.query)) {
        // If a sort is defined, wait for the results to be sorted before applying limit and skip
        if (!this._sort) {
          if (this._skip && this._skip > skipped) skipped += 1
          else {
            res.push(candidate)
            added += 1
            if (this._limit && this._limit <= added) break
          }
        } else res.push(candidate)
      }
    }

    // Apply all sorts
    if (this._sort) {
      // Sorting
      const criteria = Object.entries(this._sort).map(([key, direction]) => ({ key, direction }))
      res.sort((a, b) => {
        for (const criterion of criteria) {
          const compare = criterion.direction * model.compareThings(model.getDotValue(a, criterion.key), model.getDotValue(b, criterion.key), this.db.compareStrings)
          if (compare !== 0) return compare
        }
        return 0
      })

      // Applying limit and skip
      const limit = this._limit || res.length
      const skip = this._skip || 0

      res = res.slice(skip, skip + limit)
    }

    // Apply projection
    res = this._project(res)
    if (this.mapFn) return this.mapFn(res)
    return res
  }

  /**
   * @callback Cursor~execCallback
   * @param {Error} err
   * @param {document[]|*} res If a mapFn was given to the Cursor, then the type of this parameter is the one returned by the mapFn.
   */

  /**
   * Callback version of {@link Cursor#exec}.
   * @param {Cursor~execCallback} [_callback]
   * @see Cursor#execAsync
   */
  exec (_callback) {
    this.db._settle(this.execAsync(), _callback, 'exec')
  }

  /**
   * Get all matching elements.
   * Will return pointers to matched elements (shallow copies), returning full copies is the role of {@link Datastore#findAsync} or {@link Datastore#findOneAsync}.
   * @return {Promise<document[]|*>}
   * @async
   */
  execAsync () {
    return this.db.executor.pushAsync(() => this._execAsync())
  }

  then (onFulfilled, onRejected) {
    return this.execAsync().then(onFulfilled, onRejected)
  }

  catch (onRejected) {
    return this.execAsync().catch(onRejected)
  }

  finally (onFinally) {
    return this.execAsync().finally(onFinally)
  }
}

// Interface
module.exports = Cursor


/***/ },

/***/ 572
(module, __unused_webpack_exports, __webpack_require__) {

const { EventEmitter } = __webpack_require__(7)
const Cursor = __webpack_require__(411)
const customUtils = __webpack_require__(491)
const Executor = __webpack_require__(732)
const Index = __webpack_require__(637)
const model = __webpack_require__(488)
const warn = __webpack_require__(48)
const Persistence = __webpack_require__(350)
const { isDate, pick, filterIndexNames, getIndexName, uniq, callBack, defer, toError, deprecate } = __webpack_require__(976)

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


/***/ },

/***/ 732
(module, __unused_webpack_exports, __webpack_require__) {

const { giveWayAsync } = __webpack_require__(976)

// After how many milliseconds other events get a turn
const MAX_RUN_TIME = 10

/**
 * Executes operations one at a time, in the order they were pushed. Operations that need the database to be loaded wait until
 * it is, and let the others pass. Between them, other events get a turn from time to time, since operations which don't access
 * the disk would block them until the last one has ended.
 * @private
 */
class Executor {
  /**
   * Instantiates a new Executor.
   */
  constructor () {
    /**
     * If this.ready is `false`, then every task pushed will wait until this.processBuffer is called.
     * @type {boolean}
     * @private
     */
    this.ready = false
    /**
     * Start of the linked list of tasks. It isn't a task itself. Taking the first element out of an array is slow if the array
     * is long.
     * @type {{next: ?object}}
     * @private
     */
    this._head = { next: null }
    /**
     * Last task of the list, or its start if there is none.
     * @type {{next: ?object}}
     * @private
     */
    this._last = this._head
    /**
     * Whether tasks are being run.
     * @type {boolean}
     * @private
     */
    this._running = false
    /**
     * When other events had their last turn. It is kept when no task is left, since each call can come from the end of the one
     * before.
     * @type {number}
     * @private
     */
    this._lastTurn = Date.now()
  }

  /**
   * If executor is ready, queue task (and process it if executor was idle)
   * If not, buffer task for later processing
   * @param {AsyncFunction} task Function to execute
   * @param {boolean} [forceQueuing = false] Optional (defaults to false) force executor to queue task even if it is not ready
   * @return {Promise<*>}
   * @async
   */
  pushAsync (task, forceQueuing = false) {
    return new Promise((resolve, reject) => {
      this._last.next = { task, canRun: this.ready || forceQueuing, resolve, reject, next: null }
      this._last = this._last.next
      this._start()
    })
  }

  /**
   * Let all waiting tasks run, each at the place where it was pushed
   * Automatically sets executor as ready
   */
  processBuffer () {
    this.ready = true
    for (let item = this._head.next; item; item = item.next) item.canRun = true
    this._start()
  }

  /**
   * Removes all tasks which can't run yet
   */
  resetBuffer () {
    this._last = this._head
    for (let item = this._head.next; item; item = item.next) {
      if (!item.canRun) continue
      this._last.next = item
      this._last = item
    }
    this._last.next = null
  }

  /**
   * Start running tasks, unless that is already going on
   * @private
   */
  _start () {
    if (this._running) return
    this._running = true
    this._runAsync()
  }

  /**
   * Run tasks until none is left that can run
   * @return {Promise<void>}
   * @private
   */
  async _runAsync () {
    await null // A task never starts before the call that pushed it has returned

    for (let item = this._takeNext(); item; item = this._takeNext()) {
      let settle
      try {
        const result = await item.task()
        settle = () => item.resolve(result)
      } catch (err) {
        settle = () => item.reject(err)
      }

      // Before settling the task, and not after it, so that the next one starts before the caller continues. The caller finds the
      // change of the next one in memory then, such as an insert from before loading. This must not depend on a slow disk
      if (Math.abs(Date.now() - this._lastTurn) >= MAX_RUN_TIME) { // The clock of the system can also be set back
        await giveWayAsync()
        this._lastTurn = Date.now()
      }
      settle()
    }
    this._running = false
  }

  /**
   * Take the first task that can run out of the list
   * @return {?{task: AsyncFunction, resolve: function(*), reject: function(Error)}}
   * @private
   */
  _takeNext () {
    let previous = this._head
    while (previous.next && !previous.next.canRun) previous = previous.next

    const item = previous.next
    if (item) {
      previous.next = item.next
      if (item === this._last) this._last = previous
    }
    return item
  }
}

// Interface
module.exports = Executor


/***/ },

/***/ 637
(module, __unused_webpack_exports, __webpack_require__) {

const SortedTree = __webpack_require__(557)
const model = __webpack_require__(488)
const { uniq, isDate } = __webpack_require__(976)

/**
 * Type-aware projection
 * @param {*} elt
 * @return {string|*}
 * @private
 */
const projectForUnique = elt => {
  // Also NaN and invalid dates, which share the entry of null
  if (model.compareThings(elt, null) === 0) return '$null'
  if (typeof elt === 'string') return '$string' + elt
  if (typeof elt === 'boolean') return '$boolean' + elt
  if (typeof elt === 'number') return '$number' + elt
  if (isDate(elt)) return '$date' + elt.getTime()

  return elt // Arrays and objects, will check for pointer equality
}

/**
 * Indexes on field names, with atomic operations and which can optionally enforce a unique constraint or allow indexed
 * fields to be undefined
 * @private
 */
class Index {
  /**
   * Create a new index
   * All methods on an index guarantee that either the whole operation was successful and the index changed
   * or the operation was unsuccessful and an error is thrown while the index is unchanged
   * @param {object} options
   * @param {string} options.fieldName On which field should the index apply, can use dot notation to index on sub fields, can use comma-separated notation to use compound indexes
   * @param {boolean} [options.unique = false] Enforces a unique constraint
   * @param {boolean} [options.sparse = false] Allows a sparse index (we can have documents for which fieldName is `undefined`)
   */
  constructor (options) {
    /**
     * On which field the index applies to, can use dot notation to index on sub fields, can use comma-separated notation to use compound indexes.
     * @type {string}
     */
    this.fieldName = options.fieldName

    if (typeof this.fieldName !== 'string') throw new Error('fieldName must be a string')

    /**
     * Internal property which is an Array representing the fieldName split with `,`, useful only for compound indexes.
     * @type {string[]}
     * @private
     */
    this._fields = this.fieldName.split(',')

    /**
     * Defines if the index enforces a unique constraint for this index.
     * @type {boolean}
     */
    this.unique = options.unique || false
    /**
     * Defines if we can have documents for which fieldName is `undefined`
     * @type {boolean}
     */
    this.sparse = options.sparse || false

    /**
     * Options object given to the underlying tree.
     * @type {{unique: boolean, compareKeys: function(*, *, compareStrings): number}}
     */
    this.treeOptions = { unique: this.unique, compareKeys: model.compareThings }

    /**
     * Underlying sorted tree for this index.
     * @type {SortedTree}
     */
    this.tree = new SortedTree(this.treeOptions)
  }

  /**
   * Reset an index
   * @param {?document|?document[]} [newData] Data to initialize the index with. If an error is thrown during
   * insertion, the index is not modified.
   */
  reset (newData) {
    this.tree = new SortedTree(this.treeOptions)

    if (newData) this.insert(newData)
  }

  /**
   * Tell whether a sparse index leaves out the documents with this key, which is when all its fields are missing
   * @param {*} key Value of the field, or for a compound index an object with the value of each field
   * @return {boolean}
   * @private
   */
  _isLeftOut (key) {
    if (!this.sparse) return false
    // Only the object built for a compound index is looked into: dates and empty objects have no values either
    if (this._fields.length > 1) return Object.values(key).every(el => el === undefined)
    return key === undefined
  }

  /**
   * Tell whether version 4.1.2 of @seald-io/nedb can have saved these documents together with this index, which refuses them. A
   * sparse index there left out every key whose own values are all `undefined`, also if it has none: dates, `{}` and `[undefined]`
   * @param {document[]} docs
   * @return {boolean}
   */
  wasValidInSeald (docs) {
    if (!this.sparse) return false

    const wasIndexed = doc => {
      const key = model.getDotValues(doc, this._fields)
      if (typeof key !== 'object' || key === null) return key !== undefined
      return Object.values(key).some(el => el !== undefined)
    }
    try {
      new Index(this).insert(docs.filter(wasIndexed))
      return true
    } catch (err) {
      return false
    }
  }

  /**
   * Insert a new document in the index
   * If an array is passed, we insert all its elements (if one insertion fails the index is not modified)
   * O(log(n))
   * @param {document|document[]} doc The document, or array of documents, to insert.
   */
  insert (doc) {
    let keys
    let failingIndex
    let error

    if (Array.isArray(doc)) {
      this.insertMultipleDocs(doc)
      return
    }

    const key = model.getDotValues(doc, this._fields)

    if (this._isLeftOut(key)) return

    if (!Array.isArray(key)) this.tree.insert(key, doc)
    else {
      // If an insert fails due to a unique constraint, roll back all inserts before it
      keys = uniq(key, projectForUnique)

      for (let i = 0; i < keys.length; i += 1) {
        try {
          this.tree.insert(keys[i], doc)
        } catch (e) {
          error = e
          failingIndex = i
          break
        }
      }

      if (error) {
        for (let i = 0; i < failingIndex; i += 1) {
          this.tree.delete(keys[i], doc)
        }

        throw error
      }
    }
  }

  /**
   * Insert an array of documents in the index
   * If a constraint is violated, the changes should be rolled back and an error thrown
   * @param {document[]} docs Array of documents to insert.
   * @private
   */
  insertMultipleDocs (docs) {
    let error
    let failingIndex

    for (let i = 0; i < docs.length; i += 1) {
      try {
        this.insert(docs[i])
      } catch (e) {
        error = e
        failingIndex = i
        break
      }
    }

    if (error) {
      for (let i = 0; i < failingIndex; i += 1) {
        this.remove(docs[i])
      }

      throw error
    }
  }

  /**
   * Removes a document from the index.
   * If an array is passed, we remove all its elements
   * The remove operation is safe with regards to the 'unique' constraint
   * O(log(n))
   * @param {document[]|document} doc The document, or Array of documents, to remove.
   */
  remove (doc) {
    if (Array.isArray(doc)) {
      doc.forEach(d => { this.remove(d) })
      return
    }

    const key = model.getDotValues(doc, this._fields)
    if (this._isLeftOut(key)) return

    if (!Array.isArray(key)) {
      this.tree.delete(key, doc)
    } else {
      uniq(key, projectForUnique).forEach(_key => {
        this.tree.delete(_key, doc)
      })
    }
  }

  /**
   * Put documents back which were in the index before, without ever refusing one: a rollback which throws would leave
   * them out of the index, and the next compaction would delete them from the datafile.
   * `insert` can refuse a document which fitted before if the comparison of keys isn't consistent. It then shares the
   * entry it conflicts with.
   * @param {document[]} docs
   */
  restore (docs) {
    for (const doc of docs) {
      const key = model.getDotValues(doc, this._fields)
      if (this._isLeftOut(key)) continue

      for (const _key of Array.isArray(key) ? uniq(key, projectForUnique) : [key]) {
        try {
          this.tree.insert(_key, doc)
        } catch (e) {
          this.tree.search(_key).push(doc)
        }
      }
    }
  }

  /**
   * Update a document in the index
   * If a constraint is violated, changes are rolled back and an error thrown
   * Naive implementation, still in O(log(n))
   * @param {document|Array.<{oldDoc: document, newDoc: document}>} oldDoc Document to update, or an `Array` of
   * `{oldDoc, newDoc}` pairs.
   * @param {document} [newDoc] Document to replace the oldDoc with. If the first argument is an `Array` of
   * `{oldDoc, newDoc}` pairs, this second argument is ignored.
   */
  update (oldDoc, newDoc) {
    if (Array.isArray(oldDoc)) {
      this.updateMultipleDocs(oldDoc)
      return
    }

    this.remove(oldDoc)

    try {
      this.insert(newDoc)
    } catch (e) {
      this.restore([oldDoc])
      throw e
    }
  }

  /**
   * Update multiple documents in the index
   * If a constraint is violated, the changes need to be rolled back
   * and an error thrown
   * @param {Array.<{oldDoc: document, newDoc: document}>} pairs
   *
   * @private
   */
  updateMultipleDocs (pairs) {
    let failingIndex
    let error

    for (let i = 0; i < pairs.length; i += 1) {
      this.remove(pairs[i].oldDoc)
    }

    for (let i = 0; i < pairs.length; i += 1) {
      try {
        this.insert(pairs[i].newDoc)
      } catch (e) {
        error = e
        failingIndex = i
        break
      }
    }

    // If an error was raised, roll back changes in the inverse order
    if (error) {
      for (let i = 0; i < failingIndex; i += 1) {
        this.remove(pairs[i].newDoc)
      }

      this.restore(pairs.map(pair => pair.oldDoc))

      throw error
    }
  }

  /**
   * Revert an update
   * @param {document|Array.<{oldDoc: document, newDoc: document}>} oldDoc Document to revert to, or an `Array` of `{oldDoc, newDoc}` pairs.
   * @param {document} [newDoc] Document to revert from. If the first argument is an Array of {oldDoc, newDoc}, this second argument is ignored.
   */
  revertUpdate (oldDoc, newDoc) {
    const revert = []

    if (!Array.isArray(oldDoc)) this.update(newDoc, oldDoc)
    else {
      oldDoc.forEach(pair => {
        revert.push({ oldDoc: pair.newDoc, newDoc: pair.oldDoc })
      })
      this.update(revert)
    }
  }

  /**
   * Get all documents in index whose key match value (if it is a Thing) or one of the elements of value (if it is an array of Things)
   * @param {Array.<*>|*} value Value to match the key against
   * @return {document[]}
   */
  getMatching (value) {
    if (!Array.isArray(value)) return this.tree.search(value)
    // A document can match several of the values
    else return uniq(value.flatMap(v => this.getMatching(v)))
  }

  /**
   * Get all documents in index whose key is between bounds are they are defined by query
   * Documents are sorted by key
   * @param {object} query An object with at least one matcher among $gt, $gte, $lt, $lte.
   * @param {*} [query.$gt] Greater than matcher.
   * @param {*} [query.$gte] Greater than or equal matcher.
   * @param {*} [query.$lt] Lower than matcher.
   * @param {*} [query.$lte] Lower than or equal matcher.
   * @return {document[]}
   */
  getBetweenBounds (query) {
    // A document is in the tree once for every value of an array field
    return uniq(this.tree.betweenBounds(query))
  }

  /**
   * Get all elements in the index
   * @return {document[]}
   */
  getAll () {
    const res = []

    this.tree.executeOnEveryNode(node => {
      for (const doc of node.data) res.push(doc)
    })

    return res
  }
}

// Interface
module.exports = Index


/***/ },

/***/ 910
(module) {

/**
 * Split text which arrives in chunks into lines.
 *
 * It has no dependency, so that the browser and React Native versions can use it as is.
 * @module lines
 * @private
 */

/**
 * Lines of one or more chunks. `unfinished` is true if it is the end of the text, and no line feed follows it. There is
 * only one line then.
 * @typedef lineGroup
 * @property {string[]} lines
 * @property {boolean} unfinished
 * @private
 */

/**
 * Only `\n` ends a line: documents can contain the other line breaks of Unicode, and serialization hooks can return `\r`.
 * @param {Iterable<string>|AsyncIterable<string>} chunks
 * @return {AsyncGenerator<lineGroup>}
 * @alias module:lines.readLines
 */
async function * readLines (chunks) {
  // Kept in pieces until its end is found, so a line which spans many chunks is only searched and copied once
  let currentLine = []

  for await (const chunk of chunks) {
    const lines = chunk.split('\n')
    currentLine.push(lines[0])
    if (lines.length === 1) continue

    lines[0] = currentLine.join('')
    currentLine = [lines.pop()]
    yield { lines, unfinished: false }
  }

  const lastLine = currentLine.join('')
  if (lastLine !== '') yield { lines: [lastLine], unfinished: true }
}

// Interface
module.exports.readLines = readLines


/***/ },

/***/ 488
(module, __unused_webpack_exports, __webpack_require__) {

var __webpack_unused_export__;
/**
 * Handle models (i.e. docs)
 * Serialization/deserialization
 * Copying
 * Querying, update
 * @module model
 * @private
 */
const { uniq, isDate, isRegExp } = __webpack_require__(976)

/**
 * How far beyond the end of an array a modifier can set a position. What lies between is filled with null. As in MongoDB
 * @type {number}
 * @private
 */
const MAX_GAP = 1500000

/**
 * A modifier can't make an array longer than this. Filled with null, it would be about 500 MB of text, close to the longest string
 * there can be. Many positions in one update would fill all the memory before that is noticed
 * @type {number}
 * @private
 */
const MAX_LENGTH = 100000000

/**
 * Tell whether something can have fields of its own in the datafile, which dates and arrays can't.
 * @param {*} v
 * @return {boolean}
 * @private
 */
const isPlainObject = v => typeof v === 'object' && v !== null && !Array.isArray(v) && !isDate(v)

/**
 * Get a field of an object, but not what every object inherits, such as `constructor`.
 * @param {*} obj Not `null` or `undefined`
 * @param {string} name
 * @return {*} `undefined` if there is no such field. So is `__proto__`, which copies don't have
 * @private
 */
const getOwn = (obj, name) => Object.prototype.hasOwnProperty.call(obj, name) && name !== '__proto__' ? obj[name] : undefined

/**
 * Check a key, throw an error if the key is non valid
 * @param {string} k key
 * @param {document} v value, needed to treat the Date edge case
 * Non-treatable edge cases here: if part of the object if of the form { $$date: number } or { $$deleted: true }
 * Its serialized-then-deserialized version it will transformed into a Date object
 * But you really need to want it to trigger such behaviour, even when warned not to use '$' at the beginning of the field names...
 * @private
 */
const checkKey = (k, v) => {
  if (typeof k === 'number') k = k.toString()

  if (
    k[0] === '$' &&
    !(k === '$$date' && typeof v === 'number') &&
    !(k === '$$deleted' && v === true) &&
    !(k === '$$indexCreated') &&
    !(k === '$$indexRemoved')
  ) throw new Error('Field names cannot begin with the $ character')

  if (k.indexOf('.') !== -1) throw new Error('Field names cannot contain a .')
}

/**
 * Check a DB object and throw an error if it's not valid
 * Works by applying the above checkKey function to all fields recursively
 * A whole document has to go through {@link module:model.checkDocument}
 * @param {document|document[]} obj
 * @alias module:model.checkObject
 */
const checkObject = obj => {
  if (Array.isArray(obj)) {
    obj.forEach(o => {
      checkObject(o)
    })
  }

  if (typeof obj === 'object' && obj !== null) {
    for (const k in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        checkKey(k, obj[k])
        checkObject(obj[k])
      }
    }
  }
}

/**
 * Check a whole document and throw an error if it's not valid
 * It has to be an object. At its top level, no key can start with `$`. Loading would take the ones which checkKey lets pass for what NeDB writes
 * itself, such as the removal of a document
 * @param {document} doc
 * @alias module:model.checkDocument
 */
const checkDocument = doc => {
  if (!isPlainObject(doc)) throw new Error('A document has to be an object')
  if (Object.keys(doc).some(k => k[0] === '$')) throw new Error('Field names cannot begin with the $ character')
  checkObject(doc)
}

/**
 * Serialize an object to be persisted to a one-line string
 * For serialization/deserialization, we use the native JSON parser and not eval or Function
 * That gives us less freedom but data entered in the database may come from users
 * so eval and the like are not safe
 * Accepted primitive types: Number, String, Boolean, Date, null
 * Accepted secondary types: Objects, Arrays
 * @param {document} obj
 * @return {string}
 * @alias module:model.serialize
 */
const serialize = obj => {
  return JSON.stringify(obj, function (k, v) {
    checkKey(k, v)

    if (v === undefined) return undefined
    if (v === null) return null

    // Hackish way of checking if object is Date (this way it works between execution contexts in node-webkit).
    // We can't use value directly because for dates it is already string in this function (date.toJSON was already called), so we use this
    if (typeof this[k].getTime === 'function') return { $$date: this[k].getTime() }

    return v
  })
}

/**
 * From a one-line representation of an object generate by the serialize function
 * Return the object itself
 * @param {string} rawData
 * @return {document}
 * @alias module:model.deserialize
 */
const deserialize = rawData => JSON.parse(rawData, function (k, v) {
  if (k === '$$date') return new Date(v)
  if (
    typeof v === 'string' ||
    typeof v === 'number' ||
    typeof v === 'boolean' ||
    v === null
  ) return v
  if (v && v.$$date) return v.$$date

  return v
})

/**
 * Deep copy a DB object
 * The optional strictKeys flag (defaulting to false) indicates whether to copy everything or only fields
 * where the keys are valid, i.e. don't begin with $ and don't contain a .
 * A field called `__proto__` is left out. Setting it would change the prototype, whose fields can be found but aren't saved
 * @param {?document} obj
 * @param {boolean} [strictKeys=false]
 * @return {?document}
 * @alias module:modelel:(.*)
 */
function deepCopy (obj, strictKeys) {
  if (
    typeof obj === 'boolean' ||
    typeof obj === 'number' ||
    typeof obj === 'string' ||
    obj === null
  ) return obj

  // Dates can be changed in place, so they need a copy like objects do
  if (isDate(obj)) return new Date(obj.getTime())

  // `map` alone would return an array of the same class, and that can have a `toJSON` of its own. And `push` in a loop would
  // reserve more memory than needed
  if (Array.isArray(obj)) return [...obj].map(o => deepCopy(o, strictKeys))

  if (typeof obj === 'object') {
    const res = {}
    for (const k in obj) {
      if (
        Object.prototype.hasOwnProperty.call(obj, k) &&
        k !== '__proto__' &&
        (!strictKeys || (k[0] !== '$' && k.indexOf('.') === -1))
      ) {
        res[k] = deepCopy(obj[k], strictKeys)
      }
    }
    return res
  }

  return undefined // For now everything else is undefined. We should probably throw an error instead
}

/**
 * Change a copied document into what loading it from the datafile would return, so that an index sees the same values now
 * and after loading. `-0` stays, since it equals `0` everywhere.
 * @param {*} obj Is changed. Has to come from {@link module:model.deepCopy}, so there are only dates, lists, plain objects and
 * primitives in it
 * @return {*} Has to be used in place of `obj`, since it is a new object if a field was `undefined`. For `undefined` itself, it
 * is `undefined`
 * @throws {Error} if a name isn't allowed and its field would be left out, since nothing would notice it after that
 * @alias module:model.toSaved
 */
const toSaved = obj => {
  if (typeof obj === 'number') return Number.isFinite(obj) ? obj : null
  if (typeof obj !== 'object' || obj === null) return obj

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i += 1) obj[i] = toSaved(obj[i]) ?? null // Also where there is a hole
    return obj
  }
  // As in serialize. It is faster than isDate, and nothing else in a copy has functions
  if (typeof obj.getTime === 'function') return Number.isNaN(obj.getTime()) ? null : obj

  // checkKey allows this name, and loading makes a date of it
  if (typeof obj.$$date === 'number') {
    checkObject(obj)
    return toSaved(new Date(obj.$$date))
  }

  let hasUndefined = false
  for (const k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      const saved = toSaved(obj[k])
      if (saved === undefined) {
        checkKey(k, saved)
        hasUndefined = true
      } else if (saved !== obj[k]) obj[k] = saved
    }
  }
  if (!hasUndefined) return obj

  // Not with `delete`, which makes an object slow from then on
  const res = {}
  for (const k of Object.keys(obj)) {
    if (obj[k] !== undefined) res[k] = obj[k]
  }
  return res
}

/**
 * Tells if an object is a primitive type or a "real" object
 * Arrays are considered primitive
 * @param {*} obj
 * @return {boolean}
 * @alias module:modelel:(.*)
 */
const isPrimitiveType = obj => (
  typeof obj === 'boolean' ||
  typeof obj === 'number' ||
  typeof obj === 'string' ||
  obj === null ||
  isDate(obj) ||
  Array.isArray(obj)
)

/**
 * Utility functions for comparing things
 * Assumes type checking was already done (a and b already have the same type)
 * compareNSB works for numbers, strings and booleans
 * @param {number|string|boolean} a
 * @param {number|string|boolean} b
 * @return {number} 0 if a == b, 1 i a > b, -1 if a < b
 * @private
 */
const compareNSB = (a, b) => {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

/**
 * Tell whether a value counts as null when it is compared. NaN and invalid dates do, in queries and in datastores which are
 * only in memory: they have no order of their own. Infinity has one, so it doesn't, although it is saved as null, too.
 * @param {*} v
 * @return {boolean}
 * @private
 */
const countsAsNull = v => v === null || Number.isNaN(v) ||
  // isDate is slow, and every comparison of two dates comes through here, so it's only asked once the time is NaN
  (typeof v === 'object' && typeof v.getTime === 'function' && Number.isNaN(v.getTime()) && isDate(v))

/**
 * Utility function for comparing array
 * Assumes type checking was already done (a and b already have the same type)
 * compareNSB works for numbers, strings and booleans
 * @param {Array} a
 * @param {Array} b
 * @return {number} 0 if arrays have the same length and all elements equal one another. Else either 1 or -1.
 * @private
 */
const compareArrays = (a, b) => {
  const minLength = Math.min(a.length, b.length)
  for (let i = 0; i < minLength; i += 1) {
    const comp = compareThings(a[i], b[i])

    if (comp !== 0) return comp
  }

  // Common section was identical, longest one wins
  return compareNSB(a.length, b.length)
}

/**
 * Compare { things U undefined }
 * Things are defined as any native types (string, number, boolean, null, date) and objects
 * We need to compare with undefined as it will be used in indexes
 * In the case of objects and arrays, we deep-compare
 * If two objects dont have the same type, the (arbitrary) type hierarchy is: undefined, null, number, strings, boolean, dates, arrays, objects
 * NaN and invalid dates count as null.
 * Return -1 if a < b, 1 if a > b and 0 if a = b (note that equality here is NOT the same as defined in areThingsEqual!)
 * @param {*} a
 * @param {*} b
 * @param {compareStrings} [_compareStrings] String comparing function, returning -1, 0 or 1, overriding default string comparison (useful for languages with accented letters)
 * @return {number}
 * @alias module:model.compareThings
 */
const compareThings = (a, b, _compareStrings) => {
  const compareStrings = _compareStrings || compareNSB

  // undefined
  if (a === undefined) return b === undefined ? 0 : -1
  if (b === undefined) return 1 // no need to test if a === undefined

  // null, and what has no order of its own. Otherwise NaN would be equal to every number
  if (countsAsNull(a)) return countsAsNull(b) ? 0 : -1
  if (countsAsNull(b)) return 1

  // Numbers
  if (typeof a === 'number') return typeof b === 'number' ? compareNSB(a, b) : -1
  if (typeof b === 'number') return typeof a === 'number' ? compareNSB(a, b) : 1

  // Strings
  if (typeof a === 'string') return typeof b === 'string' ? compareStrings(a, b) : -1
  if (typeof b === 'string') return typeof a === 'string' ? compareStrings(a, b) : 1

  // Booleans
  if (typeof a === 'boolean') return typeof b === 'boolean' ? compareNSB(a, b) : -1
  if (typeof b === 'boolean') return typeof a === 'boolean' ? compareNSB(a, b) : 1

  // Dates
  if (isDate(a)) return isDate(b) ? compareNSB(a.getTime(), b.getTime()) : -1
  if (isDate(b)) return isDate(a) ? compareNSB(a.getTime(), b.getTime()) : 1

  // Arrays (first element is most significant and so on)
  if (Array.isArray(a)) return Array.isArray(b) ? compareArrays(a, b) : -1
  if (Array.isArray(b)) return Array.isArray(a) ? compareArrays(a, b) : 1

  // Objects
  const aKeys = Object.keys(a).sort()
  const bKeys = Object.keys(b).sort()

  for (let i = 0; i < Math.min(aKeys.length, bKeys.length); i += 1) {
    const comp = compareThings(a[aKeys[i]], b[bKeys[i]])

    if (comp !== 0) return comp
  }

  return compareNSB(aKeys.length, bKeys.length)
}

// ==============================================================
// Updating documents
// ==============================================================

/**
 * @callback modifierFunction
 * The signature of modifier functions is as follows
 * Their structure is always the same, except for $unset: follow the dot notation while creating
 * the nested documents if needed, then apply the "last step modifier"
 * @param {Object} obj The model to modify
 * @param {String} field Can contain dots, in that case that means we will set a subfield
 * @param {document} value
 * @param {boolean} [willBeSaved] See {@link module:model.modify}
 */

/**
 * Tell whether a name is a position in an array.
 * @param {string} name
 * @return {boolean}
 * @private
 */
const isPosition = name => /^(0|[1-9]\d*)$/.test(name)

/**
 * Throw an error if a field can't be set, since it wouldn't be saved or would change a prototype.
 * @param {*} obj What should get the field
 * @param {string[]} path Path of the modifier
 * @param {number} i Which name of the path the field has
 * @private
 */
const checkStep = (obj, path, i) => {
  const name = path[i]
  const refuse = reason => { throw new Error(`Can't change the field "${path.join('.')}", since ${reason}`) }
  const holder = () => `"${path.slice(0, i).join('.')}"`

  if (name === '__proto__') refuse('no field can be called "__proto__"')
  if (Array.isArray(obj)) {
    if (!isPosition(name)) refuse(`${holder()} holds an array, and "${name}" is not a position in it`)
    if (Number(name) - obj.length > MAX_GAP) refuse(`${holder()} ends more than ${MAX_GAP} positions before it`)
    if (Number(name) >= Math.max(obj.length, MAX_LENGTH)) refuse(`a list can't be saved with ${MAX_LENGTH} positions or more`)
  } else if (!isPlainObject(obj)) {
    const kind = obj === null ? 'null' : `a ${isDate(obj) ? 'date' : typeof obj}`
    refuse(`${holder()} holds ${kind}, and not an object or an array`)
  }
}

/**
 * Create the complete modifier function
 * @param {modifierFunction} lastStepModifierFunction a lastStepModifierFunction
 * @return {modifierFunction}
 * @private
 */
const createModifierFunction = lastStepModifierFunction => (obj, field, value, willBeSaved) => {
  const path = field.split('.')
  const last = path.length - 1

  for (let i = 0; i < last; i += 1) {
    checkStep(obj, path, i)
    if (getOwn(obj, path[i]) === undefined) obj[path[i]] = {}
    obj = obj[path[i]]
  }
  checkStep(obj, path, last)
  lastStepModifierFunction(obj, path[last], value, willBeSaved)
}

const $addToSetPartial = (obj, field, value, willBeSaved) => {
  // Create the array if it doesn't exist
  if (!Object.prototype.hasOwnProperty.call(obj, field)) { obj[field] = [] }

  if (!Array.isArray(obj[field])) throw new Error('Can\'t $addToSet an element on non-array values')

  if (value !== null && typeof value === 'object' && value.$each) {
    if (Object.keys(value).length > 1) throw new Error('Can\'t use another field in conjunction with $each')
    if (!Array.isArray(value.$each)) throw new Error('$each requires an array value')

    value.$each.forEach(v => {
      $addToSetPartial(obj, field, v, willBeSaved)
    })
  } else {
    const added = willBeSaved ? toSaved([deepCopy(value)])[0] : deepCopy(value)
    let addToSet = true
    obj[field].forEach(v => {
      if (compareThings(v, added) === 0) addToSet = false
    })
    if (addToSet) obj[field].push(added)
  }
}

/**
 * The values which modifiers store are copied, so that they aren't shared with the caller or between documents
 * @enum {modifierFunction}
 */
const modifierFunctions = {
  /**
   * Set a field to a new value
   */
  $set: createModifierFunction((obj, field, value) => {
    obj[field] = deepCopy(value)
  }),
  /**
   * Unset a field. Nothing happens if it isn't there, also if something on the way to it can't have fields
   */
  $unset: (obj, field) => {
    const path = field.split('.')
    const last = path.pop()

    for (const name of path) {
      if (obj === undefined || obj === null) return
      obj = getOwn(obj, name)
    }
    if (isPlainObject(obj) || (Array.isArray(obj) && isPosition(last))) delete obj[last]
  },
  /**
   * Updates the value of the field, only if specified field is smaller than the current value of the field
   */
  $min: createModifierFunction((obj, field, value) => {
    if (getOwn(obj, field) === undefined) obj[field] = deepCopy(value)
    else if (value < obj[field]) obj[field] = deepCopy(value)
  }),
  /**
   * Updates the value of the field, only if specified field is greater than the current value of the field
   */
  $max: createModifierFunction((obj, field, value) => {
    if (getOwn(obj, field) === undefined) obj[field] = deepCopy(value)
    else if (value > obj[field]) obj[field] = deepCopy(value)
  }),
  /**
   * Increment a numeric field's value
   */
  $inc: createModifierFunction((obj, field, value) => {
    if (typeof value !== 'number') throw new Error(`${value} must be a number`)

    if (typeof obj[field] !== 'number') {
      if (!Object.prototype.hasOwnProperty.call(obj, field)) obj[field] = value
      else throw new Error('Don\'t use the $inc modifier on non-number fields')
    } else obj[field] += value
  }),
  /**
   * Removes all instances of a value from an existing array
   */
  $pull: createModifierFunction((obj, field, value) => {
    if (!Array.isArray(obj[field])) throw new Error('Can\'t $pull an element from non-array values')

    const arr = obj[field]
    for (let i = arr.length - 1; i >= 0; i -= 1) {
      if (match(arr[i], value)) arr.splice(i, 1)
    }
  }),
  /**
   * Remove the first or last element of an array
   */
  $pop: createModifierFunction((obj, field, value) => {
    if (!Array.isArray(obj[field])) throw new Error('Can\'t $pop an element from non-array values')
    if (typeof value !== 'number') throw new Error(`${value} isn't an integer, can't use it with $pop`)
    if (value === 0) return

    if (value > 0) obj[field] = obj[field].slice(0, obj[field].length - 1)
    else obj[field] = obj[field].slice(1)
  }),
  /**
   * Add an element to an array field only if it is not already in it
   * No modification if the element is already in the array
   * Note that it doesn't check whether the original array contains duplicates
   */
  $addToSet: createModifierFunction((obj, field, value, willBeSaved) => {
    // Another modifier of the same update, or the query of an upsert, can have put values there which aren't changed yet
    if (willBeSaved && Array.isArray(obj[field])) toSaved(obj[field])
    $addToSetPartial(obj, field, value, willBeSaved)
  }),
  /**
   * Push an element to the end of an array field
   * Optional modifier $each instead of value to push several values
   * Optional modifier $slice to slice the resulting array, see https://docs.mongodb.org/manual/reference/operator/update/slice/
   * Difference with MongoDB: if $slice is specified and not $each, we act as if value is an empty array
   */
  $push: createModifierFunction((obj, field, value) => {
    // Create the array if it doesn't exist
    if (!Object.prototype.hasOwnProperty.call(obj, field)) obj[field] = []

    if (!Array.isArray(obj[field])) throw new Error('Can\'t $push an element on non-array values')

    if (
      value !== null &&
      typeof value === 'object' &&
      value.$slice &&
      value.$each === undefined
    ) value.$each = []

    if (value !== null && typeof value === 'object' && value.$each) {
      if (
        Object.keys(value).length >= 3 ||
        (Object.keys(value).length === 2 && value.$slice === undefined)
      ) throw new Error('Can only use $slice in cunjunction with $each when $push to array')
      if (!Array.isArray(value.$each)) throw new Error('$each requires an array value')

      value.$each.forEach(v => {
        obj[field].push(deepCopy(v))
      })

      if (value.$slice === undefined || typeof value.$slice !== 'number') return

      if (value.$slice === 0) obj[field] = []
      else {
        let start
        let end
        const n = obj[field].length
        if (value.$slice < 0) {
          start = Math.max(0, n + value.$slice)
          end = n
        } else if (value.$slice > 0) {
          start = 0
          end = Math.min(n, value.$slice)
        }
        obj[field] = obj[field].slice(start, end)
      }
    } else {
      obj[field].push(deepCopy(value))
    }
  })

}

/**
 * Tell whether two _ids are the same. Dates are compared by value since deepCopy copies them
 * @param {*} a
 * @param {*} b
 * @return {boolean}
 * @private
 */
const isSameId = (a, b) => a === b || (isDate(a) && isDate(b) && a.getTime() === b.getTime())

/**
 * Put `undefined` into the holes which modifiers have left in lists, as a copy would. For a datafile, {@link module:model.toSaved}
 * does that. An index fails on a hole
 * @param {*} obj Is changed
 * @private
 */
const fillHoles = obj => {
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i += 1) {
      if (obj[i] === undefined) obj[i] = undefined
      else fillHoles(obj[i])
    }
  } else if (isPlainObject(obj)) {
    for (const k in obj) fillHoles(obj[k])
  }
}

/**
 * Modify a DB object according to an update query
 * @param {document} obj
 * @param {query} updateQuery
 * @param {boolean} [willBeSaved = false] Whether the result will go through {@link module:model.toSaved}. Then `$addToSet`
 * compares with what its value will be. Otherwise, it would add the same value again each time
 * @return {document}
 * @alias module:model.modify
 */
const modify = (obj, updateQuery, willBeSaved = false) => {
  if (!isPlainObject(updateQuery)) throw new Error('An update has to be a document or an object with modifiers')

  const keys = Object.keys(updateQuery)
  const firstChars = keys.map(item => item[0])
  const dollarFirstChars = firstChars.filter(c => c === '$')
  let newDoc
  let modifiers
  let hasPath = false

  if (keys.indexOf('_id') !== -1 && !isSameId(updateQuery._id, obj._id)) throw new Error('You cannot change a document\'s _id')

  if (dollarFirstChars.length !== 0 && dollarFirstChars.length !== firstChars.length) throw new Error('You cannot mix modifiers and normal fields')

  if (dollarFirstChars.length === 0) {
    // Simply replace the object with the update query contents
    newDoc = deepCopy(updateQuery)
    newDoc._id = obj._id
  } else {
    // Apply modifiers
    modifiers = uniq(keys)
    newDoc = deepCopy(obj)
    modifiers.forEach(m => {
      if (!modifierFunctions[m]) throw new Error(`Unknown modifier ${m}`)

      // Can't rely on Object.keys throwing on non objects since ES6
      // Not 100% satisfying as non objects can be interpreted as objects but no false negatives so we can live with it
      if (typeof updateQuery[m] !== 'object') throw new Error(`Modifier ${m}'s argument must be an object`)

      const keys = Object.keys(updateQuery[m])
      keys.forEach(k => {
        modifierFunctions[m](newDoc, k, updateQuery[m][k], willBeSaved)
        if (k.includes('.')) hasPath = true
      })
    })
  }

  // Check result is valid and return it
  checkObject(newDoc)
  // Only a path can leave a hole. Only now, so that the other modifiers see the same as with a datafile. And checkObject skips
  // holes, which is much faster for a long list of them
  if (hasPath && !willBeSaved) fillHoles(newDoc)

  if (!isSameId(obj._id, newDoc._id)) throw new Error('You can\'t change a document\'s _id')
  return newDoc
}

// ==============================================================
// Finding documents
// ==============================================================

/**
 * Get a value from object with dot notation
 * @param {object} obj
 * @param {string} field
 * @return {*}
 * @alias module:model.getDotValue
 */
const getDotValue = (obj, field) => {
  const fieldParts = typeof field === 'string' ? field.split('.') : field

  if (!obj) return undefined // field cannot be empty so that means we should return undefined so that nothing can match

  if (fieldParts.length === 0) return obj

  const value = getOwn(obj, fieldParts[0])
  if (fieldParts.length === 1) return value

  if (Array.isArray(value)) {
    // If the next field is an integer, return only this item of the array
    const i = parseInt(fieldParts[1], 10)
    if (typeof i === 'number' && !isNaN(i)) return getDotValue(value[i], fieldParts.slice(2))

    // Return the array of values
    return value.map(el => getDotValue(el, fieldParts.slice(1)))
  } else return getDotValue(value, fieldParts.slice(1))
}

/**
 * Get dot values for either a bunch of fields or just one.
 */
const getDotValues = (obj, fields) => {
  if (!Array.isArray(fields)) throw new Error('fields must be an Array')
  if (fields.length > 1) {
    const key = {}
    for (const field of fields) {
      key[field] = getDotValue(obj, field)
    }
    return key
  } else return getDotValue(obj, fields[0])
}

/**
 * Check whether 'things' are equal
 * Things are defined as any native types (string, number, boolean, null, date) and objects
 * In the case of object, we check deep equality
 * Returns true if they are, false otherwise
 * @param {*} a
 * @param {*} a
 * @return {boolean}
 * @alias module:model.areThingsEqual
 */
const areThingsEqual = (a, b) => {
  // Strings, booleans, numbers, null
  if (
    a === null ||
    typeof a === 'string' ||
    typeof a === 'boolean' ||
    typeof a === 'number' ||
    b === null ||
    typeof b === 'string' ||
    typeof b === 'boolean' ||
    typeof b === 'number'
  ) return a === b

  // Dates
  if (isDate(a) || isDate(b)) return isDate(a) && isDate(b) && a.getTime() === b.getTime()

  // Arrays (no match since arrays are used as a $in)
  // undefined (no match since they mean field doesn't exist and can't be serialized)
  if (
    (!(Array.isArray(a) && Array.isArray(b)) && (Array.isArray(a) || Array.isArray(b))) ||
    a === undefined || b === undefined
  ) return false

  // General objects (check for deep equality)
  // a and b should be objects at this point
  let aKeys
  let bKeys
  try {
    aKeys = Object.keys(a)
    bKeys = Object.keys(b)
  } catch (e) {
    return false
  }

  if (aKeys.length !== bKeys.length) return false
  for (const el of aKeys) {
    if (bKeys.indexOf(el) === -1) return false
    if (!areThingsEqual(a[el], b[el])) return false
  }
  return true
}

/**
 * Check that two values are comparable
 * @param {*} a
 * @param {*} a
 * @return {boolean}
 * @private
 */
const areComparable = (a, b) => {
  if (
    typeof a !== 'string' &&
    typeof a !== 'number' &&
    !isDate(a) &&
    typeof b !== 'string' &&
    typeof b !== 'number' &&
    !isDate(b)
  ) return false

  if (typeof a !== typeof b) return false

  return true
}

/**
 * @callback comparisonOperator
 * Arithmetic and comparison operators
 * @param {*} a Value in the object
 * @param {*} b Value in the query
 * @return {boolean}
 */

/**
 * @enum {comparisonOperator}
 */
const comparisonFunctions = {
  /** Lower than */
  $lt: (a, b) => areComparable(a, b) && a < b,
  /** Lower than or equals */
  $lte: (a, b) => areComparable(a, b) && a <= b,
  /** Greater than */
  $gt: (a, b) => areComparable(a, b) && a > b,
  /** Greater than or equals */
  $gte: (a, b) => areComparable(a, b) && a >= b,
  /** Does not equal */
  $ne: (a, b) => a === undefined || !areThingsEqual(a, b),
  /** Is in Array */
  $in: (a, b) => {
    if (!Array.isArray(b)) throw new Error('$in operator called with a non-array')

    for (const el of b) {
      if (areThingsEqual(a, el)) return true
    }

    return false
  },
  /** Is not in Array */
  $nin: (a, b) => {
    if (!Array.isArray(b)) throw new Error('$nin operator called with a non-array')

    return !comparisonFunctions.$in(a, b)
  },
  /** Matches Regexp */
  $regex: (a, b) => {
    if (!isRegExp(b)) throw new Error('$regex operator called with non regular expression')

    if (typeof a !== 'string') return false
    else return b.test(a)
  },
  /** Returns true if field exists */
  $exists: (a, b) => {
    // This will be true for all values of stat except false, null, undefined and 0
    // That's strange behaviour (we should only use true/false) but that's the way Mongo does it...
    if (b || b === '') b = true
    else b = false

    if (a === undefined) return !b
    else return b
  },
  /** Specific to Arrays, returns true if a length equals b */
  $size: (a, b) => {
    if (!Array.isArray(a)) return false
    if (b % 1 !== 0) throw new Error('$size operator called without an integer')

    return a.length === b
  },
  /** Specific to Arrays, returns true if some elements of a match the query b */
  $elemMatch: (a, b) => {
    if (!Array.isArray(a)) return false
    return a.some(el => match(el, b))
  }
}

const arrayComparisonFunctions = { $size: true, $elemMatch: true }

/**
 * @enum
 */
const logicalOperators = {
  /**
   * Match any of the subqueries
   * @param {document} obj
   * @param {query[]} query
   * @return {boolean}
   */
  $or: (obj, query) => {
    if (!Array.isArray(query)) throw new Error('$or operator used without an array')

    for (let i = 0; i < query.length; i += 1) {
      if (match(obj, query[i])) return true
    }

    return false
  },
  /**
   * Match all of the subqueries
   * @param {document} obj
   * @param {query[]} query
   * @return {boolean}
   */
  $and: (obj, query) => {
    if (!Array.isArray(query)) throw new Error('$and operator used without an array')

    for (let i = 0; i < query.length; i += 1) {
      if (!match(obj, query[i])) return false
    }

    return true
  },
  /**
   * Inverted match of the query
   * @param {document} obj
   * @param {query} query
   * @return {boolean}
   */
  $not: (obj, query) => !match(obj, query),

  /**
   * @callback whereCallback
   * @param {document} obj
   * @return {boolean}
   */

  /**
   * Use a function to match
   * @param {document} obj
   * @param {whereCallback} fn
   * @return {boolean}
   */
  $where: (obj, fn) => {
    if (typeof fn !== 'function') throw new Error('$where operator used without a function')

    const result = fn.call(obj)
    if (typeof result !== 'boolean') throw new Error('$where function must return boolean')

    return result
  }
}

/**
 * Tell if a given document matches a query
 * @param {document} obj Document to check
 * @param {query} query
 * @return {boolean}
 * @alias module:model.match
 */
const match = (obj, query) => {
  // Primitive query against a primitive type
  // This is a bit of a hack since we construct an object with an arbitrary key only to dereference it later
  // But I don't have time for a cleaner implementation now
  if (isPrimitiveType(obj) || isPrimitiveType(query)) return matchQueryPart({ needAKey: obj }, 'needAKey', query)

  // Normal query
  for (const queryKey in query) {
    if (Object.prototype.hasOwnProperty.call(query, queryKey)) {
      const queryValue = query[queryKey]
      if (queryKey[0] === '$') {
        if (!logicalOperators[queryKey]) throw new Error(`Unknown logical operator ${queryKey}`)
        if (!logicalOperators[queryKey](obj, queryValue)) return false
      } else if (!matchQueryPart(obj, queryKey, queryValue)) return false
    }
  }

  return true
}

/**
 * Match an object against a specific { key: value } part of a query
 * if the treatObjAsValue flag is set, don't try to match every part separately, but the array as a whole
 * @param {object} obj
 * @param {string} queryKey
 * @param {*} queryValue
 * @param {boolean} [treatObjAsValue=false]
 * @return {boolean}
 * @private
 */
function matchQueryPart (obj, queryKey, queryValue, treatObjAsValue) {
  const objValue = getDotValue(obj, queryKey)

  // Check if the value is an array if we don't force a treatment as value
  if (Array.isArray(objValue) && !treatObjAsValue) {
    // If the queryValue is an array, try to perform an exact match
    if (Array.isArray(queryValue)) return matchQueryPart(obj, queryKey, queryValue, true)

    // Check if we are using an array-specific comparison function
    if (queryValue !== null && typeof queryValue === 'object' && !isRegExp(queryValue)) {
      for (const key in queryValue) {
        if (Object.prototype.hasOwnProperty.call(queryValue, key) && arrayComparisonFunctions[key]) { return matchQueryPart(obj, queryKey, queryValue, true) }
      }
    }

    // If not, treat it as an array of { obj, query } where there needs to be at least one match
    for (const el of objValue) {
      if (matchQueryPart({ k: el }, 'k', queryValue)) return true // k here could be any string
    }
    return false
  }

  // queryValue is an actual object. Determine whether it contains comparison operators
  // or only normal fields. Mixed objects are not allowed
  if (queryValue !== null && typeof queryValue === 'object' && !isRegExp(queryValue) && !Array.isArray(queryValue)) {
    const keys = Object.keys(queryValue)
    const firstChars = keys.map(item => item[0])
    const dollarFirstChars = firstChars.filter(c => c === '$')

    if (dollarFirstChars.length !== 0 && dollarFirstChars.length !== firstChars.length) throw new Error('You cannot mix operators and normal fields')

    // queryValue is an object of this form: { $comparisonOperator1: value1, ... }
    if (dollarFirstChars.length > 0) {
      for (const key of keys) {
        if (!comparisonFunctions[key]) throw new Error(`Unknown comparison function ${key}`)

        if (!comparisonFunctions[key](objValue, queryValue[key])) return false
      }
      return true
    }
  }

  // Using regular expressions with basic querying
  if (isRegExp(queryValue)) return comparisonFunctions.$regex(objValue, queryValue)

  // queryValue is either a native value or a normal object
  // Basic matching is possible
  return areThingsEqual(objValue, queryValue)
}

// Interface
module.exports.serialize = serialize
module.exports.deserialize = deserialize
module.exports.deepCopy = deepCopy
module.exports.toSaved = toSaved
__webpack_unused_export__ = checkObject
module.exports.checkDocument = checkDocument
__webpack_unused_export__ = isPrimitiveType
module.exports.modify = modify
module.exports.getDotValue = getDotValue
module.exports.getDotValues = getDotValues
module.exports.match = match
__webpack_unused_export__ = areThingsEqual
module.exports.compareThings = compareThings


/***/ },

/***/ 350
(module, __unused_webpack_exports, __webpack_require__) {

const { CheckReader, MAX_DAMAGED_LINES, getCheckLine, parseCheckLine } = __webpack_require__(500)
const customUtils = __webpack_require__(491)
const { readLines } = __webpack_require__(910)
const model = __webpack_require__(488)
const storage = __webpack_require__(580)
const { createChangedError, defer, describeChange, getIndexName, isDate, deprecate } = __webpack_require__(976)
const warn = __webpack_require__(48)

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


/***/ },

/***/ 557
(module, __unused_webpack_exports, __webpack_require__) {

/**
 * The sorted tree behind each index, which maps a key to the array of documents with that key
 * @module tree
 * @private
 */
const { TreeOfBee } = __webpack_require__(88)

/**
 * @private
 */
class SortedTree {
  /**
   * @param {object} options
   * @param {boolean} [options.unique = false] Refuse a second document under the same key
   * @param {function(*, *): number} options.compareKeys Order of the keys, returning -1, 0 or 1. It has to be that of NeDB,
   * which tree-of-bee has built in: it is only asked about lists, objects, bounds, and which keys are equal to null
   */
  constructor ({ unique = false, compareKeys }) {
    this.unique = unique
    this._compare = compareKeys
    // Without compareObjects, NaN and null would differ inside of lists and objects, and a unique index would accept both
    this._tree = new TreeOfBee(null, { compareObjects: this._compare })
  }

  /**
   * NaN and invalid dates are equal to null in NeDB's order, but not in that of tree-of-bee, so they are stored as null
   * @param {*} key
   * @return {*} The key as stored in the tree
   * @private
   */
  _toStored (key) {
    return this._compare(key, null) === 0 ? null : key
  }

  /**
   * @param {*} key
   * @param {document} doc
   * @throws {Error} if the tree is unique and holds a document under this key. The tree is unchanged then.
   */
  insert (key, doc) {
    const stored = this._toStored(key)
    const docs = this._tree.get(stored)

    if (docs === undefined) this._tree.insert(stored, [doc])
    else if (this.unique) {
      const err = new Error(`Can't insert key ${JSON.stringify(key)}, it violates the unique constraint`)
      err.key = key
      err.errorType = 'uniqueViolated'
      throw err
    } else docs.push(doc)
  }

  /**
   * Delete a document from the entry of a key, and the entry with it if nothing is left. Nothing happens if the document
   * is not under this key.
   * @param {*} key
   * @param {document} doc All its occurrences are deleted
   */
  delete (key, doc) {
    const stored = this._toStored(key)
    const docs = this._tree.get(stored)
    if (docs === undefined || !docs.includes(doc)) return

    const rest = docs.filter(d => d !== doc)
    // A new array, so that one which search returned earlier doesn't change
    if (rest.length > 0) this._tree.set(stored, rest)
    else this._tree.delete(stored)
  }

  /**
   * @param {*} key
   * @return {document[]} The stored array itself, so that adding to it changes the tree, or an empty array
   */
  search (key) {
    return this._tree.get(this._toStored(key)) || []
  }

  /**
   * Get the documents with a key between bounds. A bound which is `undefined` is a bound too.
   * @param {object} query If both lower or both upper bounds are given, the tighter one counts
   * @param {*} [query.$gt]
   * @param {*} [query.$gte]
   * @param {*} [query.$lt]
   * @param {*} [query.$lte]
   * @return {document[]} Documents in the order of their keys
   */
  betweenBounds (query) {
    const lower = this._tighterBound(query, '$gt', '$gte', 1)
    const upper = this._tighterBound(query, '$lt', '$lte', -1)
    const range = {}

    // Undefined is the lowest key, but for the range it means that there is no bound
    if (upper && upper.key === undefined) {
      const isIncluded = upper.inclusive && (!lower || (lower.inclusive && lower.key === undefined))
      return isIncluded ? this.search(undefined).slice() : []
    }
    if (upper) range[upper.inclusive ? 'lte' : 'lt'] = upper.key
    if (lower && lower.key !== undefined) range[lower.inclusive ? 'gte' : 'gt'] = lower.key
    else if (lower && !lower.inclusive) range.gte = null // The lowest key above undefined

    const res = []
    for (const [, docs] of this._tree.range(range)) {
      for (const doc of docs) res.push(doc)
    }

    return res
  }

  /**
   * @param {object} query
   * @param {string} exclusive Name of the bound which excludes its key
   * @param {string} inclusive Name of the bound which includes it
   * @param {number} direction 1 for lower bounds, where the greater key is tighter, -1 for upper bounds
   * @return {?{key: *, inclusive: boolean}} The key as stored in the tree, or null without such a bound
   * @private
   */
  _tighterBound (query, exclusive, inclusive, direction) {
    const has = name => Object.prototype.hasOwnProperty.call(query, name)

    if (has(inclusive) && (!has(exclusive) || direction * this._compare(this._toStored(query[inclusive]), this._toStored(query[exclusive])) > 0)) {
      return { key: this._toStored(query[inclusive]), inclusive: true }
    }
    return has(exclusive) ? { key: this._toStored(query[exclusive]), inclusive: false } : null
  }

  /**
   * @param {function({key: *, data: document[]})} fn Called for every key, in order. Instead of a Date, it gets an equal one
   */
  executeOnEveryNode (fn) {
    this._tree.forEach((data, key) => { fn({ key, data }) })
  }

  /**
   * @return {number}
   */
  getNumberOfKeys () {
    return this._tree.size
  }
}

module.exports = SortedTree


/***/ },

/***/ 976
(module) {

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


/***/ },

/***/ 48
(module) {

/**
 * Report a problem that has no callback or promise to go to. It is emitted as a `warning` event on the datastore, and
 * printed if nobody listens.
 * @param {Datastore} db - The datastore which has the problem
 * @param {string} type - Kind of problem, e.g. `unhandled-error`
 * @param {string} message - Must not contain document contents, since logs often end up elsewhere
 * @param {object} [details = {}] Added to the event, for listeners only
 * @private
 */
const warn = (db, type, message, details = {}) => {
  // From a timer, so that a listener which throws can't interrupt NeDB's own code
  setTimeout(() => {
    if (db.listenerCount('warning') > 0) db.emit('warning', { type, message, filename: db.filename, ...details })
    // Browser bundlers provide an incomplete `process`, or none
    else if (typeof process !== 'undefined' && typeof process.emitWarning === 'function') process.emitWarning(message, { type: 'NeDBWarning', code: type })
    else console.warn(`NeDBWarning: ${message}`)
  }, 0)
}

module.exports = warn


/***/ },

/***/ 7
(module) {

"use strict";
// Copyright Joyent, Inc. and other Node contributors.
//
// Permission is hereby granted, free of charge, to any person obtaining a
// copy of this software and associated documentation files (the
// "Software"), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the
// following conditions:
//
// The above copyright notice and this permission notice shall be included
// in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
// OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
// NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
// DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
// USE OR OTHER DEALINGS IN THE SOFTWARE.



var R = typeof Reflect === 'object' ? Reflect : null
var ReflectApply = R && typeof R.apply === 'function'
  ? R.apply
  : function ReflectApply(target, receiver, args) {
    return Function.prototype.apply.call(target, receiver, args);
  }

var ReflectOwnKeys
if (R && typeof R.ownKeys === 'function') {
  ReflectOwnKeys = R.ownKeys
} else if (Object.getOwnPropertySymbols) {
  ReflectOwnKeys = function ReflectOwnKeys(target) {
    return Object.getOwnPropertyNames(target)
      .concat(Object.getOwnPropertySymbols(target));
  };
} else {
  ReflectOwnKeys = function ReflectOwnKeys(target) {
    return Object.getOwnPropertyNames(target);
  };
}

function ProcessEmitWarning(warning) {
  if (console && console.warn) console.warn(warning);
}

var NumberIsNaN = Number.isNaN || function NumberIsNaN(value) {
  return value !== value;
}

function EventEmitter() {
  EventEmitter.init.call(this);
}
module.exports = EventEmitter;
module.exports.once = once;

// Backwards-compat with node 0.10.x
EventEmitter.EventEmitter = EventEmitter;

EventEmitter.prototype._events = undefined;
EventEmitter.prototype._eventsCount = 0;
EventEmitter.prototype._maxListeners = undefined;

// By default EventEmitters will print a warning if more than 10 listeners are
// added to it. This is a useful default which helps finding memory leaks.
var defaultMaxListeners = 10;

function checkListener(listener) {
  if (typeof listener !== 'function') {
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof listener);
  }
}

Object.defineProperty(EventEmitter, 'defaultMaxListeners', {
  enumerable: true,
  get: function() {
    return defaultMaxListeners;
  },
  set: function(arg) {
    if (typeof arg !== 'number' || arg < 0 || NumberIsNaN(arg)) {
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + arg + '.');
    }
    defaultMaxListeners = arg;
  }
});

EventEmitter.init = function() {

  if (this._events === undefined ||
      this._events === Object.getPrototypeOf(this)._events) {
    this._events = Object.create(null);
    this._eventsCount = 0;
  }

  this._maxListeners = this._maxListeners || undefined;
};

// Obviously not all Emitters should be limited to 10. This function allows
// that to be increased. Set to zero for unlimited.
EventEmitter.prototype.setMaxListeners = function setMaxListeners(n) {
  if (typeof n !== 'number' || n < 0 || NumberIsNaN(n)) {
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + n + '.');
  }
  this._maxListeners = n;
  return this;
};

function _getMaxListeners(that) {
  if (that._maxListeners === undefined)
    return EventEmitter.defaultMaxListeners;
  return that._maxListeners;
}

EventEmitter.prototype.getMaxListeners = function getMaxListeners() {
  return _getMaxListeners(this);
};

EventEmitter.prototype.emit = function emit(type) {
  var args = [];
  for (var i = 1; i < arguments.length; i++) args.push(arguments[i]);
  var doError = (type === 'error');

  var events = this._events;
  if (events !== undefined)
    doError = (doError && events.error === undefined);
  else if (!doError)
    return false;

  // If there is no 'error' event listener then throw.
  if (doError) {
    var er;
    if (args.length > 0)
      er = args[0];
    if (er instanceof Error) {
      // Note: The comments on the `throw` lines are intentional, they show
      // up in Node's output if this results in an unhandled exception.
      throw er; // Unhandled 'error' event
    }
    // At least give some kind of context to the user
    var err = new Error('Unhandled error.' + (er ? ' (' + er.message + ')' : ''));
    err.context = er;
    throw err; // Unhandled 'error' event
  }

  var handler = events[type];

  if (handler === undefined)
    return false;

  if (typeof handler === 'function') {
    ReflectApply(handler, this, args);
  } else {
    var len = handler.length;
    var listeners = arrayClone(handler, len);
    for (var i = 0; i < len; ++i)
      ReflectApply(listeners[i], this, args);
  }

  return true;
};

function _addListener(target, type, listener, prepend) {
  var m;
  var events;
  var existing;

  checkListener(listener);

  events = target._events;
  if (events === undefined) {
    events = target._events = Object.create(null);
    target._eventsCount = 0;
  } else {
    // To avoid recursion in the case that type === "newListener"! Before
    // adding it to the listeners, first emit "newListener".
    if (events.newListener !== undefined) {
      target.emit('newListener', type,
                  listener.listener ? listener.listener : listener);

      // Re-assign `events` because a newListener handler could have caused the
      // this._events to be assigned to a new object
      events = target._events;
    }
    existing = events[type];
  }

  if (existing === undefined) {
    // Optimize the case of one listener. Don't need the extra array object.
    existing = events[type] = listener;
    ++target._eventsCount;
  } else {
    if (typeof existing === 'function') {
      // Adding the second element, need to change to array.
      existing = events[type] =
        prepend ? [listener, existing] : [existing, listener];
      // If we've already got an array, just append.
    } else if (prepend) {
      existing.unshift(listener);
    } else {
      existing.push(listener);
    }

    // Check for listener leak
    m = _getMaxListeners(target);
    if (m > 0 && existing.length > m && !existing.warned) {
      existing.warned = true;
      // No error code for this since it is a Warning
      // eslint-disable-next-line no-restricted-syntax
      var w = new Error('Possible EventEmitter memory leak detected. ' +
                          existing.length + ' ' + String(type) + ' listeners ' +
                          'added. Use emitter.setMaxListeners() to ' +
                          'increase limit');
      w.name = 'MaxListenersExceededWarning';
      w.emitter = target;
      w.type = type;
      w.count = existing.length;
      ProcessEmitWarning(w);
    }
  }

  return target;
}

EventEmitter.prototype.addListener = function addListener(type, listener) {
  return _addListener(this, type, listener, false);
};

EventEmitter.prototype.on = EventEmitter.prototype.addListener;

EventEmitter.prototype.prependListener =
    function prependListener(type, listener) {
      return _addListener(this, type, listener, true);
    };

function onceWrapper() {
  if (!this.fired) {
    this.target.removeListener(this.type, this.wrapFn);
    this.fired = true;
    if (arguments.length === 0)
      return this.listener.call(this.target);
    return this.listener.apply(this.target, arguments);
  }
}

function _onceWrap(target, type, listener) {
  var state = { fired: false, wrapFn: undefined, target: target, type: type, listener: listener };
  var wrapped = onceWrapper.bind(state);
  wrapped.listener = listener;
  state.wrapFn = wrapped;
  return wrapped;
}

EventEmitter.prototype.once = function once(type, listener) {
  checkListener(listener);
  this.on(type, _onceWrap(this, type, listener));
  return this;
};

EventEmitter.prototype.prependOnceListener =
    function prependOnceListener(type, listener) {
      checkListener(listener);
      this.prependListener(type, _onceWrap(this, type, listener));
      return this;
    };

// Emits a 'removeListener' event if and only if the listener was removed.
EventEmitter.prototype.removeListener =
    function removeListener(type, listener) {
      var list, events, position, i, originalListener;

      checkListener(listener);

      events = this._events;
      if (events === undefined)
        return this;

      list = events[type];
      if (list === undefined)
        return this;

      if (list === listener || list.listener === listener) {
        if (--this._eventsCount === 0)
          this._events = Object.create(null);
        else {
          delete events[type];
          if (events.removeListener)
            this.emit('removeListener', type, list.listener || listener);
        }
      } else if (typeof list !== 'function') {
        position = -1;

        for (i = list.length - 1; i >= 0; i--) {
          if (list[i] === listener || list[i].listener === listener) {
            originalListener = list[i].listener;
            position = i;
            break;
          }
        }

        if (position < 0)
          return this;

        if (position === 0)
          list.shift();
        else {
          spliceOne(list, position);
        }

        if (list.length === 1)
          events[type] = list[0];

        if (events.removeListener !== undefined)
          this.emit('removeListener', type, originalListener || listener);
      }

      return this;
    };

EventEmitter.prototype.off = EventEmitter.prototype.removeListener;

EventEmitter.prototype.removeAllListeners =
    function removeAllListeners(type) {
      var listeners, events, i;

      events = this._events;
      if (events === undefined)
        return this;

      // not listening for removeListener, no need to emit
      if (events.removeListener === undefined) {
        if (arguments.length === 0) {
          this._events = Object.create(null);
          this._eventsCount = 0;
        } else if (events[type] !== undefined) {
          if (--this._eventsCount === 0)
            this._events = Object.create(null);
          else
            delete events[type];
        }
        return this;
      }

      // emit removeListener for all listeners on all events
      if (arguments.length === 0) {
        var keys = Object.keys(events);
        var key;
        for (i = 0; i < keys.length; ++i) {
          key = keys[i];
          if (key === 'removeListener') continue;
          this.removeAllListeners(key);
        }
        this.removeAllListeners('removeListener');
        this._events = Object.create(null);
        this._eventsCount = 0;
        return this;
      }

      listeners = events[type];

      if (typeof listeners === 'function') {
        this.removeListener(type, listeners);
      } else if (listeners !== undefined) {
        // LIFO order
        for (i = listeners.length - 1; i >= 0; i--) {
          this.removeListener(type, listeners[i]);
        }
      }

      return this;
    };

function _listeners(target, type, unwrap) {
  var events = target._events;

  if (events === undefined)
    return [];

  var evlistener = events[type];
  if (evlistener === undefined)
    return [];

  if (typeof evlistener === 'function')
    return unwrap ? [evlistener.listener || evlistener] : [evlistener];

  return unwrap ?
    unwrapListeners(evlistener) : arrayClone(evlistener, evlistener.length);
}

EventEmitter.prototype.listeners = function listeners(type) {
  return _listeners(this, type, true);
};

EventEmitter.prototype.rawListeners = function rawListeners(type) {
  return _listeners(this, type, false);
};

EventEmitter.listenerCount = function(emitter, type) {
  if (typeof emitter.listenerCount === 'function') {
    return emitter.listenerCount(type);
  } else {
    return listenerCount.call(emitter, type);
  }
};

EventEmitter.prototype.listenerCount = listenerCount;
function listenerCount(type) {
  var events = this._events;

  if (events !== undefined) {
    var evlistener = events[type];

    if (typeof evlistener === 'function') {
      return 1;
    } else if (evlistener !== undefined) {
      return evlistener.length;
    }
  }

  return 0;
}

EventEmitter.prototype.eventNames = function eventNames() {
  return this._eventsCount > 0 ? ReflectOwnKeys(this._events) : [];
};

function arrayClone(arr, n) {
  var copy = new Array(n);
  for (var i = 0; i < n; ++i)
    copy[i] = arr[i];
  return copy;
}

function spliceOne(list, index) {
  for (; index + 1 < list.length; index++)
    list[index] = list[index + 1];
  list.pop();
}

function unwrapListeners(arr) {
  var ret = new Array(arr.length);
  for (var i = 0; i < ret.length; ++i) {
    ret[i] = arr[i].listener || arr[i];
  }
  return ret;
}

function once(emitter, name) {
  return new Promise(function (resolve, reject) {
    function errorListener(err) {
      emitter.removeListener(name, resolver);
      reject(err);
    }

    function resolver() {
      if (typeof emitter.removeListener === 'function') {
        emitter.removeListener('error', errorListener);
      }
      resolve([].slice.call(arguments));
    };

    eventTargetAgnosticAddListener(emitter, name, resolver, { once: true });
    if (name !== 'error') {
      addErrorHandlerIfEventEmitter(emitter, errorListener, { once: true });
    }
  });
}

function addErrorHandlerIfEventEmitter(emitter, handler, flags) {
  if (typeof emitter.on === 'function') {
    eventTargetAgnosticAddListener(emitter, 'error', handler, flags);
  }
}

function eventTargetAgnosticAddListener(emitter, name, listener, flags) {
  if (typeof emitter.on === 'function') {
    if (flags.once) {
      emitter.once(name, listener);
    } else {
      emitter.on(name, listener);
    }
  } else if (typeof emitter.addEventListener === 'function') {
    // EventTarget does not have `error` event semantics like Node
    // EventEmitters, we do not listen for `error` events here.
    emitter.addEventListener(name, function wrapListener(arg) {
      // IE does not have builtin `{ once: true }` support so we
      // have to do it manually.
      if (flags.once) {
        emitter.removeEventListener(name, wrapListener);
      }
      listener(arg);
    });
  } else {
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof emitter);
  }
}


/***/ },

/***/ 790
(module, __unused_webpack_exports, __webpack_require__) {

/*!
    localForage -- Offline Storage, Improved
    Version 1.10.0
    https://localforage.github.io/localForage
    (c) 2013-2017 Mozilla, Apache License 2.0
*/
(function(f){if(true){module.exports=f()}else // removed by dead control flow
{ var g; }})(function(){var define,module,exports;return (function e(t,n,r){function s(o,u){if(!n[o]){if(!t[o]){var a=undefined;if(!u&&a)return require(o,!0);if(i)return i(o,!0);var f=new Error("Cannot find module '"+o+"'");throw (f.code="MODULE_NOT_FOUND", f)}var l=n[o]={exports:{}};t[o][0].call(l.exports,function(e){var n=t[o][1][e];return s(n?n:e)},l,l.exports,e,t,n,r)}return n[o].exports}var i=undefined;for(var o=0;o<r.length;o++)s(r[o]);return s})({1:[function(_dereq_,module,exports){
(function (global){
'use strict';
var Mutation = global.MutationObserver || global.WebKitMutationObserver;

var scheduleDrain;

{
  if (Mutation) {
    var called = 0;
    var observer = new Mutation(nextTick);
    var element = global.document.createTextNode('');
    observer.observe(element, {
      characterData: true
    });
    scheduleDrain = function () {
      element.data = (called = ++called % 2);
    };
  } else if (!global.setImmediate && typeof global.MessageChannel !== 'undefined') {
    var channel = new global.MessageChannel();
    channel.port1.onmessage = nextTick;
    scheduleDrain = function () {
      channel.port2.postMessage(0);
    };
  } else if ('document' in global && 'onreadystatechange' in global.document.createElement('script')) {
    scheduleDrain = function () {

      // Create a <script> element; its readystatechange event will be fired asynchronously once it is inserted
      // into the document. Do so, thus queuing up the task. Remember to clean up once it's been called.
      var scriptEl = global.document.createElement('script');
      scriptEl.onreadystatechange = function () {
        nextTick();

        scriptEl.onreadystatechange = null;
        scriptEl.parentNode.removeChild(scriptEl);
        scriptEl = null;
      };
      global.document.documentElement.appendChild(scriptEl);
    };
  } else {
    scheduleDrain = function () {
      setTimeout(nextTick, 0);
    };
  }
}

var draining;
var queue = [];
//named nextTick for less confusing stack traces
function nextTick() {
  draining = true;
  var i, oldQueue;
  var len = queue.length;
  while (len) {
    oldQueue = queue;
    queue = [];
    i = -1;
    while (++i < len) {
      oldQueue[i]();
    }
    len = queue.length;
  }
  draining = false;
}

module.exports = immediate;
function immediate(task) {
  if (queue.push(task) === 1 && !draining) {
    scheduleDrain();
  }
}

}).call(this,typeof __webpack_require__.g !== "undefined" ? __webpack_require__.g : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : {})
},{}],2:[function(_dereq_,module,exports){
'use strict';
var immediate = _dereq_(1);

/* istanbul ignore next */
function INTERNAL() {}

var handlers = {};

var REJECTED = ['REJECTED'];
var FULFILLED = ['FULFILLED'];
var PENDING = ['PENDING'];

module.exports = Promise;

function Promise(resolver) {
  if (typeof resolver !== 'function') {
    throw new TypeError('resolver must be a function');
  }
  this.state = PENDING;
  this.queue = [];
  this.outcome = void 0;
  if (resolver !== INTERNAL) {
    safelyResolveThenable(this, resolver);
  }
}

Promise.prototype["catch"] = function (onRejected) {
  return this.then(null, onRejected);
};
Promise.prototype.then = function (onFulfilled, onRejected) {
  if (typeof onFulfilled !== 'function' && this.state === FULFILLED ||
    typeof onRejected !== 'function' && this.state === REJECTED) {
    return this;
  }
  var promise = new this.constructor(INTERNAL);
  if (this.state !== PENDING) {
    var resolver = this.state === FULFILLED ? onFulfilled : onRejected;
    unwrap(promise, resolver, this.outcome);
  } else {
    this.queue.push(new QueueItem(promise, onFulfilled, onRejected));
  }

  return promise;
};
function QueueItem(promise, onFulfilled, onRejected) {
  this.promise = promise;
  if (typeof onFulfilled === 'function') {
    this.onFulfilled = onFulfilled;
    this.callFulfilled = this.otherCallFulfilled;
  }
  if (typeof onRejected === 'function') {
    this.onRejected = onRejected;
    this.callRejected = this.otherCallRejected;
  }
}
QueueItem.prototype.callFulfilled = function (value) {
  handlers.resolve(this.promise, value);
};
QueueItem.prototype.otherCallFulfilled = function (value) {
  unwrap(this.promise, this.onFulfilled, value);
};
QueueItem.prototype.callRejected = function (value) {
  handlers.reject(this.promise, value);
};
QueueItem.prototype.otherCallRejected = function (value) {
  unwrap(this.promise, this.onRejected, value);
};

function unwrap(promise, func, value) {
  immediate(function () {
    var returnValue;
    try {
      returnValue = func(value);
    } catch (e) {
      return handlers.reject(promise, e);
    }
    if (returnValue === promise) {
      handlers.reject(promise, new TypeError('Cannot resolve promise with itself'));
    } else {
      handlers.resolve(promise, returnValue);
    }
  });
}

handlers.resolve = function (self, value) {
  var result = tryCatch(getThen, value);
  if (result.status === 'error') {
    return handlers.reject(self, result.value);
  }
  var thenable = result.value;

  if (thenable) {
    safelyResolveThenable(self, thenable);
  } else {
    self.state = FULFILLED;
    self.outcome = value;
    var i = -1;
    var len = self.queue.length;
    while (++i < len) {
      self.queue[i].callFulfilled(value);
    }
  }
  return self;
};
handlers.reject = function (self, error) {
  self.state = REJECTED;
  self.outcome = error;
  var i = -1;
  var len = self.queue.length;
  while (++i < len) {
    self.queue[i].callRejected(error);
  }
  return self;
};

function getThen(obj) {
  // Make sure we only access the accessor once as required by the spec
  var then = obj && obj.then;
  if (obj && (typeof obj === 'object' || typeof obj === 'function') && typeof then === 'function') {
    return function appyThen() {
      then.apply(obj, arguments);
    };
  }
}

function safelyResolveThenable(self, thenable) {
  // Either fulfill, reject or reject with error
  var called = false;
  function onError(value) {
    if (called) {
      return;
    }
    called = true;
    handlers.reject(self, value);
  }

  function onSuccess(value) {
    if (called) {
      return;
    }
    called = true;
    handlers.resolve(self, value);
  }

  function tryToUnwrap() {
    thenable(onSuccess, onError);
  }

  var result = tryCatch(tryToUnwrap);
  if (result.status === 'error') {
    onError(result.value);
  }
}

function tryCatch(func, value) {
  var out = {};
  try {
    out.value = func(value);
    out.status = 'success';
  } catch (e) {
    out.status = 'error';
    out.value = e;
  }
  return out;
}

Promise.resolve = resolve;
function resolve(value) {
  if (value instanceof this) {
    return value;
  }
  return handlers.resolve(new this(INTERNAL), value);
}

Promise.reject = reject;
function reject(reason) {
  var promise = new this(INTERNAL);
  return handlers.reject(promise, reason);
}

Promise.all = all;
function all(iterable) {
  var self = this;
  if (Object.prototype.toString.call(iterable) !== '[object Array]') {
    return this.reject(new TypeError('must be an array'));
  }

  var len = iterable.length;
  var called = false;
  if (!len) {
    return this.resolve([]);
  }

  var values = new Array(len);
  var resolved = 0;
  var i = -1;
  var promise = new this(INTERNAL);

  while (++i < len) {
    allResolver(iterable[i], i);
  }
  return promise;
  function allResolver(value, i) {
    self.resolve(value).then(resolveFromAll, function (error) {
      if (!called) {
        called = true;
        handlers.reject(promise, error);
      }
    });
    function resolveFromAll(outValue) {
      values[i] = outValue;
      if (++resolved === len && !called) {
        called = true;
        handlers.resolve(promise, values);
      }
    }
  }
}

Promise.race = race;
function race(iterable) {
  var self = this;
  if (Object.prototype.toString.call(iterable) !== '[object Array]') {
    return this.reject(new TypeError('must be an array'));
  }

  var len = iterable.length;
  var called = false;
  if (!len) {
    return this.resolve([]);
  }

  var i = -1;
  var promise = new this(INTERNAL);

  while (++i < len) {
    resolver(iterable[i]);
  }
  return promise;
  function resolver(value) {
    self.resolve(value).then(function (response) {
      if (!called) {
        called = true;
        handlers.resolve(promise, response);
      }
    }, function (error) {
      if (!called) {
        called = true;
        handlers.reject(promise, error);
      }
    });
  }
}

},{"1":1}],3:[function(_dereq_,module,exports){
(function (global){
'use strict';
if (typeof global.Promise !== 'function') {
  global.Promise = _dereq_(2);
}

}).call(this,typeof __webpack_require__.g !== "undefined" ? __webpack_require__.g : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : {})
},{"2":2}],4:[function(_dereq_,module,exports){
'use strict';

var _typeof = typeof Symbol === "function" && typeof Symbol.iterator === "symbol" ? function (obj) { return typeof obj; } : function (obj) { return obj && typeof Symbol === "function" && obj.constructor === Symbol && obj !== Symbol.prototype ? "symbol" : typeof obj; };

function _classCallCheck(instance, Constructor) { if (!(instance instanceof Constructor)) { throw new TypeError("Cannot call a class as a function"); } }

function getIDB() {
    /* global indexedDB,webkitIndexedDB,mozIndexedDB,OIndexedDB,msIndexedDB */
    try {
        if (typeof indexedDB !== 'undefined') {
            return indexedDB;
        }
        if (typeof webkitIndexedDB !== 'undefined') {
            return webkitIndexedDB;
        }
        if (typeof mozIndexedDB !== 'undefined') {
            return mozIndexedDB;
        }
        if (typeof OIndexedDB !== 'undefined') {
            return OIndexedDB;
        }
        if (typeof msIndexedDB !== 'undefined') {
            return msIndexedDB;
        }
    } catch (e) {
        return;
    }
}

var idb = getIDB();

function isIndexedDBValid() {
    try {
        // Initialize IndexedDB; fall back to vendor-prefixed versions
        // if needed.
        if (!idb || !idb.open) {
            return false;
        }
        // We mimic PouchDB here;
        //
        // We test for openDatabase because IE Mobile identifies itself
        // as Safari. Oh the lulz...
        var isSafari = typeof openDatabase !== 'undefined' && /(Safari|iPhone|iPad|iPod)/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent) && !/BlackBerry/.test(navigator.platform);

        var hasFetch = typeof fetch === 'function' && fetch.toString().indexOf('[native code') !== -1;

        // Safari <10.1 does not meet our requirements for IDB support
        // (see: https://github.com/pouchdb/pouchdb/issues/5572).
        // Safari 10.1 shipped with fetch, we can use that to detect it.
        // Note: this creates issues with `window.fetch` polyfills and
        // overrides; see:
        // https://github.com/localForage/localForage/issues/856
        return (!isSafari || hasFetch) && typeof indexedDB !== 'undefined' &&
        // some outdated implementations of IDB that appear on Samsung
        // and HTC Android devices <4.4 are missing IDBKeyRange
        // See: https://github.com/mozilla/localForage/issues/128
        // See: https://github.com/mozilla/localForage/issues/272
        typeof IDBKeyRange !== 'undefined';
    } catch (e) {
        return false;
    }
}

// Abstracts constructing a Blob object, so it also works in older
// browsers that don't support the native Blob constructor. (i.e.
// old QtWebKit versions, at least).
// Abstracts constructing a Blob object, so it also works in older
// browsers that don't support the native Blob constructor. (i.e.
// old QtWebKit versions, at least).
function createBlob(parts, properties) {
    /* global BlobBuilder,MSBlobBuilder,MozBlobBuilder,WebKitBlobBuilder */
    parts = parts || [];
    properties = properties || {};
    try {
        return new Blob(parts, properties);
    } catch (e) {
        if (e.name !== 'TypeError') {
            throw e;
        }
        var Builder = typeof BlobBuilder !== 'undefined' ? BlobBuilder : typeof MSBlobBuilder !== 'undefined' ? MSBlobBuilder : typeof MozBlobBuilder !== 'undefined' ? MozBlobBuilder : WebKitBlobBuilder;
        var builder = new Builder();
        for (var i = 0; i < parts.length; i += 1) {
            builder.append(parts[i]);
        }
        return builder.getBlob(properties.type);
    }
}

// This is CommonJS because lie is an external dependency, so Rollup
// can just ignore it.
if (typeof Promise === 'undefined') {
    // In the "nopromises" build this will just throw if you don't have
    // a global promise object, but it would throw anyway later.
    _dereq_(3);
}
var Promise$1 = Promise;

function executeCallback(promise, callback) {
    if (callback) {
        promise.then(function (result) {
            callback(null, result);
        }, function (error) {
            callback(error);
        });
    }
}

function executeTwoCallbacks(promise, callback, errorCallback) {
    if (typeof callback === 'function') {
        promise.then(callback);
    }

    if (typeof errorCallback === 'function') {
        promise["catch"](errorCallback);
    }
}

function normalizeKey(key) {
    // Cast the key to a string, as that's all we can set as a key.
    if (typeof key !== 'string') {
        console.warn(key + ' used as a key, but it is not a string.');
        key = String(key);
    }

    return key;
}

function getCallback() {
    if (arguments.length && typeof arguments[arguments.length - 1] === 'function') {
        return arguments[arguments.length - 1];
    }
}

// Some code originally from async_storage.js in
// [Gaia](https://github.com/mozilla-b2g/gaia).

var DETECT_BLOB_SUPPORT_STORE = 'local-forage-detect-blob-support';
var supportsBlobs = void 0;
var dbContexts = {};
var toString = Object.prototype.toString;

// Transaction Modes
var READ_ONLY = 'readonly';
var READ_WRITE = 'readwrite';

// Transform a binary string to an array buffer, because otherwise
// weird stuff happens when you try to work with the binary string directly.
// It is known.
// From http://stackoverflow.com/questions/14967647/ (continues on next line)
// encode-decode-image-with-base64-breaks-image (2013-04-21)
function _binStringToArrayBuffer(bin) {
    var length = bin.length;
    var buf = new ArrayBuffer(length);
    var arr = new Uint8Array(buf);
    for (var i = 0; i < length; i++) {
        arr[i] = bin.charCodeAt(i);
    }
    return buf;
}

//
// Blobs are not supported in all versions of IndexedDB, notably
// Chrome <37 and Android <5. In those versions, storing a blob will throw.
//
// Various other blob bugs exist in Chrome v37-42 (inclusive).
// Detecting them is expensive and confusing to users, and Chrome 37-42
// is at very low usage worldwide, so we do a hacky userAgent check instead.
//
// content-type bug: https://code.google.com/p/chromium/issues/detail?id=408120
// 404 bug: https://code.google.com/p/chromium/issues/detail?id=447916
// FileReader bug: https://code.google.com/p/chromium/issues/detail?id=447836
//
// Code borrowed from PouchDB. See:
// https://github.com/pouchdb/pouchdb/blob/master/packages/node_modules/pouchdb-adapter-idb/src/blobSupport.js
//
function _checkBlobSupportWithoutCaching(idb) {
    return new Promise$1(function (resolve) {
        var txn = idb.transaction(DETECT_BLOB_SUPPORT_STORE, READ_WRITE);
        var blob = createBlob(['']);
        txn.objectStore(DETECT_BLOB_SUPPORT_STORE).put(blob, 'key');

        txn.onabort = function (e) {
            // If the transaction aborts now its due to not being able to
            // write to the database, likely due to the disk being full
            e.preventDefault();
            e.stopPropagation();
            resolve(false);
        };

        txn.oncomplete = function () {
            var matchedChrome = navigator.userAgent.match(/Chrome\/(\d+)/);
            var matchedEdge = navigator.userAgent.match(/Edge\//);
            // MS Edge pretends to be Chrome 42:
            // https://msdn.microsoft.com/en-us/library/hh869301%28v=vs.85%29.aspx
            resolve(matchedEdge || !matchedChrome || parseInt(matchedChrome[1], 10) >= 43);
        };
    })["catch"](function () {
        return false; // error, so assume unsupported
    });
}

function _checkBlobSupport(idb) {
    if (typeof supportsBlobs === 'boolean') {
        return Promise$1.resolve(supportsBlobs);
    }
    return _checkBlobSupportWithoutCaching(idb).then(function (value) {
        supportsBlobs = value;
        return supportsBlobs;
    });
}

function _deferReadiness(dbInfo) {
    var dbContext = dbContexts[dbInfo.name];

    // Create a deferred object representing the current database operation.
    var deferredOperation = {};

    deferredOperation.promise = new Promise$1(function (resolve, reject) {
        deferredOperation.resolve = resolve;
        deferredOperation.reject = reject;
    });

    // Enqueue the deferred operation.
    dbContext.deferredOperations.push(deferredOperation);

    // Chain its promise to the database readiness.
    if (!dbContext.dbReady) {
        dbContext.dbReady = deferredOperation.promise;
    } else {
        dbContext.dbReady = dbContext.dbReady.then(function () {
            return deferredOperation.promise;
        });
    }
}

function _advanceReadiness(dbInfo) {
    var dbContext = dbContexts[dbInfo.name];

    // Dequeue a deferred operation.
    var deferredOperation = dbContext.deferredOperations.pop();

    // Resolve its promise (which is part of the database readiness
    // chain of promises).
    if (deferredOperation) {
        deferredOperation.resolve();
        return deferredOperation.promise;
    }
}

function _rejectReadiness(dbInfo, err) {
    var dbContext = dbContexts[dbInfo.name];

    // Dequeue a deferred operation.
    var deferredOperation = dbContext.deferredOperations.pop();

    // Reject its promise (which is part of the database readiness
    // chain of promises).
    if (deferredOperation) {
        deferredOperation.reject(err);
        return deferredOperation.promise;
    }
}

function _getConnection(dbInfo, upgradeNeeded) {
    return new Promise$1(function (resolve, reject) {
        dbContexts[dbInfo.name] = dbContexts[dbInfo.name] || createDbContext();

        if (dbInfo.db) {
            if (upgradeNeeded) {
                _deferReadiness(dbInfo);
                dbInfo.db.close();
            } else {
                return resolve(dbInfo.db);
            }
        }

        var dbArgs = [dbInfo.name];

        if (upgradeNeeded) {
            dbArgs.push(dbInfo.version);
        }

        var openreq = idb.open.apply(idb, dbArgs);

        if (upgradeNeeded) {
            openreq.onupgradeneeded = function (e) {
                var db = openreq.result;
                try {
                    db.createObjectStore(dbInfo.storeName);
                    if (e.oldVersion <= 1) {
                        // Added when support for blob shims was added
                        db.createObjectStore(DETECT_BLOB_SUPPORT_STORE);
                    }
                } catch (ex) {
                    if (ex.name === 'ConstraintError') {
                        console.warn('The database "' + dbInfo.name + '"' + ' has been upgraded from version ' + e.oldVersion + ' to version ' + e.newVersion + ', but the storage "' + dbInfo.storeName + '" already exists.');
                    } else {
                        throw ex;
                    }
                }
            };
        }

        openreq.onerror = function (e) {
            e.preventDefault();
            reject(openreq.error);
        };

        openreq.onsuccess = function () {
            var db = openreq.result;
            db.onversionchange = function (e) {
                // Triggered when the database is modified (e.g. adding an objectStore) or
                // deleted (even when initiated by other sessions in different tabs).
                // Closing the connection here prevents those operations from being blocked.
                // If the database is accessed again later by this instance, the connection
                // will be reopened or the database recreated as needed.
                e.target.close();
            };
            resolve(db);
            _advanceReadiness(dbInfo);
        };
    });
}

function _getOriginalConnection(dbInfo) {
    return _getConnection(dbInfo, false);
}

function _getUpgradedConnection(dbInfo) {
    return _getConnection(dbInfo, true);
}

function _isUpgradeNeeded(dbInfo, defaultVersion) {
    if (!dbInfo.db) {
        return true;
    }

    var isNewStore = !dbInfo.db.objectStoreNames.contains(dbInfo.storeName);
    var isDowngrade = dbInfo.version < dbInfo.db.version;
    var isUpgrade = dbInfo.version > dbInfo.db.version;

    if (isDowngrade) {
        // If the version is not the default one
        // then warn for impossible downgrade.
        if (dbInfo.version !== defaultVersion) {
            console.warn('The database "' + dbInfo.name + '"' + " can't be downgraded from version " + dbInfo.db.version + ' to version ' + dbInfo.version + '.');
        }
        // Align the versions to prevent errors.
        dbInfo.version = dbInfo.db.version;
    }

    if (isUpgrade || isNewStore) {
        // If the store is new then increment the version (if needed).
        // This will trigger an "upgradeneeded" event which is required
        // for creating a store.
        if (isNewStore) {
            var incVersion = dbInfo.db.version + 1;
            if (incVersion > dbInfo.version) {
                dbInfo.version = incVersion;
            }
        }

        return true;
    }

    return false;
}

// encode a blob for indexeddb engines that don't support blobs
function _encodeBlob(blob) {
    return new Promise$1(function (resolve, reject) {
        var reader = new FileReader();
        reader.onerror = reject;
        reader.onloadend = function (e) {
            var base64 = btoa(e.target.result || '');
            resolve({
                __local_forage_encoded_blob: true,
                data: base64,
                type: blob.type
            });
        };
        reader.readAsBinaryString(blob);
    });
}

// decode an encoded blob
function _decodeBlob(encodedBlob) {
    var arrayBuff = _binStringToArrayBuffer(atob(encodedBlob.data));
    return createBlob([arrayBuff], { type: encodedBlob.type });
}

// is this one of our fancy encoded blobs?
function _isEncodedBlob(value) {
    return value && value.__local_forage_encoded_blob;
}

// Specialize the default `ready()` function by making it dependent
// on the current database operations. Thus, the driver will be actually
// ready when it's been initialized (default) *and* there are no pending
// operations on the database (initiated by some other instances).
function _fullyReady(callback) {
    var self = this;

    var promise = self._initReady().then(function () {
        var dbContext = dbContexts[self._dbInfo.name];

        if (dbContext && dbContext.dbReady) {
            return dbContext.dbReady;
        }
    });

    executeTwoCallbacks(promise, callback, callback);
    return promise;
}

// Try to establish a new db connection to replace the
// current one which is broken (i.e. experiencing
// InvalidStateError while creating a transaction).
function _tryReconnect(dbInfo) {
    _deferReadiness(dbInfo);

    var dbContext = dbContexts[dbInfo.name];
    var forages = dbContext.forages;

    for (var i = 0; i < forages.length; i++) {
        var forage = forages[i];
        if (forage._dbInfo.db) {
            forage._dbInfo.db.close();
            forage._dbInfo.db = null;
        }
    }
    dbInfo.db = null;

    return _getOriginalConnection(dbInfo).then(function (db) {
        dbInfo.db = db;
        if (_isUpgradeNeeded(dbInfo)) {
            // Reopen the database for upgrading.
            return _getUpgradedConnection(dbInfo);
        }
        return db;
    }).then(function (db) {
        // store the latest db reference
        // in case the db was upgraded
        dbInfo.db = dbContext.db = db;
        for (var i = 0; i < forages.length; i++) {
            forages[i]._dbInfo.db = db;
        }
    })["catch"](function (err) {
        _rejectReadiness(dbInfo, err);
        throw err;
    });
}

// FF doesn't like Promises (micro-tasks) and IDDB store operations,
// so we have to do it with callbacks
function createTransaction(dbInfo, mode, callback, retries) {
    if (retries === undefined) {
        retries = 1;
    }

    try {
        var tx = dbInfo.db.transaction(dbInfo.storeName, mode);
        callback(null, tx);
    } catch (err) {
        if (retries > 0 && (!dbInfo.db || err.name === 'InvalidStateError' || err.name === 'NotFoundError')) {
            return Promise$1.resolve().then(function () {
                if (!dbInfo.db || err.name === 'NotFoundError' && !dbInfo.db.objectStoreNames.contains(dbInfo.storeName) && dbInfo.version <= dbInfo.db.version) {
                    // increase the db version, to create the new ObjectStore
                    if (dbInfo.db) {
                        dbInfo.version = dbInfo.db.version + 1;
                    }
                    // Reopen the database for upgrading.
                    return _getUpgradedConnection(dbInfo);
                }
            }).then(function () {
                return _tryReconnect(dbInfo).then(function () {
                    createTransaction(dbInfo, mode, callback, retries - 1);
                });
            })["catch"](callback);
        }

        callback(err);
    }
}

function createDbContext() {
    return {
        // Running localForages sharing a database.
        forages: [],
        // Shared database.
        db: null,
        // Database readiness (promise).
        dbReady: null,
        // Deferred operations on the database.
        deferredOperations: []
    };
}

// Open the IndexedDB database (automatically creates one if one didn't
// previously exist), using any options set in the config.
function _initStorage(options) {
    var self = this;
    var dbInfo = {
        db: null
    };

    if (options) {
        for (var i in options) {
            dbInfo[i] = options[i];
        }
    }

    // Get the current context of the database;
    var dbContext = dbContexts[dbInfo.name];

    // ...or create a new context.
    if (!dbContext) {
        dbContext = createDbContext();
        // Register the new context in the global container.
        dbContexts[dbInfo.name] = dbContext;
    }

    // Register itself as a running localForage in the current context.
    dbContext.forages.push(self);

    // Replace the default `ready()` function with the specialized one.
    if (!self._initReady) {
        self._initReady = self.ready;
        self.ready = _fullyReady;
    }

    // Create an array of initialization states of the related localForages.
    var initPromises = [];

    function ignoreErrors() {
        // Don't handle errors here,
        // just makes sure related localForages aren't pending.
        return Promise$1.resolve();
    }

    for (var j = 0; j < dbContext.forages.length; j++) {
        var forage = dbContext.forages[j];
        if (forage !== self) {
            // Don't wait for itself...
            initPromises.push(forage._initReady()["catch"](ignoreErrors));
        }
    }

    // Take a snapshot of the related localForages.
    var forages = dbContext.forages.slice(0);

    // Initialize the connection process only when
    // all the related localForages aren't pending.
    return Promise$1.all(initPromises).then(function () {
        dbInfo.db = dbContext.db;
        // Get the connection or open a new one without upgrade.
        return _getOriginalConnection(dbInfo);
    }).then(function (db) {
        dbInfo.db = db;
        if (_isUpgradeNeeded(dbInfo, self._defaultConfig.version)) {
            // Reopen the database for upgrading.
            return _getUpgradedConnection(dbInfo);
        }
        return db;
    }).then(function (db) {
        dbInfo.db = dbContext.db = db;
        self._dbInfo = dbInfo;
        // Share the final connection amongst related localForages.
        for (var k = 0; k < forages.length; k++) {
            var forage = forages[k];
            if (forage !== self) {
                // Self is already up-to-date.
                forage._dbInfo.db = dbInfo.db;
                forage._dbInfo.version = dbInfo.version;
            }
        }
    });
}

function getItem(key, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            createTransaction(self._dbInfo, READ_ONLY, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);
                    var req = store.get(key);

                    req.onsuccess = function () {
                        var value = req.result;
                        if (value === undefined) {
                            value = null;
                        }
                        if (_isEncodedBlob(value)) {
                            value = _decodeBlob(value);
                        }
                        resolve(value);
                    };

                    req.onerror = function () {
                        reject(req.error);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

// Iterate over all items stored in database.
function iterate(iterator, callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            createTransaction(self._dbInfo, READ_ONLY, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);
                    var req = store.openCursor();
                    var iterationNumber = 1;

                    req.onsuccess = function () {
                        var cursor = req.result;

                        if (cursor) {
                            var value = cursor.value;
                            if (_isEncodedBlob(value)) {
                                value = _decodeBlob(value);
                            }
                            var result = iterator(value, cursor.key, iterationNumber++);

                            // when the iterator callback returns any
                            // (non-`undefined`) value, then we stop
                            // the iteration immediately
                            if (result !== void 0) {
                                resolve(result);
                            } else {
                                cursor["continue"]();
                            }
                        } else {
                            resolve();
                        }
                    };

                    req.onerror = function () {
                        reject(req.error);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);

    return promise;
}

function setItem(key, value, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = new Promise$1(function (resolve, reject) {
        var dbInfo;
        self.ready().then(function () {
            dbInfo = self._dbInfo;
            if (toString.call(value) === '[object Blob]') {
                return _checkBlobSupport(dbInfo.db).then(function (blobSupport) {
                    if (blobSupport) {
                        return value;
                    }
                    return _encodeBlob(value);
                });
            }
            return value;
        }).then(function (value) {
            createTransaction(self._dbInfo, READ_WRITE, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);

                    // The reason we don't _save_ null is because IE 10 does
                    // not support saving the `null` type in IndexedDB. How
                    // ironic, given the bug below!
                    // See: https://github.com/mozilla/localForage/issues/161
                    if (value === null) {
                        value = undefined;
                    }

                    var req = store.put(value, key);

                    transaction.oncomplete = function () {
                        // Cast to undefined so the value passed to
                        // callback/promise is the same as what one would get out
                        // of `getItem()` later. This leads to some weirdness
                        // (setItem('foo', undefined) will return `null`), but
                        // it's not my fault localStorage is our baseline and that
                        // it's weird.
                        if (value === undefined) {
                            value = null;
                        }

                        resolve(value);
                    };
                    transaction.onabort = transaction.onerror = function () {
                        var err = req.error ? req.error : req.transaction.error;
                        reject(err);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function removeItem(key, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            createTransaction(self._dbInfo, READ_WRITE, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);
                    // We use a Grunt task to make this safe for IE and some
                    // versions of Android (including those used by Cordova).
                    // Normally IE won't like `.delete()` and will insist on
                    // using `['delete']()`, but we have a build step that
                    // fixes this for us now.
                    var req = store["delete"](key);
                    transaction.oncomplete = function () {
                        resolve();
                    };

                    transaction.onerror = function () {
                        reject(req.error);
                    };

                    // The request will be also be aborted if we've exceeded our storage
                    // space.
                    transaction.onabort = function () {
                        var err = req.error ? req.error : req.transaction.error;
                        reject(err);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function clear(callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            createTransaction(self._dbInfo, READ_WRITE, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);
                    var req = store.clear();

                    transaction.oncomplete = function () {
                        resolve();
                    };

                    transaction.onabort = transaction.onerror = function () {
                        var err = req.error ? req.error : req.transaction.error;
                        reject(err);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function length(callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            createTransaction(self._dbInfo, READ_ONLY, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);
                    var req = store.count();

                    req.onsuccess = function () {
                        resolve(req.result);
                    };

                    req.onerror = function () {
                        reject(req.error);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function key(n, callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        if (n < 0) {
            resolve(null);

            return;
        }

        self.ready().then(function () {
            createTransaction(self._dbInfo, READ_ONLY, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);
                    var advanced = false;
                    var req = store.openKeyCursor();

                    req.onsuccess = function () {
                        var cursor = req.result;
                        if (!cursor) {
                            // this means there weren't enough keys
                            resolve(null);

                            return;
                        }

                        if (n === 0) {
                            // We have the first key, return it if that's what they
                            // wanted.
                            resolve(cursor.key);
                        } else {
                            if (!advanced) {
                                // Otherwise, ask the cursor to skip ahead n
                                // records.
                                advanced = true;
                                cursor.advance(n);
                            } else {
                                // When we get here, we've got the nth key.
                                resolve(cursor.key);
                            }
                        }
                    };

                    req.onerror = function () {
                        reject(req.error);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function keys(callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            createTransaction(self._dbInfo, READ_ONLY, function (err, transaction) {
                if (err) {
                    return reject(err);
                }

                try {
                    var store = transaction.objectStore(self._dbInfo.storeName);
                    var req = store.openKeyCursor();
                    var keys = [];

                    req.onsuccess = function () {
                        var cursor = req.result;

                        if (!cursor) {
                            resolve(keys);
                            return;
                        }

                        keys.push(cursor.key);
                        cursor["continue"]();
                    };

                    req.onerror = function () {
                        reject(req.error);
                    };
                } catch (e) {
                    reject(e);
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function dropInstance(options, callback) {
    callback = getCallback.apply(this, arguments);

    var currentConfig = this.config();
    options = typeof options !== 'function' && options || {};
    if (!options.name) {
        options.name = options.name || currentConfig.name;
        options.storeName = options.storeName || currentConfig.storeName;
    }

    var self = this;
    var promise;
    if (!options.name) {
        promise = Promise$1.reject('Invalid arguments');
    } else {
        var isCurrentDb = options.name === currentConfig.name && self._dbInfo.db;

        var dbPromise = isCurrentDb ? Promise$1.resolve(self._dbInfo.db) : _getOriginalConnection(options).then(function (db) {
            var dbContext = dbContexts[options.name];
            var forages = dbContext.forages;
            dbContext.db = db;
            for (var i = 0; i < forages.length; i++) {
                forages[i]._dbInfo.db = db;
            }
            return db;
        });

        if (!options.storeName) {
            promise = dbPromise.then(function (db) {
                _deferReadiness(options);

                var dbContext = dbContexts[options.name];
                var forages = dbContext.forages;

                db.close();
                for (var i = 0; i < forages.length; i++) {
                    var forage = forages[i];
                    forage._dbInfo.db = null;
                }

                var dropDBPromise = new Promise$1(function (resolve, reject) {
                    var req = idb.deleteDatabase(options.name);

                    req.onerror = function () {
                        var db = req.result;
                        if (db) {
                            db.close();
                        }
                        reject(req.error);
                    };

                    req.onblocked = function () {
                        // Closing all open connections in onversionchange handler should prevent this situation, but if
                        // we do get here, it just means the request remains pending - eventually it will succeed or error
                        console.warn('dropInstance blocked for database "' + options.name + '" until all open connections are closed');
                    };

                    req.onsuccess = function () {
                        var db = req.result;
                        if (db) {
                            db.close();
                        }
                        resolve(db);
                    };
                });

                return dropDBPromise.then(function (db) {
                    dbContext.db = db;
                    for (var i = 0; i < forages.length; i++) {
                        var _forage = forages[i];
                        _advanceReadiness(_forage._dbInfo);
                    }
                })["catch"](function (err) {
                    (_rejectReadiness(options, err) || Promise$1.resolve())["catch"](function () {});
                    throw err;
                });
            });
        } else {
            promise = dbPromise.then(function (db) {
                if (!db.objectStoreNames.contains(options.storeName)) {
                    return;
                }

                var newVersion = db.version + 1;

                _deferReadiness(options);

                var dbContext = dbContexts[options.name];
                var forages = dbContext.forages;

                db.close();
                for (var i = 0; i < forages.length; i++) {
                    var forage = forages[i];
                    forage._dbInfo.db = null;
                    forage._dbInfo.version = newVersion;
                }

                var dropObjectPromise = new Promise$1(function (resolve, reject) {
                    var req = idb.open(options.name, newVersion);

                    req.onerror = function (err) {
                        var db = req.result;
                        db.close();
                        reject(err);
                    };

                    req.onupgradeneeded = function () {
                        var db = req.result;
                        db.deleteObjectStore(options.storeName);
                    };

                    req.onsuccess = function () {
                        var db = req.result;
                        db.close();
                        resolve(db);
                    };
                });

                return dropObjectPromise.then(function (db) {
                    dbContext.db = db;
                    for (var j = 0; j < forages.length; j++) {
                        var _forage2 = forages[j];
                        _forage2._dbInfo.db = db;
                        _advanceReadiness(_forage2._dbInfo);
                    }
                })["catch"](function (err) {
                    (_rejectReadiness(options, err) || Promise$1.resolve())["catch"](function () {});
                    throw err;
                });
            });
        }
    }

    executeCallback(promise, callback);
    return promise;
}

var asyncStorage = {
    _driver: 'asyncStorage',
    _initStorage: _initStorage,
    _support: isIndexedDBValid(),
    iterate: iterate,
    getItem: getItem,
    setItem: setItem,
    removeItem: removeItem,
    clear: clear,
    length: length,
    key: key,
    keys: keys,
    dropInstance: dropInstance
};

function isWebSQLValid() {
    return typeof openDatabase === 'function';
}

// Sadly, the best way to save binary data in WebSQL/localStorage is serializing
// it to Base64, so this is how we store it to prevent very strange errors with less
// verbose ways of binary <-> string data storage.
var BASE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

var BLOB_TYPE_PREFIX = '~~local_forage_type~';
var BLOB_TYPE_PREFIX_REGEX = /^~~local_forage_type~([^~]+)~/;

var SERIALIZED_MARKER = '__lfsc__:';
var SERIALIZED_MARKER_LENGTH = SERIALIZED_MARKER.length;

// OMG the serializations!
var TYPE_ARRAYBUFFER = 'arbf';
var TYPE_BLOB = 'blob';
var TYPE_INT8ARRAY = 'si08';
var TYPE_UINT8ARRAY = 'ui08';
var TYPE_UINT8CLAMPEDARRAY = 'uic8';
var TYPE_INT16ARRAY = 'si16';
var TYPE_INT32ARRAY = 'si32';
var TYPE_UINT16ARRAY = 'ur16';
var TYPE_UINT32ARRAY = 'ui32';
var TYPE_FLOAT32ARRAY = 'fl32';
var TYPE_FLOAT64ARRAY = 'fl64';
var TYPE_SERIALIZED_MARKER_LENGTH = SERIALIZED_MARKER_LENGTH + TYPE_ARRAYBUFFER.length;

var toString$1 = Object.prototype.toString;

function stringToBuffer(serializedString) {
    // Fill the string into a ArrayBuffer.
    var bufferLength = serializedString.length * 0.75;
    var len = serializedString.length;
    var i;
    var p = 0;
    var encoded1, encoded2, encoded3, encoded4;

    if (serializedString[serializedString.length - 1] === '=') {
        bufferLength--;
        if (serializedString[serializedString.length - 2] === '=') {
            bufferLength--;
        }
    }

    var buffer = new ArrayBuffer(bufferLength);
    var bytes = new Uint8Array(buffer);

    for (i = 0; i < len; i += 4) {
        encoded1 = BASE_CHARS.indexOf(serializedString[i]);
        encoded2 = BASE_CHARS.indexOf(serializedString[i + 1]);
        encoded3 = BASE_CHARS.indexOf(serializedString[i + 2]);
        encoded4 = BASE_CHARS.indexOf(serializedString[i + 3]);

        /*jslint bitwise: true */
        bytes[p++] = encoded1 << 2 | encoded2 >> 4;
        bytes[p++] = (encoded2 & 15) << 4 | encoded3 >> 2;
        bytes[p++] = (encoded3 & 3) << 6 | encoded4 & 63;
    }
    return buffer;
}

// Converts a buffer to a string to store, serialized, in the backend
// storage library.
function bufferToString(buffer) {
    // base64-arraybuffer
    var bytes = new Uint8Array(buffer);
    var base64String = '';
    var i;

    for (i = 0; i < bytes.length; i += 3) {
        /*jslint bitwise: true */
        base64String += BASE_CHARS[bytes[i] >> 2];
        base64String += BASE_CHARS[(bytes[i] & 3) << 4 | bytes[i + 1] >> 4];
        base64String += BASE_CHARS[(bytes[i + 1] & 15) << 2 | bytes[i + 2] >> 6];
        base64String += BASE_CHARS[bytes[i + 2] & 63];
    }

    if (bytes.length % 3 === 2) {
        base64String = base64String.substring(0, base64String.length - 1) + '=';
    } else if (bytes.length % 3 === 1) {
        base64String = base64String.substring(0, base64String.length - 2) + '==';
    }

    return base64String;
}

// Serialize a value, afterwards executing a callback (which usually
// instructs the `setItem()` callback/promise to be executed). This is how
// we store binary data with localStorage.
function serialize(value, callback) {
    var valueType = '';
    if (value) {
        valueType = toString$1.call(value);
    }

    // Cannot use `value instanceof ArrayBuffer` or such here, as these
    // checks fail when running the tests using casper.js...
    //
    // TODO: See why those tests fail and use a better solution.
    if (value && (valueType === '[object ArrayBuffer]' || value.buffer && toString$1.call(value.buffer) === '[object ArrayBuffer]')) {
        // Convert binary arrays to a string and prefix the string with
        // a special marker.
        var buffer;
        var marker = SERIALIZED_MARKER;

        if (value instanceof ArrayBuffer) {
            buffer = value;
            marker += TYPE_ARRAYBUFFER;
        } else {
            buffer = value.buffer;

            if (valueType === '[object Int8Array]') {
                marker += TYPE_INT8ARRAY;
            } else if (valueType === '[object Uint8Array]') {
                marker += TYPE_UINT8ARRAY;
            } else if (valueType === '[object Uint8ClampedArray]') {
                marker += TYPE_UINT8CLAMPEDARRAY;
            } else if (valueType === '[object Int16Array]') {
                marker += TYPE_INT16ARRAY;
            } else if (valueType === '[object Uint16Array]') {
                marker += TYPE_UINT16ARRAY;
            } else if (valueType === '[object Int32Array]') {
                marker += TYPE_INT32ARRAY;
            } else if (valueType === '[object Uint32Array]') {
                marker += TYPE_UINT32ARRAY;
            } else if (valueType === '[object Float32Array]') {
                marker += TYPE_FLOAT32ARRAY;
            } else if (valueType === '[object Float64Array]') {
                marker += TYPE_FLOAT64ARRAY;
            } else {
                callback(new Error('Failed to get type for BinaryArray'));
            }
        }

        callback(marker + bufferToString(buffer));
    } else if (valueType === '[object Blob]') {
        // Conver the blob to a binaryArray and then to a string.
        var fileReader = new FileReader();

        fileReader.onload = function () {
            // Backwards-compatible prefix for the blob type.
            var str = BLOB_TYPE_PREFIX + value.type + '~' + bufferToString(this.result);

            callback(SERIALIZED_MARKER + TYPE_BLOB + str);
        };

        fileReader.readAsArrayBuffer(value);
    } else {
        try {
            callback(JSON.stringify(value));
        } catch (e) {
            console.error("Couldn't convert value into a JSON string: ", value);

            callback(null, e);
        }
    }
}

// Deserialize data we've inserted into a value column/field. We place
// special markers into our strings to mark them as encoded; this isn't
// as nice as a meta field, but it's the only sane thing we can do whilst
// keeping localStorage support intact.
//
// Oftentimes this will just deserialize JSON content, but if we have a
// special marker (SERIALIZED_MARKER, defined above), we will extract
// some kind of arraybuffer/binary data/typed array out of the string.
function deserialize(value) {
    // If we haven't marked this string as being specially serialized (i.e.
    // something other than serialized JSON), we can just return it and be
    // done with it.
    if (value.substring(0, SERIALIZED_MARKER_LENGTH) !== SERIALIZED_MARKER) {
        return JSON.parse(value);
    }

    // The following code deals with deserializing some kind of Blob or
    // TypedArray. First we separate out the type of data we're dealing
    // with from the data itself.
    var serializedString = value.substring(TYPE_SERIALIZED_MARKER_LENGTH);
    var type = value.substring(SERIALIZED_MARKER_LENGTH, TYPE_SERIALIZED_MARKER_LENGTH);

    var blobType;
    // Backwards-compatible blob type serialization strategy.
    // DBs created with older versions of localForage will simply not have the blob type.
    if (type === TYPE_BLOB && BLOB_TYPE_PREFIX_REGEX.test(serializedString)) {
        var matcher = serializedString.match(BLOB_TYPE_PREFIX_REGEX);
        blobType = matcher[1];
        serializedString = serializedString.substring(matcher[0].length);
    }
    var buffer = stringToBuffer(serializedString);

    // Return the right type based on the code/type set during
    // serialization.
    switch (type) {
        case TYPE_ARRAYBUFFER:
            return buffer;
        case TYPE_BLOB:
            return createBlob([buffer], { type: blobType });
        case TYPE_INT8ARRAY:
            return new Int8Array(buffer);
        case TYPE_UINT8ARRAY:
            return new Uint8Array(buffer);
        case TYPE_UINT8CLAMPEDARRAY:
            return new Uint8ClampedArray(buffer);
        case TYPE_INT16ARRAY:
            return new Int16Array(buffer);
        case TYPE_UINT16ARRAY:
            return new Uint16Array(buffer);
        case TYPE_INT32ARRAY:
            return new Int32Array(buffer);
        case TYPE_UINT32ARRAY:
            return new Uint32Array(buffer);
        case TYPE_FLOAT32ARRAY:
            return new Float32Array(buffer);
        case TYPE_FLOAT64ARRAY:
            return new Float64Array(buffer);
        default:
            throw new Error('Unkown type: ' + type);
    }
}

var localforageSerializer = {
    serialize: serialize,
    deserialize: deserialize,
    stringToBuffer: stringToBuffer,
    bufferToString: bufferToString
};

/*
 * Includes code from:
 *
 * base64-arraybuffer
 * https://github.com/niklasvh/base64-arraybuffer
 *
 * Copyright (c) 2012 Niklas von Hertzen
 * Licensed under the MIT license.
 */

function createDbTable(t, dbInfo, callback, errorCallback) {
    t.executeSql('CREATE TABLE IF NOT EXISTS ' + dbInfo.storeName + ' ' + '(id INTEGER PRIMARY KEY, key unique, value)', [], callback, errorCallback);
}

// Open the WebSQL database (automatically creates one if one didn't
// previously exist), using any options set in the config.
function _initStorage$1(options) {
    var self = this;
    var dbInfo = {
        db: null
    };

    if (options) {
        for (var i in options) {
            dbInfo[i] = typeof options[i] !== 'string' ? options[i].toString() : options[i];
        }
    }

    var dbInfoPromise = new Promise$1(function (resolve, reject) {
        // Open the database; the openDatabase API will automatically
        // create it for us if it doesn't exist.
        try {
            dbInfo.db = openDatabase(dbInfo.name, String(dbInfo.version), dbInfo.description, dbInfo.size);
        } catch (e) {
            return reject(e);
        }

        // Create our key/value table if it doesn't exist.
        dbInfo.db.transaction(function (t) {
            createDbTable(t, dbInfo, function () {
                self._dbInfo = dbInfo;
                resolve();
            }, function (t, error) {
                reject(error);
            });
        }, reject);
    });

    dbInfo.serializer = localforageSerializer;
    return dbInfoPromise;
}

function tryExecuteSql(t, dbInfo, sqlStatement, args, callback, errorCallback) {
    t.executeSql(sqlStatement, args, callback, function (t, error) {
        if (error.code === error.SYNTAX_ERR) {
            t.executeSql('SELECT name FROM sqlite_master ' + "WHERE type='table' AND name = ?", [dbInfo.storeName], function (t, results) {
                if (!results.rows.length) {
                    // if the table is missing (was deleted)
                    // re-create it table and retry
                    createDbTable(t, dbInfo, function () {
                        t.executeSql(sqlStatement, args, callback, errorCallback);
                    }, errorCallback);
                } else {
                    errorCallback(t, error);
                }
            }, errorCallback);
        } else {
            errorCallback(t, error);
        }
    }, errorCallback);
}

function getItem$1(key, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            var dbInfo = self._dbInfo;
            dbInfo.db.transaction(function (t) {
                tryExecuteSql(t, dbInfo, 'SELECT * FROM ' + dbInfo.storeName + ' WHERE key = ? LIMIT 1', [key], function (t, results) {
                    var result = results.rows.length ? results.rows.item(0).value : null;

                    // Check to see if this is serialized content we need to
                    // unpack.
                    if (result) {
                        result = dbInfo.serializer.deserialize(result);
                    }

                    resolve(result);
                }, function (t, error) {
                    reject(error);
                });
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function iterate$1(iterator, callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            var dbInfo = self._dbInfo;

            dbInfo.db.transaction(function (t) {
                tryExecuteSql(t, dbInfo, 'SELECT * FROM ' + dbInfo.storeName, [], function (t, results) {
                    var rows = results.rows;
                    var length = rows.length;

                    for (var i = 0; i < length; i++) {
                        var item = rows.item(i);
                        var result = item.value;

                        // Check to see if this is serialized content
                        // we need to unpack.
                        if (result) {
                            result = dbInfo.serializer.deserialize(result);
                        }

                        result = iterator(result, item.key, i + 1);

                        // void(0) prevents problems with redefinition
                        // of `undefined`.
                        if (result !== void 0) {
                            resolve(result);
                            return;
                        }
                    }

                    resolve();
                }, function (t, error) {
                    reject(error);
                });
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function _setItem(key, value, callback, retriesLeft) {
    var self = this;

    key = normalizeKey(key);

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            // The localStorage API doesn't return undefined values in an
            // "expected" way, so undefined is always cast to null in all
            // drivers. See: https://github.com/mozilla/localForage/pull/42
            if (value === undefined) {
                value = null;
            }

            // Save the original value to pass to the callback.
            var originalValue = value;

            var dbInfo = self._dbInfo;
            dbInfo.serializer.serialize(value, function (value, error) {
                if (error) {
                    reject(error);
                } else {
                    dbInfo.db.transaction(function (t) {
                        tryExecuteSql(t, dbInfo, 'INSERT OR REPLACE INTO ' + dbInfo.storeName + ' ' + '(key, value) VALUES (?, ?)', [key, value], function () {
                            resolve(originalValue);
                        }, function (t, error) {
                            reject(error);
                        });
                    }, function (sqlError) {
                        // The transaction failed; check
                        // to see if it's a quota error.
                        if (sqlError.code === sqlError.QUOTA_ERR) {
                            // We reject the callback outright for now, but
                            // it's worth trying to re-run the transaction.
                            // Even if the user accepts the prompt to use
                            // more storage on Safari, this error will
                            // be called.
                            //
                            // Try to re-run the transaction.
                            if (retriesLeft > 0) {
                                resolve(_setItem.apply(self, [key, originalValue, callback, retriesLeft - 1]));
                                return;
                            }
                            reject(sqlError);
                        }
                    });
                }
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function setItem$1(key, value, callback) {
    return _setItem.apply(this, [key, value, callback, 1]);
}

function removeItem$1(key, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            var dbInfo = self._dbInfo;
            dbInfo.db.transaction(function (t) {
                tryExecuteSql(t, dbInfo, 'DELETE FROM ' + dbInfo.storeName + ' WHERE key = ?', [key], function () {
                    resolve();
                }, function (t, error) {
                    reject(error);
                });
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

// Deletes every item in the table.
// TODO: Find out if this resets the AUTO_INCREMENT number.
function clear$1(callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            var dbInfo = self._dbInfo;
            dbInfo.db.transaction(function (t) {
                tryExecuteSql(t, dbInfo, 'DELETE FROM ' + dbInfo.storeName, [], function () {
                    resolve();
                }, function (t, error) {
                    reject(error);
                });
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

// Does a simple `COUNT(key)` to get the number of items stored in
// localForage.
function length$1(callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            var dbInfo = self._dbInfo;
            dbInfo.db.transaction(function (t) {
                // Ahhh, SQL makes this one soooooo easy.
                tryExecuteSql(t, dbInfo, 'SELECT COUNT(key) as c FROM ' + dbInfo.storeName, [], function (t, results) {
                    var result = results.rows.item(0).c;
                    resolve(result);
                }, function (t, error) {
                    reject(error);
                });
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

// Return the key located at key index X; essentially gets the key from a
// `WHERE id = ?`. This is the most efficient way I can think to implement
// this rarely-used (in my experience) part of the API, but it can seem
// inconsistent, because we do `INSERT OR REPLACE INTO` on `setItem()`, so
// the ID of each key will change every time it's updated. Perhaps a stored
// procedure for the `setItem()` SQL would solve this problem?
// TODO: Don't change ID on `setItem()`.
function key$1(n, callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            var dbInfo = self._dbInfo;
            dbInfo.db.transaction(function (t) {
                tryExecuteSql(t, dbInfo, 'SELECT key FROM ' + dbInfo.storeName + ' WHERE id = ? LIMIT 1', [n + 1], function (t, results) {
                    var result = results.rows.length ? results.rows.item(0).key : null;
                    resolve(result);
                }, function (t, error) {
                    reject(error);
                });
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

function keys$1(callback) {
    var self = this;

    var promise = new Promise$1(function (resolve, reject) {
        self.ready().then(function () {
            var dbInfo = self._dbInfo;
            dbInfo.db.transaction(function (t) {
                tryExecuteSql(t, dbInfo, 'SELECT key FROM ' + dbInfo.storeName, [], function (t, results) {
                    var keys = [];

                    for (var i = 0; i < results.rows.length; i++) {
                        keys.push(results.rows.item(i).key);
                    }

                    resolve(keys);
                }, function (t, error) {
                    reject(error);
                });
            });
        })["catch"](reject);
    });

    executeCallback(promise, callback);
    return promise;
}

// https://www.w3.org/TR/webdatabase/#databases
// > There is no way to enumerate or delete the databases available for an origin from this API.
function getAllStoreNames(db) {
    return new Promise$1(function (resolve, reject) {
        db.transaction(function (t) {
            t.executeSql('SELECT name FROM sqlite_master ' + "WHERE type='table' AND name <> '__WebKitDatabaseInfoTable__'", [], function (t, results) {
                var storeNames = [];

                for (var i = 0; i < results.rows.length; i++) {
                    storeNames.push(results.rows.item(i).name);
                }

                resolve({
                    db: db,
                    storeNames: storeNames
                });
            }, function (t, error) {
                reject(error);
            });
        }, function (sqlError) {
            reject(sqlError);
        });
    });
}

function dropInstance$1(options, callback) {
    callback = getCallback.apply(this, arguments);

    var currentConfig = this.config();
    options = typeof options !== 'function' && options || {};
    if (!options.name) {
        options.name = options.name || currentConfig.name;
        options.storeName = options.storeName || currentConfig.storeName;
    }

    var self = this;
    var promise;
    if (!options.name) {
        promise = Promise$1.reject('Invalid arguments');
    } else {
        promise = new Promise$1(function (resolve) {
            var db;
            if (options.name === currentConfig.name) {
                // use the db reference of the current instance
                db = self._dbInfo.db;
            } else {
                db = openDatabase(options.name, '', '', 0);
            }

            if (!options.storeName) {
                // drop all database tables
                resolve(getAllStoreNames(db));
            } else {
                resolve({
                    db: db,
                    storeNames: [options.storeName]
                });
            }
        }).then(function (operationInfo) {
            return new Promise$1(function (resolve, reject) {
                operationInfo.db.transaction(function (t) {
                    function dropTable(storeName) {
                        return new Promise$1(function (resolve, reject) {
                            t.executeSql('DROP TABLE IF EXISTS ' + storeName, [], function () {
                                resolve();
                            }, function (t, error) {
                                reject(error);
                            });
                        });
                    }

                    var operations = [];
                    for (var i = 0, len = operationInfo.storeNames.length; i < len; i++) {
                        operations.push(dropTable(operationInfo.storeNames[i]));
                    }

                    Promise$1.all(operations).then(function () {
                        resolve();
                    })["catch"](function (e) {
                        reject(e);
                    });
                }, function (sqlError) {
                    reject(sqlError);
                });
            });
        });
    }

    executeCallback(promise, callback);
    return promise;
}

var webSQLStorage = {
    _driver: 'webSQLStorage',
    _initStorage: _initStorage$1,
    _support: isWebSQLValid(),
    iterate: iterate$1,
    getItem: getItem$1,
    setItem: setItem$1,
    removeItem: removeItem$1,
    clear: clear$1,
    length: length$1,
    key: key$1,
    keys: keys$1,
    dropInstance: dropInstance$1
};

function isLocalStorageValid() {
    try {
        return typeof localStorage !== 'undefined' && 'setItem' in localStorage &&
        // in IE8 typeof localStorage.setItem === 'object'
        !!localStorage.setItem;
    } catch (e) {
        return false;
    }
}

function _getKeyPrefix(options, defaultConfig) {
    var keyPrefix = options.name + '/';

    if (options.storeName !== defaultConfig.storeName) {
        keyPrefix += options.storeName + '/';
    }
    return keyPrefix;
}

// Check if localStorage throws when saving an item
function checkIfLocalStorageThrows() {
    var localStorageTestKey = '_localforage_support_test';

    try {
        localStorage.setItem(localStorageTestKey, true);
        localStorage.removeItem(localStorageTestKey);

        return false;
    } catch (e) {
        return true;
    }
}

// Check if localStorage is usable and allows to save an item
// This method checks if localStorage is usable in Safari Private Browsing
// mode, or in any other case where the available quota for localStorage
// is 0 and there wasn't any saved items yet.
function _isLocalStorageUsable() {
    return !checkIfLocalStorageThrows() || localStorage.length > 0;
}

// Config the localStorage backend, using options set in the config.
function _initStorage$2(options) {
    var self = this;
    var dbInfo = {};
    if (options) {
        for (var i in options) {
            dbInfo[i] = options[i];
        }
    }

    dbInfo.keyPrefix = _getKeyPrefix(options, self._defaultConfig);

    if (!_isLocalStorageUsable()) {
        return Promise$1.reject();
    }

    self._dbInfo = dbInfo;
    dbInfo.serializer = localforageSerializer;

    return Promise$1.resolve();
}

// Remove all keys from the datastore, effectively destroying all data in
// the app's key/value store!
function clear$2(callback) {
    var self = this;
    var promise = self.ready().then(function () {
        var keyPrefix = self._dbInfo.keyPrefix;

        for (var i = localStorage.length - 1; i >= 0; i--) {
            var key = localStorage.key(i);

            if (key.indexOf(keyPrefix) === 0) {
                localStorage.removeItem(key);
            }
        }
    });

    executeCallback(promise, callback);
    return promise;
}

// Retrieve an item from the store. Unlike the original async_storage
// library in Gaia, we don't modify return values at all. If a key's value
// is `undefined`, we pass that value to the callback function.
function getItem$2(key, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = self.ready().then(function () {
        var dbInfo = self._dbInfo;
        var result = localStorage.getItem(dbInfo.keyPrefix + key);

        // If a result was found, parse it from the serialized
        // string into a JS object. If result isn't truthy, the key
        // is likely undefined and we'll pass it straight to the
        // callback.
        if (result) {
            result = dbInfo.serializer.deserialize(result);
        }

        return result;
    });

    executeCallback(promise, callback);
    return promise;
}

// Iterate over all items in the store.
function iterate$2(iterator, callback) {
    var self = this;

    var promise = self.ready().then(function () {
        var dbInfo = self._dbInfo;
        var keyPrefix = dbInfo.keyPrefix;
        var keyPrefixLength = keyPrefix.length;
        var length = localStorage.length;

        // We use a dedicated iterator instead of the `i` variable below
        // so other keys we fetch in localStorage aren't counted in
        // the `iterationNumber` argument passed to the `iterate()`
        // callback.
        //
        // See: github.com/mozilla/localForage/pull/435#discussion_r38061530
        var iterationNumber = 1;

        for (var i = 0; i < length; i++) {
            var key = localStorage.key(i);
            if (key.indexOf(keyPrefix) !== 0) {
                continue;
            }
            var value = localStorage.getItem(key);

            // If a result was found, parse it from the serialized
            // string into a JS object. If result isn't truthy, the
            // key is likely undefined and we'll pass it straight
            // to the iterator.
            if (value) {
                value = dbInfo.serializer.deserialize(value);
            }

            value = iterator(value, key.substring(keyPrefixLength), iterationNumber++);

            if (value !== void 0) {
                return value;
            }
        }
    });

    executeCallback(promise, callback);
    return promise;
}

// Same as localStorage's key() method, except takes a callback.
function key$2(n, callback) {
    var self = this;
    var promise = self.ready().then(function () {
        var dbInfo = self._dbInfo;
        var result;
        try {
            result = localStorage.key(n);
        } catch (error) {
            result = null;
        }

        // Remove the prefix from the key, if a key is found.
        if (result) {
            result = result.substring(dbInfo.keyPrefix.length);
        }

        return result;
    });

    executeCallback(promise, callback);
    return promise;
}

function keys$2(callback) {
    var self = this;
    var promise = self.ready().then(function () {
        var dbInfo = self._dbInfo;
        var length = localStorage.length;
        var keys = [];

        for (var i = 0; i < length; i++) {
            var itemKey = localStorage.key(i);
            if (itemKey.indexOf(dbInfo.keyPrefix) === 0) {
                keys.push(itemKey.substring(dbInfo.keyPrefix.length));
            }
        }

        return keys;
    });

    executeCallback(promise, callback);
    return promise;
}

// Supply the number of keys in the datastore to the callback function.
function length$2(callback) {
    var self = this;
    var promise = self.keys().then(function (keys) {
        return keys.length;
    });

    executeCallback(promise, callback);
    return promise;
}

// Remove an item from the store, nice and simple.
function removeItem$2(key, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = self.ready().then(function () {
        var dbInfo = self._dbInfo;
        localStorage.removeItem(dbInfo.keyPrefix + key);
    });

    executeCallback(promise, callback);
    return promise;
}

// Set a key's value and run an optional callback once the value is set.
// Unlike Gaia's implementation, the callback function is passed the value,
// in case you want to operate on that value only after you're sure it
// saved, or something like that.
function setItem$2(key, value, callback) {
    var self = this;

    key = normalizeKey(key);

    var promise = self.ready().then(function () {
        // Convert undefined values to null.
        // https://github.com/mozilla/localForage/pull/42
        if (value === undefined) {
            value = null;
        }

        // Save the original value to pass to the callback.
        var originalValue = value;

        return new Promise$1(function (resolve, reject) {
            var dbInfo = self._dbInfo;
            dbInfo.serializer.serialize(value, function (value, error) {
                if (error) {
                    reject(error);
                } else {
                    try {
                        localStorage.setItem(dbInfo.keyPrefix + key, value);
                        resolve(originalValue);
                    } catch (e) {
                        // localStorage capacity exceeded.
                        // TODO: Make this a specific error/event.
                        if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
                            reject(e);
                        }
                        reject(e);
                    }
                }
            });
        });
    });

    executeCallback(promise, callback);
    return promise;
}

function dropInstance$2(options, callback) {
    callback = getCallback.apply(this, arguments);

    options = typeof options !== 'function' && options || {};
    if (!options.name) {
        var currentConfig = this.config();
        options.name = options.name || currentConfig.name;
        options.storeName = options.storeName || currentConfig.storeName;
    }

    var self = this;
    var promise;
    if (!options.name) {
        promise = Promise$1.reject('Invalid arguments');
    } else {
        promise = new Promise$1(function (resolve) {
            if (!options.storeName) {
                resolve(options.name + '/');
            } else {
                resolve(_getKeyPrefix(options, self._defaultConfig));
            }
        }).then(function (keyPrefix) {
            for (var i = localStorage.length - 1; i >= 0; i--) {
                var key = localStorage.key(i);

                if (key.indexOf(keyPrefix) === 0) {
                    localStorage.removeItem(key);
                }
            }
        });
    }

    executeCallback(promise, callback);
    return promise;
}

var localStorageWrapper = {
    _driver: 'localStorageWrapper',
    _initStorage: _initStorage$2,
    _support: isLocalStorageValid(),
    iterate: iterate$2,
    getItem: getItem$2,
    setItem: setItem$2,
    removeItem: removeItem$2,
    clear: clear$2,
    length: length$2,
    key: key$2,
    keys: keys$2,
    dropInstance: dropInstance$2
};

var sameValue = function sameValue(x, y) {
    return x === y || typeof x === 'number' && typeof y === 'number' && isNaN(x) && isNaN(y);
};

var includes = function includes(array, searchElement) {
    var len = array.length;
    var i = 0;
    while (i < len) {
        if (sameValue(array[i], searchElement)) {
            return true;
        }
        i++;
    }

    return false;
};

var isArray = Array.isArray || function (arg) {
    return Object.prototype.toString.call(arg) === '[object Array]';
};

// Drivers are stored here when `defineDriver()` is called.
// They are shared across all instances of localForage.
var DefinedDrivers = {};

var DriverSupport = {};

var DefaultDrivers = {
    INDEXEDDB: asyncStorage,
    WEBSQL: webSQLStorage,
    LOCALSTORAGE: localStorageWrapper
};

var DefaultDriverOrder = [DefaultDrivers.INDEXEDDB._driver, DefaultDrivers.WEBSQL._driver, DefaultDrivers.LOCALSTORAGE._driver];

var OptionalDriverMethods = ['dropInstance'];

var LibraryMethods = ['clear', 'getItem', 'iterate', 'key', 'keys', 'length', 'removeItem', 'setItem'].concat(OptionalDriverMethods);

var DefaultConfig = {
    description: '',
    driver: DefaultDriverOrder.slice(),
    name: 'localforage',
    // Default DB size is _JUST UNDER_ 5MB, as it's the highest size
    // we can use without a prompt.
    size: 4980736,
    storeName: 'keyvaluepairs',
    version: 1.0
};

function callWhenReady(localForageInstance, libraryMethod) {
    localForageInstance[libraryMethod] = function () {
        var _args = arguments;
        return localForageInstance.ready().then(function () {
            return localForageInstance[libraryMethod].apply(localForageInstance, _args);
        });
    };
}

function extend() {
    for (var i = 1; i < arguments.length; i++) {
        var arg = arguments[i];

        if (arg) {
            for (var _key in arg) {
                if (arg.hasOwnProperty(_key)) {
                    if (isArray(arg[_key])) {
                        arguments[0][_key] = arg[_key].slice();
                    } else {
                        arguments[0][_key] = arg[_key];
                    }
                }
            }
        }
    }

    return arguments[0];
}

var LocalForage = function () {
    function LocalForage(options) {
        _classCallCheck(this, LocalForage);

        for (var driverTypeKey in DefaultDrivers) {
            if (DefaultDrivers.hasOwnProperty(driverTypeKey)) {
                var driver = DefaultDrivers[driverTypeKey];
                var driverName = driver._driver;
                this[driverTypeKey] = driverName;

                if (!DefinedDrivers[driverName]) {
                    // we don't need to wait for the promise,
                    // since the default drivers can be defined
                    // in a blocking manner
                    this.defineDriver(driver);
                }
            }
        }

        this._defaultConfig = extend({}, DefaultConfig);
        this._config = extend({}, this._defaultConfig, options);
        this._driverSet = null;
        this._initDriver = null;
        this._ready = false;
        this._dbInfo = null;

        this._wrapLibraryMethodsWithReady();
        this.setDriver(this._config.driver)["catch"](function () {});
    }

    // Set any config values for localForage; can be called anytime before
    // the first API call (e.g. `getItem`, `setItem`).
    // We loop through options so we don't overwrite existing config
    // values.


    LocalForage.prototype.config = function config(options) {
        // If the options argument is an object, we use it to set values.
        // Otherwise, we return either a specified config value or all
        // config values.
        if ((typeof options === 'undefined' ? 'undefined' : _typeof(options)) === 'object') {
            // If localforage is ready and fully initialized, we can't set
            // any new configuration values. Instead, we return an error.
            if (this._ready) {
                return new Error("Can't call config() after localforage " + 'has been used.');
            }

            for (var i in options) {
                if (i === 'storeName') {
                    options[i] = options[i].replace(/\W/g, '_');
                }

                if (i === 'version' && typeof options[i] !== 'number') {
                    return new Error('Database version must be a number.');
                }

                this._config[i] = options[i];
            }

            // after all config options are set and
            // the driver option is used, try setting it
            if ('driver' in options && options.driver) {
                return this.setDriver(this._config.driver);
            }

            return true;
        } else if (typeof options === 'string') {
            return this._config[options];
        } else {
            return this._config;
        }
    };

    // Used to define a custom driver, shared across all instances of
    // localForage.


    LocalForage.prototype.defineDriver = function defineDriver(driverObject, callback, errorCallback) {
        var promise = new Promise$1(function (resolve, reject) {
            try {
                var driverName = driverObject._driver;
                var complianceError = new Error('Custom driver not compliant; see ' + 'https://mozilla.github.io/localForage/#definedriver');

                // A driver name should be defined and not overlap with the
                // library-defined, default drivers.
                if (!driverObject._driver) {
                    reject(complianceError);
                    return;
                }

                var driverMethods = LibraryMethods.concat('_initStorage');
                for (var i = 0, len = driverMethods.length; i < len; i++) {
                    var driverMethodName = driverMethods[i];

                    // when the property is there,
                    // it should be a method even when optional
                    var isRequired = !includes(OptionalDriverMethods, driverMethodName);
                    if ((isRequired || driverObject[driverMethodName]) && typeof driverObject[driverMethodName] !== 'function') {
                        reject(complianceError);
                        return;
                    }
                }

                var configureMissingMethods = function configureMissingMethods() {
                    var methodNotImplementedFactory = function methodNotImplementedFactory(methodName) {
                        return function () {
                            var error = new Error('Method ' + methodName + ' is not implemented by the current driver');
                            var promise = Promise$1.reject(error);
                            executeCallback(promise, arguments[arguments.length - 1]);
                            return promise;
                        };
                    };

                    for (var _i = 0, _len = OptionalDriverMethods.length; _i < _len; _i++) {
                        var optionalDriverMethod = OptionalDriverMethods[_i];
                        if (!driverObject[optionalDriverMethod]) {
                            driverObject[optionalDriverMethod] = methodNotImplementedFactory(optionalDriverMethod);
                        }
                    }
                };

                configureMissingMethods();

                var setDriverSupport = function setDriverSupport(support) {
                    if (DefinedDrivers[driverName]) {
                        console.info('Redefining LocalForage driver: ' + driverName);
                    }
                    DefinedDrivers[driverName] = driverObject;
                    DriverSupport[driverName] = support;
                    // don't use a then, so that we can define
                    // drivers that have simple _support methods
                    // in a blocking manner
                    resolve();
                };

                if ('_support' in driverObject) {
                    if (driverObject._support && typeof driverObject._support === 'function') {
                        driverObject._support().then(setDriverSupport, reject);
                    } else {
                        setDriverSupport(!!driverObject._support);
                    }
                } else {
                    setDriverSupport(true);
                }
            } catch (e) {
                reject(e);
            }
        });

        executeTwoCallbacks(promise, callback, errorCallback);
        return promise;
    };

    LocalForage.prototype.driver = function driver() {
        return this._driver || null;
    };

    LocalForage.prototype.getDriver = function getDriver(driverName, callback, errorCallback) {
        var getDriverPromise = DefinedDrivers[driverName] ? Promise$1.resolve(DefinedDrivers[driverName]) : Promise$1.reject(new Error('Driver not found.'));

        executeTwoCallbacks(getDriverPromise, callback, errorCallback);
        return getDriverPromise;
    };

    LocalForage.prototype.getSerializer = function getSerializer(callback) {
        var serializerPromise = Promise$1.resolve(localforageSerializer);
        executeTwoCallbacks(serializerPromise, callback);
        return serializerPromise;
    };

    LocalForage.prototype.ready = function ready(callback) {
        var self = this;

        var promise = self._driverSet.then(function () {
            if (self._ready === null) {
                self._ready = self._initDriver();
            }

            return self._ready;
        });

        executeTwoCallbacks(promise, callback, callback);
        return promise;
    };

    LocalForage.prototype.setDriver = function setDriver(drivers, callback, errorCallback) {
        var self = this;

        if (!isArray(drivers)) {
            drivers = [drivers];
        }

        var supportedDrivers = this._getSupportedDrivers(drivers);

        function setDriverToConfig() {
            self._config.driver = self.driver();
        }

        function extendSelfWithDriver(driver) {
            self._extend(driver);
            setDriverToConfig();

            self._ready = self._initStorage(self._config);
            return self._ready;
        }

        function initDriver(supportedDrivers) {
            return function () {
                var currentDriverIndex = 0;

                function driverPromiseLoop() {
                    while (currentDriverIndex < supportedDrivers.length) {
                        var driverName = supportedDrivers[currentDriverIndex];
                        currentDriverIndex++;

                        self._dbInfo = null;
                        self._ready = null;

                        return self.getDriver(driverName).then(extendSelfWithDriver)["catch"](driverPromiseLoop);
                    }

                    setDriverToConfig();
                    var error = new Error('No available storage method found.');
                    self._driverSet = Promise$1.reject(error);
                    return self._driverSet;
                }

                return driverPromiseLoop();
            };
        }

        // There might be a driver initialization in progress
        // so wait for it to finish in order to avoid a possible
        // race condition to set _dbInfo
        var oldDriverSetDone = this._driverSet !== null ? this._driverSet["catch"](function () {
            return Promise$1.resolve();
        }) : Promise$1.resolve();

        this._driverSet = oldDriverSetDone.then(function () {
            var driverName = supportedDrivers[0];
            self._dbInfo = null;
            self._ready = null;

            return self.getDriver(driverName).then(function (driver) {
                self._driver = driver._driver;
                setDriverToConfig();
                self._wrapLibraryMethodsWithReady();
                self._initDriver = initDriver(supportedDrivers);
            });
        })["catch"](function () {
            setDriverToConfig();
            var error = new Error('No available storage method found.');
            self._driverSet = Promise$1.reject(error);
            return self._driverSet;
        });

        executeTwoCallbacks(this._driverSet, callback, errorCallback);
        return this._driverSet;
    };

    LocalForage.prototype.supports = function supports(driverName) {
        return !!DriverSupport[driverName];
    };

    LocalForage.prototype._extend = function _extend(libraryMethodsAndProperties) {
        extend(this, libraryMethodsAndProperties);
    };

    LocalForage.prototype._getSupportedDrivers = function _getSupportedDrivers(drivers) {
        var supportedDrivers = [];
        for (var i = 0, len = drivers.length; i < len; i++) {
            var driverName = drivers[i];
            if (this.supports(driverName)) {
                supportedDrivers.push(driverName);
            }
        }
        return supportedDrivers;
    };

    LocalForage.prototype._wrapLibraryMethodsWithReady = function _wrapLibraryMethodsWithReady() {
        // Add a stub for each driver API method that delays the call to the
        // corresponding driver method until localForage is ready. These stubs
        // will be replaced by the driver methods as soon as the driver is
        // loaded, so there is no performance impact.
        for (var i = 0, len = LibraryMethods.length; i < len; i++) {
            callWhenReady(this, LibraryMethods[i]);
        }
    };

    LocalForage.prototype.createInstance = function createInstance(options) {
        return new LocalForage(options);
    };

    return LocalForage;
}();

// The actual localForage object that we expose as a module or via a
// global. It's extended by pulling in one of our other libraries.


var localforage_js = new LocalForage();

module.exports = localforage_js;

},{"3":3}]},{},[4])(4)
});


/***/ },

/***/ 923
(module) {

"use strict";

// The order of keys, copied from NeDB (lib/model.js). The only change is that NaN comes before all other numbers:
// there it used to be equal to all of them. The order is:
// undefined, null, numbers, strings, booleans, dates, arrays, objects.
//
// (The MIT License)
//
// Copyright (c) 2013 Louis Chatriot
// Copyright (c) 2021 Seald
// Copyright (c) 2021-2027 Dylan Steele
//
// Permission is hereby granted, free of charge, to any person obtaining
// a copy of this software and associated documentation files (the
// 'Software'), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to
// permit persons to whom the Software is furnished to do so, subject to
// the following conditions:
//
// The above copyright notice and this permission notice shall be
// included in all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND,
// EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
// IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
// CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
// TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
// SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

const isDate = d => Object.prototype.toString.call(d) === '[object Date]'

const compareNSB = (a, b) => {
  if (a < b) return -1
  if (a > b) return 1
  if (a === b) return 0
  return (b !== b) - (a !== a) // eslint-disable-line no-self-compare
}

const compareArrays = (a, b) => {
  const minLength = Math.min(a.length, b.length)
  for (let i = 0; i < minLength; i += 1) {
    const comp = compareThings(a[i], b[i])

    if (comp !== 0) return comp
  }

  // Common section was identical, longest one wins
  return compareNSB(a.length, b.length)
}

const compareThings = (a, b, _compareStrings) => {
  const compareStrings = _compareStrings || compareNSB

  // undefined
  if (a === undefined) return b === undefined ? 0 : -1
  if (b === undefined) return 1 // no need to test if a === undefined

  // null
  if (a === null) return b === null ? 0 : -1
  if (b === null) return 1 // no need to test if a === null

  // Numbers
  if (typeof a === 'number') return typeof b === 'number' ? compareNSB(a, b) : -1
  if (typeof b === 'number') return typeof a === 'number' ? compareNSB(a, b) : 1

  // Strings
  if (typeof a === 'string') return typeof b === 'string' ? compareStrings(a, b) : -1
  if (typeof b === 'string') return typeof a === 'string' ? compareStrings(a, b) : 1

  // Booleans
  if (typeof a === 'boolean') return typeof b === 'boolean' ? compareNSB(a, b) : -1
  if (typeof b === 'boolean') return typeof a === 'boolean' ? compareNSB(a, b) : 1

  // Dates
  if (isDate(a)) return isDate(b) ? compareNSB(a.getTime(), b.getTime()) : -1
  if (isDate(b)) return isDate(a) ? compareNSB(a.getTime(), b.getTime()) : 1

  // Arrays (first element is most significant and so on)
  if (Array.isArray(a)) return Array.isArray(b) ? compareArrays(a, b) : -1
  if (Array.isArray(b)) return Array.isArray(a) ? compareArrays(a, b) : 1

  // Objects
  const aKeys = Object.keys(a).sort()
  const bKeys = Object.keys(b).sort()

  for (let i = 0; i < Math.min(aKeys.length, bKeys.length); i += 1) {
    const comp = compareThings(a[aKeys[i]], b[bKeys[i]])

    if (comp !== 0) return comp
  }

  return compareNSB(aKeys.length, bKeys.length)
}

module.exports = { compareThings, isDate }


/***/ },

/***/ 88
(module, __unused_webpack_exports, __webpack_require__) {

"use strict";

const { PlainTree, NONE, WITH, WITHOUT } = __webpack_require__(762)
const { NumTree } = __webpack_require__(950)
const { StrTree } = __webpack_require__(961)
const { FlatNum, FlatStr } = __webpack_require__(463)
const { Growing } = __webpack_require__(115)
const { SplitTree } = __webpack_require__(982)
const { compareThings, isDate } = __webpack_require__(923)

const lessThan = (a, b) => a < b ? -1 : a > b ? 1 : 0
const simple = () => new PlainTree({ compare: lessThan })
const versions = {
  auto: [() => new Growing('numbers'), () => new Growing('strings')],
  simple: [simple, simple],
  fast: [() => new NumTree(), () => new StrTree()],
  big: [() => new FlatNum(), () => new FlatStr()]
}

const MISSING = {}
const isObject = v => typeof v === 'object' && v !== null && !isDate(v)

// From { gte, lt } to a key and a mode for both sides. A side that is undefined has no limit
const lowMode = range => !range ? NONE : range.gt !== undefined ? WITHOUT : range.gte !== undefined ? WITH : NONE
const highMode = range => !range ? NONE : range.lte !== undefined ? WITH : range.lt !== undefined ? WITHOUT : NONE
const lowOf = (range, mode) => mode === NONE ? undefined : mode === WITH ? range.gte : range.gt
const highOf = (range, mode) => mode === NONE ? undefined : mode === WITH ? range.lte : range.lt

function limitOf (range) {
  if (!range || range.limit === undefined) return Infinity
  if (!(range.limit >= 0)) throw new TypeError('The limit has to be a number from 0 up')
  return Math.floor(range.limit)
}

/** A Map that keeps its keys sorted, and can give you everything between two keys. See index.d.ts for all details */
class TreeOfBee {
  constructor (pairs, { version = 'auto', compare, compareStrings, compareObjects } = {}) {
    if (!Object.prototype.hasOwnProperty.call(versions, version)) throw new Error(`There is no version "${version}". Choose auto, simple, fast or big`)
    if (compare && (compareStrings || compareObjects)) throw new Error('compare already decides about every key, so leave out compareStrings and compareObjects')
    const standard = compareStrings ? (a, b) => compareThings(a, b, compareStrings) : (a, b) => compareThings(a, b)
    this._compare = compare || (compareObjects ? (a, b) => isObject(a) && isObject(b) ? compareObjects(a, b) : standard(a, b) : standard)
    const [numbers, strings] = versions[version]
    this._options = { compare: this._compare, custom: !!compare, customStrings: !!compareStrings, numbers, strings }
    this._changes = 0
    this.clear()
    if (pairs !== undefined && pairs !== null) this._load(pairs)
  }

  _load (pairs) {
    if (typeof pairs[Symbol.iterator] !== 'function') throw new TypeError('The first argument has to be a list of [key, value] pairs. Options go second: new TreeOfBee(null, { version })')
    let list = [...pairs]
    const compare = (a, b) => this._compare(a[0], b[0])
    let sorted = true
    for (let i = 1; i < list.length && sorted; i++) sorted = compare(list[i - 1], list[i]) < 0
    if (!sorted) {
      // Sorting keeps the order of equal keys, so the last one of them is the one that was given last
      list.sort(compare)
      list = list.filter((pair, i) => i === list.length - 1 || compare(pair, list[i + 1]) !== 0)
    }
    this._tree.build(list.map(pair => pair[0]), list.map(pair => pair[1]))
  }

  get size () { return this._tree.size }
  clear () { this._changes++; this._tree = this._options.custom ? new PlainTree(this._options) : new SplitTree(this._options) }

  get (key, otherwise) { return this._tree.get(key, otherwise) }
  has (key) { return this._tree.get(key, MISSING) !== MISSING }
  set (key, value) { this._changes++; this._tree.set(key, value); return this }
  insert (key, value) { this._changes++; return this._tree.insert(key, value) }
  delete (key) { this._changes++; return this._tree.delete(key) }

  range (range) {
    const pairs = []
    const from = lowMode(range); const to = highMode(range)
    this._tree.collect(lowOf(range, from), from, highOf(range, to), to, !!(range && range.reverse), limitOf(range), true, pairs)
    return pairs
  }

  first () { return this.range({ limit: 1 })[0] }
  last () { return this.range({ limit: 1, reverse: true })[0] }

  // Takes a few at a time. After a change to the tree it takes new ones, starting from where it was.
  // So like with a Map, keys removed during a loop don't come up any more, and new ones further on do
  * _each (range, pick) {
    let from = lowMode(range); let to = highMode(range); const reverse = !!(range && range.reverse)
    let low = lowOf(range, from); let high = highOf(range, to)
    let left = limitOf(range); let size = 16
    while (left > 0) {
      const keys = []; const values = []; const ask = Math.min(size, left); const changes = this._changes
      this._tree.collect(low, from, high, to, reverse, ask, keys, values)
      let i = 0
      while (i < values.length && changes === this._changes) { yield pick(keys[i], values[i]); i++ }
      const changed = changes !== this._changes
      if (!changed && values.length < ask) return
      left -= i
      size = changed ? 16 : Math.min(size * 4, 1024)
      if (reverse) { high = keys[i - 1]; to = WITHOUT } else { low = keys[i - 1]; from = WITHOUT }
    }
  }

  entries (range) { return this._each(range, (key, value) => [key, value]) }
  keys (range) { return this._each(range, key => key) }
  values (range) { return this._each(range, (key, value) => value) }
  [Symbol.iterator] () { return this.entries() }

  // The same as _each, without the cost of a generator
  forEach (fn, thisArg) {
    let low; let from = NONE; let size = 16
    for (;;) {
      const keys = []; const values = []; const changes = this._changes
      this._tree.collect(low, from, undefined, NONE, false, size, keys, values)
      let i = 0
      while (i < values.length && changes === this._changes) { fn.call(thisArg, values[i], keys[i], this); i++ }
      const changed = changes !== this._changes
      if (!changed && values.length < size) return
      size = changed ? 16 : Math.min(size * 4, 1024)
      low = keys[i - 1]; from = WITHOUT
    }
  }

  get [Symbol.toStringTag] () { return 'TreeOfBee' }
}

module.exports = { TreeOfBee }


/***/ },

/***/ 115
(module, __unused_webpack_exports, __webpack_require__) {

"use strict";

// One kind of key, in whichever tree suits the number of keys. Starts as `fast`, and moves to `big` when there are many.
// Moving copies everything once, in one go. It only goes back when the tree becomes empty.
// For numbers or strings only, part of trees/split.js
const { NumTree } = __webpack_require__(950)
const { StrTree } = __webpack_require__(961)
const { BIG_FROM } = __webpack_require__(317)
const { FlatNum, FlatStr } = __webpack_require__(463)

const steps = {
  numbers: [() => new NumTree(), () => new FlatNum()],
  strings: [() => new StrTree(), () => new FlatStr()]
}
const untils = [BIG_FROM, Infinity]

class Growing {
  constructor (kind) { this.steps = steps[kind]; this.clear() }
  clear () { this.step = 0; this.until = untils[0]; this.tree = this.steps[0]() }
  get size () { return this.tree.size }
  get (key, otherwise) { return this.tree.get(key, otherwise) }
  replace (key, value) { this.tree.replace(key, value) }
  collect (low, lowMode, high, highMode, reverse, limit, keys, values) { this.tree.collect(low, lowMode, high, highMode, reverse, limit, keys, values) }

  insert (key, value) {
    if (!this.tree.insert(key, value)) return false
    if (this.tree.size > this.until) this._grow()
    return true
  }

  _grow () {
    const keys = []; const values = []
    this.tree.entries(keys, values)
    this.build(keys, values)
  }

  build (keys, values) {
    this.step = 0
    while (keys.length > untils[this.step]) this.step++
    this.until = untils[this.step]
    this.tree = this.steps[this.step]()
    this.tree.build(keys, values)
  }

  delete (key) {
    if (!this.tree.delete(key)) return false
    if (this.step > 0 && this.tree.size === 0) this.clear()
    return true
  }

  entries (keys, values) { this.tree.entries(keys, values) }
  range (b, out) { return this.tree.range(b, out) }
  walk (fn) { this.tree.walk(fn) }
}

module.exports = { Growing }


/***/ },

/***/ 463
(module, __unused_webpack_exports, __webpack_require__) {

"use strict";

// "Write C in JavaScript": the same trees as num.js and str.js, but the whole tree sits in one ArrayBuffer.
// There are no node objects. A node is a number, and its parts are found by calculating.
//  - one block of memory is read as decimals (keys) and as whole numbers (everything else) at the same time
//  - a node's keys and references lie side by side, and the garbage collector has nothing in there to look at
//  - 31 keys per node, and unused places hold Infinity, so searching always takes the same 5 steps, written out
//
// One node, 400 bytes:  31 keys | n, skip | 32 references | next, previous
const F = 50; const I = 100 // size of a node, in decimals and in whole numbers
const CAP = 31
const N = 62; const SKIP = 63; const REF = 64; const NEXT = 96; const PREV = 97
const { NONE, WITH, WITHOUT } = __webpack_require__(762)
const { head } = __webpack_require__(961)
const WORTH = 3
const FILL = 24 // keys per node when building in one go

// How many keys are below `key` (or not above it, for upTo)? Two ways to write the same thing
const jump = {
  below (K, p, key) {
    const f = p
    if (K[p + 15] < key) p += 16
    if (K[p + 7] < key) p += 8
    if (K[p + 3] < key) p += 4
    if (K[p + 1] < key) p += 2
    if (K[p] < key) p += 1
    return p - f
  },
  upTo (K, p, key) {
    const f = p
    if (K[p + 15] <= key) p += 16
    if (K[p + 7] <= key) p += 8
    if (K[p + 3] <= key) p += 4
    if (K[p + 1] <= key) p += 2
    if (K[p] <= key) p += 1
    return p - f
  }
}
// Calculates with the outcome of the comparison instead of jumping on it, so there is nothing to guess wrong
const calc = {
  below (K, p, key) {
    const f = p
    p += +(K[p + 15] < key) << 4
    p += +(K[p + 7] < key) << 3
    p += +(K[p + 3] < key) << 2
    p += +(K[p + 1] < key) << 1
    p += +(K[p] < key)
    return p - f
  },
  upTo (K, p, key) {
    const f = p
    p += +(K[p + 15] <= key) << 4
    p += +(K[p + 7] <= key) << 3
    p += +(K[p + 3] <= key) << 2
    p += +(K[p + 1] <= key) << 1
    p += +(K[p] <= key)
    return p - f
  }
}
const { below, upTo } = (__webpack_require__(317)/* .SEARCH */ .D) === 'calc' ? calc : jump

class Flat {
  constructor () { this.clear() }

  clear () {
    this.used = 0
    this._room(8)
    this.freeNodes = []
    this.values = [] // by number; the leaves hold the numbers
    this.freeIds = []
    this.size = 0
    this.height = 0 // steps from the root to a leaf
    this.root = this.tail = this._node() // tail is the last leaf
  }

  _room (nodes) {
    const buffer = new ArrayBuffer(nodes * F * 8)
    const K = new Float64Array(buffer)
    if (this.K && this.used) K.set(this.K)
    this.K = K
    this.R = new Int32Array(buffer)
  }

  _node () {
    let x
    if (this.freeNodes.length) x = this.freeNodes.pop()
    else { if ((this.used + 1) * F > this.K.length) this._room(this.used * 2); x = this.used++ }
    this.K.fill(Infinity, x * F, x * F + CAP)
    const r = x * I
    this.R[r + N] = 0; this.R[r + SKIP] = 0; this.R[r + NEXT] = -1; this.R[r + PREV] = -1
    return x
  }

  _id (value) {
    if (this.freeIds.length) { const id = this.freeIds.pop(); this.values[id] = value; return id }
    this.values.push(value)
    return this.values.length - 1
  }

  // Moves the keys from position h on to a new node, and hangs that in the parent after child i.
  // Above the leaves, key h itself belongs to neither: the caller puts it in the parent
  _cut (p, i, leaf, h) {
    const l = this.R[p * I + REF + i]; const r = this._node()
    const K = this.K; const R = this.R
    const from = leaf ? h : h + 1
    const lf = l * F; const rf = r * F; const li = l * I + REF; const ri = r * I + REF
    for (let j = from; j < CAP; j++) { K[rf + j - from] = K[lf + j]; R[ri + j - from] = R[li + j] }
    if (!leaf) R[ri + CAP - from] = R[li + CAP]
    K.fill(Infinity, lf + h, lf + CAP)
    R[l * I + N] = h; R[r * I + N] = CAP - from; R[r * I + SKIP] = R[l * I + SKIP]
    if (leaf) {
      const next = R[l * I + NEXT]
      R[r * I + NEXT] = next; R[r * I + PREV] = l; R[l * I + NEXT] = r
      if (next >= 0) R[next * I + PREV] = r; else this.tail = r
    }
    const n = R[p * I + N]; const pf = p * F; const pi = p * I + REF
    for (let j = n; j > i; j--) { K[pf + j] = K[pf + j - 1]; R[pi + j + 1] = R[pi + j] }
    R[pi + i + 1] = r
    R[p * I + N] = n + 1
    return r
  }

  _put (x, i, k, value) {
    const id = this._id(value)
    const K = this.K; const R = this.R; const f = x * F; const r = x * I + REF; const n = R[x * I + N]
    for (let j = n; j > i; j--) { K[f + j] = K[f + j - 1]; R[r + j] = R[r + j - 1] }
    K[f + i] = k; R[r + i] = id
    R[x * I + N] = n + 1
    this.size++
    return id
  }

  // Removes entry i of a leaf. Gives true if that leaf is now empty and has to go
  _take (x, i) {
    const K = this.K; const R = this.R; const f = x * F; const r = x * I + REF
    const id = R[r + i]; const n = --R[x * I + N]
    this.values[id] = undefined
    this.freeIds.push(id)
    for (let j = i; j < n; j++) { K[f + j] = K[f + j + 1]; R[r + j] = R[r + j + 1] }
    K[f + n] = Infinity
    if (--this.size === 0) { this.clear(); return false }
    return n === 0
  }

  // Takes an empty leaf out of the tree. Gives the depth of the node that lost a child
  _drop (x, path, at) {
    const K = this.K; const R = this.R
    const next = R[x * I + NEXT]; const prev = R[x * I + PREV]
    if (prev >= 0) R[prev * I + NEXT] = next
    if (next >= 0) R[next * I + PREV] = prev; else this.tail = prev
    this.freeNodes.push(x)
    let d = path.length - 1
    while (R[path[d] * I + N] === 0) this.freeNodes.push(path[d--])
    const p = path[d]; const i = at[d]; const f = p * F; const r = p * I + REF; const n = R[p * I + N]
    for (let j = i > 0 ? i - 1 : 0; j < n - 1; j++) K[f + j] = K[f + j + 1]
    for (let j = i; j < n; j++) R[r + j] = R[r + j + 1]
    K[f + n - 1] = Infinity
    R[p * I + N] = n - 1
    return d
  }

  _lower () { while (this.height > 0 && this.R[this.root * I + N] === 0) { this.freeNodes.push(this.root); this.root = this.R[this.root * I + REF]; this.height-- } }

  _edge (right) {
    const R = this.R
    let x = this.root
    for (let d = this.height; d > 0; d--) x = R[x * I + REF + (right ? R[x * I + N] : 0)]
    return x
  }

  // Gives a key that is there another value
  replace (key, value) { const x = this._seek(key, false); this.values[this.R[x * I + REF + this.found]] = value }

  // Keys and values in a range, see plain.js
  collect (low, lowMode, high, highMode, reverse, limit, keys, values) {
    if (limit <= 0) return
    const R = this.R
    let x; let i = 0
    if (reverse) {
      if (highMode === NONE) { x = this.tail; i = R[x * I + N] } else { x = this._seek(high, highMode === WITH); i = this.found }
      while (x >= 0) {
        const start = lowMode === NONE ? 0 : this._start(x, low, lowMode === WITHOUT)
        while (i-- > start) {
          if (keys === true) values.push([this._key(x, i), this.values[R[x * I + REF + i]]])
          else { if (keys) keys.push(this._key(x, i)); values.push(this.values[R[x * I + REF + i]]) }
          if (--limit === 0) return
        }
        if (start > 0) return
        x = R[x * I + PREV]
        if (x >= 0) i = R[x * I + N]
      }
      return
    }
    if (lowMode === NONE) x = this._edge(false)
    else { x = this._seek(low, lowMode === WITHOUT); i = this.found }
    while (x >= 0) {
      const n = R[x * I + N]
      const end = highMode === NONE || n === 0 || this._key(x, n - 1) < high ? -1 : this._start(x, high, highMode === WITH)
      const stop = end < 0 ? n : end
      for (; i < stop; i++) {
        if (keys === true) values.push([this._key(x, i), this.values[R[x * I + REF + i]]])
        else { if (keys) keys.push(this._key(x, i)); values.push(this.values[R[x * I + REF + i]]) }
        if (--limit === 0) return
      }
      if (end >= 0) return
      x = R[x * I + NEXT]; i = 0
    }
  }

  // The first place in a leaf that is not below this key, or the first above it
  _start (x, key, after) {
    let lo = 0; let hi = this.R[x * I + N]
    while (lo < hi) { const m = (lo + hi) >> 1; const k = this._key(x, m); if (k < key || (after && k === key)) lo = m + 1; else hi = m }
    return lo
  }

  range (b, out) {
    const low = '$gt' in b ? b.$gt : b.$gte; const high = '$lte' in b ? b.$lte : b.$lt
    if (low !== undefined && high !== undefined && low > high) return out
    let x, i, last, end
    if (low !== undefined) { x = this._seek(low, '$gt' in b); i = this.found } else { x = this._edge(false); i = 0 }
    if (high !== undefined) { last = this._seek(high, '$lte' in b); end = this.found } else { last = this._edge(true); end = this.R[last * I + N] }
    const R = this.R; const values = this.values
    for (;;) {
      const r = x * I; const stop = x === last ? end : R[r + N]
      for (; i < stop; i++) out.push(values[R[r + REF + i]])
      if (x === last) return out
      x = R[r + NEXT]; i = 0
      if (x < 0) return out
    }
  }

  // Replaces everything by sorted keys without doubles, see plain.js
  build (keys, values) {
    this.clear()
    const n = keys.length
    if (!n) return
    this.used = 0
    this._room(Math.ceil(n / FILL * 1.1) + 8)
    this.size = n
    this.values = values.slice()
    let level = []; let firsts = []
    for (let at = 0; at < n; at += FILL) {
      const x = this._node(); const r = x * I; const c = Math.min(FILL, n - at)
      for (let j = 0; j < c; j++) this.R[r + REF + j] = at + j
      this.R[r + N] = c
      if (x > 0) { this.R[r + PREV] = x - 1; this.R[(x - 1) * I + NEXT] = x }
      level.push(x); firsts.push(keys[at])
    }
    this.tail = level[level.length - 1]
    this._leaves(keys, level, firsts)
    while (level.length > 1) {
      const up = []; const upFirsts = []
      for (let at = 0; at < level.length; at += FILL) {
        const x = this._node(); const c = Math.min(FILL, level.length - at)
        for (let j = 0; j < c; j++) this.R[x * I + REF + j] = level[at + j]
        this.R[x * I + N] = c - 1
        up.push(x); upFirsts.push(firsts[at])
      }
      this._inner(up, upFirsts, firsts)
      level = up; firsts = upFirsts
      this.height++
    }
    this.root = level[0]
  }

  walk (fn) {
    const R = this.R; const values = this.values
    for (let x = this._edge(false); x >= 0; x = R[x * I + NEXT]) for (let r = x * I + REF, end = r + R[x * I + N]; r < end; r++) fn(values[R[r]])
  }
}

class FlatNum extends Flat {
  _key (x, i) { return this.K[x * F + i] }
  _leaves (keys) { for (let i = 0; i < keys.length; i++) this.K[Math.floor(i / FILL) * F + i % FILL] = keys[i] }
  _inner (nodes, _, below) { for (let i = 0; i < nodes.length; i++) for (let j = 1; j < FILL && i * FILL + j < below.length; j++) this.K[nodes[i] * F + j - 1] = below[i * FILL + j] }
  entries (keys, values) {
    for (let x = this._edge(false); x >= 0; x = this.R[x * I + NEXT]) for (let j = 0, n = this.R[x * I + N]; j < n; j++) { keys.push(this.K[x * F + j]); values.push(this.values[this.R[x * I + REF + j]]) }
  }

  get (key, otherwise) {
    const K = this.K; const R = this.R
    let x = this.root
    for (let d = this.height; d > 0; d--) { let i = upTo(K, x * F, key); if (key === Infinity) i = R[x * I + N]; x = R[x * I + REF + i] }
    const i = below(K, x * F, key)
    return i < R[x * I + N] && K[x * F + i] === key ? this.values[R[x * I + REF + i]] : otherwise
  }

  _child (x, key) { const i = upTo(this.K, x * F, key); return key === Infinity ? this.R[x * I + N] : i } // Infinity also counts the unused places

  _split (p, i, key, leaf, last) {
    const end = this.K[this.R[p * I + REF + i] * F + CAP - 1]
    const edge = last && key > end
    const h = leaf ? (edge ? CAP - 1 : 16) : (edge ? CAP - 2 : 15)
    const sep = this.K[this.R[p * I + REF + i] * F + h]
    this._cut(p, i, leaf, h)
    this.K[p * F + i] = sep
  }

  insert (key, value) {
    // Keys that arrive in order go straight to the end
    const n = this.R[this.tail * I + N]
    if (n > 0 && n < CAP && key > this.K[this.tail * F + n - 1]) { this._put(this.tail, n, key, value); return true }
    if (this.R[this.root * I + N] === CAP) {
      const root = this._node()
      this.R[root * I + REF] = this.root
      this._split(root, 0, key, this.height === 0, true)
      this.root = root; this.height++
    }
    let x = this.root; let last = true
    for (let d = this.height; d > 0; d--) {
      let i = this._child(x, key)
      if (this.R[this.R[x * I + REF + i] * I + N] === CAP) {
        this._split(x, i, key, d === 1, last && i === this.R[x * I + N])
        if (key >= this.K[x * F + i]) i++
      }
      last = last && i === this.R[x * I + N]
      x = this.R[x * I + REF + i]
    }
    const i = below(this.K, x * F, key)
    if (i < this.R[x * I + N] && this.K[x * F + i] === key) return false
    this._put(x, i, key, value)
    return true
  }

  delete (key) {
    const path = []; const at = []
    let x = this.root
    for (let d = this.height; d > 0; d--) { const i = this._child(x, key); path.push(x); at.push(i); x = this.R[x * I + REF + i] }
    const i = below(this.K, x * F, key)
    if (i >= this.R[x * I + N] || this.K[x * F + i] !== key) return false
    if (this._take(x, i)) { this._drop(x, path, at); this._lower() }
    return true
  }

  _seek (key, above) {
    let x = this.root
    for (let d = this.height; d > 0; d--) x = this.R[x * I + REF + this._child(x, key)]
    this.found = above ? this._child(x, key) : below(this.K, x * F, key)
    return x
  }
}

// Strings need two things that can't be in the block of memory: the keys by number, and the separators of each node above the leaves
class FlatStr extends Flat {
  _key (x, i) { return this.keys[this.R[x * I + REF + i]] }
  clear () {
    this.keys = []
    this.seps = []
    this.prefix = ''
    super.clear()
  }

  _leaves (keys, nodes, firsts) {
    this.keys = keys.slice()
    this.prefix = keys[0].slice(0, shared(keys[0], keys[keys.length - 1]))
    for (let i = 0; i < nodes.length; i++) this._heads(nodes, firsts, i, keys, i * FILL)
  }

  _inner (nodes, firsts, below) {
    for (let i = 0; i < nodes.length; i++) {
      this.seps[nodes[i]] = below.slice(i * FILL + 1, (i + 1) * FILL)
      this._heads(nodes, firsts, i, below, i * FILL + 1)
    }
  }

  // The separators around a node are the first key under it and the first key under the next one
  _heads (nodes, firsts, i, keys, from) {
    const own = this.prefix.length; const r = nodes[i] * I
    const max = i === 0 || i === nodes.length - 1 ? own : shared(firsts[i], firsts[i + 1])
    const skip = this.R[r + SKIP] = max - own < WORTH ? own : max
    for (let j = 0, n = this.R[r + N]; j < n; j++) this.K[nodes[i] * F + j] = head(keys[from + j], skip)
  }

  entries (keys, values) {
    for (let x = this._edge(false); x >= 0; x = this.R[x * I + NEXT]) for (let j = 0, n = this.R[x * I + N]; j < n; j++) { const id = this.R[x * I + REF + j]; keys.push(this.keys[id]); values.push(this.values[id]) }
  }

  get (key, otherwise) {
    const K = this.K; const R = this.R
    let x = this.root; let skip = R[x * I + SKIP]; let h = head(key, skip)
    for (let d = this.height; d > 0; d--) {
      let i = upTo(K, x * F, h)
      if (i > 0 && K[x * F + i - 1] === h) i = this._tieAbove(x, i, key, h)
      x = R[x * I + REF + i]
      const s = R[x * I + SKIP]
      if (s !== skip) { skip = s; h = head(key, s) }
    }
    const n = R[x * I + N]
    let i = below(K, x * F, h)
    if (i >= n || K[x * F + i] !== h) return otherwise
    let id = R[x * I + REF + i]
    if (this.keys[id] === key) return this.values[id]
    i = this._tieBelow(x, i, key, h)
    if (i >= n) return otherwise
    id = R[x * I + REF + i]
    return this.keys[id] === key ? this.values[id] : otherwise
  }

  // Above the leaves: i is after the last equal head. Compare the separators themselves to find the right place
  _tieAbove (x, i, key, h) {
    const seps = this.seps[x]
    let lo = below(this.K, x * F, h); let hi = i
    while (lo < hi) { const m = (lo + hi) >> 1; if (key < seps[m]) hi = m; else lo = m + 1 }
    return lo
  }

  // In a leaf: i is the first equal head
  _tieBelow (x, i, key, h, above) {
    const R = this.R; const keys = this.keys; const r = x * I + REF
    let lo = i; let hi = upTo(this.K, x * F, h)
    while (lo < hi) { const m = (lo + hi) >> 1; const k = keys[R[r + m]]; if (k < key || (above && k === key)) lo = m + 1; else hi = m }
    return lo
  }

  _child (x, key, h) { const i = upTo(this.K, x * F, h); return i > 0 && this.K[x * F + i - 1] === h ? this._tieAbove(x, i, key, h) : i }
  _place (x, key, h, above) { const i = below(this.K, x * F, h); return i < this.R[x * I + N] && this.K[x * F + i] === h ? this._tieBelow(x, i, key, h, above) : i }

  insert (key, value) {
    if (this.size === 0) this.prefix = key
    else if (!key.startsWith(this.prefix)) this._shrink(shared(key, this.prefix))
    // Keys that arrive in order go straight to the end
    const n = this.R[this.tail * I + N]
    if (n > 0 && n < CAP && key > this.keys[this.R[this.tail * I + REF + n - 1]]) {
      this.keys[this._put(this.tail, n, head(key, this.R[this.tail * I + SKIP]), value)] = key
      return true
    }
    if (this.R[this.root * I + N] === CAP) {
      const root = this._node()
      this.seps[root] = []
      this.R[root * I + SKIP] = this.prefix.length
      this.R[root * I + REF] = this.root
      this._split(root, 0, key, this.height === 0, undefined, undefined)
      this.root = root; this.height++
    }
    let x = this.root; let skip = this.R[x * I + SKIP]; let h = head(key, skip)
    let low, high
    for (let d = this.height; d > 0; d--) {
      const seps = this.seps[x]
      let i = this._child(x, key, h)
      if (this.R[this.R[x * I + REF + i] * I + N] === CAP) {
        this._split(x, i, key, d === 1, i > 0 ? seps[i - 1] : low, i < seps.length ? seps[i] : high)
        if (key >= seps[i]) i++
      }
      if (i > 0) low = seps[i - 1]
      if (i < seps.length) high = seps[i]
      x = this.R[x * I + REF + i]
      const s = this.R[x * I + SKIP]
      if (s !== skip) { skip = s; h = head(key, s) }
    }
    const i = this._place(x, key, h, false)
    if (i < this.R[x * I + N] && this.K[x * F + i] === h && this.keys[this.R[x * I + REF + i]] === key) return false
    this.keys[this._put(x, i, h, value)] = key
    return true
  }

  _split (p, i, key, leaf, low, high) {
    const l = this.R[p * I + REF + i]
    let h, sep
    if (leaf) {
      h = high === undefined && key > this.keys[this.R[l * I + REF + CAP - 1]] ? CAP - 1 : 16
      sep = this.keys[this.R[l * I + REF + h]]
    } else {
      h = high === undefined && key > this.seps[l][CAP - 1] ? CAP - 2 : 15
      sep = this.seps[l][h]
    }
    const r = this._cut(p, i, leaf, h)
    if (leaf) this.seps[r] = undefined
    else { this.seps[r] = this.seps[l].slice(h + 1); this.seps[l].length = h }
    this.seps[p].splice(i, 0, sep)
    this.K[p * F + i] = head(sep, this.R[p * I + SKIP])
    this._fit(l, leaf, low, sep)
    this._fit(r, leaf, sep, high)
  }

  _fit (x, leaf, low, high) {
    const max = low === undefined || high === undefined ? this.prefix.length : shared(low, high)
    const R = this.R; const skip = R[x * I + SKIP]
    if (skip <= max && max - skip < WORTH) return
    R[x * I + SKIP] = max
    for (let j = 0, n = R[x * I + N]; j < n; j++) this.K[x * F + j] = head(leaf ? this.keys[R[x * I + REF + j]] : this.seps[x][j], max)
  }

  _fitEdge (x, height, low, high, right) {
    for (let d = height; ; d--) {
      this._fit(x, d === 0, low, high)
      if (d === 0) return
      const seps = this.seps[x]; const n = seps.length
      if (right) { if (n) low = seps[n - 1]; x = this.R[x * I + REF + n] } else { if (n) high = seps[0]; x = this.R[x * I + REF] }
    }
  }

  _shrink (length) {
    this.prefix = this.prefix.slice(0, length)
    this._fitEdge(this.root, this.height, undefined, undefined, false)
    this._fitEdge(this.root, this.height, undefined, undefined, true)
  }

  delete (key) {
    const path = []; const at = []
    let x = this.root; let h = head(key, this.R[x * I + SKIP])
    for (let d = this.height; d > 0; d--) { const i = this._child(x, key, h); path.push(x); at.push(i); x = this.R[x * I + REF + i]; h = head(key, this.R[x * I + SKIP]) }
    const i = this._place(x, key, h, false)
    if (i >= this.R[x * I + N]) return false
    const id = this.R[x * I + REF + i]
    if (this.keys[id] !== key) return false
    this.keys[id] = undefined
    if (!this._take(x, i)) return true
    const d = this._drop(x, path, at)
    const p = path[d]; const seps = this.seps[p]; const s = at[d] > 0 ? at[d] - 1 : 0
    seps.splice(s, 1)
    let low, high
    for (let j = 0; j < d; j++) { const q = this.seps[path[j]]; if (at[j] > 0) low = q[at[j] - 1]; if (at[j] < q.length) high = q[at[j]] }
    this._fitEdge(this.R[p * I + REF + s], this.height - d - 1, s > 0 ? seps[s - 1] : low, s < seps.length ? seps[s] : high, at[d] > 0)
    this._lower()
    return true
  }

  _seek (key, above) {
    if (!key.startsWith(this.prefix)) { // before or after everything
      const x = this._edge(key > this.prefix)
      this.found = key > this.prefix ? this.R[x * I + N] : 0
      return x
    }
    let x = this.root; let h = head(key, this.R[x * I + SKIP])
    for (let d = this.height; d > 0; d--) { x = this.R[x * I + REF + this._child(x, key, h)]; h = head(key, this.R[x * I + SKIP]) }
    this.found = this._place(x, key, h, above)
    return x
  }
}

function shared (a, b) {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++
  return i
}

module.exports = { FlatNum, FlatStr }


/***/ },

/***/ 950
(module, __unused_webpack_exports, __webpack_require__) {

"use strict";

// B+tree for numbers only. All keys sit in one typed array: node number b owns places b to b + CAP.
// Used as a part of trees/split.js, which sends every key type to a tree that suits it
const { scan, collect, walk, CAP } = __webpack_require__(762)
const FILL = CAP - (CAP >> 2)

class Node {
  constructor (base, leaf) {
    this.base = base
    this.n = 0
    this.leaf = leaf
    this.refs = new Array(leaf ? CAP : CAP + 1)
    this.prev = null
    this.next = null
  }
}

class NumTree {
  constructor () { this.clear() }

  clear () {
    this.pool = new Float64Array(CAP * 8)
    this.used = 0
    this.free = []
    this.size = 0
    this.root = this.tail = this._node(true) // tail is the last leaf
  }

  _node (leaf) {
    if (this.free.length) return new Node(this.free.pop(), leaf)
    if (this.used + CAP > this.pool.length) { const old = this.pool; this.pool = new Float64Array(old.length * 2); this.pool.set(old) }
    const x = new Node(this.used, leaf)
    this.used += CAP
    return x
  }

  get (key, otherwise) {
    const pool = this.pool
    let x = this.root
    while (!x.leaf) x = x.refs[upper(pool, x.base, x.n, key)]
    const i = lower(pool, x.base, x.n, key)
    return i < x.n && pool[x.base + i] === key ? x.refs[i] : otherwise
  }

  insert (key, value) {
    // Keys that arrive in order go straight to the end
    const tail = this.tail; const n = tail.n
    if (n > 0 && n < CAP && key > this.pool[tail.base + n - 1]) {
      this.pool[tail.base + n] = key; tail.refs[n] = value; tail.n++; this.size++
      return true
    }
    if (this.root.n === CAP) {
      const root = this._node(false)
      root.refs[0] = this.root
      this._split(root, 0, key, true)
      this.root = root
    }
    let x = this.root; let last = true
    while (!x.leaf) {
      let i = upper(this.pool, x.base, x.n, key)
      if (x.refs[i].n === CAP) {
        this._split(x, i, key, last && i === x.n)
        if (key >= this.pool[x.base + i]) i++
      }
      last = last && i === x.n
      x = x.refs[i]
    }
    const pool = this.pool; const b = x.base; const refs = x.refs
    const i = lower(pool, b, x.n, key)
    if (i < x.n && pool[b + i] === key) return false
    for (let j = x.n; j > i; j--) { pool[b + j] = pool[b + j - 1]; refs[j] = refs[j - 1] }
    pool[b + i] = key
    refs[i] = value
    x.n++
    this.size++
    return true
  }

  _split (p, i, key, last) {
    const l = p.refs[i]; const r = this._node(l.leaf)
    const pool = this.pool; const lb = l.base; const rb = r.base
    const edge = last && key > pool[lb + CAP - 1]
    let h, sep
    if (l.leaf) {
      h = edge ? CAP - 1 : CAP >> 1
      for (let j = h; j < CAP; j++) { pool[rb + j - h] = pool[lb + j]; r.refs[j - h] = l.refs[j]; l.refs[j] = undefined }
      r.n = CAP - h
      sep = pool[rb]
      r.next = l.next; r.prev = l
      if (r.next) r.next.prev = r; else this.tail = r
      l.next = r
    } else {
      h = edge ? CAP - 2 : CAP >> 1
      sep = pool[lb + h]
      for (let j = h + 1; j < CAP; j++) pool[rb + j - h - 1] = pool[lb + j]
      for (let j = h + 1; j <= CAP; j++) { r.refs[j - h - 1] = l.refs[j]; l.refs[j] = undefined }
      r.n = CAP - h - 1
    }
    l.n = h
    for (let j = p.n; j > i; j--) { pool[p.base + j] = pool[p.base + j - 1]; p.refs[j + 1] = p.refs[j] }
    pool[p.base + i] = sep
    p.refs[i + 1] = r
    p.n++
  }

  delete (key) {
    const pool = this.pool
    const path = []; const at = []
    let x = this.root
    while (!x.leaf) { const i = upper(pool, x.base, x.n, key); path.push(x); at.push(i); x = x.refs[i] }
    const i = lower(pool, x.base, x.n, key)
    if (i === x.n || pool[x.base + i] !== key) return false
    const n = --x.n
    for (let j = i; j < n; j++) { pool[x.base + j] = pool[x.base + j + 1]; x.refs[j] = x.refs[j + 1] }
    x.refs[n] = undefined
    if (--this.size === 0) this.clear()
    else if (n === 0) this._drop(x, path, at)
    return true
  }

  _drop (x, path, at) {
    const pool = this.pool
    if (x.prev) x.prev.next = x.next
    if (x.next) x.next.prev = x.prev; else this.tail = x.prev
    this.free.push(x.base)
    let d = path.length - 1
    while (path[d].n === 0) this.free.push(path[d--].base)
    const p = path[d]; const i = at[d]
    for (let j = i > 0 ? i - 1 : 0; j < p.n - 1; j++) pool[p.base + j] = pool[p.base + j + 1]
    for (let j = i; j < p.n; j++) p.refs[j] = p.refs[j + 1]
    p.refs[p.n--] = undefined
    while (!this.root.leaf && this.root.n === 0) { this.free.push(this.root.base); this.root = this.root.refs[0] }
  }

  _seek (key, above) {
    const pool = this.pool
    let x = this.root
    while (!x.leaf) x = x.refs[upper(pool, x.base, x.n, key)]
    return { leaf: x, i: above ? upper(pool, x.base, x.n, key) : lower(pool, x.base, x.n, key) }
  }

  entries (keys, values) {
    let x = this.root
    while (!x.leaf) x = x.refs[0]
    for (; x; x = x.next) for (let i = 0; i < x.n; i++) { keys.push(this.pool[x.base + i]); values.push(x.refs[i]) }
  }

  // Replaces everything by sorted keys without doubles, see plain.js
  build (keys, values) {
    this.clear()
    if (!keys.length) return
    this._room(Math.ceil(keys.length / FILL * 1.1) + 8)
    this.size = keys.length
    let level = []; let firsts = []; let before = null
    for (let at = 0; at < keys.length; at += FILL) {
      const x = at ? this._node(true) : this.root
      x.n = Math.min(FILL, keys.length - at)
      for (let j = 0; j < x.n; j++) { this.pool[x.base + j] = keys[at + j]; x.refs[j] = values[at + j] }
      if (before) { before.next = x; x.prev = before }
      before = x
      level.push(x); firsts.push(keys[at])
    }
    this.tail = before
    while (level.length > 1) {
      const up = []; const upFirsts = []
      for (let at = 0; at < level.length; at += FILL) {
        const x = this._node(false); const c = Math.min(FILL, level.length - at)
        x.n = c - 1
        for (let j = 0; j < c; j++) { x.refs[j] = level[at + j]; if (j) this.pool[x.base + j - 1] = firsts[at + j] }
        up.push(x); upFirsts.push(firsts[at])
      }
      level = up; firsts = upFirsts
    }
    this.root = level[0]
  }

  // Makes the block big enough for this many nodes at once, instead of doubling it time after time
  _room (nodes) { if (nodes * CAP > this.pool.length) { const old = this.pool; this.pool = new Float64Array(nodes * CAP); this.pool.set(old) } }

  // Gives a key that is there another value
  replace (key, value) { const { leaf, i } = this._seek(key, false); leaf.refs[i] = value }
  _key (x, i) { return this.pool[x.base + i] }
  // See plain.js
  _end (x, high, include) {
    const pool = this.pool; const b = x.base
    if (x.n === 0 || pool[b + x.n - 1] < high) return -1
    return include ? upper(pool, b, x.n, high) : lower(pool, b, x.n, high)
  }

  _start (x, low, after) { return after ? upper(this.pool, x.base, x.n, low) : lower(this.pool, x.base, x.n, low) }
  collect (low, lowMode, high, highMode, reverse, limit, keys, values) { collect(this, low, lowMode, high, highMode, reverse, limit, keys, values) }
  range (b, out) { return scan(this, b, out) }
  walk (fn) { walk(this, fn) }
}

function lower (pool, b, n, key) {
  let lo = b; let hi = b + n
  while (lo < hi) { const m = (lo + hi) >> 1; if (pool[m] < key) lo = m + 1; else hi = m }
  return lo - b
}
function upper (pool, b, n, key) {
  let lo = b; let hi = b + n
  while (lo < hi) { const m = (lo + hi) >> 1; if (key < pool[m]) hi = m; else lo = m + 1 }
  return lo - b
}

module.exports = { NumTree }


/***/ },

/***/ 762
(module, __unused_webpack_exports, __webpack_require__) {

"use strict";

// Plain JavaScript B+tree. Every node holds ordinary arrays.
// As long as all keys are numbers, or all are strings, it compares with `<`, which the engine does fast.
// The first key of another type switches it to the full comparison. The order is the same, so nothing moves.
const { CAP } = __webpack_require__(317)
const EMPTY = 0; const NUMBERS = 1; const STRINGS = 2; const ANY = 3

class Node {
  constructor (leaf) {
    this.n = 0 // number of keys
    this.leaf = leaf
    this.keys = new Array(CAP)
    this.refs = new Array(leaf ? CAP : CAP + 1) // values in a leaf, children elsewhere
    this.prev = null
    this.next = null
  }
}

class PlainTree {
  // custom: `compare` decides about everything, also about two numbers or two strings
  constructor ({ compare, customStrings = false, custom = false }) {
    this.compare = compare
    this.customStrings = customStrings
    this.custom = custom
    this.clear()
  }

  clear () {
    this.root = this.tail = new Node(true) // tail is the last leaf
    this.size = 0
    this.kind = EMPTY
  }

  // Can `<` be used for this key against everything in the tree?
  _simple (key) {
    const t = typeof key
    return (t === 'string' && this.kind === STRINGS) || (t === 'number' && this.kind === NUMBERS && key === key) // eslint-disable-line no-self-compare
  }

  // Position of the first key that is not below `key`
  _lower (x, key, simple) {
    const keys = x.keys
    let lo = 0; let hi = x.n
    if (simple) {
      while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m] < key) lo = m + 1; else hi = m }
    } else {
      const compare = this.compare
      while (lo < hi) { const m = (lo + hi) >> 1; if (compare(keys[m], key) < 0) lo = m + 1; else hi = m }
    }
    return lo
  }

  // Position of the first key above `key`
  _upper (x, key, simple) {
    const keys = x.keys
    let lo = 0; let hi = x.n
    if (simple) {
      while (lo < hi) { const m = (lo + hi) >> 1; if (key < keys[m]) hi = m; else lo = m + 1 }
    } else {
      const compare = this.compare
      while (lo < hi) { const m = (lo + hi) >> 1; if (compare(key, keys[m]) < 0) hi = m; else lo = m + 1 }
    }
    return lo
  }

  get (key, otherwise) {
    const simple = this._simple(key)
    let x = this.root
    while (!x.leaf) x = x.refs[this._upper(x, key, simple)]
    const i = this._lower(x, key, simple)
    if (i === x.n) return otherwise
    return (simple ? x.keys[i] === key : this.compare(x.keys[i], key) === 0) ? x.refs[i] : otherwise
  }

  insert (key, value) {
    const t = typeof key
    const kind = this.custom ? ANY : t === 'string' && !this.customStrings ? STRINGS : t === 'number' && key === key ? NUMBERS : ANY // eslint-disable-line no-self-compare
    if (kind !== this.kind) this.kind = this.kind === EMPTY ? kind : ANY
    const simple = this.kind !== ANY

    // Keys that arrive in order go straight to the end
    const tail = this.tail; const n = tail.n
    if (n > 0 && n < CAP && (simple ? key > tail.keys[n - 1] : this.compare(key, tail.keys[n - 1]) > 0)) {
      tail.keys[n] = key; tail.refs[n] = value; tail.n++; this.size++
      return true
    }

    if (this.root.n === CAP) {
      const root = new Node(false)
      root.refs[0] = this.root
      this._split(root, 0, key, simple, true)
      this.root = root
    }
    let x = this.root
    let last = true // are we at the right edge of the tree?
    while (!x.leaf) {
      let i = this._upper(x, key, simple)
      if (x.refs[i].n === CAP) {
        this._split(x, i, key, simple, last && i === x.n)
        if (simple ? key >= x.keys[i] : this.compare(key, x.keys[i]) >= 0) i++
      }
      last = last && i === x.n
      x = x.refs[i]
    }
    const i = this._lower(x, key, simple)
    const keys = x.keys; const refs = x.refs
    if (i < x.n && (simple ? keys[i] === key : this.compare(keys[i], key) === 0)) return false
    for (let j = x.n; j > i; j--) { keys[j] = keys[j - 1]; refs[j] = refs[j - 1] }
    keys[i] = key
    refs[i] = value
    x.n++
    this.size++
    return true
  }

  _split (p, i, key, simple, last) {
    const l = p.refs[i]; const r = new Node(l.leaf)
    const end = l.keys[CAP - 1]
    // Keys arriving in order always land at the right edge. Splitting there unevenly keeps nodes full
    const edge = last && (simple ? key > end : this.compare(key, end) > 0)
    let h, sep
    if (l.leaf) {
      h = edge ? CAP - 1 : CAP >> 1
      for (let j = h; j < CAP; j++) { r.keys[j - h] = l.keys[j]; r.refs[j - h] = l.refs[j]; l.keys[j] = l.refs[j] = undefined }
      r.n = CAP - h
      sep = r.keys[0]
      r.next = l.next; r.prev = l
      if (r.next) r.next.prev = r; else this.tail = r
      l.next = r
    } else {
      h = edge ? CAP - 2 : CAP >> 1
      sep = l.keys[h]
      for (let j = h + 1; j < CAP; j++) r.keys[j - h - 1] = l.keys[j]
      for (let j = h + 1; j <= CAP; j++) { r.refs[j - h - 1] = l.refs[j]; l.refs[j] = undefined }
      for (let j = h; j < CAP; j++) l.keys[j] = undefined
      r.n = CAP - h - 1
    }
    l.n = h
    for (let j = p.n; j > i; j--) { p.keys[j] = p.keys[j - 1]; p.refs[j + 1] = p.refs[j] }
    p.keys[i] = sep
    p.refs[i + 1] = r
    p.n++
  }

  // A leaf is only removed once it is empty, as PostgreSQL does. Nodes are never merged
  delete (key) {
    const simple = this._simple(key)
    const path = []; const at = []
    let x = this.root
    while (!x.leaf) { const i = this._upper(x, key, simple); path.push(x); at.push(i); x = x.refs[i] }
    const i = this._lower(x, key, simple)
    if (i === x.n || !(simple ? x.keys[i] === key : this.compare(x.keys[i], key) === 0)) return false
    const n = --x.n
    for (let j = i; j < n; j++) { x.keys[j] = x.keys[j + 1]; x.refs[j] = x.refs[j + 1] }
    x.keys[n] = x.refs[n] = undefined
    if (--this.size === 0) this.clear()
    else if (n === 0) this._drop(x, path, at)
    return true
  }

  _drop (x, path, at) {
    if (x.prev) x.prev.next = x.next
    if (x.next) x.next.prev = x.prev; else this.tail = x.prev
    let d = path.length - 1
    while (path[d].n === 0) d-- // its only child is gone, so this one goes too
    const p = path[d]; const i = at[d]
    for (let j = i > 0 ? i - 1 : 0; j < p.n - 1; j++) p.keys[j] = p.keys[j + 1]
    for (let j = i; j < p.n; j++) p.refs[j] = p.refs[j + 1]
    p.refs[p.n] = undefined
    p.keys[--p.n] = undefined
    while (!this.root.leaf && this.root.n === 0) this.root = this.root.refs[0]
  }

  _seek (key, above) {
    const simple = this._simple(key)
    let x = this.root
    while (!x.leaf) x = x.refs[this._upper(x, key, simple)]
    return { leaf: x, i: above ? this._upper(x, key, simple) : this._lower(x, key, simple) }
  }

  // Adds the values between the bounds to `out`
  // Adds a key, or gives it another value
  set (key, value) { if (!this.insert(key, value)) this.replace(key, value) }

  // Gives a key that is there another value
  replace (key, value) { const { leaf, i } = this._seek(key, false); leaf.refs[i] = value }
  _key (x, i) { return x.keys[i] }
  // Where a range ends in this leaf, or -1 if it goes on after it
  _end (x, high, include) {
    const simple = this._simple(high); const last = x.keys[x.n - 1]
    if (x.n === 0 || (simple ? last < high : this.compare(last, high) < 0)) return -1
    return include ? this._upper(x, high, simple) : this._lower(x, high, simple)
  }

  // Where it starts in this leaf. 0 can mean that it starts before it
  _start (x, low, after) { const simple = this._simple(low); return after ? this._upper(x, low, simple) : this._lower(x, low, simple) }
  collect (low, lowMode, high, highMode, reverse, limit, keys, values) { collect(this, low, lowMode, high, highMode, reverse, limit, keys, values) }
  range (b, out) { return scan(this, b, out) }
  walk (fn) { walk(this, fn) }

  // Adds all keys and values to two lists, in order
  entries (keys, values) {
    let x = this.root
    while (!x.leaf) x = x.refs[0]
    for (; x; x = x.next) for (let i = 0; i < x.n; i++) { keys.push(x.keys[i]); values.push(x.refs[i]) }
  }

  // Replaces everything. The keys have to be sorted already, without doubles.
  // Nodes are filled for three quarters, so the first inserts afterwards don't all have to split one
  build (keys, values) {
    this.clear()
    if (!keys.length) return
    const FILL = CAP - (CAP >> 2)
    const first = keys[0]; const last = keys[keys.length - 1]
    const t = typeof first
    // Sorted by type first, so if both ends have the same type everything in between does too
    this.kind = this.custom || t !== typeof last ? ANY : t === 'string' && !this.customStrings ? STRINGS : t === 'number' ? NUMBERS : ANY
    this.size = keys.length
    let level = []; let seps = []
    let before = null
    for (let at = 0; at < keys.length; at += FILL) {
      const x = new Node(true)
      x.n = Math.min(FILL, keys.length - at)
      for (let j = 0; j < x.n; j++) { x.keys[j] = keys[at + j]; x.refs[j] = values[at + j] }
      if (before) { before.next = x; x.prev = before }
      before = x
      level.push(x); seps.push(x.keys[0])
    }
    this.tail = before
    while (level.length > 1) {
      const up = []; const upSeps = []
      for (let at = 0; at < level.length; at += FILL) {
        const x = new Node(false)
        const c = Math.min(FILL, level.length - at)
        x.n = c - 1
        for (let j = 0; j < c; j++) { x.refs[j] = level[at + j]; if (j) x.keys[j - 1] = seps[at + j] }
        up.push(x); upSeps.push(seps[at])
      }
      level = up; seps = upSeps
    }
    this.root = level[0]
  }
}

// Shared by the JavaScript trees: find both ends first, then copy everything in between without comparing
function scan (tree, b, out) {
  if (empty(tree, b)) return out
  let { x, i, endLeaf, end } = ends(tree, b)
  for (;;) {
    const refs = x.refs
    const stop = x === endLeaf ? end : x.n
    for (; i < stop; i++) out.push(refs[i])
    if (x === endLeaf || x.next === null) return out
    x = x.next; i = 0
  }
}

// The same with keys, a limit, and in either direction. `keys` can be null, or true to get [key, value] pairs in `values`.
// The limits come as a key and a mode: NONE, WITH that key, or WITHOUT it
const NONE = 0; const WITH = 1; const WITHOUT = 2
function collect (tree, low, lowMode, high, highMode, reverse, limit, keys, values) {
  if (limit <= 0) return
  if (reverse) return collectDown(tree, low, lowMode, high, highMode, limit, keys, values)
  let x, i = 0
  if (lowMode === NONE) { x = tree.root; while (!x.leaf) x = x.refs[0] } else ({ leaf: x, i } = tree._seek(low, lowMode === WITHOUT))
  for (;;) {
    // Only the last node needs to know where the range ends
    const end = highMode === NONE ? -1 : tree._end(x, high, highMode === WITH)
    const stop = end < 0 ? x.n : end
    for (; i < stop; i++) {
      if (keys === true) values.push([tree._key(x, i), x.refs[i]])
      else { if (keys) keys.push(tree._key(x, i)); values.push(x.refs[i]) }
      if (--limit === 0) return
    }
    if (end >= 0 || x.next === null) return
    x = x.next; i = 0
  }
}

function collectDown (tree, low, lowMode, high, highMode, limit, keys, values) {
  let x, i
  if (highMode === NONE) { x = tree.root; while (!x.leaf) x = x.refs[x.n]; i = x.n } else ({ leaf: x, i } = tree._seek(high, highMode === WITH))
  for (;;) {
    const start = lowMode === NONE ? 0 : tree._start(x, low, lowMode === WITHOUT)
    while (i-- > start) {
      if (keys === true) values.push([tree._key(x, i), x.refs[i]])
      else { if (keys) keys.push(tree._key(x, i)); values.push(x.refs[i]) }
      if (--limit === 0) return
    }
    if (start > 0 || x.prev === null) return
    x = x.prev; i = x.n
  }
}

// Where a range starts, and the place just after its end
function ends (tree, b) {
  let x, i, endLeaf, end
  if ('$gt' in b || '$gte' in b) ({ leaf: x, i } = '$gt' in b ? tree._seek(b.$gt, true) : tree._seek(b.$gte, false))
  else { x = tree.root; while (!x.leaf) x = x.refs[0]; i = 0 }
  if ('$lt' in b || '$lte' in b) ({ leaf: endLeaf, i: end } = '$lte' in b ? tree._seek(b.$lte, true) : tree._seek(b.$lt, false))
  else { endLeaf = tree.root; while (!endLeaf.leaf) endLeaf = endLeaf.refs[endLeaf.n]; end = endLeaf.n }
  return { x, i, endLeaf, end }
}

// A range that ends before it starts would walk past its own end
function empty (tree, b) {
  const hasLow = '$gt' in b || '$gte' in b; const hasHigh = '$lt' in b || '$lte' in b
  if (!hasLow || !hasHigh) return false
  const low = '$gt' in b ? b.$gt : b.$gte; const high = '$lte' in b ? b.$lte : b.$lt
  return tree.compare ? tree.compare(low, high) > 0 : low > high
}

function walk (tree, fn) {
  let x = tree.root
  while (!x.leaf) x = x.refs[0]
  for (; x; x = x.next) for (let i = 0; i < x.n; i++) fn(x.refs[i])
}

module.exports = { PlainTree, scan, collect, walk, CAP, NONE, WITH, WITHOUT }


/***/ },

/***/ 317
(module) {

"use strict";

// Only for the experiments and tests, for instance BEE_CAP=4 to test with tiny nodes. There is no `process` in a browser
const env = typeof process === 'undefined' || !process.env ? {} : process.env
module.exports = {
  CAP: +env.BEE_CAP || 32, // keys per node
  BIG_FROM: +env.BEE_BIG_FROM || 100000, // above this many keys `auto` moves from `fast` to `big`
  D: env.BEE_SEARCH || 'jump'
}


/***/ },

/***/ 982
(module, __unused_webpack_exports, __webpack_require__) {

"use strict";

// NeDB sorts by type first: undefined, null, number, string, boolean, date, array, object.
// So one sorted tree can just as well be a row of trees, each made for its own type of key.
// This turns trees that only know numbers or strings into a complete one
const { PlainTree, NONE } = __webpack_require__(762)
const SLOTS = 6

function slotOf (k) {
  if (typeof k === 'string') return 2
  if (typeof k === 'number') return k === k ? 1 : 0 // eslint-disable-line no-self-compare
  if (k === undefined || k === null) return 0
  if (typeof k === 'boolean') return 3
  if (Object.prototype.toString.call(k) === '[object Date]') return isNaN(k.getTime()) ? 5 : 4
  return 5
}

class SplitTree {
  constructor ({ compare, customStrings = false, numbers, strings }) {
    this.options = { compare, customStrings }
    this.numbers = numbers
    this.strings = customStrings ? null : strings
    this.slots = new Array(SLOTS).fill(null)
  }

  get size () { return this.slots.reduce((n, t) => n + (t ? t.size : 0), 0) }

  _make (slot) {
    const t = (slot === 1 || slot === 4) ? this.numbers() : slot === 2 && this.strings ? this.strings() : new PlainTree(this.options)
    this.slots[slot] = t
    return t
  }

  get (key, otherwise) {
    const s = slotOf(key); const t = this.slots[s]
    return t === null ? otherwise : t.get(s === 4 ? key.getTime() : key, otherwise)
  }

  insert (key, value) {
    const s = slotOf(key)
    return (this.slots[s] || this._make(s)).insert(s === 4 ? key.getTime() : key, value)
  }

  // Adds a key, or gives it another value
  set (key, value) {
    const s = slotOf(key); const t = this.slots[s] || this._make(s); const k = s === 4 ? key.getTime() : key
    if (!t.insert(k, value)) t.replace(k, value)
  }

  // Keys and values in a range, see plain.js. A date comes back as a new Date
  collect (low, lowMode, high, highMode, reverse, limit, keys, values) {
    const from = lowMode === NONE ? 0 : slotOf(low)
    const to = highMode === NONE ? SLOTS - 1 : slotOf(high)
    if (from === to && from !== 4) { // nearly always
      const t = this.slots[from]
      if (t !== null) t.collect(low, lowMode, high, highMode, reverse, limit, keys, values)
      return
    }
    for (let j = from; j <= to; j++) {
      const s = reverse ? from + to - j : j
      const t = this.slots[s]
      if (t === null) continue
      const before = values.length
      const a = s === from ? lowMode : NONE; const b = s === to ? highMode : NONE
      t.collect(a !== NONE && s === 4 ? low.getTime() : low, a, b !== NONE && s === 4 ? high.getTime() : high, b, reverse, limit - before, keys, values)
      if (keys && s === 4) for (let i = before; i < values.length; i++) { if (keys === true) values[i][0] = new Date(values[i][0]); else keys[i] = new Date(keys[i]) }
      if (values.length >= limit) return
    }
  }

  delete (key) {
    const s = slotOf(key); const t = this.slots[s]
    return t === null ? false : t.delete(s === 4 ? key.getTime() : key)
  }

  range (b, out) {
    const lowName = '$gt' in b ? '$gt' : '$gte' in b ? '$gte' : null
    const highName = '$lte' in b ? '$lte' : '$lt' in b ? '$lt' : null
    const from = lowName ? slotOf(b[lowName]) : 0
    const to = highName ? slotOf(b[highName]) : SLOTS - 1
    for (let s = from; s <= to; s++) {
      const t = this.slots[s]
      if (t === null) continue
      const c = {}
      if (lowName && s === from) c[lowName] = s === 4 ? b[lowName].getTime() : b[lowName]
      if (highName && s === to) c[highName] = s === 4 ? b[highName].getTime() : b[highName]
      t.range(c, out)
    }
    return out
  }

  // Replaces everything by sorted keys without doubles
  build (keys, values) {
    this.slots.fill(null)
    for (let from = 0; from < keys.length;) {
      const s = slotOf(keys[from])
      let to = from + 1
      while (to < keys.length && slotOf(keys[to]) === s) to++
      const part = keys.slice(from, to)
      this._make(s).build(s === 4 ? part.map(k => k.getTime()) : part, values.slice(from, to))
      from = to
    }
  }

  walk (fn) { for (const t of this.slots) if (t) t.walk(fn) }
  extraBytes () { return this.slots.reduce((n, t) => n + (t && t.extraBytes ? t.extraBytes() : 0), 0) }
  destroy () { for (const t of this.slots) if (t && t.destroy) t.destroy() }
}

module.exports = { SplitTree }


/***/ },

/***/ 961
(module, __unused_webpack_exports, __webpack_require__) {

"use strict";

// B+tree for strings only, compared like `<` does. Two ideas from database research:
//  - heads: six characters of every key are kept as one number, next to each other in a typed array.
//    Most comparisons are then number against number. Only when those are equal are the strings compared.
//  - prefix skipping: all keys that can end up in a node share the start that the two separators around the node share.
//    The node's heads start after that, so long shared beginnings don't make all heads equal.
// Used as a part of trees/split.js
const { scan, collect, walk, CAP } = __webpack_require__(762)
const WORTH = 3 // only skip more characters if it is at least this many: another skip means computing another head
const FILL = CAP - (CAP >> 2)

// Never puts two keys in the wrong order. They can be equal for different keys, and then the strings decide.
// Characters from 255 up don't fit in a byte: they all count as 255, and whatever follows is left out
function head (s, at) {
  const n = s.length
  if (at + 6 <= n) {
    const a = s.charCodeAt(at); const b = s.charCodeAt(at + 1); const c = s.charCodeAt(at + 2)
    const d = s.charCodeAt(at + 3); const e = s.charCodeAt(at + 4); const f = s.charCodeAt(at + 5)
    if ((a | b | c | d | e | f) < 255) return (a << 16 | b << 8 | c) * 16777216 + (d << 16 | e << 8 | f)
  }
  let h = 0; let i = 0
  for (; i < 6; i++) {
    const c = at + i < n ? s.charCodeAt(at + i) : 0
    h = h * 256 + (c < 255 ? c : 255)
    if (c >= 255) { i++; break }
  }
  for (; i < 6; i++) h *= 256
  return h
}

function shared (a, b) {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++
  return i
}

class Node {
  constructor (base, leaf) {
    this.base = base
    this.n = 0
    this.skip = 0 // characters left out of the heads
    this.leaf = leaf
    this.keys = new Array(CAP)
    this.refs = new Array(leaf ? CAP : CAP + 1)
    this.prev = null
    this.next = null
  }
}

class StrTree {
  constructor () { this.clear() }

  clear () {
    this.pool = new Float64Array(CAP * 8)
    this.used = 0
    this.free = []
    this.size = 0
    this.prefix = '' // what all keys in the tree start with
    this.root = this.tail = this._node(true) // tail is the last leaf
  }

  _node (leaf) {
    if (this.free.length) return new Node(this.free.pop(), leaf)
    if (this.used + CAP > this.pool.length) { const old = this.pool; this.pool = new Float64Array(old.length * 2); this.pool.set(old) }
    const x = new Node(this.used, leaf)
    this.used += CAP
    return x
  }

  get (key, otherwise) {
    // A key without the shared beginning takes a wrong turn here, but it isn't in the tree, so it isn't found either
    const pool = this.pool
    let x = this.root; let skip = x.skip; let h = head(key, skip)
    while (!x.leaf) {
      x = x.refs[upper(pool, x, key, h)]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    const i = lower(pool, x, key, h)
    return i < x.n && pool[x.base + i] === h && x.keys[i] === key ? x.refs[i] : otherwise
  }

  insert (key, value) {
    if (this.size === 0) this.prefix = key
    else if (!key.startsWith(this.prefix)) this._shrink(shared(key, this.prefix))
    // Keys that arrive in order go straight to the end
    const tail = this.tail; const last = tail.n
    if (last > 0 && last < CAP && key > tail.keys[last - 1]) {
      this.pool[tail.base + last] = head(key, tail.skip)
      tail.keys[last] = key; tail.refs[last] = value; tail.n++; this.size++
      return true
    }

    if (this.root.n === CAP) {
      const root = this._node(false)
      root.skip = this.prefix.length
      root.refs[0] = this.root
      this._split(root, 0, key, undefined, undefined)
      this.root = root
    }
    let x = this.root; let skip = x.skip; let h = head(key, skip)
    let low, high // the separators around x
    while (!x.leaf) {
      let i = upper(this.pool, x, key, h)
      if (x.refs[i].n === CAP) {
        this._split(x, i, key, i > 0 ? x.keys[i - 1] : low, i < x.n ? x.keys[i] : high)
        if (key >= x.keys[i]) i++
      }
      if (i > 0) low = x.keys[i - 1]
      if (i < x.n) high = x.keys[i]
      x = x.refs[i]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    const i = lower(this.pool, x, key, h)
    const pool = this.pool; const b = x.base; const keys = x.keys; const refs = x.refs
    if (i < x.n && pool[b + i] === h && keys[i] === key) return false
    for (let j = x.n; j > i; j--) { pool[b + j] = pool[b + j - 1]; keys[j] = keys[j - 1]; refs[j] = refs[j - 1] }
    pool[b + i] = h
    keys[i] = key
    refs[i] = value
    x.n++
    this.size++
    return true
  }

  _split (p, i, key, low, high) {
    const l = p.refs[i]; const r = this._node(l.leaf)
    const pool = this.pool; const lb = l.base; const rb = r.base
    const edge = high === undefined && key > l.keys[CAP - 1]
    let h, sep
    r.skip = l.skip
    if (l.leaf) {
      h = edge ? CAP - 1 : CAP >> 1
      for (let j = h; j < CAP; j++) {
        pool[rb + j - h] = pool[lb + j]; r.keys[j - h] = l.keys[j]; r.refs[j - h] = l.refs[j]
        l.keys[j] = l.refs[j] = undefined
      }
      r.n = CAP - h
      sep = r.keys[0]
      r.next = l.next; r.prev = l
      if (r.next) r.next.prev = r; else this.tail = r
      l.next = r
    } else {
      h = edge ? CAP - 2 : CAP >> 1
      sep = l.keys[h]
      for (let j = h + 1; j < CAP; j++) { pool[rb + j - h - 1] = pool[lb + j]; r.keys[j - h - 1] = l.keys[j] }
      for (let j = h + 1; j <= CAP; j++) { r.refs[j - h - 1] = l.refs[j]; l.refs[j] = undefined }
      for (let j = h; j < CAP; j++) l.keys[j] = undefined
      r.n = CAP - h - 1
    }
    l.n = h
    for (let j = p.n; j > i; j--) { pool[p.base + j] = pool[p.base + j - 1]; p.keys[j] = p.keys[j - 1]; p.refs[j + 1] = p.refs[j] }
    pool[p.base + i] = head(sep, p.skip)
    p.keys[i] = sep
    p.refs[i + 1] = r
    p.n++
    this._fit(l, low, sep)
    this._fit(r, sep, high)
  }

  // Chooses how many characters a node skips, given the separators around it
  _fit (x, low, high) {
    const max = low === undefined || high === undefined ? this.prefix.length : shared(low, high)
    if (x.skip <= max && max - x.skip < WORTH) return
    x.skip = max
    for (let j = 0; j < x.n; j++) this.pool[x.base + j] = head(x.keys[j], max)
  }

  // Same, down one edge of a part of the tree
  _fitEdge (x, low, high, right) {
    for (;;) {
      this._fit(x, low, high)
      if (x.leaf) return
      if (right) { if (x.n) low = x.keys[x.n - 1]; x = x.refs[x.n] } else { if (x.n) high = x.keys[0]; x = x.refs[0] }
    }
  }

  // Only the nodes at the two outer edges rely on the tree's own prefix
  _shrink (length) {
    this.prefix = this.prefix.slice(0, length)
    this._fitEdge(this.root, undefined, undefined, false)
    this._fitEdge(this.root, undefined, undefined, true)
  }

  delete (key) {
    const pool = this.pool
    const path = []; const at = []
    let x = this.root; let skip = x.skip; let h = head(key, skip)
    while (!x.leaf) {
      const i = upper(pool, x, key, h)
      path.push(x); at.push(i)
      x = x.refs[i]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    const i = lower(pool, x, key, h)
    if (i === x.n || x.keys[i] !== key) return false
    const n = --x.n
    for (let j = i; j < n; j++) { pool[x.base + j] = pool[x.base + j + 1]; x.keys[j] = x.keys[j + 1]; x.refs[j] = x.refs[j + 1] }
    x.keys[n] = x.refs[n] = undefined
    if (--this.size === 0) this.clear()
    else if (n === 0) this._drop(x, path, at)
    return true
  }

  _drop (x, path, at) {
    const pool = this.pool
    if (x.prev) x.prev.next = x.next
    if (x.next) x.next.prev = x.prev; else this.tail = x.prev
    this.free.push(x.base)
    let d = path.length - 1
    while (path[d].n === 0) this.free.push(path[d--].base)
    const p = path[d]; const i = at[d]
    for (let j = i > 0 ? i - 1 : 0; j < p.n - 1; j++) { pool[p.base + j] = pool[p.base + j + 1]; p.keys[j] = p.keys[j + 1] }
    for (let j = i; j < p.n; j++) p.refs[j] = p.refs[j + 1]
    p.refs[p.n--] = undefined
    p.keys[p.n] = undefined
    // The neighbour now also covers the removed part, so it may have to skip less
    let low, high
    for (let j = 0; j < d; j++) { if (at[j] > 0) low = path[j].keys[at[j] - 1]; if (at[j] < path[j].n) high = path[j].keys[at[j]] }
    const s = i > 0 ? i - 1 : 0
    this._fitEdge(p.refs[s], s > 0 ? p.keys[s - 1] : low, s < p.n ? p.keys[s] : high, i > 0)
    while (!this.root.leaf && this.root.n === 0) { this.free.push(this.root.base); this.root = this.root.refs[0] }
  }

  _seek (key, above) {
    let x = this.root
    if (!key.startsWith(this.prefix)) { // before or after everything
      const before = key < this.prefix
      while (!x.leaf) x = x.refs[before ? 0 : x.n]
      return { leaf: x, i: before ? 0 : x.n }
    }
    const pool = this.pool
    let skip = x.skip; let h = head(key, skip)
    while (!x.leaf) {
      x = x.refs[upper(pool, x, key, h)]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    return { leaf: x, i: above ? upper(pool, x, key, h) : lower(pool, x, key, h) }
  }

  entries (keys, values) {
    let x = this.root
    while (!x.leaf) x = x.refs[0]
    for (; x; x = x.next) for (let i = 0; i < x.n; i++) { keys.push(x.keys[i]); values.push(x.refs[i]) }
  }

  // Replaces everything by sorted keys without doubles, see plain.js
  build (keys, values) {
    this.clear()
    if (!keys.length) return
    const nodes = Math.ceil(keys.length / FILL * 1.1) + 8
    if (nodes * CAP > this.pool.length) this.pool = new Float64Array(nodes * CAP)
    this.size = keys.length
    this.prefix = shared(keys[0], keys[keys.length - 1]) === keys[0].length ? keys[0] : keys[0].slice(0, shared(keys[0], keys[keys.length - 1]))
    let level = []; let firsts = []; let before = null
    for (let at = 0; at < keys.length; at += FILL) {
      const x = at ? this._node(true) : this.root
      x.n = Math.min(FILL, keys.length - at)
      for (let j = 0; j < x.n; j++) { x.keys[j] = keys[at + j]; x.refs[j] = values[at + j] }
      if (before) { before.next = x; x.prev = before }
      before = x
      level.push(x); firsts.push(keys[at])
    }
    this.tail = before
    this._heads(level, firsts)
    while (level.length > 1) {
      const up = []; const upFirsts = []
      for (let at = 0; at < level.length; at += FILL) {
        const x = this._node(false); const c = Math.min(FILL, level.length - at)
        x.n = c - 1
        for (let j = 0; j < c; j++) { x.refs[j] = level[at + j]; if (j) x.keys[j - 1] = firsts[at + j] }
        up.push(x); upFirsts.push(firsts[at])
      }
      level = up; firsts = upFirsts
      this._heads(level, firsts)
    }
    this.root = level[0]
  }

  // The separators around a node are the first key under it and the first key under the next one
  _heads (level, firsts) {
    for (let i = 0; i < level.length; i++) {
      const x = level[i]; const own = this.prefix.length
      const max = i === 0 || i === level.length - 1 ? own : shared(firsts[i], firsts[i + 1])
      x.skip = max - own < WORTH ? own : max
      for (let j = 0; j < x.n; j++) this.pool[x.base + j] = head(x.keys[j], x.skip)
    }
  }

  // Gives a key that is there another value
  replace (key, value) { const { leaf, i } = this._seek(key, false); leaf.refs[i] = value }
  _key (x, i) { return x.keys[i] }
  // See plain.js. Comparing the strings is fine here: it happens once or a few times per range
  _end (x, high, include) { return x.n === 0 || x.keys[x.n - 1] < high ? -1 : this._start(x, high, include) }
  _start (x, low, after) {
    const keys = x.keys
    let lo = 0; let hi = x.n
    while (lo < hi) { const m = (lo + hi) >> 1; const k = keys[m]; if (k < low || (after && k === low)) lo = m + 1; else hi = m }
    return lo
  }

  collect (low, lowMode, high, highMode, reverse, limit, keys, values) { collect(this, low, lowMode, high, highMode, reverse, limit, keys, values) }
  range (b, out) { return scan(this, b, out) }
  walk (fn) { walk(this, fn) }
}

function lower (pool, x, key, h) {
  const b = x.base; const keys = x.keys
  let lo = 0; let hi = x.n
  while (lo < hi) { const m = (lo + hi) >> 1; const g = pool[b + m]; if (g < h || (g === h && keys[m] < key)) lo = m + 1; else hi = m }
  return lo
}
function upper (pool, x, key, h) {
  const b = x.base; const keys = x.keys
  let lo = 0; let hi = x.n
  while (lo < hi) { const m = (lo + hi) >> 1; const g = pool[b + m]; if (h < g || (h === g && key < keys[m])) hi = m; else lo = m + 1 }
  return lo
}

module.exports = { StrTree, head }


/***/ }

/******/ 	});
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/global */
/******/ 	__webpack_require__.g = (function() {
/******/ 		if (typeof globalThis === 'object') return globalThis;
/******/ 		try {
/******/ 			return this || new Function('return this')();
/******/ 		} catch (e) {
/******/ 			if (typeof window === 'object') return window;
/******/ 		}
/******/ 	})();
/******/ 	
/************************************************************************/
/******/ 	
/******/ 	// startup
/******/ 	// Load entry module and return exports
/******/ 	// This entry module is referenced by other modules so it can't be inlined
/******/ 	let __webpack_exports__ = __webpack_require__(572);
/******/ 	
/******/ 	return __webpack_exports__;
/******/ })()
;
});