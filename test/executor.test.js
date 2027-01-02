/* eslint-env mocha */
const chai = require('chai')
const testDb = 'workspace/test.db'
const fs = require('fs')
const { waterfall } = require('./utils.test.js')
const Datastore = require('../lib/datastore')
const Persistence = require('../lib/persistence')
const model = require('../lib/model')
const storage = require('../lib/storage')
const Executor = require('../lib/executor')
const { callbackify } = require('util')
const { spawnSync } = require('child_process')

const { assert } = chai
chai.should()

// Test that even if a callback throws an exception, the next DB operations will still be executed
// We prevent Mocha from catching the exception we throw on purpose by remembering all current handlers, remove them and register them back after test ends
function testThrowInCallback (d, done) {
  const currentUncaughtExceptionHandlers = process.listeners('uncaughtException')
  const currentUnhandledRejectionHandlers = process.listeners('unhandledRejection')

  process.removeAllListeners('uncaughtException')
  process.removeAllListeners('unhandledRejection')

  // eslint-disable-next-line n/handle-callback-err
  process.on('uncaughtException', function (err) {
    // Do nothing with the error which is only there to test we stay on track
  })

  process.on('unhandledRejection', function MINE (ex) {
    // Do nothing with the error which is only there to test we stay on track
  })

  // eslint-disable-next-line n/handle-callback-err
  d.find({}, function (err) {
    process.nextTick(function () {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ bar: 1 }, function (err) {
        process.removeAllListeners('uncaughtException')
        process.removeAllListeners('unhandledRejection')
        for (let i = 0; i < currentUncaughtExceptionHandlers.length; i += 1) {
          process.on('uncaughtException', currentUncaughtExceptionHandlers[i])
        }
        for (let i = 0; i < currentUnhandledRejectionHandlers.length; i += 1) {
          process.on('unhandledRejection', currentUnhandledRejectionHandlers[i])
        }

        done()
      })
    })

    throw new Error('Some error')
  })
}

// Test that if the callback is falsy, the next DB operations will still be executed
function testFalsyCallback (d, done) {
  d.insert({ a: 1 }, null)
  process.nextTick(function () {
    d.update({ a: 1 }, { a: 2 }, {}, null)
    process.nextTick(function () {
      d.update({ a: 2 }, { a: 1 }, null)
      process.nextTick(function () {
        d.remove({ a: 2 }, {}, null)
        process.nextTick(function () {
          d.remove({ a: 2 }, null)
          process.nextTick(function () {
            d.find({}, done)
          })
        })
      })
    })
  })
}

// Test that operations are executed in the right order
// We prevent Mocha from catching the exception we throw on purpose by remembering all current handlers, remove them and register them back after test ends
function testRightOrder (d, done) {
  const currentUncaughtExceptionHandlers = process.listeners('uncaughtException')

  process.removeAllListeners('uncaughtException')

  // eslint-disable-next-line n/handle-callback-err
  process.on('uncaughtException', function (err) {
    // Do nothing with the error which is only there to test we stay on track
  })

  // eslint-disable-next-line n/handle-callback-err
  d.find({}, function (err, docs) {
    docs.length.should.equal(0)

    d.insert({ a: 1 }, function () {
      d.update({ a: 1 }, { a: 2 }, {}, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs[0].a.should.equal(2)

          process.nextTick(function () {
            d.update({ a: 2 }, { a: 3 }, {}, function () {
              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs[0].a.should.equal(3)

                process.removeAllListeners('uncaughtException')
                for (let i = 0; i < currentUncaughtExceptionHandlers.length; i += 1) {
                  process.on('uncaughtException', currentUncaughtExceptionHandlers[i])
                }

                done()
              })
            })
          })

          throw new Error('Some error')
        })
      })
    })
  })
}

// Note:  The following test does not have any assertion because it
// is meant to address the deprecation warning:
// (node) warning: Recursive process.nextTick detected. This will break in the next version of node. Please use setImmediate for recursive deferral.
// see
const testEventLoopStarvation = function (d, done) {
  const times = 1001
  let i = 0
  while (i < times) {
    i++
    // eslint-disable-next-line n/handle-callback-err
    d.find({ bogus: 'search' }, function (err, docs) {
    })
  }
  done()
}

// Test that operations are executed in the right order even with no callback
function testExecutorWorksWithoutCallback (d, done) {
  d.insert({ a: 1 })
  d.insert({ a: 2 }, false)
  // eslint-disable-next-line n/handle-callback-err
  d.find({}, function (err, docs) {
    docs.length.should.equal(2)
    done()
  })
}

describe('Executor', function () {
  describe('With persistent database', function () {
    let d

    beforeEach(function (done) {
      d = new Datastore({ filename: testDb })
      d.filename.should.equal(testDb)
      d.inMemoryOnly.should.equal(false)

      waterfall([
        function (cb) {
          callbackify((filename) => Persistence.ensureParentDirectoryExistsAsync(filename))(testDb, function () {
            fs.access(testDb, fs.constants.F_OK, function (err) {
              if (!err) {
                fs.unlink(testDb, cb)
              } else { return cb() }
            })
          })
        },
        function (cb) {
          d.loadDatabase(function (err) {
            assert.isNull(err)
            d.getAllData().length.should.equal(0)
            return cb()
          })
        }
      ], done)
    })

    it('A throw in a callback doesnt prevent execution of next operations', function (done) {
      testThrowInCallback(d, done)
    })

    it('A falsy callback doesnt prevent execution of next operations', function (done) {
      testFalsyCallback(d, done)
    })

    it('Operations are executed in the right order', function (done) {
      testRightOrder(d, done)
    })

    it('Does not starve event loop and raise warning when more than 1000 callbacks are in queue', function (done) {
      testEventLoopStarvation(d, done)
    })

    it('Works in the right order even with no supplied callback', function (done) {
      testExecutorWorksWithoutCallback(d, done)
    })
  }) // ==== End of 'With persistent database' ====

  describe('Around a load', function () {
    const { appendFileAsync, crashSafeWriteFileLinesAsync } = storage
    let d

    beforeEach(function () {
      fs.mkdirSync('workspace', { recursive: true })
      fs.rmSync(testDb, { force: true })
      d = new Datastore({ filename: testDb })
    })

    afterEach(function () { Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync }) })

    const reload = async () => {
      const db = new Datastore({ filename: testDb })
      await db.loadDatabaseAsync()
      return db
    }

    it('Operations called before and after the load never run at the same time', async function () {
      let running = 0
      let overlaps = 0
      const watch = write => async (...args) => {
        running += 1
        if (running > 1) overlaps += 1
        const result = await write(...args)
        running -= 1
        return result
      }
      storage.appendFileAsync = watch(appendFileAsync)
      storage.crashSafeWriteFileLinesAsync = watch(crashSafeWriteFileLinesAsync)

      const calls = Array.from({ length: 200 }, (_, i) => d.insertAsync({ _id: i }))
      await new Promise((resolve, reject) => {
        d.loadDatabase(err => {
          if (err) return reject(err)
          calls.push(d.compactDatafileAsync(), d.ensureIndexAsync({ fieldName: 'a' }), d.removeIndexAsync('a'), d.ensureIndexAsync({ fieldName: 'b' }))
          resolve()
        })
      })
      await Promise.all(calls)

      assert.equal(overlaps, 0)
      const reloaded = await reload()
      assert.equal(reloaded.getAllData().length, 200)
      assert.deepEqual(Object.keys(reloaded.indexes), ['_id', 'b'])
    })

    it('Operations called around a load run in the order they were called', async function () {
      fs.writeFileSync(testDb, [{ _id: '1', b: 1 }, { $$indexCreated: { fieldName: 'b', unique: true } }].map(line => model.serialize(line) + '\n').join(''))
      await Promise.all([d.loadDatabaseAsync(), d.removeIndexAsync('b'), d.insertAsync({ _id: '2', b: 1 })])

      const reloaded = await reload()
      assert.equal(reloaded.getAllData().length, 2)
      assert.deepEqual(Object.keys(reloaded.indexes), ['_id'])
    })

    it('An index change called before loading doesn\'t wait for the load', async function () {
      let inserted = false
      const insertion = d.insertAsync({ _id: '1' }).then(() => { inserted = true })
      await d.ensureIndexAsync({ fieldName: 'a' })
      await d.removeIndexAsync('a')
      assert.equal(inserted, false)

      await d.loadDatabaseAsync()
      await insertion
      assert.equal(d.getAllData().length, 1)
    })

    it('A load called right after dropDatabase doesn\'t bring the documents back, and what follows is saved', async function () {
      await d.loadDatabaseAsync()
      const calls = [d.insertAsync({ _id: 'old' }), d.dropDatabaseAsync(), d.loadDatabaseAsync(), d.insertAsync({ _id: 'new' })]
      await Promise.all(calls)
      for (const db of [d, await reload()]) assert.deepEqual(db.getAllData(), [{ _id: 'new' }])
    })

    it('A load called right before dropDatabase doesn\'t run what was called after it', async function () {
      await Promise.all([d.loadDatabaseAsync(), d.dropDatabaseAsync(), d.ensureIndexAsync({ fieldName: 'a' })])
      let inserted = false
      const insertion = d.insertAsync({ _id: 'new' }).then(() => { inserted = true })
      await d.ensureIndexAsync({ fieldName: 'b' })
      assert.equal(inserted, false)

      await d.loadDatabaseAsync()
      await insertion
      assert.deepEqual((await reload()).getAllData(), [{ _id: 'new' }])
    })

    // The storage takes longer than what makes the executor give way to other events
    const slow = (write, error) => async (...args) => {
      await new Promise(resolve => setTimeout(resolve, 15))
      if (error) throw error
      return write(...args)
    }

    it('When a load has ended, the next call has already changed the documents, also with a slow disk', async function () {
      storage.crashSafeWriteFileLinesAsync = slow(crashSafeWriteFileLinesAsync)
      const loads = {
        promise: () => d.loadDatabaseAsync(),
        callback: () => new Promise(resolve => d.loadDatabase(resolve)),
        onload: () => new Promise(resolve => { d = new Datastore({ filename: testDb, autoload: true, onload: resolve }) })
      }
      for (const [name, load] of Object.entries(loads)) {
        fs.writeFileSync(testDb, '{"_id":"old"}\n')
        d = new Datastore({ filename: testDb })
        const before = name === 'onload' ? [] : [d.insertAsync({ _id: 'new' })]
        const loading = load()
        if (name === 'onload') before.push(d.insertAsync({ _id: 'new' }))
        assert.notInstanceOf(await loading, Error)
        assert.sameDeepMembers(d.getAllData(), [{ _id: 'old' }, { _id: 'new' }], name)
        await Promise.all(before)
      }
    })

    it('When a save has ended or failed, the next call has already changed the documents, also with a slow disk', async function () {
      await d.loadDatabaseAsync()
      for (const error of [null, new Error('EIO')]) {
        const _id = error ? 'after the failure' : 'after the save'
        storage.appendFileAsync = slow(appendFileAsync, error)
        const first = d.insertAsync({})
        const second = d.insertAsync({ _id })
        assert.equal(await first.then(() => null, err => err), error)
        assert.deepInclude(d.getAllData(), { _id })
        await second.catch(() => {})
      }
    })
  }) // ==== End of 'Around a load' ====

  describe('With non persistent database', function () {
    let d

    beforeEach(function (done) {
      d = new Datastore({ inMemoryOnly: true })
      d.inMemoryOnly.should.equal(true)

      d.loadDatabase(function (err) {
        assert.isNull(err)
        d.getAllData().length.should.equal(0)
        return done()
      })
    })

    it('A throw in a callback doesnt prevent execution of next operations', function (done) {
      testThrowInCallback(d, done)
    })

    it('A falsy callback doesnt prevent execution of next operations', function (done) {
      testFalsyCallback(d, done)
    })

    it('Operations are executed in the right order', function (done) {
      testRightOrder(d, done)
    })

    it('Works in the right order even with no supplied callback', function (done) {
      testExecutorWorksWithoutCallback(d, done)
    })
  }) // ==== End of 'With non persistent database' ====

  describe('Other events', function () {
    const busy = ms => {
      const end = Date.now() + ms
      while (Date.now() < end);
    }

    // Searches which take 5 ms each, and how many of them had run, and had ended for the caller, when a timer got its turn
    const script = `
      const Datastore = require('./')
      const busy = ${busy}
      const main = async () => {
        const db = new Datastore()
        await db.insertAsync({ _id: 1 })
        const ways = {
          'waiting calls': (query, onEnd) => Promise.all(Array.from({ length: 30 }, () => db.findOneAsync(query).then(onEnd))),
          'chain of promises': async (query, onEnd) => { for (let i = 0; i < 30; i++) onEnd(await db.findOneAsync(query)) },
          'chain of callbacks': (query, onEnd) => new Promise(resolve => {
            let left = 30
            const next = () => db.findOne(query, () => { onEnd(); if (--left) next(); else resolve() })
            next()
          })
        }
        const results = {}
        for (const [name, run] of Object.entries(ways)) {
          let [ran, ended, timer] = [0, 0, null]
          setTimeout(() => { timer = { ran, ended } }, 1)
          await run({ $where () { busy(5); ran += 1; return true } }, () => { ended += 1 })
          results[name] = { timer, ended }
        }
        console.log(JSON.stringify(results))
      }
      main()`

    const run = prepare => {
      const { stdout, stderr, status, signal } = spawnSync(process.execPath, ['-e', prepare + script], { encoding: 'utf8', timeout: 8000 })
      assert.deepEqual([stderr, status, signal], ['', 0, null]) // It ends by itself
      const results = JSON.parse(stdout)
      assert.deepEqual(Object.keys(results), ['waiting calls', 'chain of promises', 'chain of callbacks'])
      for (const { ended } of Object.values(results)) assert.equal(ended, 30)
      return results
    }

    for (const [name, prepare] of [['setImmediate', ''], ['a MessageChannel if there is no setImmediate', 'delete globalThis.setImmediate;']]) {
      it(`Have their turn while searches run, with ${name}`, function () {
        for (const [way, { timer }] of Object.entries(run(prepare))) {
          assert.isNotNull(timer, way)
          assert.isBelow(timer.ran, 10, way)
          // Between two searches: the last one has run, but its caller doesn't know yet
          assert.equal(timer.ended, timer.ran - 1, way)
        }
      })
    }

    it('Searches also work if there is neither setImmediate nor MessageChannel', function () {
      run('delete globalThis.setImmediate; delete globalThis.MessageChannel;')
    })

    it('Only have a turn if 10 ms have passed since the last one, or if the clock was set back', async function () {
      const executor = new Executor()
      executor.ready = true
      const { now } = Date
      let time = executor._lastTurn
      let hadTurn = false
      const turnsAfter = []
      Date.now = () => time
      try {
        // How long each task takes
        await Promise.all([4, 4, 4, 4, 4, 4, 4, -1000, 4, 4, 4, 4].map((ms, i) => executor.pushAsync(async () => {
          if (hadTurn) turnsAfter.push(i - 1)
          hadTurn = false
          setImmediate(() => { hadTurn = true })
          time += ms
        })))
      } finally {
        Date.now = now
      }
      assert.deepEqual(turnsAfter, [2, 5, 7, 10])
    })

    it('Have their turn before a task is settled, and the next one starts right after that', async function () {
      const executor = new Executor()
      executor.ready = true
      for (const work of [() => busy(15), () => new Promise(resolve => setTimeout(resolve, 15))]) {
        for (const settle of [() => {}, () => { throw new Error('Failed') }]) {
          const events = []
          const first = executor.pushAsync(async () => {
            await work()
            setImmediate(() => events.push('turn'))
            settle()
          })
          const second = executor.pushAsync(async () => { events.push('next') })
          await first.catch(() => {})
          events.push('settled')
          await second
          assert.deepEqual(events, ['turn', 'next', 'settled'])
        }
      }
    })

    it('A fake setImmediate, as tests use it to control callbacks, doesn\'t stop the operations', async function () {
      const executor = new Executor()
      executor.ready = true
      const original = globalThis.setImmediate
      globalThis.setImmediate = () => {}
      try {
        for (let i = 0; i < 3; i++) await executor.pushAsync(async () => { busy(11) })
      } finally {
        globalThis.setImmediate = original
      }
    })

    it('Tasks still run one at a time and in order, also the ones called while other events have their turn', async function () {
      const executor = new Executor()
      executor.ready = true
      const events = []
      const push = name => executor.pushAsync(async () => {
        events.push(`start ${name}`)
        busy(6)
        await null
        events.push(`end ${name}`)
      })
      const late = []
      setTimeout(() => {
        events.push('timer')
        late.push(push('late 1'), push('late 2'))
      }, 1)
      await Promise.all(Array.from({ length: 8 }, (_, i) => push(i)))
      await Promise.all(late)

      const timer = events.indexOf('timer')
      assert.isBelow(timer, 8)
      assert.equal(timer % 2, 0) // Between two tasks
      events.splice(timer, 1)
      assert.deepEqual(events, [0, 1, 2, 3, 4, 5, 6, 7, 'late 1', 'late 2'].flatMap(name => [`start ${name}`, `end ${name}`]))
    })
  }) // ==== End of 'Other events' ====
})
