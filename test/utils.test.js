/* eslint-env mocha */
const { rejects } = require('assert')
const fs = require('fs/promises')
const path = require('path')
const vm = require('vm')
const zlib = require('zlib')
const { assert } = require('chai')
const { callbackify, promisify } = require('util')
const { constants: fsConstants, readdirSync, rmSync } = require('fs')
const storage = require('../lib/storage')
const { callBack, deprecate } = require('../lib/utils')

const waterfallAsync = async tasks => {
  for (const task of tasks) {
    await promisify(task)()
  }
}

const waterfall = callbackify(waterfallAsync)

const eachAsync = async (arr, iterator) => Promise.all(arr.map(el => promisify(iterator)(el)))

const each = callbackify(eachAsync)

const apply = function (fn) {
  const args = Array.prototype.slice.call(arguments, 1)
  return function () {
    return fn.apply(
      null, args.concat(Array.prototype.slice.call(arguments))
    )
  }
}

const whilstAsync = async (test, fn) => {
  while (test()) await promisify(fn)()
}

const whilst = callbackify(whilstAsync)

const wait = delay => new Promise(resolve => {
  setTimeout(resolve, delay)
})
const exists = path => fs.access(path, fsConstants.FS_OK).then(() => true, () => false)

// eslint-disable-next-line n/no-callback-literal
const existsCallback = (path, callback) => fs.access(path, fsConstants.FS_OK).then(() => callback(true), () => callback(false))

// Gives the same whole numbers below `limit` for the same seed (mulberry32)
const createRandom = seed => limit => {
  seed = (seed + 0x6D2B79F5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) % limit
}

// The message has to be equal to a string, or match a regular expression
const assertRejects = (promise, message) => rejects(promise, typeof message === 'string' ? { message } : message)

// For tests in which a datastore warns. They would be printed otherwise, and one which shouldn't come wouldn't be noticed among them
const expectWarnings = (db, type = 'changed-elsewhere') => db.on('warning', warning => assert.equal(warning.type, type))

// Have the datastore use another storage module, like the browser and react-native fields of package.json do. Returns a
// function which undoes that
const replaceStorage = replacement => {
  const original = { ...storage }
  const use = functions => {
    for (const name of Object.keys(storage)) delete storage[name]
    Object.assign(storage, functions)
  }

  use(replacement)
  return () => use(original)
}

// The contents of a datafile without its check lines, after making sure that each of them fits the lines after it. `read` undoes
// the hook. With `allListed`, a line which no check line lists is refused, too
const withoutCheckLines = (contents, read = line => line, { allListed = false } = {}) => {
  let checksums = [] // Of the lines which have to come next
  const otherLines = contents.split('\n').filter(line => {
    const [, list] = /^\{"\$\$(?:batch|block)":(\[.*\])\}$/.exec(read(line)) ?? []
    if (list) {
      assert.lengthOf(checksums, 0, 'lines are missing before this check line')
      checksums = JSON.parse(list)
      assert.isNotEmpty(checksums)
      return false
    }
    if (checksums.length > 0) assert.equal(zlib.crc32(line).toString(16).padStart(8, '0'), checksums.shift(), line)
    else if (allListed) assert.equal(line, '', 'no check line lists this line')
    return true
  })
  assert.lengthOf(checksums, 0, 'lines are missing at the end')
  return otherLines.join('\n')
}

// The copies which NeDB has made of a damaged datafile, in the order in which it made them
const findCopies = filename => {
  const folder = path.dirname(filename)
  return readdirSync(folder).filter(name => name.startsWith(`${path.basename(filename)}.damaged-`)).sort().map(name => `${folder}/${name}`)
}

const removeCopies = filename => {
  for (const copy of findCopies(filename)) rmSync(copy)
}

module.exports.assertRejects = assertRejects
module.exports.createRandom = createRandom
module.exports.expectWarnings = expectWarnings
module.exports.findCopies = findCopies
module.exports.removeCopies = removeCopies
module.exports.replaceStorage = replaceStorage
module.exports.withoutCheckLines = withoutCheckLines
module.exports.whilst = whilst
module.exports.apply = apply
module.exports.waterfall = waterfall
module.exports.each = each
module.exports.wait = wait
module.exports.exists = exists
module.exports.existsCallback = existsCallback
module.exports.callbackify = callbackify

const calledWith = promise => new Promise(resolve => callBack(promise, (...args) => resolve(args)))

// lib/utils.js as it runs where `process` is missing or incomplete, with what it printed
const deprecateWithout = async globals => {
  const printed = []
  const context = { ...globals, module: { exports: {} }, console: { warn: line => printed.push(line) } }
  vm.runInNewContext(await fs.readFile(require.resolve('../lib/utils'), 'utf8'), context)
  return { deprecate: context.module.exports.deprecate, printed }
}

describe('Utilities', function () {
  it('callBack gives the callback the result, or only the error', async function () {
    const failure = new Error('failure')
    assert.deepEqual(await calledWith(Promise.resolve(1)), [null, 1])
    assert.deepEqual(await calledWith(Promise.resolve(undefined)), [null, undefined])
    assert.deepEqual(await calledWith(Promise.reject(failure)), [failure])
  })

  it('callBack makes an error of a rejection without a reason', async function () {
    for (const reason of [undefined, null, 0, '']) {
      const args = await calledWith(Promise.reject(reason))
      assert.lengthOf(args, 1)
      assert.instanceOf(args[0], Error)
      assert.equal(args[0].message, 'Promise was rejected with a falsy value')
      assert.equal(args[0].code, 'ERR_FALSY_VALUE_REJECTION')
      assert.strictEqual(args[0].reason, reason)
    }
  })

  it('callBack uses the setImmediate there is at the time of the call, and queueMicrotask without one', async function () {
    const original = globalThis.setImmediate
    const used = []
    try {
      globalThis.setImmediate = fn => {
        used.push('setImmediate')
        original(fn)
      }
      assert.deepEqual(await calledWith(Promise.resolve(1)), [null, 1])
      globalThis.setImmediate = undefined
      assert.deepEqual(await calledWith(Promise.resolve(2)), [null, 2])
    } finally {
      globalThis.setImmediate = original
    }
    assert.deepEqual(used, ['setImmediate'])
  })

  it('deprecate passes on this, the arguments and the result', function () {
    const original = process.noDeprecation
    process.noDeprecation = true
    try {
      const object = { n: 1, add: deprecate(function (m) { return this.n + m }, 'add is deprecated') }
      assert.equal(object.add(2), 3)
    } finally {
      process.noDeprecation = original
    }
  })

  it('deprecate warns with console.warn where there is no process.emitWarning, once per message', async function () {
    for (const globals of [{}, { process: {} }]) {
      const context = await deprecateWithout(globals)
      for (let i = 0; i < 2; i++) {
        assert.equal(context.deprecate(x => x, 'a is deprecated')(i), i)
        context.deprecate(() => {}, 'b is deprecated')()
      }
      assert.deepEqual(context.printed, ['DeprecationWarning: a is deprecated', 'DeprecationWarning: b is deprecated'])
    }
  })

  it('deprecate gives the code to process.emitWarning', async function () {
    const emitted = []
    const context = await deprecateWithout({ process: { emitWarning: (...args) => emitted.push(args) } })
    context.deprecate(() => {}, 'a is deprecated', 'NEDB001')()
    assert.deepEqual(emitted.map(args => args.slice(0, 3)), [['a is deprecated', 'DeprecationWarning', 'NEDB001']])
    assert.deepEqual(context.printed, [])
  })
})
