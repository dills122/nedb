/**
 * Lines with the checksums of the lines after them. They show whether a save was written completely, and whether a line was
 * changed later. This only works with text: reading, writing and serialization hooks are the task of the caller.
 * @module checks
 * @private
 */
const { crc32 } = require('./customUtils.js')

/**
 * Get the checksum of a line as it is in the datafile, without its line feed.
 * @param {string} line
 * @return {string} 8 hex digits
 * @alias module:checks.getChecksum
 */
const getChecksum = line => crc32(line).toString(16).padStart(8, '0')

/**
 * Make the line to write before some other lines. Documents can't look like it, since their field names can't start with `$`.
 * @param {string} kind `$$batch` for the lines of one save, or `$$block` for a part of a rewritten datafile
 * @param {string[]} lines As they are written, so after the serialization hook. The check line itself still has to go through it
 * @return {string}
 * @alias module:checks.getCheckLine
 */
const getCheckLine = (kind, lines) => JSON.stringify({ [kind]: lines.map(getChecksum) })

// Interface
module.exports.getChecksum = getChecksum
module.exports.getCheckLine = getCheckLine
