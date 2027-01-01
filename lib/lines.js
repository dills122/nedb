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
 * A byte order mark at the start is left out.
 * @param {Iterable<string>|AsyncIterable<string>} chunks
 * @return {AsyncGenerator<lineGroup>}
 * @alias module:lines.readLines
 */
async function * readLines (chunks) {
  let atStart = true
  // Kept in pieces until its end is found, so a line which spans many chunks is only searched and copied once
  let currentLine = []

  for await (let chunk of chunks) {
    if (chunk === '') continue
    if (atStart && chunk[0] === '\uFEFF') chunk = chunk.slice(1)
    atStart = false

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
