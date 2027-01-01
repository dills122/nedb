/* eslint-env mocha */
const assert = require('assert').strict
const { readLines } = require('../lib/lines')

const read = async chunks => {
  const res = []
  for await (const { lines, unfinished } of readLines(chunks)) res.push(...lines.map(l => [l, unfinished]))
  return res
}

describe('Lines', function () {
  it('Only splits on \\n', async () => {
    assert.deepEqual(await read(['a\u2028b\u2029c\u0085d\re\nf\n']), [['a\u2028b\u2029c\u0085d\re', false], ['f', false]])
  })

  it('Joins lines cut anywhere', async () => {
    assert.deepEqual(await read([...'ab\ncd\n']), [['ab', false], ['cd', false]])
  })

  it('Joins a character cut between two chunks', async () => {
    const [high, low] = '😀'.split('')
    assert.deepEqual(await read(['a' + high, low + 'b\n']), [['a😀b', false]])
  })

  it('Tells an unfinished last line apart', async () => {
    assert.deepEqual(await read(['ab\nc', 'd']), [['ab', false], ['cd', true]])
  })

  it('Ignores a byte order mark at the start', async () => {
    assert.deepEqual(await read(['\uFEFFab\n']), [['ab', false]])
    assert.deepEqual(await read(['', '\uFEFF', 'ab\n']), [['ab', false]])
  })

  it('Keeps the same character anywhere else', async () => {
    assert.deepEqual(await read(['ab\n', '\uFEFFcd\uFEFF\n']), [['ab', false], ['\uFEFFcd\uFEFF', false]])
  })

  it('Yields nothing without text', async () => {
    assert.deepEqual(await read([]), [])
    assert.deepEqual(await read(['']), [])
    assert.deepEqual(await read(['\uFEFF']), [])
  })

  it('Accepts an async iterable, and only reads the next chunk when asked to', async () => {
    let nbRead = 0
    const chunks = async function * () {
      for (const chunk of ['a\nb', 'c\nd\n', 'e\n']) {
        nbRead += 1
        yield chunk
      }
    }

    const reader = readLines(chunks())
    assert.deepEqual((await reader.next()).value, { lines: ['a'], unfinished: false })
    assert.equal(nbRead, 1)
    assert.deepEqual((await reader.next()).value, { lines: ['bc', 'd'], unfinished: false })
    assert.equal(nbRead, 2)
  })

  it('Passes on an error of the chunks', async () => {
    const error = new Error('Disk failure')
    const chunks = async function * () {
      yield 'a\n'
      throw error
    }

    const reader = readLines(chunks())
    await reader.next()
    await assert.rejects(reader.next(), error)
  })
})
