/* eslint-env mocha */
/**
 * Tests for the callback versions of the functions. Browsers and React Native don't have all of Node.js, so some run the
 * package in a VM context which doesn't have it either
 */
const { AsyncLocalStorage } = require('async_hooks')
const { spawnSync } = require('child_process')
const fs = require('fs')
const Module = require('module')
const path = require('path')
const vm = require('vm')
const { assert } = require('chai')
const Datastore = require('../lib/datastore')

const workspaceDb = path.resolve('workspace/callbacks.db')

const runInChild = (script, args = []) => spawnSync(process.execPath, [...args, '-e', script], { encoding: 'utf8', timeout: 8000 })

const datastorePath = JSON.stringify(require.resolve('../lib/datastore'))

// The storage module of a platform, and the library it keeps the data with
const platforms = {
  'React Native': { storage: 'storage.react-native.js', library: '@react-native-async-storage/async-storage', exports: store => ({ default: store }) },
  browser: { storage: 'storage.browser.js', library: 'localforage', exports: store => ({ createInstance: () => store }) }
}

// Load the package as a bundler would build it, in a context without `process`, `Buffer`, `util` and `setImmediate`, so
// that any use of them fails
const loadWithoutNode = ({ storage, library, exports }) => {
  const stored = new Map()
  const store = {
    getItem: async key => stored.has(key) ? stored.get(key) : null,
    setItem: async (key, value) => { stored.set(key, value) },
    removeItem: async key => { stored.delete(key) }
  }
  const printed = []
  const context = vm.createContext({ console: { warn: line => printed.push(line) }, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask })
  const replaced = Object.fromEntries(Object.entries({ 'storage.js': storage, 'customUtils.js': 'customUtils.js' })
    .map(([name, replacement]) => [require.resolve(`../lib/${name}`), require.resolve(`../browser-version/lib/${replacement}`)]))
  const cache = new Map()

  const load = filename => {
    if (!cache.has(filename)) {
      const module = { exports: {} }
      cache.set(filename, module)
      const requireFrom = request => {
        if (request === library) return exports(store)
        // With the slash, `events` is the package and not the module of Node.js
        const resolved = Module.createRequire(filename).resolve(request === 'events' ? 'events/' : request)
        assert.isTrue(path.isAbsolute(resolved), `${filename} requires ${request}, which only Node.js has`)
        return load(replaced[resolved] || resolved)
      }
      const wrapper = vm.runInContext(`(function (module, exports, require) {${fs.readFileSync(filename, 'utf8')}\n})`, context, { filename })
      wrapper(module, module.exports, requireFrom)
    }
    return cache.get(filename).exports
  }

  context.Nedb = load(require.resolve('../lib/datastore'))
  return { context, printed }
}

// Calls every function which takes a callback, one after the other. Prints how many arguments each callback got, whether
// it was called only after the function had returned, and the message of the error
const callEverything = `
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
    const Datastore = Nedb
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
    return JSON.stringify(seen)
  }
  main()
`

const expected = [
  ['autoload', 1], ['loadDatabase', 1], ['insert', 2], ['insert again', 1, 'Can\'t insert key "a", it violates the unique constraint'],
  ['find', 2], ['find badly', 1, '$or operator used without an array'], ['findOne', 2], ['count', 2], ['exec', 2], ['update', 4],
  ['remove', 2], ['ensureIndex', 1], ['removeIndex', 1], ['compactDatafile', 1], ['persistence.compactDatafile', 1], ['dropDatabase', 1]
].map(([name, length, message = null]) => [name, length, true, message])

describe('Callbacks', function () {
  beforeEach(function () {
    fs.rmSync(workspaceDb, { force: true })
  })

  after(function () {
    fs.rmSync(workspaceDb, { force: true })
  })

  for (const [name, platform] of Object.entries(platforms)) {
    it(`All call back without process, Buffer, util and setImmediate, with the ${name} storage`, async function () {
      const { context, printed } = loadWithoutNode(platform)
      assert.deepEqual(vm.runInContext('[typeof process, typeof Buffer, typeof util, typeof setImmediate]', context).join(), 'undefined,undefined,undefined,undefined')
      assert.deepEqual(JSON.parse(await vm.runInContext(callEverything, context)), expected)
      assert.lengthOf(printed, 1)
      assert.include(printed[0], 'DeprecationWarning: ')
    })
  }

  describe('autoload', function () {
    // What happens around an autoload, in a program which has handlers for both kinds of errors
    const autoload = (contents, options) => {
      fs.writeFileSync(workspaceDb, contents)
      const { stdout, stderr, status } = runInChild(`
        const events = []
        for (const type of ['uncaughtException', 'unhandledRejection']) process.on(type, err => events.push(type + ': ' + err.message))
        const db = new (require(${datastorePath}))({ filename: ${JSON.stringify(workspaceDb)}, autoload: true, ${options} })
        db.autoloadPromise.then(() => events.push('autoloadPromise resolved'), err => events.push('autoloadPromise rejected: ' + err?.message))
        process.on('exit', () => console.log(JSON.stringify(events)))`)
      assert.deepEqual([stderr, status], ['', 0])
      return JSON.parse(stdout)
    }
    const damage = '100% of the data file is corrupt, more than given corruptAlertThreshold (10%). Cautiously refusing to start NeDB to prevent dataloss.'
    const onload = "onload: (...args) => { events.push('onload: ' + args.map(arg => arg && arg.message)) }"
    const throwing = "onload: (...args) => { events.push('onload: ' + args.length); throw new Error('mine') }"

    it('Without onload, a failure is an uncaught exception, also with a handler for unhandled rejections', function () {
      assert.deepEqual(autoload('x\ny\n', ''), [`autoloadPromise rejected: ${damage}`, `uncaughtException: ${damage}`])
      assert.deepEqual(autoload('{"_id":1}\n', ''), ['autoloadPromise resolved'])
    })

    it('onload gets null or the error, before autoloadPromise is settled for others', function () {
      assert.deepEqual(autoload('{"_id":1}\n', onload), ['onload: ', 'autoloadPromise resolved'])
      assert.deepEqual(autoload('{"_id":1}\n', 'onload: (...args) => { events.push(args) }'), [[null], 'autoloadPromise resolved'])
      assert.deepEqual(autoload('x\ny\n', onload), [`onload: ${damage}`, `autoloadPromise rejected: ${damage}`])
    })

    it('A failure without a reason is not taken for a success', function () {
      const hooks = 'beforeDeserialization: line => line, afterSerialization: () => { throw undefined }'
      const message = 'Promise was rejected with a falsy value'
      assert.include(autoload('{"_id":1}\n', `${hooks}, ${onload}`), `onload: ${message}`)
      assert.include(autoload('{"_id":1}\n', hooks), `uncaughtException: ${message}`)
    })

    it('An error which onload throws is an uncaught exception, and changes nothing else', function () {
      assert.deepEqual(autoload('{"_id":1}\n', throwing), ['onload: 1', 'autoloadPromise resolved', 'uncaughtException: mine'])
      assert.deepEqual(autoload('x\ny\n', throwing), ['onload: 1', `autoloadPromise rejected: ${damage}`, 'uncaughtException: mine'])
    })
  })

  it('Come in the order of the calls', async function () {
    for (const options of [{}, { filename: workspaceDb }]) {
      const db = new Datastore(options)
      // dropDatabase discards the calls which still wait for the first load
      await db.loadDatabaseAsync()
      const order = []
      const calls = [
        done => db.loadDatabase(done),
        done => db.insert({ a: 1 }, done),
        done => db.find({}, done),
        done => db.ensureIndex({ fieldName: 'a' }, done),
        done => db.insert({ a: 1 }, done),
        done => db.count({}, done),
        done => db.update({}, { $set: { b: 1 } }, {}, done),
        done => db.removeIndex('a', done),
        done => db.findOne({}, done),
        done => db.compactDatafile(done),
        done => db.find({ $or: 1 }, done),
        done => db.find({}).exec(done),
        done => db.remove({}, {}, done),
        done => db.dropDatabase(done),
        done => db.loadDatabase(done),
        done => db.count({}, done)
      ]
      await Promise.all(calls.map((call, i) => new Promise(resolve => call(() => {
        order.push(i)
        resolve()
      }))))
      assert.deepEqual(order, [...calls.keys()])
    }
  })

  it('Let timers run during a long chain of callbacks', async function () {
    const db = new Datastore()
    await db.insertAsync({ a: 1 })
    let calls = 0
    let callsBeforeTimer
    setTimeout(() => { callsBeforeTimer = calls }, 1)
    await new Promise(resolve => {
      const next = () => db.findOne({ a: 1 }, () => {
        calls += 1
        if (calls < 10000) next()
        else resolve()
      })
      next()
    })
    assert.isBelow(callsBeforeTimer, 10000)
  })

  it('Keep the context of AsyncLocalStorage, also for a call which waited for a load', async function () {
    const context = new AsyncLocalStorage()
    const db = new Datastore({ filename: workspaceDb })
    const seen = []
    const call = (name, run) => context.run(name, () => new Promise(resolve => run(err => {
      seen.push([name, context.getStore(), err ? err.errorType : null])
      resolve()
    })))
    const waiting = [
      call('insert', done => db.insert({ _id: 'a' }, done)),
      call('refused insert', done => db.insert({ _id: 'a' }, done)),
      call('find', done => db.find({}, done))
    ]
    await context.run('load', () => db.loadDatabaseAsync())
    await Promise.all(waiting)
    await call('count', done => db.count({}, done))
    assert.deepEqual(seen, [['insert', 'insert', null], ['refused insert', 'refused insert', 'uniqueViolated'], ['find', 'find', null], ['count', 'count', null]])
  })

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
      const Datastore = require(${datastorePath})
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

  it('An error thrown by a listener of compaction.done is an uncaught exception, and the load or compaction succeeds', function () {
    const child = runInChild(`
      const db = new (require(${datastorePath}))({ filename: ${JSON.stringify(workspaceDb)} })
      const events = []
      const outcome = (name, promise) => promise.then(() => events.push(name), err => events.push(name + ' failed: ' + err.message))
      for (const type of ['uncaughtException', 'unhandledRejection']) process.on(type, err => events.push(type + ': ' + err.message))
      process.on('exit', () => console.log(JSON.stringify(events)))
      let count = 0
      db.on('compaction.done', () => { count += 1; throw new Error('listener ' + count) })
      outcome('insert', db.insertAsync({ _id: '1' })) // It waits for the load
      outcome('load', db.loadDatabaseAsync())
      outcome('compaction', db.compactDatafileAsync())
    `)
    assert.equal(child.status, 0, child.stderr)
    assert.sameMembers(JSON.parse(child.stdout), ['uncaughtException: listener 1', 'load', 'insert', 'uncaughtException: listener 2', 'compaction'])
  })

  it('Deprecated calls warn once each, with the same text and no code', function () {
    const script = `
      const Datastore = require(${datastorePath})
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
