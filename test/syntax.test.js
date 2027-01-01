/* eslint-env mocha */
const fs = require('fs')
const path = require('path')
const { assert } = require('chai')

describe('Syntax', function () {
  it('Uses no ||=, &&= and ??=, which browserify can\'t read', function () {
    for (const folder of ['lib', 'browser-version/lib']) {
      const directory = path.join(__dirname, '..', folder)
      for (const filename of fs.readdirSync(directory)) {
        assert.notMatch(fs.readFileSync(path.join(directory, filename), 'utf8'), /(\|\||&&|\?\?)=/, `${folder}/${filename}`)
      }
    }
  })
})
