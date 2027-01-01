/* eslint-env mocha */
/**
 * Tests that the files in browser-version/out can be loaded in every way in which they are used. They are only rebuilt for a
 * release, so this isn't a part of `npm test`. Run `npm run build:browser` before it
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { assert } = require('chai')

const environments = {
  'a script tag': context => {
    context.window = context
    return () => context.window.Nedb
  },
  'importScripts in a web worker': context => () => context.Nedb, // There is no window
  'require()': context => {
    context.window = context
    context.module = { exports: {} }
    context.exports = context.module.exports
    return () => context.module.exports
  },
  AMD: context => {
    let loaded
    context.window = context
    context.define = (dependencies, factory) => {
      assert.lengthOf(dependencies, 0)
      loaded = factory()
    }
    context.define.amd = {}
    return () => loaded
  }
}

describe('Built files for browsers', function () {
  for (const filename of ['nedb.js', 'nedb.min.js']) {
    const code = fs.readFileSync(path.join(__dirname, '../out', filename), 'utf8')

    for (const [name, prepare] of Object.entries(environments)) {
      it(`${filename} can be loaded with ${name}`, async function () {
        const context = { console, setTimeout, clearTimeout, queueMicrotask, MessageChannel }
        context.self = context
        const getNedb = prepare(context)
        vm.runInNewContext(code, context, { filename })

        const Nedb = getNedb()
        assert.isFunction(Nedb)
        const db = new Nedb()
        await db.insertAsync({ _id: 'id1', planet: 'Earth' })
        assert.equal((await db.findOneAsync({ planet: 'Earth' }))._id, 'id1')
      })
    }
  }
})
