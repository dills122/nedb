/* eslint-env mocha */
const chai = require('chai')
const zlib = require('zlib')
const customUtils = require('../lib/customUtils')
const browserCustomUtils = require('../browser-version/lib/customUtils')
const { createRandom } = require('./utils.test.js')

const { assert } = chai

chai.should()
describe('customUtils', function () {
  describe('uid', function () {
    it('Generates a string of the expected length', function () {
      customUtils.uid(3).length.should.equal(3)
      customUtils.uid(16).length.should.equal(16)
      customUtils.uid(42).length.should.equal(42)
      customUtils.uid(1000).length.should.equal(1000)
    })

    // Very small probability of conflict
    it('Generated uids should not be the same', function () {
      customUtils.uid(56).should.not.equal(customUtils.uid(56))
    })
  })

  for (const [name, { crc32, encodeLine, joinLines }] of [['Node.js', customUtils], ['browser', browserCustomUtils]]) {
    describe(`crc32, ${name} version`, function () {
      it('Gives the CRC-32 of the text as UTF-8, where half a surrogate pair is written as U+FFFD', function () {
        assert.equal(crc32('123456789'), 0xcbf43926)
        const random = createRandom(1)
        // Every length in UTF-8, the limits between them, and surrogates with and without their other half
        const codes = [0, 0x41, 0x7f, 0x80, 0x7ff, 0x800, 0xd7ff, 0xd800, 0xdbff, 0xdc00, 0xdfff, 0xe000, 0xfffd, 0xffff]
        const randomText = () => String.fromCharCode(...Array.from({ length: random(20) }, () => random(4) ? codes[random(codes.length)] : random(0x10000)))
        const texts = ['', 'abc', 'é€😀', '\ud800x', 'x\udc00', '\ud83d\ud83d\ude00', '\udc00\ud800', ...Array.from({ length: 1000 }, randomText)]
        for (const text of texts) assert.equal(crc32(text), zlib.crc32(Buffer.from(text, 'utf8')), JSON.stringify(text))
      })

      it('Can go on from the result for the text before', function () {
        assert.equal(crc32('def', crc32('abc')), crc32('abcdef'))
        assert.equal(crc32('', crc32('abc')), crc32('abc'))
        assert.equal(crc32('😀b', crc32('aé')), zlib.crc32('aé😀b'))
      })
    })

    it(`encodeLine and joinLines keep the bytes of short and long lines, ${name} version`, function () {
      const [short, long] = ['é😀', '€'.repeat(1000)]
      for (const lines of [[], [''], ['', ''], [short, ''], [long], ['', long, ''], [short, short, long, long, short, '', long]]) {
        const encoded = lines.map(encodeLine)
        assert.deepEqual(encoded.map(line => `${line}`), lines)
        assert.equal(`${joinLines(encoded)}`, lines.join('\n'))
      }
    })
  }
})
