/* eslint-env mocha */
const chai = require('chai')
const testDb = 'workspace/test.db'
const fs = require('fs')
const { waterfall } = require('./utils.test.js')
const Datastore = require('../lib/datastore')
const Persistence = require('../lib/persistence')
const model = require('../lib/model')
const storage = require('../lib/storage')
const { callbackify } = require('util')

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
        await write(...args)
        running -= 1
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

    it('drainAsync waits for everything that can run, and for nothing else', async function () {
      const done = []
      d.executor.pushAsync(async () => { done.push('waits for the load') })
      await d.executor.drainAsync()
      const first = d.executor.pushAsync(async () => {
        await new Promise(resolve => setTimeout(resolve, 5))
        d.executor.pushAsync(async () => { done.push('second') }, true)
        done.push('first')
      }, true)
      await d.executor.drainAsync()
      assert.deepEqual(done, ['first', 'second'])
      await first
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
})
