/* eslint-env mocha */
const zlib = require('zlib')
const { assert } = require('chai')
const { CheckReader, getCheckLine, getChecksum, parseCheckLine } = require('../lib/checks')
const model = require('../lib/model')

const ada = '{"_id":"k1","name":"Ada"}'

describe('Check lines', function () {
  it('The checksum of a line is its CRC-32, with 8 hex digits in lower case', function () {
    assert.equal(getChecksum('123456789'), 'cbf43926')
    assert.equal(getChecksum(''), '00000000')
    assert.equal(getChecksum(ada), zlib.crc32(ada).toString(16).padStart(8, '0'))

    const line = Array.from({ length: 1000 }, (_, i) => `line ${i}`).find(line => zlib.crc32(line) < 0x1000000)
    assert.match(getChecksum(line), /^0[0-9a-f]{7}$/)
  })

  it('A check line lists the checksum of each line, in their order', function () {
    assert.equal(getCheckLine('$$batch', [ada]), `{"$$batch":["${zlib.crc32(ada).toString(16).padStart(8, '0')}"]}`)
    assert.equal(getCheckLine('$$block', ['123456789', '']), '{"$$block":["cbf43926","00000000"]}')
    assert.deepEqual(model.deserialize(getCheckLine('$$block', ['123456789', ''])), { $$block: ['cbf43926', '00000000'] })
  })

  it('A check line is parsed like any JSON, however many checksums it has', function () {
    const single = getCheckLine('$$batch', [ada])
    for (const line of [
      single, getCheckLine('$$block', [ada]), getCheckLine('$$batch', [ada, ada]), '{"$$batch":[]}', '{"$$batch":["cbf4392"]}',
      '{"$$batch":["CBF43926"]}', '{"$$batch":["\\u0030bf439"]}', '{"$$batch":["cbf43926"],"_id":1}', `${single} `
    ]) assert.deepEqual(parseCheckLine(line), JSON.parse(line), line)
    for (const line of [single.slice(0, -1), `${single}x`, `${single}${single}`, single.replace(':', '')]) {
      assert.throws(() => parseCheckLine(line), SyntaxError)
    }
    for (const line of [ada, ` ${single}`, '{"$$indexRemoved":"a"}', '']) assert.isNull(parseCheckLine(line))
  })
})

// Cuts a line, as a program does which is stopped while it writes it
const cut = line => line.slice(0, -5)

describe('Reading check lines', function () {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(_id => JSON.stringify({ _id }))
  const a2 = '{"_id":"a","edited":true}'
  const batch = (...lines) => getCheckLine('$$batch', lines)
  const block = (...lines) => getCheckLine('$$block', lines)

  const parse = line => {
    try {
      return JSON.parse(line)
    } catch (e) {
      return null
    }
  }

  // What a reader makes of these lines: the `_id`s which were applied, `null` for a line that can't be read, and the report
  const read = (lines, { isLastUnfinished = false, hasHooks = false } = {}) => {
    const applied = []
    const reader = new CheckReader(value => applied.push(value && value._id), hasHooks)
    lines.forEach((line, i) => {
      const candidates = line.endsWith('\r') ? [line, line.slice(0, -1)] : [line]
      reader.add(candidates, parse(line), i + 1, isLastUnfinished && i === lines.length - 1)
    })
    return { applied, ...reader.end() }
  }
  const expected = (applied, report) => ({ applied, isSaveUnfinished: false, damaged: 0, damagedLines: [], isPlain: false, ...report })

  it('Lines without a check line are accepted', function () {
    assert.deepEqual(read([a, b]), expected(['a', 'b']))
    assert.deepEqual(read([a, batch(b), b, c, d]), expected(['a', 'b', 'c', 'd']))
    assert.deepEqual(read([c, block(a, b), a, b, d]), expected(['c', 'a', 'b', 'd']))
  })

  it('A file is plain if each line is listed by a $$block line, exactly as it is', function () {
    assert.deepEqual(read([]), expected([], { isPlain: true }))
    assert.deepEqual(read([block(a, b), a, b, block(c), c]), expected(['a', 'b', 'c'], { isPlain: true }))
    assert.deepEqual(read([block(a, a), a, a]), expected(['a', 'a'], { isPlain: true }))
    for (const lines of [
      [block(a), a, batch(b), b],
      [block(a), a, b],
      [b, block(a), a],
      [block(a), a + '\r'],
      [block(a) + '\r', a]
    ]) assert.isFalse(read(lines).isPlain, lines.join('\n'))
  })

  it('The lines of a block can be in any order', function () {
    assert.deepEqual(read([block(a, b, c, c), c, a, c, b]), expected(['c', 'a', 'c', 'b'], { isPlain: true }))
  })

  it('A complete save is applied once its last line is there', function () {
    const applied = []
    const reader = new CheckReader(value => applied.push(value._id))
    for (const [i, line] of [batch(a, b), a, b].entries()) {
      assert.deepEqual(applied, [])
      reader.add([line], parse(line), i + 1, false)
    }
    assert.deepEqual(applied, ['a', 'b'])
  })

  for (const [what, lines] of [
    ['has no line', [batch(a, b)]],
    ['has only its first lines', [batch(a, b, c), a, b]],
    ['ends within its first line', [batch(a, b), cut(a)]],
    ['ends within a later line', [batch(a, b, c), a, b, cut(c)]],
    ['ends with zero bytes', [batch(a, b), a, '\0'.repeat(10)]],
    ['ends within a line, and zero bytes come after it', [batch(a, b), a, cut(b) + '\0'.repeat(10)]],
    ['ends within its check line', [cut(batch(a, b))]],
    ['only has zero bytes', ['\0'.repeat(10)]]
  ]) {
    it(`A last save which ${what} is left out`, function () {
      const isLastUnfinished = parse(lines.at(-1)) === null
      const report = { isSaveUnfinished: true }
      assert.deepEqual(read(lines, { isLastUnfinished }), expected([], report))
      assert.deepEqual(read([d, ...lines], { isLastUnfinished }), expected(['d'], report))
      assert.deepEqual(read([batch(d), d, ...lines], { isLastUnfinished }), expected(['d'], report))
      assert.deepEqual(read([block(d), d, ...lines], { isLastUnfinished }), expected(['d'], report))
    })
  }

  it('Without its last line feed, a save is still complete', function () {
    assert.deepEqual(read([batch(a, b), a, b], { isLastUnfinished: true }), expected(['a', 'b']))
  })

  for (const [what, lines, applied, damagedLines] of [
    ['A changed line', [batch(a, b), a2, b], ['a', 'b'], [2]],
    ['A changed last line', [batch(b, a), b, a2], ['b', 'a'], [3]],
    ['A changed line in a block', [block(a, b), a2, b], ['a', 'b'], [2]],
    ['An unreadable line', [batch(a, b), 'x', b], [null, 'b'], [2]],
    ['An unreadable last line with a line feed', [batch(a, b), a, 'x'], ['a', null], [3]],
    ['An unreadable line in a block', [block(a, b), a, 'x'], ['a', null], [3]],
    ['An unreadable line which no check line lists', [batch(a), a, 'x', b], ['a', null, 'b'], [3]],
    ['An unreadable line without any check line', [a, 'x', b], ['a', null, 'b'], [2]],
    ['A missing first line', [batch(a, b), b], ['b'], [1]],
    ['A missing line, and the save is not the last one', [batch(a, b), a, batch(c), c], ['a', 'c'], [1]],
    ['A missing line in the last block', [block(a, b), a], ['a'], [1]],
    ['An unreadable check line', [a, '{"$$batch":["x', b, c], ['a', null, 'b', 'c'], [2]],
    ['A line in a save which is not complete', [batch(a, b), a, c], ['a', 'c'], [3]]
  ]) {
    it(`${what} is damage, and everything that can be read is kept`, function () {
      assert.deepEqual(read(lines), expected(applied, { damaged: 1, damagedLines }))
    })
  }

  it('A last line which was cut off is damage next to other damage in its save, and in a block, but is not applied as unreadable', function () {
    assert.deepEqual(read([batch(a, b, c), a2, b, cut(c)], { isLastUnfinished: true }), expected(['a', 'b'], { damaged: 2, damagedLines: [2, 4] }))
    assert.deepEqual(read([batch(a, b, c), b, a, cut(c)], { isLastUnfinished: true }), expected(['b', 'a'], { damaged: 1, damagedLines: [4] }))
    assert.deepEqual(read([block(a, b), a, cut(b)], { isLastUnfinished: true }), expected(['a'], { damaged: 1, damagedLines: [3] }))
  })

  it('A last line which was cut off is a save of its own if other lines explain what is missing', function () {
    const report = { isSaveUnfinished: true, damaged: 1, damagedLines: [2] }
    for (const makeCheckLine of [batch, block]) {
      assert.deepEqual(read([makeCheckLine(a, b), a2, b, cut(batch(c))], { isLastUnfinished: true }), expected(['a', 'b'], report))
      assert.deepEqual(read([makeCheckLine(a, b), 'x', b, cut(batch(c))], { isLastUnfinished: true }), expected([null, 'b'], report))
    }
  })

  it('With hooks, a last line which can be read, but is not listed, can be cut off as well', function () {
    const options = { isLastUnfinished: true, hasHooks: true }
    for (const lines of [[batch(a, b), a, d], [batch(a), d]]) assert.deepEqual(read([c, ...lines], options), expected(['c'], { isSaveUnfinished: true }))
    assert.deepEqual(read([batch(a, b), a, b], options), expected(['a', 'b']))

    // Nothing is left out if that doesn't explain all of it, or if it wasn't a save
    assert.deepEqual(read([batch(a, b), a2, d], options), expected(['a', 'd'], { damaged: 2, damagedLines: [2, 3] }))
    assert.deepEqual(read([block(a, b), a, d], options), expected(['a', 'd'], { damaged: 1, damagedLines: [3] }))
    assert.deepEqual(read([batch(a), a, d], options), expected(['a', 'd']))
    assert.deepEqual(read([d], options), expected(['d']))
    assert.deepEqual(read([batch(a, b), a, d], { hasHooks: true }), expected(['a', 'd'], { damaged: 1, damagedLines: [3] }))
  })

  it('A line which hides damage counts as damaged, unless it stands for a missing one', function () {
    const readHiding = lines => {
      const reader = new CheckReader(() => {}, true)
      lines.forEach((line, i) => reader.add([line], parse(line), i + 1, false, line === d || line === batch(d)))
      const { damaged, damagedLines } = reader.end()
      return [damaged, damagedLines]
    }
    assert.deepEqual(readHiding([batch(a), a, d]), [1, [3]])
    assert.deepEqual(readHiding([batch(a), a, batch(d), d]), [1, [3]])
    assert.deepEqual(readHiding([batch(a, b), d, b]), [1, [2]])
    // The check line itself, and the one which it lists is missing
    assert.deepEqual(readHiding([a, batch(d), batch(c), c]), [2, [2]])
  })

  it('A save whose last line is there, but can\'t be read, is not unfinished', function () {
    const hooked = 'not JSON, as if the hook had failed'
    assert.deepEqual(read([batch(a, hooked), a, hooked], { isLastUnfinished: true }), expected(['a'], { damaged: 1, damagedLines: [3] }))
  })

  it('Each line counts as damaged once, and the first ten line numbers are given', function () {
    // 2 lines are missing, and 1 can't be read
    assert.deepEqual(read([block(a, b, c), 'x', c]), expected([null, 'c'], { damaged: 2, damagedLines: [1, 2] }))
    // 1 can't be read, and 1 was changed
    assert.deepEqual(read([block(a, b, c), a2, 'x', c]), expected(['a', null, 'c'], { damaged: 2, damagedLines: [2, 3] }))
    // One line became two
    assert.deepEqual(read([block(a, b), 'x', 'y', b]), expected([null, null, 'b'], { damaged: 2, damagedLines: [2, 3] }))

    // 1 was changed, and something else was added which can't be read
    assert.deepEqual(read([block(a, b), a2, b, 'x']), expected(['a', 'b', null], { damaged: 2, damagedLines: [2, 4] }))
    assert.deepEqual(read([block(a, b), a, 'x', d]), expected(['a', null, 'd'], { damaged: 2, damagedLines: [3, 4] }))
    // 1 was changed, and 1 was added. It could be either of them
    assert.deepEqual(read([block(a, b), d, a2, b]), expected(['d', 'a', 'b'], { damaged: 1, damagedLines: [2, 3] }))

    const { damaged, damagedLines } = read([block(a, b), a, ...Array(8).fill('x'), batch(c, d), 'x', 'y', 'z'])
    assert.equal(damaged, 11)
    assert.deepEqual(damagedLines, [3, 4, 5, 6, 7, 8, 9, 10, 12, 13])
  })

  it('Changing all lines of a large save does not take long', function () {
    const lines = Array.from({ length: 100000 }, (_, i) => `{"_id":${i}}`)
    const { damaged } = read([batch(...lines), ...lines.map(line => `${line} `)])
    assert.equal(damaged, 100000)
    assert.equal(read([block(...lines), ...lines.toReversed()]).damaged, 0)
  })

  it('A document with a field of the same name is not a check line', function () {
    const doc = '{"_id":"a","$$batch":["00000000"]}'
    assert.deepEqual(read([doc, b]), expected(['a', 'b']))
  })

  it('splitEnd finds the line which is there completely before other characters', function () {
    const splitEnd = (lines, line) => {
      const reader = new CheckReader(() => {})
      lines.forEach((line, i) => reader.add([line], parse(line), i + 1, false))
      return reader.splitEnd(line)
    }
    for (const end of ['\0', 'x', '\0'.repeat(1000)]) {
      assert.deepEqual(splitEnd([batch(a, b), a], b + end), [b, end])
      assert.deepEqual(splitEnd([block(a, b), a], b + end), [b, end])
      assert.deepEqual(splitEnd([batch(a, b), a2], b + end), [b, end])
      assert.deepEqual(splitEnd([batch(a, b), a], cut(b) + end), [cut(b) + end])
      assert.deepEqual(splitEnd([], a + end), [a + end])
    }
    assert.deepEqual(splitEnd([batch(a)], a), [a])
    assert.deepEqual(splitEnd([batch('ends with\0')], 'ends with\0'), ['ends with\0'])
  })
})
