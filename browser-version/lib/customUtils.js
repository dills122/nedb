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
