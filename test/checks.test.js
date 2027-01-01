/* eslint-env mocha */
const zlib = require('zlib')
const { assert } = require('chai')
const { getCheckLine, getChecksum } = require('../lib/checks')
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
})
