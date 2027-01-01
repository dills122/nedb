/**
 * Utility functions that need to be reimplemented for each environment.
 * This is the version for Node.js
 * @module customUtilsNode
 * @private
 */
const crypto = require('crypto')
const zlib = require('zlib')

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
const uid = len => crypto.randomBytes(Math.ceil(Math.max(8, len * 2)))
  .toString('base64')
  .replace(/[+/]/g, '')
  .slice(0, len)

/**
 * Node.js' [zlib.crc32]{@link https://nodejs.org/api/zlib.html#zlibcrc32data-value}.
 * @function
 * @param {string} text Its bytes in UTF-8 count
 * @param {number} [start = 0] The result for the text before this one, to go on from there
 * @return {number}
 * @alias module:customUtilsNode.crc32
 */
const crc32 = zlib.crc32

// Interface
module.exports.uid = uid
module.exports.crc32 = crc32
