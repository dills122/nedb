/* eslint-env mocha */
/**
 * Tests for the callback versions of the functions. Browsers and React Native don't have all of Node.js, so some run in a
 * child process which has its `process` taken apart
 */
const { spawnSync } = require('child_process')
const { assert } = require('chai')
const Datastore = require('../lib/datastore')

const runInChild = (script, args = []) => spawnSync(process.execPath, [...args, '-e', script], { encoding: 'utf8', timeout: 8000 })

const paths = Object.fromEntries(Object.entries({
  datastore: '../lib/datastore',
  storage: '../lib/storage',
  reactNativeStorage: '../browser-version/lib/storage.react-native.js',
  browserStorage: '../browser-version/lib/storage.browser.js',
  localforage: 'localforage'
}).map(([name, request]) => [name, JSON.stringify(require.resolve(request))]))

// A Map in place of what the platform's storage library keeps
const standIns = {
  'React Native': `
    const Module = require('module')
    const resolveFilename = Module._resolveFilename
    const name = '@react-native-async-storage/async-storage'
    Module._resolveFilename = (request, ...args) => request === name ? request : resolveFilename(request, ...args)
    require.cache[name] = { id: name, loaded: true, exports: { default: store } }
    const platformStorage = require(${paths.reactNativeStorage})
  `,
  browser: `
    require.cache[${paths.localforage}] = { id: ${paths.localforage}, loaded: true, exports: { createInstance: () => store } }
    const platformStorage = require(${paths.browserStorage})
  `
}

// Calls every function which takes a callback, one after the other. Prints how many arguments each callback got, whether
// it was called only after the function had returned, and the message of the error
const callEverything = platform => `
  const stored = new Map()
  const store = {
    getItem: async key => stored.has(key) ? stored.get(key) : null,
    setItem: async (key, value) => { stored.set(key, value) },
    removeItem: async key => { stored.delete(key) }
  }
  ${standIns[platform]}
  const storage = require(${paths.storage})
  for (const name of Object.keys(storage)) delete storage[name]
  Object.assign(storage, platformStorage)
  const Datastore = require(${paths.datastore})

  const { nextTick, emitWarning } = process
  delete process.nextTick
  process.emitWarning = undefined
  const warnings = []
  console.warn = message => warnings.push(message)

  const seen = []
  const call = (name, run) => new Promise(resolve => {
    let returned = false
    run((...args) => {
      seen.push([name, args.length, returned, args[0] ? args[0].message : null])
      resolve()
    })
    returned = true
  })

  const main = async () => {
    let db
    await call('autoload', done => { db = new Datastore({ filename: 'd', autoload: true, onload: done }) })
    await call('loadDatabase', done => db.loadDatabase(done))
    await call('insert', done => db.insert({ _id: 'a' }, done))
    await call('insert again', done => db.insert({ _id: 'a' }, done))
    await call('find', done => db.find({}, done))
    await call('find badly', done => db.find({ $or: 'a' }, done))
    await call('findOne', done => db.findOne({}, done))
    await call('count', done => db.count({}, done))
    await call('exec', done => db.find({}).exec(done))
    await call('update', done => db.update({}, { $set: { b: 1 } }, {}, done))
    await call('remove', done => db.remove({}, {}, done))
    await call('ensureIndex', done => db.ensureIndex({ fieldName: 'b' }, done))
    await call('removeIndex', done => db.removeIndex('b', done))
    await call('compactDatafile', done => db.compactDatafile(done))
    await call('persistence.compactDatafile', done => db.persistence.compactDatafile(done))
    await call('dropDatabase', done => db.dropDatabase(done))

    process.nextTick = nextTick
    process.emitWarning = emitWarning
    console.log(JSON.stringify({ seen, warnings: warnings.length }))
  }
  main()
`

const expected = [
  ['autoload', 0], ['loadDatabase', 1], ['insert', 2], ['insert again', 1, 'Can\'t insert key "a", it violates the unique constraint'],
  ['find', 2], ['find badly', 1, '$or operator used without an array'], ['findOne', 2], ['count', 2], ['exec', 2], ['update', 4],
  ['remove', 2], ['ensureIndex', 1], ['removeIndex', 1], ['compactDatafile', 1], ['persistence.compactDatafile', 1], ['dropDatabase', 1]
].map(([name, length, message = null]) => [name, length, true, message])

describe('Callbacks', function () {
  for (const platform of Object.keys(standIns)) {
    it(`All call back without process.nextTick, with the ${platform} storage`, function () {
      const child = runInChild(callEverything(platform))
      assert.equal(child.status, 0, child.stderr)
      assert.deepEqual(JSON.parse(child.stdout), { seen: expected, warnings: 1 })
    })
  }

  it('Are never called before the function has returned, also in memory only', async function () {
    const db = new Datastore()
    for (const run of [
      done => db.loadDatabase(done),
      done => db.insert({ a: 1 }, done),
      done => db.find({}, done),
      done => db.count({}, done),
      done => db.findOne({}).exec(done),
      done => db.ensureIndex({ fieldName: 'a' }, done),
      done => db.removeIndex('a', done),
      done => db.compactDatafile(done)
    ]) {
      let returned = false
      await new Promise(resolve => {
        run(() => {
          assert.isTrue(returned)
          resolve()
        })
        returned = true
      })
    }
  })

  it('An error thrown by a callback is an uncaught exception, with its own stack', function () {
    const child = runInChild(`
      const Datastore = require(${paths.datastore})
      const seen = []
      process.on('uncaughtException', (err, origin) => {
        seen.push([origin, err.message, err.stack.includes('thrower')])
      })
      process.on('exit', () => console.log(JSON.stringify(seen)))
      const db = new Datastore()
      const thrower = name => function thrower () { throw new Error(name) }
      db.insert({ a: 1 }, thrower('insert'))
      db.count({}, thrower('count'))
      db.find({}).exec(thrower('exec'))
      db.find({ $or: 1 }, thrower('failed find'))
    `)
    assert.equal(child.status, 0, child.stderr)
    assert.sameDeepMembers(JSON.parse(child.stdout), ['insert', 'count', 'exec', 'failed find']
      .map(name => ['uncaughtException', name, true]))
  })

  it('Deprecated calls warn once each, with the same text and no code', function () {
    const script = `
      const Datastore = require(${paths.datastore})
      const seen = []
      process.on('warning', w => seen.push([w.name, w.code === undefined, w.message]))
      process.on('exit', () => console.log(JSON.stringify(seen)))
      new Datastore('')
      new Datastore('')
      const { persistence } = new Datastore()
      for (let i = 0; i < 2; i++) {
        persistence.compactDatafile()
        persistence.setAutocompactionInterval(5000)
        persistence.stopAutocompaction()
      }
    `
    const text = name => `@dills1220/nedb: calling Datastore#persistence#${name} is deprecated, please use Datastore#${name}, it will be removed in the next major version.`
    const child = runInChild(script)
    assert.equal(child.status, 0, child.stderr)
    assert.deepEqual(JSON.parse(child.stdout), [
      '@dills1220/nedb: Giving a string to the Datastore constructor is deprecated and will be removed in the next major version. Please use an options object with an argument \'filename\'.',
      text('compactDatafile'),
      text('setAutocompactionInterval'),
      text('stopAutocompaction')
    ].map(message => ['DeprecationWarning', true, message]))

    const silenced = runInChild(script, ['--no-deprecation'])
    assert.equal(silenced.status, 0, silenced.stderr)
    assert.deepEqual(JSON.parse(silenced.stdout), [])
  })
})
