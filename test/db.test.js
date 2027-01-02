/* eslint-env mocha */
const chai = require('chai')
const testDb = 'workspace/test.db'
const fs = require('fs')
const sinon = require('sinon')
const { apply, assertRejects, createRandom, each, expectWarnings, removeCopies, wait, waterfall, withoutCheckLines } = require('./utils.test.js')
const model = require('../lib/model')
const Datastore = require('../lib/datastore')
const Index = require('../lib/indexes')
const Persistence = require('../lib/persistence')
const storage = require('../lib/storage')
const util = require('util')
const { callbackify } = util
const { deepStrictEqual, rejects } = require('assert')
const reloadTimeUpperBound = 5000 // In ms, an upper bound for the reload time used to check createdAt and updatedAt

const { assert } = chai
chai.should()

describe('Database', function () {
  let d

  beforeEach(function (done) {
    d = new Datastore({ filename: testDb })
    d.filename.should.equal(testDb)
    d.inMemoryOnly.should.equal(false)

    waterfall([
      function (cb) {
        callbackify((filename) => Persistence.ensureParentDirectoryExistsAsync(filename))(testDb, function () {
          fs.access(testDb, fs.constants.FS_OK, function (err) {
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

  it('Constructor compatibility with v0.6-', function () {
    let dbef = new Datastore('somefile')
    dbef.filename.should.equal('somefile')
    dbef.inMemoryOnly.should.equal(false)

    dbef = new Datastore('')
    assert.isNull(dbef.filename)
    dbef.inMemoryOnly.should.equal(true)

    dbef = new Datastore()
    assert.isNull(dbef.filename)
    dbef.inMemoryOnly.should.equal(true)
  })

  describe('Autoloading', function () {
    it('Can autoload a database and query it right away', function (done) {
      const fileStr = model.serialize({ _id: '1', a: 5, planet: 'Earth' }) + '\n' + model.serialize({
        _id: '2',
        a: 5,
        planet: 'Mars'
      }) + '\n'
      const autoDb = 'workspace/auto.db'

      fs.writeFileSync(autoDb, fileStr, 'utf8')
      const db = new Datastore({ filename: autoDb, autoload: true })

      db.find({}, function (err, docs) {
        assert.isNull(err)
        docs.length.should.equal(2)
        done()
      })
    })

    it('Throws if autoload fails', function (done) {
      const fileStr = model.serialize({ _id: '1', a: 5, planet: 'Earth' }) + '\n' + model.serialize({
        _id: '2',
        a: 5,
        planet: 'Mars'
      }) + '\n' + '{"$$indexCreated":{"fieldName":"a","unique":true}}'
      const autoDb = 'workspace/auto.db'

      fs.writeFileSync(autoDb, fileStr, 'utf8')

      // Check the loadDatabase generated an error
      function onload (err) {
        err.errorType.should.equal('uniqueViolated')
        done()
      }

      const db = new Datastore({ filename: autoDb, autoload: true, onload })

      // eslint-disable-next-line n/handle-callback-err
      db.find({}, function (err, docs) {
        done(new Error('Find should not be executed since autoload failed'))
      })
    })
  })

  describe('Insert', function () {
    it('Able to insert a document in the database, setting an _id if none provided, and retrieve it even after a reload', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.find({}, function (err, docs) {
        docs.length.should.equal(0)

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ somedata: 'ok' }, function (err) {
          // The data was correctly updated
          d.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(1)
            Object.keys(docs[0]).length.should.equal(2)
            docs[0].somedata.should.equal('ok')
            assert.isDefined(docs[0]._id)

            // After a reload the data has been correctly persisted
            // eslint-disable-next-line n/handle-callback-err
            d.loadDatabase(function (err) {
              d.find({}, function (err, docs) {
                assert.isNull(err)
                docs.length.should.equal(1)
                Object.keys(docs[0]).length.should.equal(2)
                docs[0].somedata.should.equal('ok')
                assert.isDefined(docs[0]._id)

                done()
              })
            })
          })
        })
      })
    })

    it('Can insert multiple documents in the database', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.find({}, function (err, docs) {
        docs.length.should.equal(0)

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ somedata: 'ok' }, function (err) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'another' }, function (err) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again' }, function (err) {
              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs.length.should.equal(3)
                docs.map(x => x.somedata).should.contain('ok')
                docs.map(x => x.somedata).should.contain('another')
                docs.map(x => x.somedata).should.contain('again')
                done()
              })
            })
          })
        })
      })
    })

    it('Can insert and get back from DB complex objects with all primitive and secondary types', function (done) {
      const da = new Date()
      const obj = { a: ['ee', 'ff', 42], date: da, subobj: { a: 'b', b: 'c' } }

      // eslint-disable-next-line n/handle-callback-err
      d.insert(obj, function (err) {
        d.findOne({}, function (err, res) {
          assert.isNull(err)
          res.a.length.should.equal(3)
          res.a[0].should.equal('ee')
          res.a[1].should.equal('ff')
          res.a[2].should.equal(42)
          res.date.getTime().should.equal(da.getTime())
          res.subobj.a.should.equal('b')
          res.subobj.b.should.equal('c')

          done()
        })
      })
    })

    it('If an object returned from the DB is modified and refetched, the original value should be found', function (done) {
      d.insert({ a: 'something' }, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.findOne({}, function (err, doc) {
          doc.a.should.equal('something')
          doc.a = 'another thing'
          doc.a.should.equal('another thing')

          // Re-fetching with findOne should yield the persisted value
          // eslint-disable-next-line n/handle-callback-err
          d.findOne({}, function (err, doc) {
            doc.a.should.equal('something')
            doc.a = 'another thing'
            doc.a.should.equal('another thing')

            // Re-fetching with find should yield the persisted value
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs[0].a.should.equal('something')

              done()
            })
          })
        })
      })
    })

    it('Cannot insert a doc that has a field beginning with a $ sign', function (done) {
      d.insert({ $something: 'atest' }, function (err) {
        assert.isDefined(err)
        done()
      })
    })

    describe('Keys which mean something in a line of the datafile', function () {
      // Loading would take the first two for a removal and a date, and nothing would be left of the document
      const entries = { $$deleted: true, $$date: 5, $$indexCreated: { fieldName: 'a' }, $$indexRemoved: 'a' }
      const message = 'Field names cannot begin with the $ character'

      for (const [key, value] of Object.entries(entries)) {
        it(`Cannot save a document with ${key}`, async function () {
          const doc = { _id: 'id1', a: 1 }
          await d.insertAsync(doc)
          const contents = fs.readFileSync(testDb, 'utf8')
          const upsert = { upsert: true }

          await assertRejects(d.insertAsync({ _id: 'id2', [key]: value }), message)
          await assertRejects(d.insertAsync([{ _id: 'id2' }, { _id: 'id3', [key]: value }]), message)
          await assertRejects(d.updateAsync({ _id: 'id1' }, { $set: { a: 2, [key]: value } }), message)
          await assertRejects(d.updateAsync({ _id: 'id2' }, { $set: { a: 2, [key]: value } }, upsert), message)
          // Like with any other key that starts with $, these could be modifiers
          for (const options of [{}, upsert]) {
            const query = { _id: options.upsert ? 'id2' : 'id1' }
            await assertRejects(d.updateAsync(query, { [key]: value }, options), `Unknown modifier ${key}`)
            await assertRejects(d.updateAsync(query, { a: 2, [key]: value }, options), 'You cannot mix modifiers and normal fields')
          }

          assert.deepEqual(d.getAllData(), [doc])
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        })
      }

      it('They are still accepted in nested objects', async function () {
        const docs = Object.entries(entries).map(([key, value], i) => ({ _id: `id${i}`, a: { [key]: value } }))
        await d.insertAsync(docs)
        await d.updateAsync({ _id: 'id0' }, { $set: { 'b.$$deleted': true } })
        await d.loadDatabaseAsync()
        assert.deepEqual(await d.findOneAsync({ _id: 'id0' }), { _id: 'id0', a: { $$deleted: true }, b: { $$deleted: true } })
        assert.lengthOf(d.getAllData(), docs.length)
      })

      it('A datafile in which a document has one can still be loaded', async function () {
        const lines = ['{"$$indexCreated":1,"_id":"id1"}', '{"$$indexRemoved":"a","_id":"id2"}', '{"$$deleted":true,"_id":"id3"}']
        fs.writeFileSync(testDb, lines.join('\n') + '\n')
        await d.loadDatabaseAsync()
        assert.deepEqual(d.getAllData(), [{ _id: 'id1', $$indexCreated: 1 }, { _id: 'id2', $$indexRemoved: 'a' }])
        assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), lines.slice(0, 2).join('\n') + '\n')
      })

      it('Searching with a projection still works if a document in the datafile has one', async function () {
        fs.writeFileSync(testDb, '{"$$indexCreated":1,"a":2,"_id":"id1"}\n')
        await d.loadDatabaseAsync()
        assert.deepEqual(await d.findAsync({}, { a: 0 }), [{ _id: 'id1', $$indexCreated: 1 }])
        assert.deepEqual(await d.findAsync({}, { $$indexCreated: 1 }), [{ _id: 'id1', $$indexCreated: 1 }])
        assert.deepEqual(await d.findAsync({}, { a: 1 }), [{ _id: 'id1', a: 2 }])
      })
    })

    it('If an _id is already given when we insert a document, use that instead of generating a random one', function (done) {
      d.insert({ _id: 'test', stuff: true }, function (err, newDoc) {
        if (err) { return done(err) }

        newDoc.stuff.should.equal(true)
        newDoc._id.should.equal('test')

        d.insert({ _id: 'test', otherstuff: 42 }, function (err) {
          err.errorType.should.equal('uniqueViolated')

          done()
        })
      })
    })

    it('Modifying the insertedDoc after an insert doesnt change the copy saved in the database', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 2, hello: 'world' }, function (err, newDoc) {
        newDoc.hello = 'changed'

        // eslint-disable-next-line n/handle-callback-err
        d.findOne({ a: 2 }, function (err, doc) {
          doc.hello.should.equal('world')
          done()
        })
      })
    })

    it('Can insert an array of documents at once', function (done) {
      const docs = [{ a: 5, b: 'hello' }, { a: 42, b: 'world' }]

      // eslint-disable-next-line n/handle-callback-err
      d.insert(docs, function (err) {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(2)
          docs.find(function (doc) { return doc.a === 5 }).b.should.equal('hello')
          docs.find(function (doc) { return doc.a === 42 }).b.should.equal('world')

          // The data has been persisted correctly
          const data = withoutCheckLines(fs.readFileSync(testDb, 'utf8')).split('\n').filter(function (line) { return line.length > 0 })
          data.length.should.equal(2)
          model.deserialize(data[0]).a.should.equal(5)
          model.deserialize(data[0]).b.should.equal('hello')
          model.deserialize(data[1]).a.should.equal(42)
          model.deserialize(data[1]).b.should.equal('world')

          done()
        })
      })
    })

    it('If a bulk insert violates a constraint, all changes are rolled back', function (done) {
      const docs = [{ a: 5, b: 'hello' }, { a: 42, b: 'world' }, { a: 5, b: 'bloup' }, { a: 7 }]

      d.ensureIndex({ fieldName: 'a', unique: true }, function () { // Important to specify callback here to make sure filesystem synced
        d.insert(docs, function (err) {
          err.errorType.should.equal('uniqueViolated')

          // eslint-disable-next-line n/handle-callback-err
          d.find({}, function (err, docs) {
            // Datafile only contains index definition
            const datafileContents = model.deserialize(withoutCheckLines(fs.readFileSync(testDb, 'utf8')))
            assert.deepStrictEqual(datafileContents, { $$indexCreated: { fieldName: 'a', unique: true } })

            docs.length.should.equal(0)

            done()
          })
        })
      })
    })

    it('If timestampData option is set, a createdAt field is added and persisted', function (done) {
      const newDoc = { hello: 'world' }; const beginning = Date.now()
      d = new Datastore({ filename: testDb, timestampData: true, autoload: true })
      d.find({}, function (err, docs) {
        assert.isNull(err)
        docs.length.should.equal(0)

        // eslint-disable-next-line n/handle-callback-err
        d.insert(newDoc, function (err, insertedDoc) {
          // No side effect on given input
          assert.deepStrictEqual(newDoc, { hello: 'world' })
          // Insert doc has two new fields, _id and createdAt
          insertedDoc.hello.should.equal('world')
          assert.isDefined(insertedDoc.createdAt)
          assert.isDefined(insertedDoc.updatedAt)
          insertedDoc.createdAt.getTime().should.equal(insertedDoc.updatedAt.getTime())
          assert.isDefined(insertedDoc._id)
          Object.keys(insertedDoc).length.should.equal(4)
          assert.isBelow(Math.abs(insertedDoc.createdAt.getTime() - beginning), reloadTimeUpperBound) // No more than 30ms should have elapsed (worst case, if there is a flush)

          // Modifying results of insert doesn't change the cache
          insertedDoc.bloup = 'another'
          Object.keys(insertedDoc).length.should.equal(5)

          // eslint-disable-next-line n/handle-callback-err
          d.find({}, function (err, docs) {
            docs.length.should.equal(1)
            assert.deepStrictEqual(newDoc, { hello: 'world' })
            assert.deepStrictEqual({
              hello: 'world',
              _id: insertedDoc._id,
              createdAt: insertedDoc.createdAt,
              updatedAt: insertedDoc.updatedAt
            }, docs[0])

            // All data correctly persisted on disk
            d.loadDatabase(function () {
              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs.length.should.equal(1)
                assert.deepStrictEqual(newDoc, { hello: 'world' })
                assert.deepStrictEqual({
                  hello: 'world',
                  _id: insertedDoc._id,
                  createdAt: insertedDoc.createdAt,
                  updatedAt: insertedDoc.updatedAt
                }, docs[0])

                done()
              })
            })
          })
        })
      })
    })

    it('If timestampData option not set, don\'t create a createdAt and a updatedAt field', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ hello: 'world' }, function (err, insertedDoc) {
        Object.keys(insertedDoc).length.should.equal(2)
        assert.isUndefined(insertedDoc.createdAt)
        assert.isUndefined(insertedDoc.updatedAt)

        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(1)
          assert.deepStrictEqual(docs[0], insertedDoc)

          done()
        })
      })
    })

    it('If timestampData is set but createdAt is specified by user, don\'t change it', function (done) {
      const newDoc = { hello: 'world', createdAt: new Date(234) }; const beginning = Date.now()
      d = new Datastore({ filename: testDb, timestampData: true, autoload: true })
      // eslint-disable-next-line n/handle-callback-err
      d.insert(newDoc, function (err, insertedDoc) {
        Object.keys(insertedDoc).length.should.equal(4)
        insertedDoc.createdAt.getTime().should.equal(234) // Not modified
        assert.isBelow(insertedDoc.updatedAt.getTime() - beginning, reloadTimeUpperBound) // Created

        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          assert.deepStrictEqual(insertedDoc, docs[0])

          d.loadDatabase(function () {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              assert.deepStrictEqual(insertedDoc, docs[0])

              done()
            })
          })
        })
      })
    })

    it('If timestampData is set but updatedAt is specified by user, don\'t change it', function (done) {
      const newDoc = { hello: 'world', updatedAt: new Date(234) }; const beginning = Date.now()
      d = new Datastore({ filename: testDb, timestampData: true, autoload: true })
      // eslint-disable-next-line n/handle-callback-err
      d.insert(newDoc, function (err, insertedDoc) {
        Object.keys(insertedDoc).length.should.equal(4)
        insertedDoc.updatedAt.getTime().should.equal(234) // Not modified
        assert.isBelow(insertedDoc.createdAt.getTime() - beginning, reloadTimeUpperBound) // Created

        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          assert.deepStrictEqual(insertedDoc, docs[0])

          d.loadDatabase(function () {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              assert.deepStrictEqual(insertedDoc, docs[0])

              done()
            })
          })
        })
      })
    })

    it('Can insert a doc with id 0', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ _id: 0, hello: 'world' }, function (err, doc) {
        doc._id.should.equal(0)
        doc.hello.should.equal('world')
        done()
      })
    })

    /**
     * Complicated behavior here. Basically we need to test that when a user function throws an exception, it is not caught
     * in NeDB and the callback called again, transforming a user error into a NeDB error.
     *
     * So we need a way to check that the callback is called only once and the exception thrown is indeed the client exception
     * Mocha's exception handling mechanism interferes with this since it already registers a listener on uncaughtException
     * which we need to use since findOne is not called in the same turn of the event loop (so no try/catch)
     * So we remove all current listeners, put our own which when called will register the former listeners (incl. Mocha's) again.
     *
     * Note: maybe using an in-memory only NeDB would give us an easier solution
     */
    it('If the callback throws an uncaught exception, do not catch it inside findOne, this is userspace concern', function (done) {
      let tryCount = 0
      const currentUncaughtExceptionHandlers = process.listeners('uncaughtException')

      let i

      process.removeAllListeners('uncaughtException')

      process.on('uncaughtException', function MINE (ex) {
        process.removeAllListeners('uncaughtException')

        for (i = 0; i < currentUncaughtExceptionHandlers.length; i += 1) {
          process.on('uncaughtException', currentUncaughtExceptionHandlers[i])
        }

        ex.message.should.equal('SOME EXCEPTION')
        done()
      })

      d.insert({ a: 5 }, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.findOne({ a: 5 }, function (err, doc) {
          if (tryCount === 0) {
            tryCount += 1
            throw new Error('SOME EXCEPTION')
          } else {
            done(new Error('Callback was called twice'))
          }
        })
      })
    })
  }) // ==== End of 'Insert' ==== //

  describe('#getCandidates', function () {
    let clock

    // With real waiting, exactly the 0.2 seconds of the expiry can have passed when a test looks, or much more on a busy machine
    beforeEach(function () {
      clock = sinon.useFakeTimers({ now: Date.now(), toFake: ['Date'] })
    })

    afterEach(function () {
      clock.restore()
    })

    const later = (fn, ms) => {
      clock.tick(ms)
      setImmediate(fn)
    }

    it('Can use an index to get docs with a basic match', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.ensureIndex({ fieldName: 'tf' }, function (err) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ tf: 4 }, function (err, _doc1) {
          d.insert({ tf: 6 }, function () {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ tf: 4, an: 'other' }, function (err, _doc2) {
              d.insert({ tf: 9 }, function () {
                // eslint-disable-next-line n/handle-callback-err
                callbackify(query => d._getCandidatesAsync(query))({ r: 6, tf: 4 }, function (err, data) {
                  const doc1 = data.find(function (d) { return d._id === _doc1._id })
                  const doc2 = data.find(function (d) { return d._id === _doc2._id })

                  data.length.should.equal(2)
                  assert.deepStrictEqual(doc1, { _id: doc1._id, tf: 4 })
                  assert.deepStrictEqual(doc2, { _id: doc2._id, tf: 4, an: 'other' })

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Can use a compound index to get docs with a basic match', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.ensureIndex({ fieldName: ['tf', 'tg'] }, function (err) {
        d.insert({ tf: 4, tg: 0, foo: 1 }, function () {
          d.insert({ tf: 6, tg: 0, foo: 2 }, function () {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ tf: 4, tg: 1, foo: 3 }, function (err, _doc1) {
              d.insert({ tf: 6, tg: 1, foo: 4 }, function () {
                // eslint-disable-next-line n/handle-callback-err
                callbackify(query => d._getCandidatesAsync(query))({ tf: 4, tg: 1 }, function (err, data) {
                  const doc1 = data.find(function (d) { return d._id === _doc1._id })

                  data.length.should.equal(1)
                  assert.deepEqual(doc1, { _id: doc1._id, tf: 4, tg: 1, foo: 3 })

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Can use an index to get docs with a $in match', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.ensureIndex({ fieldName: 'tf' }, function (err) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ tf: 4 }, function (err) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ tf: 6 }, function (err, _doc1) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ tf: 4, an: 'other' }, function (err) {
              // eslint-disable-next-line n/handle-callback-err
              d.insert({ tf: 9 }, function (err, _doc2) {
                // eslint-disable-next-line n/handle-callback-err
                callbackify(query => d._getCandidatesAsync(query))({ r: 6, tf: { $in: [6, 9, 5] } }, function (err, data) {
                  const doc1 = data.find(function (d) { return d._id === _doc1._id })
                  const doc2 = data.find(function (d) { return d._id === _doc2._id })

                  data.length.should.equal(2)
                  assert.deepStrictEqual(doc1, { _id: doc1._id, tf: 6 })
                  assert.deepStrictEqual(doc2, { _id: doc2._id, tf: 9 })

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('If no index can be used, return the whole database', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.ensureIndex({ fieldName: 'tf' }, function (err) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ tf: 4 }, function (err, _doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ tf: 6 }, function (err, _doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ tf: 4, an: 'other' }, function (err, _doc3) {
              // eslint-disable-next-line n/handle-callback-err
              d.insert({ tf: 9 }, function (err, _doc4) {
                // eslint-disable-next-line n/handle-callback-err
                callbackify(query => d._getCandidatesAsync(query))({ r: 6, notf: { $in: [6, 9, 5] } }, function (err, data) {
                  const doc1 = data.find(function (d) { return d._id === _doc1._id })
                  const doc2 = data.find(function (d) { return d._id === _doc2._id })
                  const doc3 = data.find(function (d) { return d._id === _doc3._id })
                  const doc4 = data.find(function (d) { return d._id === _doc4._id })

                  data.length.should.equal(4)
                  assert.deepStrictEqual(doc1, { _id: doc1._id, tf: 4 })
                  assert.deepStrictEqual(doc2, { _id: doc2._id, tf: 6 })
                  assert.deepStrictEqual(doc3, { _id: doc3._id, tf: 4, an: 'other' })
                  assert.deepStrictEqual(doc4, { _id: doc4._id, tf: 9 })

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Can use indexes for comparison matches', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.ensureIndex({ fieldName: 'tf' }, function (err) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ tf: 4 }, function (err, _doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ tf: 6 }, function (err, _doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ tf: 4, an: 'other' }, function (err, _doc3) {
              // eslint-disable-next-line n/handle-callback-err
              d.insert({ tf: 9 }, function (err, _doc4) {
                // eslint-disable-next-line n/handle-callback-err
                callbackify(query => d._getCandidatesAsync(query))({ r: 6, tf: { $lte: 9, $gte: 6 } }, function (err, data) {
                  const doc2 = data.find(function (d) { return d._id === _doc2._id })
                  const doc4 = data.find(function (d) { return d._id === _doc4._id })

                  data.length.should.equal(2)
                  assert.deepStrictEqual(doc2, { _id: doc2._id, tf: 6 })
                  assert.deepStrictEqual(doc4, { _id: doc4._id, tf: 9 })

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Can set a TTL index that expires documents', function (done) {
      d.ensureIndex({ fieldName: 'exp', expireAfterSeconds: 0.2 }, function () {
        d.insert({ hello: 'world', exp: new Date() }, function () {
          later(function () {
            d.findOne({}, function (err, doc) {
              assert.isNull(err)
              doc.hello.should.equal('world')

              later(function () {
                d.findOne({}, function (err, doc) {
                  assert.isNull(err)
                  assert.isNull(doc)

                  d.on('compaction.done', function () {
                    // After compaction, no more mention of the document, correctly removed
                    const datafileContents = withoutCheckLines(fs.readFileSync(testDb, 'utf8'))
                    datafileContents.split('\n').length.should.equal(2)
                    assert.isNull(datafileContents.match(/world/))

                    // New datastore on same datafile is empty
                    const d2 = new Datastore({ filename: testDb, autoload: true })
                    d2.findOne({}, function (err, doc) {
                      assert.isNull(err)
                      assert.isNull(doc)

                      done()
                    })
                  })

                  d.compactDatafile()
                })
              }, 150)
            })
          }, 100)
        })
      })
    })

    it('TTL indexes can expire multiple documents and only what needs to be expired', function (done) {
      d.ensureIndex({ fieldName: 'exp', expireAfterSeconds: 0.2 }, function () {
        d.insert({ hello: 'world1', exp: new Date() }, function () {
          d.insert({ hello: 'world2', exp: new Date() }, function () {
            d.insert({ hello: 'world3', exp: new Date((new Date()).getTime() + 100) }, function () {
              later(function () {
                d.find({}, function (err, docs) {
                  assert.isNull(err)
                  docs.length.should.equal(3)

                  later(function () {
                    d.find({}, function (err, docs) {
                      assert.isNull(err)
                      docs.length.should.equal(1)
                      docs[0].hello.should.equal('world3')

                      later(function () {
                        d.find({}, function (err, docs) {
                          assert.isNull(err)
                          docs.length.should.equal(0)

                          done()
                        })
                      }, 101)
                    })
                  }, 101)
                })
              }, 100)
            })
          })
        })
      })
    })

    it('Document where indexed field is absent or not a date are ignored', function (done) {
      d.ensureIndex({ fieldName: 'exp', expireAfterSeconds: 0.2 }, function () {
        d.insert({ hello: 'world1', exp: new Date() }, function () {
          d.insert({ hello: 'world2', exp: 'not a date' }, function () {
            d.insert({ hello: 'world3' }, function () {
              later(function () {
                d.find({}, function (err, docs) {
                  assert.isNull(err)
                  docs.length.should.equal(3)

                  later(function () {
                    d.find({}, function (err, docs) {
                      assert.isNull(err)
                      docs.length.should.equal(2)

                      docs[0].hello.should.not.equal('world1')
                      docs[1].hello.should.not.equal('world1')

                      done()
                    })
                  }, 101)
                })
              }, 100)
            })
          })
        })
      })
    })

    it('If the query has several indexed fields, uses the index of the first one', async function () {
      // Created in the other order than in the first query of each pair
      await d.ensureIndexAsync({ fieldName: 'b' })
      await d.ensureIndexAsync({ fieldName: 'a' })
      await d.insertAsync([{ _id: 1, a: 1, b: 1 }, { _id: 2, a: 1, b: 2 }, { _id: 3, a: 2, b: 1 }])
      const ids = async query => (await d._getCandidatesAsync(query)).map(doc => doc._id).sort()

      assert.deepEqual(await ids({ c: 1, a: 1, b: 1 }), [1, 2])
      assert.deepEqual(await ids({ c: 1, b: 1, a: 1 }), [1, 3])
      assert.deepEqual(await ids({ c: 1, a: { $in: [1] }, b: { $in: [1] } }), [1, 2])
      assert.deepEqual(await ids({ c: 1, b: { $in: [1] }, a: { $in: [1] } }), [1, 3])
      assert.deepEqual(await ids({ c: 1, a: { $lt: 2 }, b: { $lte: 1 } }), [1, 2])
      assert.deepEqual(await ids({ c: 1, b: { $lte: 1 }, a: { $lt: 2 } }), [1, 3])

      // One value is still better than several, and several are better than a range
      assert.deepEqual(await ids({ a: { $in: [1] }, b: 1 }), [1, 3])
      assert.deepEqual(await ids({ a: { $lt: 2 }, b: { $in: [1] } }), [1, 3])
    })
  }) // ==== End of '#getCandidates' ==== //

  describe('Failed writes to the datafile', function () {
    const { appendFileAsync } = storage
    const diskFull = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
    const ids = docs => docs.map(doc => doc._id).sort()

    const breakDisk = () => { storage.appendFileAsync = async () => { throw diskFull } }
    const repairDisk = () => { storage.appendFileAsync = appendFileAsync }

    beforeEach(async function () {
      await d.ensureIndexAsync({ fieldName: 'a', unique: true })
      await d.insertAsync([{ _id: '1', a: 1 }, { _id: '2', a: 2 }])
    })

    afterEach(repairDisk)

    // The very same error, not only one that looks like it
    const failsWith = async (promise, expected) => assert.strictEqual(await promise.catch(e => e), expected)

    // Check the data through both the _id index and the secondary index, then on a fresh load of the datafile
    const checkNothingChanged = async (expected = [{ _id: '1', a: 1 }, { _id: '2', a: 2 }]) => {
      repairDisk()
      assert.deepEqual(await d.findAsync({}).sort({ _id: 1 }), expected)
      assert.deepEqual(await d.findAsync({ a: { $gte: 0 } }), expected)

      const reloaded = new Datastore({ filename: testDb })
      await reloaded.loadDatabaseAsync()
      assert.deepEqual(await reloaded.findAsync({}).sort({ _id: 1 }), expected)
      assert.deepEqual(Object.keys(reloaded.indexes), Object.keys(d.indexes))
    }

    // The process can stop after any of the writes, and the datafile has to load then
    const loadsAfterEveryLine = async () => {
      const copy = 'workspace/everyLine.db'
      const lines = fs.readFileSync(testDb, 'utf8').split('\n').slice(0, -1)
      try {
        for (let i = 1; i <= lines.length; i += 1) {
          fs.writeFileSync(copy, lines.slice(0, i).join('\n') + '\n')
          const db = new Datastore({ filename: copy })
          db.on('warning', () => {}) // If it ends within a save
          await db.loadDatabaseAsync()
        }
      } finally {
        fs.rmSync(copy, { force: true })
        removeCopies(copy) // NeDB has copied each file which ends within a save
      }
    }

    it('An insert that could not be persisted is rolled back in memory', async function () {
      breakDisk()
      await failsWith(d.insertAsync({ _id: 'ghost', a: 3 }), diskFull)
      await checkNothingChanged()
    })

    it('A batch insert that could not be persisted is rolled back in memory', async function () {
      breakDisk()
      await failsWith(d.insertAsync([{ _id: 'ghost1', a: 3 }, { _id: 'ghost2', a: 4 }]), diskFull)
      await checkNothingChanged()
    })

    it('An update that could not be persisted is rolled back in memory', async function () {
      breakDisk()
      await failsWith(d.updateAsync({}, { $inc: { a: 1 } }, { multi: true }), diskFull)
      await checkNothingChanged()
    })

    it('An upsert that could not be persisted is rolled back in memory', async function () {
      breakDisk()
      await failsWith(d.updateAsync({ _id: 'ghost' }, { $set: { a: 3 } }, { upsert: true }), diskFull)
      await checkNothingChanged()
    })

    it('A remove that could not be persisted is rolled back in memory', async function () {
      breakDisk()
      await failsWith(d.removeAsync({}, { multi: true }), diskFull)
      await checkNothingChanged()
    })

    it('A change whose serialization hook fails is rolled back in memory', async function () {
      const hookError = new Error('hook')
      const { afterSerialization } = d.persistence
      d.persistence.afterSerialization = async () => { throw hookError }

      await failsWith(d.insertAsync({ _id: 'ghost', a: 3 }), hookError)
      await failsWith(d.updateAsync({}, { $inc: { a: 1 } }, { multi: true }), hookError)
      await failsWith(d.removeAsync({}, { multi: true }), hookError)

      d.persistence.afterSerialization = afterSerialization
      await checkNothingChanged()
    })

    it('An index change called during a write which fails comes after undoing it', async function () {
      expectWarnings(d)
      await d.updateAsync({}, { $set: { b: 1 } }, { multi: true })
      for (const change of [() => d.removeAsync({ _id: '2' }), () => d.updateAsync({ _id: '2' }, { $set: { b: 2 } })]) {
        let creations
        storage.appendFileAsync = async () => {
          repairDisk()
          creations = Promise.all([{ fieldName: 'b', unique: true }, { fieldName: 'b' }]
            .map(options => d.ensureIndexAsync(options).then(() => null, e => e.errorType)))
          throw diskFull
        }
        await failsWith(change(), diskFull)
        assert.deepEqual(await creations, ['uniqueViolated', null])
        assert.deepEqual(ids(d.indexes.b.getAll()), ['1', '2'])
        await checkNothingChanged([{ _id: '1', a: 1, b: 1 }, { _id: '2', a: 2, b: 1 }])
        await d.removeIndexAsync('b')
      }
    })

    it('Undoing a remove also works when the query matches several values of an indexed array', async function () {
      await d.ensureIndexAsync({ fieldName: 'tags' })
      await d.updateAsync({ _id: '1' }, { $set: { tags: [1, 2, 3] } })
      breakDisk()
      await failsWith(d.removeAsync({ tags: { $gt: 0 } }, { multi: true }), diskFull)
      repairDisk()
      assert.deepEqual(await d.findAsync({ tags: 2 }), [{ _id: '1', a: 1, tags: [1, 2, 3] }])

      // Used to fail with a unique constraint violation on _id
      const { numAffected } = await d.updateAsync({ tags: { $gt: 0 } }, { $set: { b: 1 } }, { multi: true })
      assert.equal(numAffected, 1)
    })

    it('Undoing a remove also works for a document whose _id is an array', async function () {
      await d.insertAsync({ _id: [1, 2], a: 3 })
      breakDisk()
      await failsWith(d.removeAsync({}, { multi: true }), diskFull)
      repairDisk()
      assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])
      assert.deepEqual(await d.findAsync({ a: 3 }), [{ _id: [1, 2], a: 3 }])
      assert.equal(await d.removeAsync({}, { multi: true }), 3)
    })

    it('Undoing never drops an index that existed before, even if it refuses the documents now', async function () {
      await d.removeAsync({}, { multi: true })
      await d.insertAsync([0, 1, 2].map(i => ({ _id: `k${i}`, a: i, k: Math.max(i, 1) })))
      const docs = d.getAllData()
      // Two documents under one key of a unique index, in _id and in k, which only an inconsistent comparison of keys can
      // lead to. Objects compare by their values only
      docs[0]._id = { x: 1 }
      docs[1]._id = { y: 1 }
      for (const fieldName of ['_id', 'k']) {
        d.indexes[fieldName] = new Index({ fieldName, unique: true })
        d.indexes[fieldName].restore(docs)
      }

      const removal = () => d.removeAsync({ a: { $lt: 2 } }, { multi: true })
      breakDisk()
      await failsWith(removal(), diskFull)
      repairDisk()

      assert.deepEqual(Object.keys(d.indexes), ['_id', 'a', 'k'])
      for (const index of Object.values(d.indexes)) assert.sameMembers(index.getAll(), docs)
      assert.equal((await d.findAsync({})).length, 3)
      assert.equal(await removal(), 2)
    })

    it('If the query of a remove throws on a document, the ones matched before it stay in memory', async function () {
      let calls = 0
      const boom = new Error('boom')
      const $where = () => {
        calls += 1
        if (calls === 2) throw boom
        return true
      }

      await failsWith(d.removeAsync({ $where }, { multi: true }), boom)
      await checkNothingChanged()
    })

    describe('Of expired documents', function () {
      let warnings

      beforeEach(async function () {
        warnings = []
        d.on('warning', w => warnings.push(w))
        await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
        await d.insertAsync([{ _id: '3', a: 3, at: new Date(0) }, { _id: '4', a: 4, at: new Date(0) }])
      })

      it('Expired documents that can not be removed from the datafile are left out of the results without failing the query', async function () {
        breakDisk()
        assert.deepEqual(ids(await d.findAsync({})), ['1', '2'])
        assert.equal(d.getAllData().length, 4)

        // They are removed by the next query that finds them once the disk works again
        repairDisk()
        assert.deepEqual(ids(await d.findAsync({})), ['1', '2'])
        assert.equal(d.getAllData().length, 2)
        await checkNothingChanged()
      })

      it('Warns once while expired documents can\'t be removed', async function () {
        let attempts = 0
        storage.appendFileAsync = async () => {
          attempts += 1
          throw diskFull
        }
        for (let i = 0; i < 3; i += 1) assert.deepEqual(ids(await d.findAsync({})), ['1', '2'])
        await wait(20) // warnings are sent from a timer
        assert.equal(attempts, 3) // each query stops at the first failure

        assert.equal(warnings.length, 1)
        const [{ type, operation, error, message }] = warnings
        assert.deepEqual({ type, operation }, { type: 'unhandled-error', operation: 'expire' })
        assert.strictEqual(error, diskFull)
        assert.include(message, 'ENOSPC')
        assert.notInclude(message, diskFull.message)

        // A removal that works ends the problem, so a later one is reported again
        repairDisk()
        await d.findAsync({})
        await d.insertAsync({ _id: '5', a: 5, at: new Date(0) })
        breakDisk()
        for (let i = 0; i < 3; i += 1) assert.deepEqual(ids(await d.findAsync({})), ['1', '2'])
        await wait(20)
        assert.equal(warnings.length, 2)
      })

      it('Warns again about a second failure if any document was removed in between', async function () {
        const outage = async () => {
          breakDisk()
          for (let i = 0; i < 2; i += 1) await d.findAsync({})
          repairDisk()
          await wait(20)
        }

        await outage()
        assert.equal(warnings.length, 1)

        // Nothing was written, so this doesn't tell whether the disk works
        await d.removeAsync({ _id: 'none' })
        await outage()
        assert.equal(warnings.length, 1)

        await d.removeAsync({ _id: '1' })
        await outage()
        assert.equal(warnings.length, 2)
      })
    })

    describe('Of index changes', function () {
      const uniqueB = { fieldName: 'b', unique: true }
      const duplicates = [{ _id: '3', a: 3, b: 1 }, { _id: '4', a: 4, b: 1 }]

      // Each of the next appends fails if its value is true. All later ones work
      const failAppends = (...fails) => {
        storage.appendFileAsync = async (...args) => {
          if (fails.shift()) throw diskFull
          return appendFileAsync(...args)
        }
      }
      const outcome = promise => promise.then(() => null, e => e.errorType || e)
      const outcomes = (...promises) => Promise.all(promises.map(outcome))

      // What memory and a fresh load of the datafile have to agree on
      const indexesOf = db => Object.keys(db.indexes).sort().map(name => [
        db._getIndexOptions(name), db.indexes[name].getAll().map(doc => doc._id).sort()
      ])
      const checkReloaded = async () => {
        await loadsAfterEveryLine()
        const reloaded = new Datastore({ filename: testDb })
        await reloaded.loadDatabaseAsync()
        assert.sameDeepMembers(reloaded.getAllData(), d.getAllData())
        assert.deepEqual(indexesOf(reloaded), indexesOf(d))
      }

      it('An index whose creation could not be persisted is not kept, so that it can be created again', async function () {
        breakDisk()
        await failsWith(d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 3600 }), diskFull)
        assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])
        assert.deepEqual(d.ttlIndexes, {})

        repairDisk()
        await d.ensureIndexAsync({ fieldName: 'b' })
        assert.deepEqual(Object.keys(d.indexes), ['_id', 'a', 'b'])
        await checkReloaded()
      })

      it('An index whose removal could not be persisted is kept, with the documents inserted right before', async function () {
        await d.ensureIndexAsync({ fieldName: 'b', sparse: true, expireAfterSeconds: 3600 })
        const insertion = d.insertAsync({ _id: '3', a: 3, b: 5 })
        const removal = d.removeIndexAsync('b')
        failAppends(false, true)

        await insertion
        await failsWith(removal, diskFull)
        assert.equal(d.indexes.b.sparse, true)
        assert.equal(d.ttlIndexes.b, 3600)
        assert.deepEqual(ids(d.indexes.b.getMatching(5)), ['3'])
        await checkReloaded()
      })

      it('If removing an index fails, creating it again right after finds the one which is still there', async function () {
        await d.ensureIndexAsync({ ...uniqueB, sparse: true, expireAfterSeconds: 3600 })
        for (const [changes, expected] of [
          [() => [d.removeIndexAsync('b'), d.ensureIndexAsync({ fieldName: 'b' })], [diskFull, null]],
          [() => [d.removeIndexAsync('b'), d.ensureIndexAsync({ fieldName: 'b' }), d.removeIndexAsync('b')], [diskFull, null, diskFull]],
          [() => [d.removeIndexAsync('b'), d.removeIndexAsync('b')], [diskFull, diskFull]]
        ]) {
          breakDisk()
          assert.deepEqual(await outcomes(...changes()), expected)
          repairDisk()
          assert.deepEqual(d._getIndexOptions('b'), { fieldName: 'b', unique: true, sparse: true, expireAfterSeconds: 3600 })
          await checkReloaded()
        }
      })

      it('If an index is removed and only creating it again fails, it is removed', async function () {
        failAppends(false, true)
        assert.deepEqual(await outcomes(d.removeIndexAsync('a'), d.ensureIndexAsync({ fieldName: 'a' })), [null, diskFull])
        assert.deepEqual(Object.keys(d.indexes), ['_id'])
        await checkReloaded()
      })

      it('A confirmed expiry is kept if the index is removed after it and that fails', async function () {
        await d.ensureIndexAsync({ fieldName: 'b' })
        failAppends(false, true)
        assert.deepEqual(await outcomes(d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 3600 }), d.removeIndexAsync('b')), [null, diskFull])
        assert.deepEqual(d.ttlIndexes, { b: 3600 })
        await checkReloaded()
      })

      it('If an index is removed twice and only the first time fails, it is removed', async function () {
        failAppends(true)
        assert.deepEqual(await outcomes(d.removeIndexAsync('a'), d.removeIndexAsync('a')), [diskFull, null])
        assert.deepEqual(Object.keys(d.indexes), ['_id'])
        await checkReloaded()
      })

      it('An index refuses documents until its removal is saved', async function () {
        await d.ensureIndexAsync({ ...uniqueB, sparse: true })
        await d.insertAsync(duplicates[0])

        assert.deepEqual(await outcomes(
          d.insertAsync(duplicates[1]),
          d.updateAsync({ _id: '2' }, { $set: { b: 1 } }),
          d.removeIndexAsync('b'),
          d.insertAsync(duplicates[1])
        ), ['uniqueViolated', 'uniqueViolated', null, null])
        assert.deepEqual(ids(d.getAllData()), ['1', '2', '3', '4'])
        assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])
        await checkReloaded()
      })

      it('An index whose removal failed refuses documents again', async function () {
        await d.ensureIndexAsync({ ...uniqueB, sparse: true })
        await d.insertAsync(duplicates[0])
        failAppends(true)

        assert.deepEqual(await outcomes(d.removeIndexAsync('b'), d.insertAsync(duplicates[1])), [diskFull, 'uniqueViolated'])
        await checkReloaded()
      })

      it('A failed write is also undone in an index that waits to be removed', async function () {
        await d.ensureIndexAsync({ ...uniqueB, sparse: true })
        await d.insertAsync(duplicates[0])
        failAppends(true, true, true, true)

        assert.deepEqual(await outcomes(
          d.insertAsync({ _id: '5', a: 5, b: 5 }),
          d.updateAsync({ _id: '3' }, { $set: { b: 6 } }),
          d.removeAsync({ _id: '3' }),
          d.removeIndexAsync('b')
        ), [diskFull, diskFull, diskFull, diskFull])
        assert.deepEqual(ids(d.indexes.b.getAll()), ['3'])
        await checkReloaded()
      })

      it('Each call of ensureIndex tries to create the index until it is there', async function () {
        const twice = () => [d.ensureIndexAsync({ fieldName: 'b' }), d.ensureIndexAsync({ fieldName: 'b' })]
        breakDisk()
        assert.deepEqual(await outcomes(...twice()), [diskFull, diskFull])
        assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])

        for (const fails of [true, false]) {
          failAppends(fails)
          assert.deepEqual(await outcomes(...twice()), [fails ? diskFull : null, null])
          assert.deepEqual(Object.keys(d.indexes), ['_id', 'a', 'b'])
          assert.equal(fs.readFileSync(testDb, 'utf8').split('"b"').length - 1, 1)
          await checkReloaded()
          await d.loadDatabaseAsync() // The other datastore has compacted the file
          await d.removeIndexAsync('b')
          await d.compactDatafileAsync()
        }
      })

      it('An expiry which is asked for while the index is being saved is added after it, or not at all', async function () {
        expectWarnings(d)
        for (const fails of [true, false]) {
          let second
          storage.appendFileAsync = async (...args) => {
            second = outcome(d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 3600 }))
            failAppends(fails)
            return appendFileAsync(...args)
          }
          await d.ensureIndexAsync({ fieldName: 'b' })
          assert.strictEqual(await second, fails ? diskFull : null)
          assert.deepEqual(d.ttlIndexes, fails ? {} : { b: 3600 })
          await checkReloaded()
          await d.removeIndexAsync('b')
        }
      })

      it('ensureIndex succeeds if the index is saved, even if an expiry it was given meanwhile is not', async function () {
        let others
        storage.appendFileAsync = async (...args) => {
          others = outcomes(d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 3600 }), d.ensureIndexAsync({ fieldName: 'b' }))
          failAppends(true)
          return appendFileAsync(...args)
        }
        await d.ensureIndexAsync({ fieldName: 'b' })
        assert.deepEqual(await others, [diskFull, null])
        await checkReloaded()
      })

      it('If an expiry can not be saved, only that call fails, and the next one which asks for an expiry saves its own', async function () {
        await d.ensureIndexAsync({ fieldName: 'b' })
        failAppends(true)
        assert.deepEqual(await outcomes(
          d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 3600 }),
          d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 7200 }),
          d.ensureIndexAsync({ fieldName: 'b' })
        ), [diskFull, null, null])
        assert.deepEqual(d.ttlIndexes, { b: 7200 })
        await checkReloaded()
      })

      describe('Around a compaction', function () {
        const { open } = fs.promises

        afterEach(function () { fs.promises.open = open })

        it('Index changes called before and after a compaction are all made', async function () {
          assert.deepEqual(await outcomes(
            d.ensureIndexAsync({ ...uniqueB, sparse: true }), d.compactDatafileAsync(), d.insertAsync(duplicates), d.removeIndexAsync('b'),
            d.insertAsync(duplicates), d.removeIndexAsync('a'), d.ensureIndexAsync({ fieldName: 'a' })
          ), [null, null, 'uniqueViolated', null, null, null, null])
          assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])
          assert.equal(d.indexes.a.unique, false)
          await checkReloaded()
        })

        it('Indexes can change while a compaction runs', async function () {
          await d.ensureIndexAsync({ fieldName: 'c' })
          let changes
          fs.promises.open = async (filename, flags, ...args) => {
            // To flush it: the new content has been written, and doesn't replace the datafile yet
            if (filename === testDb + '~' && flags === 'r+') {
              changes = outcomes(
                d.removeIndexAsync('a'),
                d.insertAsync({ _id: '3', a: 1 }),
                d.ensureIndexAsync({ fieldName: 'c', expireAfterSeconds: 3600 }),
                d.ensureIndexAsync({ ...uniqueB, sparse: true })
              )
            }
            return open(filename, flags, ...args)
          }
          await d.compactDatafileAsync()
          assert.deepEqual(await changes, [null, null, null, null])
          await checkReloaded()
        })

        it('An index refuses documents until its removal is saved, even if a load in between could not compact', async function () {
          await d.ensureIndexAsync({ ...uniqueB, sparse: true })
          await d.insertAsync(duplicates[0])
          fs.promises.open = async (filename, ...args) => {
            if (filename !== testDb + '~') return open(filename, ...args)
            fs.promises.open = open // The next save rewrites the datafile, too
            throw diskFull
          }
          const load = d.loadDatabaseAsync()
          assert.deepEqual(await outcomes(
            load, d.insertAsync(duplicates[1]), d.removeIndexAsync('b'), d.insertAsync(duplicates[1])
          ), [diskFull, 'uniqueViolated', null, null])
          assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])
          await checkReloaded()
        })
      })
    })
  }) // ==== End of 'Failed writes to the datafile' ==== //

  describe('Find', function () {
    it('Can find all documents if an empty query is used', function (done) {
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'another', plus: 'additional data' }, function (err) {
              d.insert({ somedata: 'again' }, function (err) { return cb(err) })
            })
          })
        },
        function (cb) { // Test with empty object
          d.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(3)
            docs.map(x => x.somedata).should.contain('ok')
            docs.map(x => x.somedata).should.contain('another')
            docs.find(function (d) { return d.somedata === 'another' }).plus.should.equal('additional data')
            docs.map(x => x.somedata).should.contain('again')
            return cb()
          })
        }
      ], done)
    })

    it('Can find all documents matching a basic query', function (done) {
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again', plus: 'additional data' }, function (err) {
              d.insert({ somedata: 'again' }, function (err) { return cb(err) })
            })
          })
        },
        function (cb) { // Test with query that will return docs
          d.find({ somedata: 'again' }, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(2)
            docs.map(x => x.somedata).should.not.contain('ok')
            return cb()
          })
        },
        function (cb) { // Test with query that doesn't match anything
          d.find({ somedata: 'nope' }, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(0)
            return cb()
          })
        }
      ], done)
    })

    it('Can find one document matching a basic query and return null if none is found', function (done) {
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again', plus: 'additional data' }, function (err) {
              d.insert({ somedata: 'again' }, function (err) { return cb(err) })
            })
          })
        },
        function (cb) { // Test with query that will return docs
          d.findOne({ somedata: 'ok' }, function (err, doc) {
            assert.isNull(err)
            Object.keys(doc).length.should.equal(2)
            doc.somedata.should.equal('ok')
            assert.isDefined(doc._id)
            return cb()
          })
        },
        function (cb) { // Test with query that doesn't match anything
          d.findOne({ somedata: 'nope' }, function (err, doc) {
            assert.isNull(err)
            assert.isNull(doc)
            return cb()
          })
        }
      ], done)
    })

    it('Can find dates and objects (non JS-native types)', function (done) {
      const date1 = new Date(1234543)
      const date2 = new Date(9999)

      d.insert({ now: date1, sth: { name: 'nedb' } }, function () {
        d.findOne({ now: date1 }, function (err, doc) {
          assert.isNull(err)
          doc.sth.name.should.equal('nedb')

          d.findOne({ now: date2 }, function (err, doc) {
            assert.isNull(err)
            assert.isNull(doc)

            d.findOne({ sth: { name: 'nedb' } }, function (err, doc) {
              assert.isNull(err)
              doc.sth.name.should.equal('nedb')

              d.findOne({ sth: { name: 'other' } }, function (err, doc) {
                assert.isNull(err)
                assert.isNull(doc)

                done()
              })
            })
          })
        })
      })
    })

    it('Can use dot-notation to query subfields', function (done) {
      d.insert({ greeting: { english: 'hello' } }, function () {
        d.findOne({ 'greeting.english': 'hello' }, function (err, doc) {
          assert.isNull(err)
          doc.greeting.english.should.equal('hello')

          d.findOne({ 'greeting.english': 'hellooo' }, function (err, doc) {
            assert.isNull(err)
            assert.isNull(doc)

            d.findOne({ 'greeting.englis': 'hello' }, function (err, doc) {
              assert.isNull(err)
              assert.isNull(doc)

              done()
            })
          })
        })
      })
    })

    it('Array fields match if any element matches', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ fruits: ['pear', 'apple', 'banana'] }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ fruits: ['coconut', 'orange', 'pear'] }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ fruits: ['banana'] }, function (err, doc3) {
            d.find({ fruits: 'pear' }, function (err, docs) {
              assert.isNull(err)
              docs.length.should.equal(2)
              docs.map(x => x._id).should.contain(doc1._id)
              docs.map(x => x._id).should.contain(doc2._id)

              d.find({ fruits: 'banana' }, function (err, docs) {
                assert.isNull(err)
                docs.length.should.equal(2)
                docs.map(x => x._id).should.contain(doc1._id)
                docs.map(x => x._id).should.contain(doc3._id)

                d.find({ fruits: 'doesntexist' }, function (err, docs) {
                  assert.isNull(err)
                  docs.length.should.equal(0)

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Returns an error if the query is not well formed', function (done) {
      d.insert({ hello: 'world' }, function () {
        d.find({ $or: { hello: 'world' } }, function (err, docs) {
          assert.isDefined(err)
          assert.isUndefined(docs)

          d.findOne({ $or: { hello: 'world' } }, function (err, doc) {
            assert.isDefined(err)
            assert.isUndefined(doc)

            done()
          })
        })
      })
    })

    it('Changing the documents returned by find or findOne do not change the database state', function (done) {
      d.insert({ a: 2, hello: 'world' }, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.findOne({ a: 2 }, function (err, doc) {
          doc.hello = 'changed'

          // eslint-disable-next-line n/handle-callback-err
          d.findOne({ a: 2 }, function (err, doc) {
            doc.hello.should.equal('world')

            // eslint-disable-next-line n/handle-callback-err
            d.find({ a: 2 }, function (err, docs) {
              docs[0].hello = 'changed'

              // eslint-disable-next-line n/handle-callback-err
              d.findOne({ a: 2 }, function (err, doc) {
                doc.hello.should.equal('world')

                done()
              })
            })
          })
        })
      })
    })

    it('Can use sort, skip and limit if the callback is not passed to find but to exec', function (done) {
      d.insert({ a: 2, hello: 'world' }, function () {
        d.insert({ a: 24, hello: 'earth' }, function () {
          d.insert({ a: 13, hello: 'blueplanet' }, function () {
            d.insert({ a: 15, hello: 'home' }, function () {
              d.find({}).sort({ a: 1 }).limit(2).exec(function (err, docs) {
                assert.isNull(err)
                docs.length.should.equal(2)
                docs[0].hello.should.equal('world')
                docs[1].hello.should.equal('blueplanet')
                done()
              })
            })
          })
        })
      })
    })

    it('Can use sort and skip if the callback is not passed to findOne but to exec', function (done) {
      d.insert({ a: 2, hello: 'world' }, function () {
        d.insert({ a: 24, hello: 'earth' }, function () {
          d.insert({ a: 13, hello: 'blueplanet' }, function () {
            d.insert({ a: 15, hello: 'home' }, function () {
              // No skip no query
              d.findOne({}).sort({ a: 1 }).exec(function (err, doc) {
                assert.isNull(err)
                doc.hello.should.equal('world')

                // A query
                d.findOne({ a: { $gt: 14 } }).sort({ a: 1 }).exec(function (err, doc) {
                  assert.isNull(err)
                  doc.hello.should.equal('home')

                  // And a skip
                  d.findOne({ a: { $gt: 14 } }).sort({ a: 1 }).skip(1).exec(function (err, doc) {
                    assert.isNull(err)
                    doc.hello.should.equal('earth')

                    // No result
                    d.findOne({ a: { $gt: 14 } }).sort({ a: 1 }).skip(2).exec(function (err, doc) {
                      assert.isNull(err)
                      assert.isNull(doc)

                      done()
                    })
                  })
                })
              })
            })
          })
        })
      })
    })

    it('Can use projections in find, normal or cursor way', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 2, hello: 'world' }, function (err, doc0) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 24, hello: 'earth' }, function (err, doc1) {
          d.find({ a: 2 }, { a: 0, _id: 0 }, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(1)
            assert.deepStrictEqual(docs[0], { hello: 'world' })

            d.find({ a: 2 }, { a: 0, _id: 0 }).exec(function (err, docs) {
              assert.isNull(err)
              docs.length.should.equal(1)
              assert.deepStrictEqual(docs[0], { hello: 'world' })

              // Can't use both modes at once if not _id
              d.find({ a: 2 }, { a: 0, hello: 1 }, function (err, docs) {
                assert.isNotNull(err)
                assert.isUndefined(docs)

                d.find({ a: 2 }, { a: 0, hello: 1 }).exec(function (err, docs) {
                  assert.isNotNull(err)
                  assert.isUndefined(docs)

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Can use projections in findOne, normal or cursor way', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 2, hello: 'world' }, function (err, doc0) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 24, hello: 'earth' }, function (err, doc1) {
          d.findOne({ a: 2 }, { a: 0, _id: 0 }, function (err, doc) {
            assert.isNull(err)
            assert.deepStrictEqual(doc, { hello: 'world' })

            d.findOne({ a: 2 }, { a: 0, _id: 0 }).exec(function (err, doc) {
              assert.isNull(err)
              assert.deepStrictEqual(doc, { hello: 'world' })

              // Can't use both modes at once if not _id
              d.findOne({ a: 2 }, { a: 0, hello: 1 }, function (err, doc) {
                assert.isNotNull(err)
                assert.isUndefined(doc)

                d.findOne({ a: 2 }, { a: 0, hello: 1 }).exec(function (err, doc) {
                  assert.isNotNull(err)
                  assert.isUndefined(doc)

                  done()
                })
              })
            })
          })
        })
      })
    })
  }) // ==== End of 'Find' ==== //

  describe('Count', function () {
    it('Count all documents if an empty query is used', function (done) {
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'another', plus: 'additional data' }, function (err) {
              d.insert({ somedata: 'again' }, function (err) { return cb(err) })
            })
          })
        },
        function (cb) { // Test with empty object
          d.count({}, function (err, docs) {
            assert.isNull(err)
            docs.should.equal(3)
            return cb()
          })
        }
      ], done)
    })

    it('Count all documents matching a basic query', function (done) {
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again', plus: 'additional data' }, function (err) {
              d.insert({ somedata: 'again' }, function (err) { return cb(err) })
            })
          })
        },
        function (cb) { // Test with query that will return docs
          d.count({ somedata: 'again' }, function (err, docs) {
            assert.isNull(err)
            docs.should.equal(2)
            return cb()
          })
        },
        function (cb) { // Test with query that doesn't match anything
          d.count({ somedata: 'nope' }, function (err, docs) {
            assert.isNull(err)
            docs.should.equal(0)
            return cb()
          })
        }
      ], done)
    })

    it('Array fields match if any element matches', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ fruits: ['pear', 'apple', 'banana'] }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ fruits: ['coconut', 'orange', 'pear'] }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ fruits: ['banana'] }, function (err, doc3) {
            d.count({ fruits: 'pear' }, function (err, docs) {
              assert.isNull(err)
              docs.should.equal(2)

              d.count({ fruits: 'banana' }, function (err, docs) {
                assert.isNull(err)
                docs.should.equal(2)

                d.count({ fruits: 'doesntexist' }, function (err, docs) {
                  assert.isNull(err)
                  docs.should.equal(0)

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Returns an error if the query is not well formed', function (done) {
      d.insert({ hello: 'world' }, function () {
        d.count({ $or: { hello: 'world' } }, function (err, docs) {
          assert.isDefined(err)
          assert.isUndefined(docs)

          done()
        })
      })
    })
  })

  describe('Update', function () {
    it('If the query doesn\'t match anything, database is not modified', function (done) {
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again', plus: 'additional data' }, function (err) {
              d.insert({ somedata: 'another' }, function (err) { return cb(err) })
            })
          })
        },
        function (cb) { // Test with query that doesn't match anything
          d.update({ somedata: 'nope' }, { newDoc: 'yes' }, { multi: true }, function (err, n) {
            assert.isNull(err)
            n.should.equal(0)

            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              const doc1 = docs.find(function (d) { return d.somedata === 'ok' })
              const doc2 = docs.find(function (d) { return d.somedata === 'again' })
              const doc3 = docs.find(function (d) { return d.somedata === 'another' })

              docs.length.should.equal(3)
              assert.isUndefined(docs.find(function (d) { return d.newDoc === 'yes' }))

              assert.deepStrictEqual(doc1, { _id: doc1._id, somedata: 'ok' })
              assert.deepStrictEqual(doc2, { _id: doc2._id, somedata: 'again', plus: 'additional data' })
              assert.deepStrictEqual(doc3, { _id: doc3._id, somedata: 'another' })

              return cb()
            })
          })
        }
      ], done)
    })

    it('If timestampData option is set, update the updatedAt field', function (done) {
      const beginning = Date.now()
      d = new Datastore({ filename: testDb, autoload: true, timestampData: true })
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ hello: 'world' }, function (err, insertedDoc) {
        assert.isBelow(insertedDoc.updatedAt.getTime() - beginning, reloadTimeUpperBound)
        assert.isBelow(insertedDoc.createdAt.getTime() - beginning, reloadTimeUpperBound)
        Object.keys(insertedDoc).length.should.equal(4)

        // Wait 100ms before performing the update
        setTimeout(function () {
          const step1 = Date.now()
          d.update({ _id: insertedDoc._id }, { $set: { hello: 'mars' } }, {}, function () {
            // eslint-disable-next-line n/handle-callback-err
            d.find({ _id: insertedDoc._id }, function (err, docs) {
              docs.length.should.equal(1)
              Object.keys(docs[0]).length.should.equal(4)
              docs[0]._id.should.equal(insertedDoc._id)
              docs[0].createdAt.getTime().should.equal(insertedDoc.createdAt.getTime())
              docs[0].hello.should.equal('mars')
              assert.isAbove(docs[0].updatedAt.getTime() - beginning, 99) // updatedAt modified
              assert.isBelow(docs[0].updatedAt.getTime() - step1, reloadTimeUpperBound) // updatedAt modified

              done()
            })
          })
        }, 100)
      })
    })

    it('Can update multiple documents matching the query', function (done) {
      let id1
      let id2
      let id3

      // Test DB state after update and reload
      function testPostUpdateState (cb) {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          const doc1 = docs.find(function (d) { return d._id === id1 })
          const doc2 = docs.find(function (d) { return d._id === id2 })
          const doc3 = docs.find(function (d) { return d._id === id3 })

          docs.length.should.equal(3)

          Object.keys(doc1).length.should.equal(2)
          doc1.somedata.should.equal('ok')
          doc1._id.should.equal(id1)

          Object.keys(doc2).length.should.equal(2)
          doc2.newDoc.should.equal('yes')
          doc2._id.should.equal(id2)

          Object.keys(doc3).length.should.equal(2)
          doc3.newDoc.should.equal('yes')
          doc3._id.should.equal(id3)

          return cb()
        })
      }

      // Actually launch the tests
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err, doc1) {
            id1 = doc1._id
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again', plus: 'additional data' }, function (err, doc2) {
              id2 = doc2._id
              d.insert({ somedata: 'again' }, function (err, doc3) {
                id3 = doc3._id
                return cb(err)
              })
            })
          })
        },
        function (cb) {
          d.update({ somedata: 'again' }, { newDoc: 'yes' }, { multi: true }, function (err, n) {
            assert.isNull(err)
            n.should.equal(2)
            return cb()
          })
        },
        apply(testPostUpdateState),
        function (cb) {
          d.loadDatabase(function (err) { cb(err) })
        },
        apply(testPostUpdateState)
      ], done)
    })

    it('Can update only one document matching the query', function (done) {
      let id1
      let id2
      let id3

      // Test DB state after update and reload
      function testPostUpdateState (cb) {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          const doc1 = docs.find(function (d) { return d._id === id1 })
          const doc2 = docs.find(function (d) { return d._id === id2 })
          const doc3 = docs.find(function (d) { return d._id === id3 })

          docs.length.should.equal(3)

          assert.deepStrictEqual(doc1, { somedata: 'ok', _id: doc1._id })

          // doc2 or doc3 was modified. Since we sort on _id and it is random
          // it can be either of two situations
          try {
            assert.deepStrictEqual(doc2, { newDoc: 'yes', _id: doc2._id })
            assert.deepStrictEqual(doc3, { somedata: 'again', _id: doc3._id })
          } catch (e) {
            assert.deepStrictEqual(doc2, { somedata: 'again', plus: 'additional data', _id: doc2._id })
            assert.deepStrictEqual(doc3, { newDoc: 'yes', _id: doc3._id })
          }

          return cb()
        })
      }

      // Actually launch the test
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err, doc1) {
            id1 = doc1._id
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again', plus: 'additional data' }, function (err, doc2) {
              id2 = doc2._id
              d.insert({ somedata: 'again' }, function (err, doc3) {
                id3 = doc3._id
                return cb(err)
              })
            })
          })
        },
        function (cb) { // Test with query that doesn't match anything
          d.update({ somedata: 'again' }, { newDoc: 'yes' }, { multi: false }, function (err, n) {
            assert.isNull(err)
            n.should.equal(1)
            return cb()
          })
        },
        apply(testPostUpdateState),
        function (cb) {
          d.loadDatabase(function (err) { return cb(err) })
        },
        apply(testPostUpdateState) // The persisted state has been updated
      ], done)
    })

    it('Changing a date in a returned document does not change the stored one', function (done) {
      d.ensureIndex({ fieldName: 'at' }, function (err) {
        assert.isNull(err)
        d.insert({ _id: 'x', at: new Date(0) }, function (err, inserted) {
          assert.isNull(err)
          inserted.at.setFullYear(2099)

          d.findOne({ _id: 'x' }, function (err, found) {
            assert.isNull(err)
            found.at.getTime().should.equal(0)
            found.at.setFullYear(2099)

            // Projections go through a different code path
            d.findOne({ _id: 'x' }, { at: 1 }, function (err, projected) {
              assert.isNull(err)
              projected.at.getTime().should.equal(0)
              projected.at.setFullYear(2099)

              d.update({ _id: 'x' }, { $set: { b: 1 } }, { returnUpdatedDocs: true }, function (err, nb, updated) {
                assert.isNull(err)
                updated.at.getTime().should.equal(0)
                updated.at.setFullYear(2099)

                d.find({ at: new Date(0) }, function (err, docs) {
                  assert.isNull(err)
                  assert.deepEqual(docs, [{ _id: 'x', at: new Date(0), b: 1 }])
                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Documents are removed from date indexes when they are updated or removed', function (done) {
      const ids = docs => docs.map(doc => doc._id)

      d.ensureIndex({ fieldName: 'at' }, function (err) {
        assert.isNull(err)
        // Same date for two documents, so that removal relies on the document reference and not only on the key
        d.insert([{ _id: 'x', at: new Date(0) }, { _id: 'y', at: new Date(0) }, { _id: 'z', at: [new Date(0), new Date(1)] }], function (err) {
          assert.isNull(err)
          d.update({ _id: 'x' }, { $set: { at: new Date(5) } }, {}, function (err) {
            assert.isNull(err)
            ids(d.indexes.at.getMatching(new Date(0))).sort().should.deep.equal(['y', 'z'])
            ids(d.indexes.at.getMatching(new Date(5))).should.deep.equal(['x'])

            d.remove({}, { multi: true }, function (err, nb) {
              assert.isNull(err)
              nb.should.equal(3)
              d.indexes.at.getAll().length.should.equal(0)
              done()
            })
          })
        })
      })
    })

    describe('Upserts', function () {
      it('Can perform upserts if needed', function (done) {
        d.update({ impossible: 'db is empty anyway' }, { newDoc: true }, {}, function (err, nr, affectedDocuments) {
          assert.isNull(err)
          nr.should.equal(0)
          assert.isNull(affectedDocuments)

          // eslint-disable-next-line n/handle-callback-err
          d.find({}, function (err, docs) {
            docs.length.should.equal(0) // Default option for upsert is false

            d.update({ impossible: 'db is empty anyway' }, { something: 'created ok' }, { upsert: true }, function (err, nr, newDoc) {
              assert.isNull(err)
              nr.should.equal(1)
              newDoc.something.should.equal('created ok')
              assert.isDefined(newDoc._id)

              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs.length.should.equal(1) // Default option for upsert is false
                docs[0].something.should.equal('created ok')

                // Modifying the returned upserted document doesn't modify the database
                newDoc.newField = true
                // eslint-disable-next-line n/handle-callback-err
                d.find({}, function (err, docs) {
                  docs[0].something.should.equal('created ok')
                  assert.isUndefined(docs[0].newField)

                  done()
                })
              })
            })
          })
        })
      })

      it('If the update query is a normal object with no modifiers, it is the doc that will be upserted', function (done) {
        // eslint-disable-next-line n/handle-callback-err
        d.update({ $or: [{ a: 4 }, { a: 5 }] }, { hello: 'world', bloup: 'blap' }, { upsert: true }, function (err) {
          d.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(1)
            const doc = docs[0]
            Object.keys(doc).length.should.equal(3)
            doc.hello.should.equal('world')
            doc.bloup.should.equal('blap')
            done()
          })
        })
      })

      it('If the update query contains modifiers, it is applied to the object resulting from removing all operators from the find query 1', function (done) {
        d.update({ $or: [{ a: 4 }, { a: 5 }] }, {
          $set: { hello: 'world' },
          $inc: { bloup: 3 }
          // eslint-disable-next-line n/handle-callback-err
        }, { upsert: true }, function (err) {
          d.find({ hello: 'world' }, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(1)
            const doc = docs[0]
            Object.keys(doc).length.should.equal(3)
            doc.hello.should.equal('world')
            doc.bloup.should.equal(3)
            done()
          })
        })
      })

      it('If the update query contains modifiers, it is applied to the object resulting from removing all operators from the find query 2', function (done) {
        d.update({ $or: [{ a: 4 }, { a: 5 }], cac: 'rrr' }, {
          $set: { hello: 'world' },
          $inc: { bloup: 3 }
          // eslint-disable-next-line n/handle-callback-err
        }, { upsert: true }, function (err) {
          d.find({ hello: 'world' }, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(1)
            const doc = docs[0]
            Object.keys(doc).length.should.equal(4)
            doc.cac.should.equal('rrr')
            doc.hello.should.equal('world')
            doc.bloup.should.equal(3)
            done()
          })
        })
      })

      it('Performing upsert with badly formatted fields yields a standard error not an exception', function (done) {
        d.update({ _id: '1234' }, { $set: { $$badfield: 5 } }, { upsert: true }, function (err, doc) {
          assert.isDefined(err)
          done()
        })
      })
    }) // ==== End of 'Upserts' ==== //

    it('Cannot perform update if the update query is not either registered-modifiers-only or copy-only, or contain badly formatted fields', function (done) {
      d.insert({ something: 'yup' }, function () {
        d.update({}, { boom: { $badfield: 5 } }, { multi: false }, function (err) {
          assert.isDefined(err)

          d.update({}, { boom: { 'bad.field': 5 } }, { multi: false }, function (err) {
            assert.isDefined(err)

            d.update({}, { $inc: { test: 5 }, mixed: 'rrr' }, { multi: false }, function (err) {
              assert.isDefined(err)

              d.update({}, { $inexistent: { test: 5 } }, { multi: false }, function (err) {
                assert.isDefined(err)

                done()
              })
            })
          })
        })
      })
    })

    it('Can update documents using multiple modifiers', function (done) {
      let id

      // eslint-disable-next-line n/handle-callback-err
      d.insert({ something: 'yup', other: 40 }, function (err, newDoc) {
        id = newDoc._id

        d.update({}, { $set: { something: 'changed' }, $inc: { other: 10 } }, { multi: false }, function (err, nr) {
          assert.isNull(err)
          nr.should.equal(1)

          // eslint-disable-next-line n/handle-callback-err
          d.findOne({ _id: id }, function (err, doc) {
            Object.keys(doc).length.should.equal(3)
            doc._id.should.equal(id)
            doc.something.should.equal('changed')
            doc.other.should.equal(50)

            done()
          })
        })
      })
    })

    it('Can upsert a document even with modifiers', function (done) {
      d.update({ bloup: 'blap' }, { $set: { hello: 'world' } }, { upsert: true }, function (err, nr, newDoc) {
        assert.isNull(err)
        nr.should.equal(1)
        newDoc.bloup.should.equal('blap')
        newDoc.hello.should.equal('world')
        assert.isDefined(newDoc._id)

        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(1)
          Object.keys(docs[0]).length.should.equal(3)
          docs[0].hello.should.equal('world')
          docs[0].bloup.should.equal('blap')
          assert.isDefined(docs[0]._id)

          done()
        })
      })
    })

    it('When using modifiers, the only way to update subdocs is with the dot-notation', function (done) {
      d.insert({ bloup: { blip: 'blap', other: true } }, function () {
        // Correct methos
        d.update({}, { $set: { 'bloup.blip': 'hello' } }, {}, function () {
          // eslint-disable-next-line n/handle-callback-err
          d.findOne({}, function (err, doc) {
            doc.bloup.blip.should.equal('hello')
            doc.bloup.other.should.equal(true)

            // Wrong
            d.update({}, { $set: { bloup: { blip: 'ola' } } }, {}, function () {
              // eslint-disable-next-line n/handle-callback-err
              d.findOne({}, function (err, doc) {
                doc.bloup.blip.should.equal('ola')
                assert.isUndefined(doc.bloup.other) // This information was lost

                done()
              })
            })
          })
        })
      })
    })

    it('Returns an error if the query is not well formed', function (done) {
      d.insert({ hello: 'world' }, function () {
        d.update({ $or: { hello: 'world' } }, { a: 1 }, {}, function (err, nr, upsert) {
          assert.isDefined(err)
          assert.isUndefined(nr)
          assert.isUndefined(upsert)

          done()
        })
      })
    })

    it('If an error is thrown by a modifier, the database state is not changed', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ hello: 'world' }, function (err, newDoc) {
        d.update({}, { $inc: { hello: 4 } }, {}, function (err, nr) {
          assert.isDefined(err)
          assert.isUndefined(nr)

          // eslint-disable-next-line n/handle-callback-err
          d.find({}, function (err, docs) {
            assert.deepStrictEqual(docs, [{ _id: newDoc._id, hello: 'world' }])

            done()
          })
        })
      })
    })

    it('Cant change the _id of a document', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 2 }, function (err, newDoc) {
        d.update({ a: 2 }, { a: 2, _id: 'nope' }, {}, function (err) {
          assert.isDefined(err)

          // eslint-disable-next-line n/handle-callback-err
          d.find({}, function (err, docs) {
            docs.length.should.equal(1)
            Object.keys(docs[0]).length.should.equal(2)
            docs[0].a.should.equal(2)
            docs[0]._id.should.equal(newDoc._id)

            d.update({ a: 2 }, { $set: { _id: 'nope' } }, {}, function (err) {
              assert.isDefined(err)

              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs.length.should.equal(1)
                Object.keys(docs[0]).length.should.equal(2)
                docs[0].a.should.equal(2)
                docs[0]._id.should.equal(newDoc._id)

                done()
              })
            })
          })
        })
      })
    })

    it('Non-multi updates are persistent', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 1, hello: 'world' }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 2, hello: 'earth' }, function (err, doc2) {
          d.update({ a: 2 }, { $set: { hello: 'changed' } }, {}, function (err) {
            assert.isNull(err)

            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.sort(function (a, b) { return a.a - b.a })
              docs.length.should.equal(2)
              assert.deepStrictEqual(docs[0], { _id: doc1._id, a: 1, hello: 'world' })
              assert.deepStrictEqual(docs[1], { _id: doc2._id, a: 2, hello: 'changed' })

              // Even after a reload the database state hasn't changed
              d.loadDatabase(function (err) {
                assert.isNull(err)

                // eslint-disable-next-line n/handle-callback-err
                d.find({}, function (err, docs) {
                  docs.sort(function (a, b) { return a.a - b.a })
                  docs.length.should.equal(2)
                  assert.deepStrictEqual(docs[0], { _id: doc1._id, a: 1, hello: 'world' })
                  assert.deepStrictEqual(docs[1], { _id: doc2._id, a: 2, hello: 'changed' })

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Multi updates are persistent', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 1, hello: 'world' }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 2, hello: 'earth' }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 5, hello: 'pluton' }, function (err, doc3) {
            d.update({ a: { $in: [1, 2] } }, { $set: { hello: 'changed' } }, { multi: true }, function (err) {
              assert.isNull(err)

              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs.sort(function (a, b) { return a.a - b.a })
                docs.length.should.equal(3)
                assert.deepStrictEqual(docs[0], { _id: doc1._id, a: 1, hello: 'changed' })
                assert.deepStrictEqual(docs[1], { _id: doc2._id, a: 2, hello: 'changed' })
                assert.deepStrictEqual(docs[2], { _id: doc3._id, a: 5, hello: 'pluton' })

                // Even after a reload the database state hasn't changed
                d.loadDatabase(function (err) {
                  assert.isNull(err)

                  // eslint-disable-next-line n/handle-callback-err
                  d.find({}, function (err, docs) {
                    docs.sort(function (a, b) { return a.a - b.a })
                    docs.length.should.equal(3)
                    assert.deepStrictEqual(docs[0], { _id: doc1._id, a: 1, hello: 'changed' })
                    assert.deepStrictEqual(docs[1], { _id: doc2._id, a: 2, hello: 'changed' })
                    assert.deepStrictEqual(docs[2], { _id: doc3._id, a: 5, hello: 'pluton' })

                    done()
                  })
                })
              })
            })
          })
        })
      })
    })

    it('Can update without the options arg (will use defaults then)', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 1, hello: 'world' }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 2, hello: 'earth' }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 5, hello: 'pluton' }, function (err, doc3) {
            d.update({ a: 2 }, { $inc: { a: 10 } }, function (err, nr) {
              assert.isNull(err)
              nr.should.equal(1)
              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                const d1 = docs.find(function (doc) { return doc._id === doc1._id })
                const d2 = docs.find(function (doc) { return doc._id === doc2._id })
                const d3 = docs.find(function (doc) { return doc._id === doc3._id })

                d1.a.should.equal(1)
                d2.a.should.equal(12)
                d3.a.should.equal(5)

                done()
              })
            })
          })
        })
      })
    })

    it('If a multi update fails on one document, previous updates should be rolled back', function (done) {
      d.ensureIndex({ fieldName: 'a' })
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 4 }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 5 }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 'abc' }, function (err, doc3) {
            // With this query, candidates are always returned in the order 4, 5, 'abc' so it's always the last one which fails
            d.update({ a: { $in: [4, 5, 'abc'] } }, { $inc: { a: 10 } }, { multi: true }, function (err) {
              assert.isDefined(err)

              // No index modified
              for (const key in d.indexes) {
                if (Object.prototype.hasOwnProperty.call(d.indexes, key)) {
                  const index = d.indexes[key]
                  const docs = index.getAll()
                  const d1 = docs.find(function (doc) { return doc._id === doc1._id })
                  const d2 = docs.find(function (doc) { return doc._id === doc2._id })
                  const d3 = docs.find(function (doc) { return doc._id === doc3._id })

                  // All changes rolled back, including those that didn't trigger an error
                  d1.a.should.equal(4)
                  d2.a.should.equal(5)
                  d3.a.should.equal('abc')
                }
              }
              done()
            })
          })
        })
      })
    })

    it('If an index constraint is violated by an update, all changes should be rolled back', function (done) {
      d.ensureIndex({ fieldName: 'a', unique: true })
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 4 }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 5 }, function (err, doc2) {
          // With this query, candidates are always returned in the order 4, 5, 'abc' so it's always the last one which fails
          d.update({ a: { $in: [4, 5, 'abc'] } }, { $set: { a: 10 } }, { multi: true }, function (err) {
            assert.isDefined(err)

            // Check that no index was modified
            for (const key in d.indexes) {
              if (Object.prototype.hasOwnProperty.call(d.indexes, key)) {
                const index = d.indexes[key]
                const docs = index.getAll()
                const d1 = docs.find(function (doc) { return doc._id === doc1._id })
                const d2 = docs.find(function (doc) { return doc._id === doc2._id })

                d1.a.should.equal(4)
                d2.a.should.equal(5)
              }
            }
            done()
          })
        })
      })
    })

    it('If options.returnUpdatedDocs is true, return all matched docs', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert([{ a: 4 }, { a: 5 }, { a: 6 }], function (err, docs) {
        docs.length.should.equal(3)

        d.update({ a: 7 }, { $set: { u: 1 } }, {
          multi: true,
          returnUpdatedDocs: true
          // eslint-disable-next-line n/handle-callback-err
        }, function (err, num, updatedDocs) {
          num.should.equal(0)
          updatedDocs.length.should.equal(0)

          d.update({ a: 5 }, { $set: { u: 2 } }, {
            multi: true,
            returnUpdatedDocs: true
            // eslint-disable-next-line n/handle-callback-err
          }, function (err, num, updatedDocs) {
            num.should.equal(1)
            updatedDocs.length.should.equal(1)
            updatedDocs[0].a.should.equal(5)
            updatedDocs[0].u.should.equal(2)

            d.update({ a: { $in: [4, 6] } }, { $set: { u: 3 } }, {
              multi: true,
              returnUpdatedDocs: true
              // eslint-disable-next-line n/handle-callback-err
            }, function (err, num, updatedDocs) {
              num.should.equal(2)
              updatedDocs.length.should.equal(2)
              updatedDocs[0].u.should.equal(3)
              updatedDocs[1].u.should.equal(3)
              if (updatedDocs[0].a === 4) {
                updatedDocs[0].a.should.equal(4)
                updatedDocs[1].a.should.equal(6)
              } else {
                updatedDocs[0].a.should.equal(6)
                updatedDocs[1].a.should.equal(4)
              }

              done()
            })
          })
        })
      })
    })

    it('createdAt property is unchanged and updatedAt correct after an update, even a complete document replacement', function (done) {
      const d2 = new Datastore({ inMemoryOnly: true, timestampData: true })
      d2.insert({ a: 1 })
      // eslint-disable-next-line n/handle-callback-err
      d2.findOne({ a: 1 }, function (err, doc) {
        const createdAt = doc.createdAt.getTime()

        // Modifying update
        setTimeout(function () {
          const before = Date.now()
          d2.update({ a: 1 }, { $set: { b: 2 } }, {})
          // eslint-disable-next-line n/handle-callback-err
          d2.findOne({ a: 1 }, function (err, doc) {
            doc.createdAt.getTime().should.equal(createdAt)
            assert.isAtLeast(doc.updatedAt.getTime(), before)
            assert.isAtMost(doc.updatedAt.getTime(), Date.now())

            // Complete replacement
            setTimeout(function () {
              const before = Date.now()
              d2.update({ a: 1 }, { c: 3 }, {})
              // eslint-disable-next-line n/handle-callback-err
              d2.findOne({ c: 3 }, function (err, doc) {
                doc.createdAt.getTime().should.equal(createdAt)
                assert.isAtLeast(doc.updatedAt.getTime(), before)
                assert.isAtMost(doc.updatedAt.getTime(), Date.now())

                done()
              })
            }, 20)
          })
        }, 20)
      })
    })

    describe('Callback signature', function () {
      it('Regular update, multi false', function (done) {
        d.insert({ a: 1 })
        d.insert({ a: 2 })

        // returnUpdatedDocs set to false
        d.update({ a: 1 }, { $set: { b: 20 } }, {}, function (err, numAffected, affectedDocuments, upsert) {
          assert.isNull(err)
          numAffected.should.equal(1)
          assert.isNull(affectedDocuments)
          assert.isFalse(upsert)

          // returnUpdatedDocs set to true
          d.update({ a: 1 }, { $set: { b: 21 } }, { returnUpdatedDocs: true }, function (err, numAffected, affectedDocuments, upsert) {
            assert.isNull(err)
            numAffected.should.equal(1)
            affectedDocuments.a.should.equal(1)
            affectedDocuments.b.should.equal(21)
            assert.isFalse(upsert)

            done()
          })
        })
      })

      it('Regular update, multi true', function (done) {
        d.insert({ a: 1 })
        d.insert({ a: 2 })

        // returnUpdatedDocs set to false
        d.update({}, { $set: { b: 20 } }, { multi: true }, function (err, numAffected, affectedDocuments, upsert) {
          assert.isNull(err)
          numAffected.should.equal(2)
          assert.isNull(affectedDocuments)
          assert.isFalse(upsert)

          // returnUpdatedDocs set to true
          d.update({}, { $set: { b: 21 } }, {
            multi: true,
            returnUpdatedDocs: true
          }, function (err, numAffected, affectedDocuments, upsert) {
            assert.isNull(err)
            numAffected.should.equal(2)
            affectedDocuments.length.should.equal(2)
            assert.isFalse(upsert)

            done()
          })
        })
      })

      it('Upsert', function (done) {
        d.insert({ a: 1 })
        d.insert({ a: 2 })

        // Upsert flag not set
        d.update({ a: 3 }, { $set: { b: 20 } }, {}, function (err, numAffected, affectedDocuments, upsert) {
          assert.isNull(err)
          numAffected.should.equal(0)
          assert.isNull(affectedDocuments)
          assert.isFalse(upsert)

          // Upsert flag set
          d.update({ a: 3 }, { $set: { b: 21 } }, { upsert: true }, function (err, numAffected, affectedDocuments, upsert) {
            assert.isNull(err)
            numAffected.should.equal(1)
            affectedDocuments.a.should.equal(3)
            affectedDocuments.b.should.equal(21)
            upsert.should.equal(true)

            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.length.should.equal(3)
              done()
            })
          })
        })
      })
    }) // ==== End of 'Update - Callback signature' ==== //
  }) // ==== End of 'Update' ==== //

  describe('Remove', function () {
    it('Can remove multiple documents', function (done) {
      let id1

      // Test DB status
      function testPostUpdateState (cb) {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(1)

          Object.keys(docs[0]).length.should.equal(2)
          docs[0]._id.should.equal(id1)
          docs[0].somedata.should.equal('ok')

          return cb()
        })
      }

      // Actually launch the test
      waterfall([
        function (cb) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ somedata: 'ok' }, function (err, doc1) {
            id1 = doc1._id
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ somedata: 'again', plus: 'additional data' }, function (err, doc2) {
              d.insert({ somedata: 'again' }, function (err, doc3) {
                return cb(err)
              })
            })
          })
        },
        function (cb) { // Test with query that doesn't match anything
          d.remove({ somedata: 'again' }, { multi: true }, function (err, n) {
            assert.isNull(err)
            n.should.equal(2)
            return cb()
          })
        },
        apply(testPostUpdateState),
        function (cb) {
          d.loadDatabase(function (err) { return cb(err) })
        },
        apply(testPostUpdateState)
      ], done)
    })

    // This tests concurrency issues
    it('Remove can be called multiple times in parallel and everything that needs to be removed will be', function (done) {
      d.insert({ planet: 'Earth' }, function () {
        d.insert({ planet: 'Mars' }, function () {
          d.insert({ planet: 'Saturn' }, function () {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.length.should.equal(3)

              // Remove two docs simultaneously
              const toRemove = ['Mars', 'Saturn']
              each(toRemove, function (planet, cb) {
                d.remove({ planet }, function (err) { return cb(err) })
                // eslint-disable-next-line n/handle-callback-err
              }, function (err) {
                // eslint-disable-next-line n/handle-callback-err
                d.find({}, function (err, docs) {
                  docs.length.should.equal(1)

                  done()
                })
              })
            })
          })
        })
      })
    })

    it('Returns an error if the query is not well formed', function (done) {
      d.insert({ hello: 'world' }, function () {
        d.remove({ $or: { hello: 'world' } }, {}, function (err, nr, upsert) {
          assert.isDefined(err)
          assert.isUndefined(nr)
          assert.isUndefined(upsert)

          done()
        })
      })
    })

    it('Non-multi removes are persistent', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 1, hello: 'world' }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 2, hello: 'earth' }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 3, hello: 'moto' }, function (err, doc3) {
            d.remove({ a: 2 }, {}, function (err) {
              assert.isNull(err)

              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs.sort(function (a, b) { return a.a - b.a })
                docs.length.should.equal(2)
                assert.deepStrictEqual(docs[0], { _id: doc1._id, a: 1, hello: 'world' })
                assert.deepStrictEqual(docs[1], { _id: doc3._id, a: 3, hello: 'moto' })

                // Even after a reload the database state hasn't changed
                d.loadDatabase(function (err) {
                  assert.isNull(err)

                  // eslint-disable-next-line n/handle-callback-err
                  d.find({}, function (err, docs) {
                    docs.sort(function (a, b) { return a.a - b.a })
                    docs.length.should.equal(2)
                    assert.deepStrictEqual(docs[0], { _id: doc1._id, a: 1, hello: 'world' })
                    assert.deepStrictEqual(docs[1], { _id: doc3._id, a: 3, hello: 'moto' })

                    done()
                  })
                })
              })
            })
          })
        })
      })
    })

    it('Multi removes are persistent', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 1, hello: 'world' }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 2, hello: 'earth' }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 3, hello: 'moto' }, function (err, doc3) {
            d.remove({ a: { $in: [1, 3] } }, { multi: true }, function (err) {
              assert.isNull(err)

              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                docs.length.should.equal(1)
                assert.deepStrictEqual(docs[0], { _id: doc2._id, a: 2, hello: 'earth' })

                // Even after a reload the database state hasn't changed
                d.loadDatabase(function (err) {
                  assert.isNull(err)

                  // eslint-disable-next-line n/handle-callback-err
                  d.find({}, function (err, docs) {
                    docs.length.should.equal(1)
                    assert.deepStrictEqual(docs[0], { _id: doc2._id, a: 2, hello: 'earth' })

                    done()
                  })
                })
              })
            })
          })
        })
      })
    })

    it('Can remove without the options arg (will use defaults then)', function (done) {
      // eslint-disable-next-line n/handle-callback-err
      d.insert({ a: 1, hello: 'world' }, function (err, doc1) {
        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 2, hello: 'earth' }, function (err, doc2) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 5, hello: 'pluton' }, function (err, doc3) {
            d.remove({ a: 2 }, function (err, nr) {
              assert.isNull(err)
              nr.should.equal(1)
              // eslint-disable-next-line n/handle-callback-err
              d.find({}, function (err, docs) {
                const d1 = docs.find(function (doc) { return doc._id === doc1._id })
                const d2 = docs.find(function (doc) { return doc._id === doc2._id })
                const d3 = docs.find(function (doc) { return doc._id === doc3._id })

                d1.a.should.equal(1)
                assert.isUndefined(d2)
                d3.a.should.equal(5)

                done()
              })
            })
          })
        })
      })
    })

    it('Works with more documents than a function accepts as arguments', async function () {
      this.timeout(60000) // It computes for more than a second, and longer on a busy machine
      const db = new Datastore()
      await db.insertAsync(Array.from({ length: 200000 }, (_, n) => ({ n })))
      assert.equal(await db.removeAsync({ n: 5 }, {}), 1)
      assert.equal(await db.removeAsync({}, { multi: true }), 199999)
      assert.deepEqual(db.getAllData(), [])
    })
  }) // ==== End of 'Remove' ==== //

  describe('Using indexes', function () {
    describe('ensureIndex and index initialization in database loading', function () {
      it('ensureIndex can be called right after a loadDatabase and be initialized and filled correctly', function (done) {
        const now = new Date()
        const rawData = model.serialize({ _id: 'aaa', z: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
          model.serialize({ _id: 'bbb', z: '2', hello: 'world' }) + '\n' +
          model.serialize({ _id: 'ccc', z: '3', nested: { today: now } })

        d.getAllData().length.should.equal(0)

        fs.writeFile(testDb, rawData, 'utf8', function () {
          d.loadDatabase(function () {
            d.getAllData().length.should.equal(3)

            assert.deepStrictEqual(Object.keys(d.indexes), ['_id'])

            d.ensureIndex({ fieldName: 'z' }, function () {
              d.indexes.z.fieldName.should.equal('z')
              d.indexes.z.unique.should.equal(false)
              d.indexes.z.sparse.should.equal(false)
              d.indexes.z.tree.getNumberOfKeys().should.equal(3)
              d.indexes.z.tree.search('1')[0].should.equal(d.getAllData()[0])
              d.indexes.z.tree.search('2')[0].should.equal(d.getAllData()[1])
              d.indexes.z.tree.search('3')[0].should.equal(d.getAllData()[2])

              done()
            })
          })
        })
      })

      it('ensureIndex can be called twice on the same field, the second call will have no effect', function (done) {
        Object.keys(d.indexes).length.should.equal(1)
        Object.keys(d.indexes)[0].should.equal('_id')

        d.insert({ planet: 'Earth' }, function () {
          d.insert({ planet: 'Mars' }, function () {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.length.should.equal(2)

              d.ensureIndex({ fieldName: 'planet' }, function (err) {
                assert.isNull(err)
                Object.keys(d.indexes).length.should.equal(2)
                Object.keys(d.indexes)[0].should.equal('_id')
                Object.keys(d.indexes)[1].should.equal('planet')

                d.indexes.planet.getAll().length.should.equal(2)

                // This second call has no effect, documents don't get inserted twice in the index
                d.ensureIndex({ fieldName: 'planet' }, function (err) {
                  assert.isNull(err)
                  Object.keys(d.indexes).length.should.equal(2)
                  Object.keys(d.indexes)[0].should.equal('_id')
                  Object.keys(d.indexes)[1].should.equal('planet')

                  d.indexes.planet.getAll().length.should.equal(2)

                  done()
                })
              })
            })
          })
        })
      })

      it('ensureIndex can be called twice on the same compound fields, the second call will have no effect', function (done) {
        Object.keys(d.indexes).length.should.equal(1)
        Object.keys(d.indexes)[0].should.equal('_id')

        d.insert({ star: 'sun', planet: 'Earth' }, function () {
          d.insert({ star: 'sun', planet: 'Mars' }, function () {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.length.should.equal(2)

              d.ensureIndex({ fieldName: ['star', 'planet'] }, function (err) {
                assert.isNull(err)
                Object.keys(d.indexes).length.should.equal(2)
                Object.keys(d.indexes)[0].should.equal('_id')
                Object.keys(d.indexes)[1].should.equal('planet,star')

                d.indexes['planet,star'].getAll().length.should.equal(2)

                // This second call has no effect, documents don't get inserted twice in the index
                d.ensureIndex({ fieldName: ['star', 'planet'] }, function (err) {
                  assert.isNull(err)
                  Object.keys(d.indexes).length.should.equal(2)
                  Object.keys(d.indexes)[0].should.equal('_id')
                  Object.keys(d.indexes)[1].should.equal('planet,star')

                  d.indexes['planet,star'].getAll().length.should.equal(2)

                  done()
                })
              })
            })
          })
        })
      })

      it('ensureIndex can be called twice on the same compound fields with a different order, the second call will have no effect', function (done) {
        Object.keys(d.indexes).length.should.equal(1)
        Object.keys(d.indexes)[0].should.equal('_id')

        d.insert({ star: 'sun', planet: 'Earth' }, function () {
          d.insert({ star: 'sun', planet: 'Mars' }, function () {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.length.should.equal(2)

              d.ensureIndex({ fieldName: ['star', 'planet'] }, function (err) {
                assert.isNull(err)
                Object.keys(d.indexes).length.should.equal(2)
                Object.keys(d.indexes)[0].should.equal('_id')
                Object.keys(d.indexes)[1].should.equal('planet,star')

                d.indexes['planet,star'].getAll().length.should.equal(2)

                // This second call has no effect, documents don't get inserted twice in the index
                d.ensureIndex({ fieldName: ['planet', 'star'] }, function (err) {
                  assert.isNull(err)
                  Object.keys(d.indexes).length.should.equal(2)
                  Object.keys(d.indexes)[0].should.equal('_id')
                  Object.keys(d.indexes)[1].should.equal('planet,star')

                  d.indexes['planet,star'].getAll().length.should.equal(2)

                  done()
                })
              })
            })
          })
        })
      })

      it('ensureIndex cannot be called with an illegal field name', function (done) {
        d.ensureIndex({ fieldName: 'star,planet' }, function (err) {
          assert.isNotNull(err)
          d.ensureIndex({ fieldName: ['star,planet', 'other'] }, function (err) {
            assert.isNotNull(err)
            done()
          })
        })
      })

      it('ensureIndex can be called after the data set was modified and the index still be correct', function (done) {
        const rawData = model.serialize({ _id: 'aaa', z: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
          model.serialize({ _id: 'bbb', z: '2', hello: 'world' })

        d.getAllData().length.should.equal(0)

        fs.writeFile(testDb, rawData, 'utf8', function () {
          d.loadDatabase(function () {
            d.getAllData().length.should.equal(2)

            assert.deepStrictEqual(Object.keys(d.indexes), ['_id'])

            // eslint-disable-next-line n/handle-callback-err
            d.insert({ z: '12', yes: 'yes' }, function (err, newDoc1) {
              // eslint-disable-next-line n/handle-callback-err
              d.insert({ z: '14', nope: 'nope' }, function (err, newDoc2) {
                d.remove({ z: '2' }, {}, function () {
                  d.update({ z: '1' }, { $set: { yes: 'yep' } }, {}, function () {
                    assert.deepStrictEqual(Object.keys(d.indexes), ['_id'])

                    d.ensureIndex({ fieldName: 'z' }, function () {
                      d.indexes.z.fieldName.should.equal('z')
                      d.indexes.z.unique.should.equal(false)
                      d.indexes.z.sparse.should.equal(false)
                      d.indexes.z.tree.getNumberOfKeys().should.equal(3)

                      // The pointers in the _id and z indexes are the same
                      d.indexes.z.tree.search('1')[0].should.equal(d.indexes._id.getMatching('aaa')[0])
                      d.indexes.z.tree.search('12')[0].should.equal(d.indexes._id.getMatching(newDoc1._id)[0])
                      d.indexes.z.tree.search('14')[0].should.equal(d.indexes._id.getMatching(newDoc2._id)[0])

                      // The data in the z index is correct
                      // eslint-disable-next-line n/handle-callback-err
                      d.find({}, function (err, docs) {
                        const doc0 = docs.find(function (doc) { return doc._id === 'aaa' })
                        const doc1 = docs.find(function (doc) { return doc._id === newDoc1._id })
                        const doc2 = docs.find(function (doc) { return doc._id === newDoc2._id })

                        docs.length.should.equal(3)

                        assert.deepStrictEqual(doc0, { _id: 'aaa', z: '1', a: 2, ages: [1, 5, 12], yes: 'yep' })
                        assert.deepStrictEqual(doc1, { _id: newDoc1._id, z: '12', yes: 'yes' })
                        assert.deepStrictEqual(doc2, { _id: newDoc2._id, z: '14', nope: 'nope' })

                        done()
                      })
                    })
                  })
                })
              })
            })
          })
        })
      })

      it('ensureIndex can be called before a loadDatabase and still be initialized and filled correctly', function (done) {
        const now = new Date()
        const rawData = model.serialize({ _id: 'aaa', z: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
          model.serialize({ _id: 'bbb', z: '2', hello: 'world' }) + '\n' +
          model.serialize({ _id: 'ccc', z: '3', nested: { today: now } })

        d.getAllData().length.should.equal(0)

        d.ensureIndex({ fieldName: 'z' }, function () {
          d.indexes.z.fieldName.should.equal('z')
          d.indexes.z.unique.should.equal(false)
          d.indexes.z.sparse.should.equal(false)
          d.indexes.z.tree.getNumberOfKeys().should.equal(0)

          fs.writeFile(testDb, rawData, 'utf8', function () {
            d.loadDatabase(function () {
              const doc1 = d.getAllData().find(function (doc) { return doc.z === '1' })
              const doc2 = d.getAllData().find(function (doc) { return doc.z === '2' })
              const doc3 = d.getAllData().find(function (doc) { return doc.z === '3' })

              d.getAllData().length.should.equal(3)

              d.indexes.z.tree.getNumberOfKeys().should.equal(3)
              d.indexes.z.tree.search('1')[0].should.equal(doc1)
              d.indexes.z.tree.search('2')[0].should.equal(doc2)
              d.indexes.z.tree.search('3')[0].should.equal(doc3)

              done()
            })
          })
        })
      })

      it('Can initialize multiple indexes on a database load', function (done) {
        const now = new Date()
        const rawData = model.serialize({ _id: 'aaa', z: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
          model.serialize({ _id: 'bbb', z: '2', a: 'world' }) + '\n' +
          model.serialize({ _id: 'ccc', z: '3', a: { today: now } })

        d.getAllData().length.should.equal(0)
        d.ensureIndex({ fieldName: 'z' }, function () {
          d.ensureIndex({ fieldName: 'a' }, function () {
            d.indexes.a.tree.getNumberOfKeys().should.equal(0)
            d.indexes.z.tree.getNumberOfKeys().should.equal(0)

            fs.writeFile(testDb, rawData, 'utf8', function () {
              d.loadDatabase(function (err) {
                const doc1 = d.getAllData().find(function (doc) { return doc.z === '1' })
                const doc2 = d.getAllData().find(function (doc) { return doc.z === '2' })
                const doc3 = d.getAllData().find(function (doc) { return doc.z === '3' })

                assert.isNull(err)
                d.getAllData().length.should.equal(3)

                d.indexes.z.tree.getNumberOfKeys().should.equal(3)
                d.indexes.z.tree.search('1')[0].should.equal(doc1)
                d.indexes.z.tree.search('2')[0].should.equal(doc2)
                d.indexes.z.tree.search('3')[0].should.equal(doc3)

                d.indexes.a.tree.getNumberOfKeys().should.equal(3)
                d.indexes.a.tree.search(2)[0].should.equal(doc1)
                d.indexes.a.tree.search('world')[0].should.equal(doc2)
                d.indexes.a.tree.search({ today: now })[0].should.equal(doc3)

                done()
              })
            })
          })
        })
      })

      it('If a unique constraint is not respected, database loading will not work and no data will be inserted', function (done) {
        const now = new Date()
        const rawData = model.serialize({ _id: 'aaa', z: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
          model.serialize({ _id: 'bbb', z: '2', a: 'world' }) + '\n' +
          model.serialize({ _id: 'ccc', z: '1', a: { today: now } })

        d.getAllData().length.should.equal(0)

        d.ensureIndex({ fieldName: 'z', unique: true }, function () {
          d.indexes.z.tree.getNumberOfKeys().should.equal(0)

          fs.writeFile(testDb, rawData, 'utf8', function () {
            d.loadDatabase(function (err) {
              assert.isNotNull(err)
              err.errorType.should.equal('uniqueViolated')
              err.key.should.equal('1')
              d.getAllData().length.should.equal(0)
              d.indexes.z.tree.getNumberOfKeys().should.equal(0)

              done()
            })
          })
        })
      })

      it('If a unique constraint is not respected, ensureIndex will return an error and not create an index', function (done) {
        d.insert({ a: 1, b: 4 }, function () {
          d.insert({ a: 2, b: 45 }, function () {
            d.insert({ a: 1, b: 3 }, function () {
              d.ensureIndex({ fieldName: 'b' }, function (err) {
                assert.isNull(err)

                d.ensureIndex({ fieldName: 'a', unique: true }, function (err) {
                  err.errorType.should.equal('uniqueViolated')
                  assert.deepStrictEqual(Object.keys(d.indexes), ['_id', 'b'])

                  done()
                })
              })
            })
          })
        })
      })

      it('Can remove an index', function (done) {
        d.ensureIndex({ fieldName: 'e' }, function (err) {
          assert.isNull(err)

          Object.keys(d.indexes).length.should.equal(2)
          assert.isNotNull(d.indexes.e)

          d.removeIndex('e', function (err) {
            assert.isNull(err)
            Object.keys(d.indexes).length.should.equal(1)
            assert.isUndefined(d.indexes.e)

            done()
          })
        })
      })

      it('removeIndex accepts a list of fields in any order, and the index does not come back', async () => {
        await d.ensureIndexAsync({ fieldName: ['a', 'b'], unique: true })
        await d.removeIndexAsync(['b', 'a'])
        assert.deepEqual(Object.keys(d.indexes), ['_id'])
        assert.include(fs.readFileSync(testDb, 'utf8'), '{"$$indexRemoved":"a,b"}\n')
        const reloaded = new Datastore({ filename: testDb })
        await reloaded.loadDatabaseAsync()
        assert.deepEqual(Object.keys(reloaded.indexes), ['_id'])
      })

      it('removeIndex refuses the index of _id, before and after loading, and changes nothing', async () => {
        const message = 'The index of _id cannot be removed'
        await d.insertAsync({ _id: '1' })
        const contents = withoutCheckLines(fs.readFileSync(testDb, 'utf8'))
        const db = new Datastore({ filename: testDb })
        for (const isLoaded of [false, true]) {
          if (isLoaded) await db.loadDatabaseAsync()
          for (const fieldName of ['_id', ['_id']]) {
            await assertRejects(db.removeIndexAsync(fieldName), message)
            const err = await new Promise(resolve => { db.removeIndex(fieldName, resolve) })
            assert.equal(err.message, message)
          }
          assert.deepEqual(Object.keys(db.indexes), ['_id'])
          assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), contents)
        }
        await assertRejects(db.insertAsync({ _id: '1' }), /unique/)
        await db.insertAsync({ _id: '2' })

        // Other indexes can include it
        await db.ensureIndexAsync({ fieldName: ['_id', 'a'] })
        await db.removeIndexAsync(['_id', 'a'])
        assert.deepEqual(Object.keys(db.indexes), ['_id'])
      })

      it('expireAfterSeconds is refused on an index over several fields', async () => {
        await assertRejects(d.ensureIndexAsync({ fieldName: ['a', 'b'], expireAfterSeconds: 1 }),
          'expireAfterSeconds can only be used on an index over a single field')
        assert.deepEqual(Object.keys(d.indexes), ['_id'])
        await d.ensureIndexAsync({ fieldName: ['a'], expireAfterSeconds: 1 })
        await d.ensureIndexAsync({ fieldName: ['a', 'b'], expireAfterSeconds: null })
        assert.deepEqual(d.ttlIndexes, { a: 1 })
      })

      it('ensureIndex and removeIndex do not change the list or the options they are given', async () => {
        const fieldName = ['b', 'a']
        const options = { fieldName, unique: true }
        await d.ensureIndexAsync(options)
        await d.removeIndexAsync(fieldName)
        assert.deepEqual(options, { fieldName: ['b', 'a'], unique: true })
        assert.strictEqual(options.fieldName, fieldName)
      })
    }) // ==== End of 'ensureIndex and index initialization in database loading' ==== //

    describe('Indexing newly inserted documents', function () {
      it('Newly inserted documents are indexed', function (done) {
        d.ensureIndex({ fieldName: 'z' }, function () {
          d.indexes.z.tree.getNumberOfKeys().should.equal(0)

          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, z: 'yes' }, function (err, newDoc) {
            d.indexes.z.tree.getNumberOfKeys().should.equal(1)
            assert.deepStrictEqual(d.indexes.z.getMatching('yes'), [newDoc])

            // eslint-disable-next-line n/handle-callback-err
            d.insert({ a: 5, z: 'nope' }, function (err, newDoc) {
              d.indexes.z.tree.getNumberOfKeys().should.equal(2)
              assert.deepStrictEqual(d.indexes.z.getMatching('nope'), [newDoc])

              done()
            })
          })
        })
      })

      it('If multiple indexes are defined, the document is inserted in all of them', function (done) {
        d.ensureIndex({ fieldName: 'z' })
        d.ensureIndex({ fieldName: 'ya' }, function () {
          d.indexes.z.tree.getNumberOfKeys().should.equal(0)

          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, z: 'yes', ya: 'indeed' }, function (err, newDoc) {
            d.indexes.z.tree.getNumberOfKeys().should.equal(1)
            d.indexes.ya.tree.getNumberOfKeys().should.equal(1)
            assert.deepStrictEqual(d.indexes.z.getMatching('yes'), [newDoc])
            assert.deepStrictEqual(d.indexes.ya.getMatching('indeed'), [newDoc])

            // eslint-disable-next-line n/handle-callback-err
            d.insert({ a: 5, z: 'nope', ya: 'sure' }, function (err, newDoc2) {
              d.indexes.z.tree.getNumberOfKeys().should.equal(2)
              d.indexes.ya.tree.getNumberOfKeys().should.equal(2)
              assert.deepStrictEqual(d.indexes.z.getMatching('nope'), [newDoc2])
              assert.deepStrictEqual(d.indexes.ya.getMatching('sure'), [newDoc2])

              done()
            })
          })
        })
      })

      it('Can insert two docs at the same key for a non unique index', function (done) {
        d.ensureIndex({ fieldName: 'z' }, function () {
          d.indexes.z.tree.getNumberOfKeys().should.equal(0)

          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, z: 'yes' }, function (err, newDoc) {
            d.indexes.z.tree.getNumberOfKeys().should.equal(1)
            assert.deepStrictEqual(d.indexes.z.getMatching('yes'), [newDoc])

            // eslint-disable-next-line n/handle-callback-err
            d.insert({ a: 5, z: 'yes' }, function (err, newDoc2) {
              d.indexes.z.tree.getNumberOfKeys().should.equal(1)
              assert.deepStrictEqual(d.indexes.z.getMatching('yes'), [newDoc, newDoc2])

              done()
            })
          })
        })
      })

      it('If the index has a unique constraint, an error is thrown if it is violated and the data is not modified', function (done) {
        d.ensureIndex({ fieldName: 'z', unique: true }, function () {
          d.indexes.z.tree.getNumberOfKeys().should.equal(0)

          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, z: 'yes' }, function (err, newDoc) {
            d.indexes.z.tree.getNumberOfKeys().should.equal(1)
            assert.deepStrictEqual(d.indexes.z.getMatching('yes'), [newDoc])

            d.insert({ a: 5, z: 'yes' }, function (err) {
              err.errorType.should.equal('uniqueViolated')
              err.key.should.equal('yes')

              // Index didn't change
              d.indexes.z.tree.getNumberOfKeys().should.equal(1)
              assert.deepStrictEqual(d.indexes.z.getMatching('yes'), [newDoc])

              // Data didn't change
              assert.deepStrictEqual(d.getAllData(), [newDoc])
              d.loadDatabase(function () {
                d.getAllData().length.should.equal(1)
                assert.deepStrictEqual(d.getAllData()[0], newDoc)

                done()
              })
            })
          })
        })
      })

      it('If an index has a unique constraint, other indexes cannot be modified when it raises an error', function (done) {
        d.ensureIndex({ fieldName: 'nonu1' })
        d.ensureIndex({ fieldName: 'uni', unique: true })
        d.ensureIndex({ fieldName: 'nonu2' })

        d.insert({ nonu1: 'yes', nonu2: 'yes2', uni: 'willfail' }, function (err, newDoc) {
          assert.isNull(err)
          d.indexes.nonu1.tree.getNumberOfKeys().should.equal(1)
          d.indexes.uni.tree.getNumberOfKeys().should.equal(1)
          d.indexes.nonu2.tree.getNumberOfKeys().should.equal(1)

          d.insert({ nonu1: 'no', nonu2: 'no2', uni: 'willfail' }, function (err) {
            err.errorType.should.equal('uniqueViolated')

            // No index was modified
            d.indexes.nonu1.tree.getNumberOfKeys().should.equal(1)
            d.indexes.uni.tree.getNumberOfKeys().should.equal(1)
            d.indexes.nonu2.tree.getNumberOfKeys().should.equal(1)

            assert.deepStrictEqual(d.indexes.nonu1.getMatching('yes'), [newDoc])
            assert.deepStrictEqual(d.indexes.uni.getMatching('willfail'), [newDoc])
            assert.deepStrictEqual(d.indexes.nonu2.getMatching('yes2'), [newDoc])

            done()
          })
        })
      })

      it('Unique indexes prevent you from inserting two docs where the field is undefined except if theyre sparse', function (done) {
        d.ensureIndex({ fieldName: 'zzz', unique: true }, function () {
          d.indexes.zzz.tree.getNumberOfKeys().should.equal(0)

          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, z: 'yes' }, function (err, newDoc) {
            d.indexes.zzz.tree.getNumberOfKeys().should.equal(1)
            assert.deepStrictEqual(d.indexes.zzz.getMatching(undefined), [newDoc])

            d.insert({ a: 5, z: 'other' }, function (err) {
              err.errorType.should.equal('uniqueViolated')
              assert.isUndefined(err.key)

              d.ensureIndex({ fieldName: 'yyy', unique: true, sparse: true })

              d.insert({ a: 5, z: 'other', zzz: 'set' }, function (err) {
                assert.isNull(err)
                d.indexes.yyy.getAll().length.should.equal(0) // Nothing indexed
                d.indexes.zzz.getAll().length.should.equal(2)

                done()
              })
            })
          })
        })
      })

      it('Insertion still works as before with indexing', function (done) {
        d.ensureIndex({ fieldName: 'a' })
        d.ensureIndex({ fieldName: 'b' })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 'hello' }, function (err, doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 'si' }, function (err, doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              assert.deepStrictEqual(doc1, docs.find(function (d) { return d._id === doc1._id }))
              assert.deepStrictEqual(doc2, docs.find(function (d) { return d._id === doc2._id }))

              done()
            })
          })
        })
      })

      it('All indexes point to the same data as the main index on _id', function (done) {
        d.ensureIndex({ fieldName: 'a' })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 'hello' }, function (err, doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 'si' }, function (err, doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.length.should.equal(2)
              d.getAllData().length.should.equal(2)

              d.indexes._id.getMatching(doc1._id).length.should.equal(1)
              d.indexes.a.getMatching(1).length.should.equal(1)
              d.indexes._id.getMatching(doc1._id)[0].should.equal(d.indexes.a.getMatching(1)[0])

              d.indexes._id.getMatching(doc2._id).length.should.equal(1)
              d.indexes.a.getMatching(2).length.should.equal(1)
              d.indexes._id.getMatching(doc2._id)[0].should.equal(d.indexes.a.getMatching(2)[0])

              done()
            })
          })
        })
      })

      it('If a unique constraint is violated, no index is changed, including the main one', function (done) {
        d.ensureIndex({ fieldName: 'a', unique: true })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 'hello' }, function (err, doc1) {
          d.insert({ a: 1, b: 'si' }, function (err) {
            assert.isDefined(err)

            // eslint-disable-next-line n/handle-callback-err
            d.find({}, function (err, docs) {
              docs.length.should.equal(1)
              d.getAllData().length.should.equal(1)

              d.indexes._id.getMatching(doc1._id).length.should.equal(1)
              d.indexes.a.getMatching(1).length.should.equal(1)
              d.indexes._id.getMatching(doc1._id)[0].should.equal(d.indexes.a.getMatching(1)[0])

              d.indexes.a.getMatching(2).length.should.equal(0)

              done()
            })
          })
        })
      })
    }) // ==== End of 'Indexing newly inserted documents' ==== //

    describe('Updating indexes upon document update', function () {
      it('Updating docs still works as before with indexing', function (done) {
        d.ensureIndex({ fieldName: 'a' })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 'hello' }, function (err, _doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 'si' }, function (err, _doc2) {
            d.update({ a: 1 }, { $set: { a: 456, b: 'no' } }, {}, function (err, nr) {
              const data = d.getAllData()
              const doc1 = data.find(function (doc) { return doc._id === _doc1._id })
              const doc2 = data.find(function (doc) { return doc._id === _doc2._id })

              assert.isNull(err)
              nr.should.equal(1)

              data.length.should.equal(2)
              assert.deepStrictEqual(doc1, { a: 456, b: 'no', _id: _doc1._id })
              assert.deepStrictEqual(doc2, { a: 2, b: 'si', _id: _doc2._id })

              d.update({}, { $inc: { a: 10 }, $set: { b: 'same' } }, { multi: true }, function (err, nr) {
                const data = d.getAllData()
                const doc1 = data.find(function (doc) { return doc._id === _doc1._id })
                const doc2 = data.find(function (doc) { return doc._id === _doc2._id })

                assert.isNull(err)
                nr.should.equal(2)

                data.length.should.equal(2)
                assert.deepStrictEqual(doc1, { a: 466, b: 'same', _id: _doc1._id })
                assert.deepStrictEqual(doc2, { a: 12, b: 'same', _id: _doc2._id })

                done()
              })
            })
          })
        })
      })

      it('Indexes get updated when a document (or multiple documents) is updated', function (done) {
        d.ensureIndex({ fieldName: 'a' })
        d.ensureIndex({ fieldName: 'b' })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 'hello' }, function (err, doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 'si' }, function (err, doc2) {
            // Simple update
            d.update({ a: 1 }, { $set: { a: 456, b: 'no' } }, {}, function (err, nr) {
              assert.isNull(err)
              nr.should.equal(1)

              d.indexes.a.tree.getNumberOfKeys().should.equal(2)
              d.indexes.a.getMatching(456)[0]._id.should.equal(doc1._id)
              d.indexes.a.getMatching(2)[0]._id.should.equal(doc2._id)

              d.indexes.b.tree.getNumberOfKeys().should.equal(2)
              d.indexes.b.getMatching('no')[0]._id.should.equal(doc1._id)
              d.indexes.b.getMatching('si')[0]._id.should.equal(doc2._id)

              // The same pointers are shared between all indexes
              d.indexes.a.tree.getNumberOfKeys().should.equal(2)
              d.indexes.b.tree.getNumberOfKeys().should.equal(2)
              d.indexes._id.tree.getNumberOfKeys().should.equal(2)
              d.indexes.a.getMatching(456)[0].should.equal(d.indexes._id.getMatching(doc1._id)[0])
              d.indexes.b.getMatching('no')[0].should.equal(d.indexes._id.getMatching(doc1._id)[0])
              d.indexes.a.getMatching(2)[0].should.equal(d.indexes._id.getMatching(doc2._id)[0])
              d.indexes.b.getMatching('si')[0].should.equal(d.indexes._id.getMatching(doc2._id)[0])

              // Multi update
              d.update({}, { $inc: { a: 10 }, $set: { b: 'same' } }, { multi: true }, function (err, nr) {
                assert.isNull(err)
                nr.should.equal(2)

                d.indexes.a.tree.getNumberOfKeys().should.equal(2)
                d.indexes.a.getMatching(466)[0]._id.should.equal(doc1._id)
                d.indexes.a.getMatching(12)[0]._id.should.equal(doc2._id)

                d.indexes.b.tree.getNumberOfKeys().should.equal(1)
                d.indexes.b.getMatching('same').length.should.equal(2)
                d.indexes.b.getMatching('same').map(x => x._id).should.contain(doc1._id)
                d.indexes.b.getMatching('same').map(x => x._id).should.contain(doc2._id)

                // The same pointers are shared between all indexes
                d.indexes.a.tree.getNumberOfKeys().should.equal(2)
                d.indexes.b.tree.getNumberOfKeys().should.equal(1)
                d.indexes.b.getAll().length.should.equal(2)
                d.indexes._id.tree.getNumberOfKeys().should.equal(2)
                d.indexes.a.getMatching(466)[0].should.equal(d.indexes._id.getMatching(doc1._id)[0])
                d.indexes.a.getMatching(12)[0].should.equal(d.indexes._id.getMatching(doc2._id)[0])
                // Can't test the pointers in b as their order is randomized, but it is the same as with a

                done()
              })
            })
          })
        })
      })

      it('If a simple update violates a contraint, all changes are rolled back and an error is thrown', function (done) {
        d.ensureIndex({ fieldName: 'a', unique: true })
        d.ensureIndex({ fieldName: 'b', unique: true })
        d.ensureIndex({ fieldName: 'c', unique: true })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 10, c: 100 }, function (err, _doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 20, c: 200 }, function (err, _doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ a: 3, b: 30, c: 300 }, function (err, _doc3) {
              // Will conflict with doc3
              d.update({ a: 2 }, { $inc: { a: 10, c: 1000 }, $set: { b: 30 } }, {}, function (err) {
                const data = d.getAllData()
                const doc1 = data.find(function (doc) { return doc._id === _doc1._id })
                const doc2 = data.find(function (doc) { return doc._id === _doc2._id })
                const doc3 = data.find(function (doc) { return doc._id === _doc3._id })

                err.errorType.should.equal('uniqueViolated')

                // Data left unchanged
                data.length.should.equal(3)
                assert.deepStrictEqual(doc1, { a: 1, b: 10, c: 100, _id: _doc1._id })
                assert.deepStrictEqual(doc2, { a: 2, b: 20, c: 200, _id: _doc2._id })
                assert.deepStrictEqual(doc3, { a: 3, b: 30, c: 300, _id: _doc3._id })

                // All indexes left unchanged and pointing to the same docs
                d.indexes.a.tree.getNumberOfKeys().should.equal(3)
                d.indexes.a.getMatching(1)[0].should.equal(doc1)
                d.indexes.a.getMatching(2)[0].should.equal(doc2)
                d.indexes.a.getMatching(3)[0].should.equal(doc3)

                d.indexes.b.tree.getNumberOfKeys().should.equal(3)
                d.indexes.b.getMatching(10)[0].should.equal(doc1)
                d.indexes.b.getMatching(20)[0].should.equal(doc2)
                d.indexes.b.getMatching(30)[0].should.equal(doc3)

                d.indexes.c.tree.getNumberOfKeys().should.equal(3)
                d.indexes.c.getMatching(100)[0].should.equal(doc1)
                d.indexes.c.getMatching(200)[0].should.equal(doc2)
                d.indexes.c.getMatching(300)[0].should.equal(doc3)

                done()
              })
            })
          })
        })
      })

      it('If a multi update violates a contraint, all changes are rolled back and an error is thrown', function (done) {
        d.ensureIndex({ fieldName: 'a', unique: true })
        d.ensureIndex({ fieldName: 'b', unique: true })
        d.ensureIndex({ fieldName: 'c', unique: true })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 10, c: 100 }, function (err, _doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 20, c: 200 }, function (err, _doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ a: 3, b: 30, c: 300 }, function (err, _doc3) {
              // Will conflict with doc3
              d.update({ a: { $in: [1, 2] } }, {
                $inc: { a: 10, c: 1000 },
                $set: { b: 30 }
              }, { multi: true }, function (err) {
                const data = d.getAllData()
                const doc1 = data.find(function (doc) { return doc._id === _doc1._id })
                const doc2 = data.find(function (doc) { return doc._id === _doc2._id })
                const doc3 = data.find(function (doc) { return doc._id === _doc3._id })

                err.errorType.should.equal('uniqueViolated')

                // Data left unchanged
                data.length.should.equal(3)
                assert.deepStrictEqual(doc1, { a: 1, b: 10, c: 100, _id: _doc1._id })
                assert.deepStrictEqual(doc2, { a: 2, b: 20, c: 200, _id: _doc2._id })
                assert.deepStrictEqual(doc3, { a: 3, b: 30, c: 300, _id: _doc3._id })

                // All indexes left unchanged and pointing to the same docs
                d.indexes.a.tree.getNumberOfKeys().should.equal(3)
                d.indexes.a.getMatching(1)[0].should.equal(doc1)
                d.indexes.a.getMatching(2)[0].should.equal(doc2)
                d.indexes.a.getMatching(3)[0].should.equal(doc3)

                d.indexes.b.tree.getNumberOfKeys().should.equal(3)
                d.indexes.b.getMatching(10)[0].should.equal(doc1)
                d.indexes.b.getMatching(20)[0].should.equal(doc2)
                d.indexes.b.getMatching(30)[0].should.equal(doc3)

                d.indexes.c.tree.getNumberOfKeys().should.equal(3)
                d.indexes.c.getMatching(100)[0].should.equal(doc1)
                d.indexes.c.getMatching(200)[0].should.equal(doc2)
                d.indexes.c.getMatching(300)[0].should.equal(doc3)

                done()
              })
            })
          })
        })
      })
    }) // ==== End of 'Updating indexes upon document update' ==== //

    describe('Updating indexes upon document remove', function () {
      it('Removing docs still works as before with indexing', function (done) {
        d.ensureIndex({ fieldName: 'a' })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 'hello' }, function (err, _doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 'si' }, function (err, _doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ a: 3, b: 'coin' }, function (err, _doc3) {
              d.remove({ a: 1 }, {}, function (err, nr) {
                const data = d.getAllData()
                const doc2 = data.find(function (doc) { return doc._id === _doc2._id })
                const doc3 = data.find(function (doc) { return doc._id === _doc3._id })

                assert.isNull(err)
                nr.should.equal(1)

                data.length.should.equal(2)
                assert.deepStrictEqual(doc2, { a: 2, b: 'si', _id: _doc2._id })
                assert.deepStrictEqual(doc3, { a: 3, b: 'coin', _id: _doc3._id })

                d.remove({ a: { $in: [2, 3] } }, { multi: true }, function (err, nr) {
                  const data = d.getAllData()

                  assert.isNull(err)
                  nr.should.equal(2)
                  data.length.should.equal(0)

                  done()
                })
              })
            })
          })
        })
      })

      it('Indexes get updated when a document (or multiple documents) is removed', function (done) {
        d.ensureIndex({ fieldName: 'a' })
        d.ensureIndex({ fieldName: 'b' })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ a: 1, b: 'hello' }, function (err, doc1) {
          // eslint-disable-next-line n/handle-callback-err
          d.insert({ a: 2, b: 'si' }, function (err, doc2) {
            // eslint-disable-next-line n/handle-callback-err
            d.insert({ a: 3, b: 'coin' }, function (err, doc3) {
              // Simple remove
              d.remove({ a: 1 }, {}, function (err, nr) {
                assert.isNull(err)
                nr.should.equal(1)

                d.indexes.a.tree.getNumberOfKeys().should.equal(2)
                d.indexes.a.getMatching(2)[0]._id.should.equal(doc2._id)
                d.indexes.a.getMatching(3)[0]._id.should.equal(doc3._id)

                d.indexes.b.tree.getNumberOfKeys().should.equal(2)
                d.indexes.b.getMatching('si')[0]._id.should.equal(doc2._id)
                d.indexes.b.getMatching('coin')[0]._id.should.equal(doc3._id)

                // The same pointers are shared between all indexes
                d.indexes.a.tree.getNumberOfKeys().should.equal(2)
                d.indexes.b.tree.getNumberOfKeys().should.equal(2)
                d.indexes._id.tree.getNumberOfKeys().should.equal(2)
                d.indexes.a.getMatching(2)[0].should.equal(d.indexes._id.getMatching(doc2._id)[0])
                d.indexes.b.getMatching('si')[0].should.equal(d.indexes._id.getMatching(doc2._id)[0])
                d.indexes.a.getMatching(3)[0].should.equal(d.indexes._id.getMatching(doc3._id)[0])
                d.indexes.b.getMatching('coin')[0].should.equal(d.indexes._id.getMatching(doc3._id)[0])

                // Multi remove
                d.remove({}, { multi: true }, function (err, nr) {
                  assert.isNull(err)
                  nr.should.equal(2)

                  d.indexes.a.tree.getNumberOfKeys().should.equal(0)
                  d.indexes.b.tree.getNumberOfKeys().should.equal(0)
                  d.indexes._id.tree.getNumberOfKeys().should.equal(0)

                  done()
                })
              })
            })
          })
        })
      })
    }) // ==== End of 'Updating indexes upon document remove' ==== //

    describe('Sparse indexes on dates', function () {
      const ids = docs => docs.map(doc => doc._id).sort()

      it('Finds documents by exact date, by date range and with an empty query', async function () {
        await d.ensureIndexAsync({ fieldName: 'at', sparse: true })
        await d.insertAsync([{ _id: 'x', at: new Date(0) }, { _id: 'y', at: {} }, { _id: 'z' }])

        ids(await d.findAsync({ at: new Date(0) })).should.deep.equal(['x'])
        ids(await d.findAsync({ at: { $lte: new Date(1) } })).should.deep.equal(['x'])
        ids(await d.findAsync({ at: {} })).should.deep.equal(['y'])
        ids(await d.findAsync({})).should.deep.equal(['x', 'y', 'z'])
        ids(d.indexes.at.getAll()).should.deep.equal(['x', 'y'])
      })

      it('A unique one refuses a second document with the same date, also after reloading', async function () {
        await d.ensureIndexAsync({ fieldName: 'at', unique: true, sparse: true })
        await d.insertAsync([{ _id: 'x', at: new Date(0) }, { _id: 'y' }, { _id: 'z' }])

        await rejects(d.insertAsync({ at: new Date(0) }), { errorType: 'uniqueViolated' })
        await d.loadDatabaseAsync()
        await rejects(d.insertAsync({ at: new Date(0) }), { errorType: 'uniqueViolated' })
      })

      it('No longer finds a document under its old date once updated or removed', async function () {
        await d.ensureIndexAsync({ fieldName: 'at', sparse: true })
        await d.insertAsync([{ _id: 'x', at: new Date(0) }, { _id: 'y', at: new Date(0) }])

        await d.updateAsync({ _id: 'x' }, { $set: { at: new Date(5) } })
        ids(await d.findAsync({ at: new Date(0) })).should.deep.equal(['y'])
        ids(await d.findAsync({ at: new Date(5) })).should.deep.equal(['x'])

        await d.updateAsync({ _id: 'x' }, { $unset: { at: true } })
        ids(await d.findAsync({ at: new Date(5) })).should.deep.equal([])

        await d.removeAsync({ _id: 'y' })
        ids(await d.findAsync({ at: new Date(0) })).should.deep.equal([])
        d.indexes.at.getAll().should.deep.equal([])
      })
    })

    describe('When index changes take effect', function () {
      const { appendFileAsync, crashSafeWriteFileLinesAsync } = storage
      const diskFull = new Error('ENOSPC')

      afterEach(function () { Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync }) })

      const load = async () => {
        const db = new Datastore({ filename: testDb })
        await db.loadDatabaseAsync()
        return db
      }

      it('An index change only takes effect in its own turn', async function () {
        const insertion = d.insertAsync([{ _id: 1, a: 1 }, { _id: 2, a: 1 }])
        const creation = d.ensureIndexAsync({ fieldName: 'a', unique: true })
        const [inserted, created] = await Promise.allSettled([insertion, creation])
        assert.equal(inserted.status, 'fulfilled')
        assert.equal(created.reason?.errorType, 'uniqueViolated')
        assert.isUndefined(d.indexes.a)
        assert.notInclude(fs.readFileSync(testDb, 'utf8'), '$$indexCreated')
      })

      it('If an index change can not be saved, the previous index is back', async function () {
        await d.insertAsync([{ _id: 1, a: 1 }, { _id: 2, a: 2 }])
        const createIndex = () => d.ensureIndexAsync({ fieldName: 'a', unique: true })
        const addExpiry = () => d.ensureIndexAsync({ fieldName: 'a', expireAfterSeconds: 3600 })
        const removeIndex = () => d.removeIndexAsync('a')

        // Each one works after it has failed, and the next one starts from there
        for (const change of [createIndex, addExpiry, removeIndex]) {
          const before = { index: d.indexes.a, expiry: d.ttlIndexes.a, contents: fs.readFileSync(testDb, 'utf8') }
          storage.appendFileAsync = async () => { throw diskFull }
          assert.strictEqual(await change().catch(e => e), diskFull)
          assert.strictEqual(d.indexes.a, before.index)
          assert.strictEqual(d.ttlIndexes.a, before.expiry)
          assert.deepEqual(Object.keys(d.ttlIndexes), before.expiry === undefined ? [] : ['a'])
          assert.equal(fs.readFileSync(testDb, 'utf8'), before.contents)
          storage.appendFileAsync = appendFileAsync
          await change()
        }
        assert.deepEqual(Object.keys(d.indexes), ['_id'])
      })

      it('An index created while a load rewrites the datafile is saved after it', async function () {
        for (const db of [d, new Datastore({ filename: testDb })]) { // Loading again, and for the first time
          fs.writeFileSync(testDb, '{"_id":1,"a":1}\n')
          let creation
          storage.crashSafeWriteFileLinesAsync = async (...args) => {
            creation = db.ensureIndexAsync({ fieldName: 'a' })
            await wait(5)
            assert.isUndefined(db.indexes.a)
            return crashSafeWriteFileLinesAsync(...args)
          }
          await db.loadDatabaseAsync()
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          await creation
          for (const loaded of [db, await load()]) assert.equal(loaded.indexes.a.getAll().length, 1)
        }
      })
    }) // ==== End of 'When index changes take effect' ==== //

    describe('Persisting indexes', function () {
      it('Indexes are persisted to a separate file and recreated upon reload', function (done) {
        const persDb = 'workspace/persistIndexes.db'
        let db

        if (fs.existsSync(persDb)) { fs.writeFileSync(persDb, '', 'utf8') }
        db = new Datastore({ filename: persDb, autoload: true })

        Object.keys(db.indexes).length.should.equal(1)
        Object.keys(db.indexes)[0].should.equal('_id')

        db.insert({ planet: 'Earth' }, function (err) {
          assert.isNull(err)
          db.insert({ planet: 'Mars' }, function (err) {
            assert.isNull(err)

            // eslint-disable-next-line n/handle-callback-err
            db.ensureIndex({ fieldName: 'planet' }, function (err) {
              Object.keys(db.indexes).length.should.equal(2)
              Object.keys(db.indexes)[0].should.equal('_id')
              Object.keys(db.indexes)[1].should.equal('planet')
              db.indexes._id.getAll().length.should.equal(2)
              db.indexes.planet.getAll().length.should.equal(2)
              db.indexes.planet.fieldName.should.equal('planet')

              // After a reload the indexes are recreated
              db = new Datastore({ filename: persDb })
              db.loadDatabase(function (err) {
                assert.isNull(err)
                Object.keys(db.indexes).length.should.equal(2)
                Object.keys(db.indexes)[0].should.equal('_id')
                Object.keys(db.indexes)[1].should.equal('planet')
                db.indexes._id.getAll().length.should.equal(2)
                db.indexes.planet.getAll().length.should.equal(2)
                db.indexes.planet.fieldName.should.equal('planet')

                // After another reload the indexes are still there (i.e. they are preserved during autocompaction)
                db = new Datastore({ filename: persDb })
                db.loadDatabase(function (err) {
                  assert.isNull(err)
                  Object.keys(db.indexes).length.should.equal(2)
                  Object.keys(db.indexes)[0].should.equal('_id')
                  Object.keys(db.indexes)[1].should.equal('planet')
                  db.indexes._id.getAll().length.should.equal(2)
                  db.indexes.planet.getAll().length.should.equal(2)
                  db.indexes.planet.fieldName.should.equal('planet')

                  done()
                })
              })
            })
          })
        })
      })

      it('Indexes are persisted with their options and recreated even if some db operation happen between loads', function (done) {
        const persDb = 'workspace/persistIndexes.db'
        let db

        if (fs.existsSync(persDb)) { fs.writeFileSync(persDb, '', 'utf8') }
        db = new Datastore({ filename: persDb, autoload: true })

        Object.keys(db.indexes).length.should.equal(1)
        Object.keys(db.indexes)[0].should.equal('_id')

        db.insert({ planet: 'Earth' }, function (err) {
          assert.isNull(err)
          db.insert({ planet: 'Mars' }, function (err) {
            assert.isNull(err)

            // eslint-disable-next-line n/handle-callback-err
            db.ensureIndex({ fieldName: 'planet', unique: true, sparse: false }, function (err) {
              Object.keys(db.indexes).length.should.equal(2)
              Object.keys(db.indexes)[0].should.equal('_id')
              Object.keys(db.indexes)[1].should.equal('planet')
              db.indexes._id.getAll().length.should.equal(2)
              db.indexes.planet.getAll().length.should.equal(2)
              db.indexes.planet.unique.should.equal(true)
              db.indexes.planet.sparse.should.equal(false)

              db.insert({ planet: 'Jupiter' }, function (err) {
                assert.isNull(err)

                // After a reload the indexes are recreated
                db = new Datastore({ filename: persDb })
                db.loadDatabase(function (err) {
                  assert.isNull(err)
                  Object.keys(db.indexes).length.should.equal(2)
                  Object.keys(db.indexes)[0].should.equal('_id')
                  Object.keys(db.indexes)[1].should.equal('planet')
                  db.indexes._id.getAll().length.should.equal(3)
                  db.indexes.planet.getAll().length.should.equal(3)
                  db.indexes.planet.unique.should.equal(true)
                  db.indexes.planet.sparse.should.equal(false)

                  db.ensureIndex({ fieldName: 'bloup', unique: false, sparse: true }, function (err) {
                    assert.isNull(err)
                    Object.keys(db.indexes).length.should.equal(3)
                    Object.keys(db.indexes)[0].should.equal('_id')
                    Object.keys(db.indexes)[1].should.equal('planet')
                    Object.keys(db.indexes)[2].should.equal('bloup')
                    db.indexes._id.getAll().length.should.equal(3)
                    db.indexes.planet.getAll().length.should.equal(3)
                    db.indexes.bloup.getAll().length.should.equal(0)
                    db.indexes.planet.unique.should.equal(true)
                    db.indexes.planet.sparse.should.equal(false)
                    db.indexes.bloup.unique.should.equal(false)
                    db.indexes.bloup.sparse.should.equal(true)

                    // After another reload the indexes are still there (i.e. they are preserved during autocompaction)
                    db = new Datastore({ filename: persDb })
                    db.loadDatabase(function (err) {
                      assert.isNull(err)
                      Object.keys(db.indexes).length.should.equal(3)
                      Object.keys(db.indexes)[0].should.equal('_id')
                      Object.keys(db.indexes)[1].should.equal('planet')
                      Object.keys(db.indexes)[2].should.equal('bloup')
                      db.indexes._id.getAll().length.should.equal(3)
                      db.indexes.planet.getAll().length.should.equal(3)
                      db.indexes.bloup.getAll().length.should.equal(0)
                      db.indexes.planet.unique.should.equal(true)
                      db.indexes.planet.sparse.should.equal(false)
                      db.indexes.bloup.unique.should.equal(false)
                      db.indexes.bloup.sparse.should.equal(true)

                      done()
                    })
                  })
                })
              })
            })
          })
        })
      })

      it('Indexes can also be removed and the remove persisted', function (done) {
        const persDb = 'workspace/persistIndexes.db'
        let db

        if (fs.existsSync(persDb)) { fs.writeFileSync(persDb, '', 'utf8') }
        db = new Datastore({ filename: persDb, autoload: true })

        Object.keys(db.indexes).length.should.equal(1)
        Object.keys(db.indexes)[0].should.equal('_id')

        db.insert({ planet: 'Earth' }, function (err) {
          assert.isNull(err)
          db.insert({ planet: 'Mars' }, function (err) {
            assert.isNull(err)

            db.ensureIndex({ fieldName: 'planet' }, function (err) {
              assert.isNull(err)
              db.ensureIndex({ fieldName: 'another' }, function (err) {
                assert.isNull(err)
                Object.keys(db.indexes).length.should.equal(3)
                Object.keys(db.indexes)[0].should.equal('_id')
                Object.keys(db.indexes)[1].should.equal('planet')
                Object.keys(db.indexes)[2].should.equal('another')
                db.indexes._id.getAll().length.should.equal(2)
                db.indexes.planet.getAll().length.should.equal(2)
                db.indexes.planet.fieldName.should.equal('planet')

                // After a reload the indexes are recreated
                db = new Datastore({ filename: persDb })
                db.loadDatabase(function (err) {
                  assert.isNull(err)
                  Object.keys(db.indexes).length.should.equal(3)
                  Object.keys(db.indexes)[0].should.equal('_id')
                  Object.keys(db.indexes)[1].should.equal('planet')
                  Object.keys(db.indexes)[2].should.equal('another')
                  db.indexes._id.getAll().length.should.equal(2)
                  db.indexes.planet.getAll().length.should.equal(2)
                  db.indexes.planet.fieldName.should.equal('planet')

                  // Index is removed
                  db.removeIndex('planet', function (err) {
                    assert.isNull(err)
                    Object.keys(db.indexes).length.should.equal(2)
                    Object.keys(db.indexes)[0].should.equal('_id')
                    Object.keys(db.indexes)[1].should.equal('another')
                    db.indexes._id.getAll().length.should.equal(2)

                    // After a reload indexes are preserved
                    db = new Datastore({ filename: persDb })
                    db.loadDatabase(function (err) {
                      assert.isNull(err)
                      Object.keys(db.indexes).length.should.equal(2)
                      Object.keys(db.indexes)[0].should.equal('_id')
                      Object.keys(db.indexes)[1].should.equal('another')
                      db.indexes._id.getAll().length.should.equal(2)

                      // After another reload the indexes are still there (i.e. they are preserved during autocompaction)
                      db = new Datastore({ filename: persDb })
                      db.loadDatabase(function (err) {
                        assert.isNull(err)
                        Object.keys(db.indexes).length.should.equal(2)
                        Object.keys(db.indexes)[0].should.equal('_id')
                        Object.keys(db.indexes)[1].should.equal('another')
                        db.indexes._id.getAll().length.should.equal(2)

                        done()
                      })
                    })
                  })
                })
              })
            })
          })
        })
      })
    }) // ==== End of 'Persisting indexes' ====

    it('Results of getMatching should never contain duplicates', function (done) {
      d.ensureIndex({ fieldName: 'bad' })
      d.insert({ bad: ['a', 'b'] }, function () {
        // eslint-disable-next-line n/handle-callback-err
        callbackify(query => d._getCandidatesAsync(query))({ bad: { $in: ['a', 'b'] } }, function (err, res) {
          res.length.should.equal(1)
          done()
        })
      })
    })
  }) // ==== End of 'Using indexes' ==== //

  describe('What can not be saved', function () {
    const notDocuments = [new Date(), 'text', '', 5, NaN, true, null, undefined, () => 1, Symbol('a')]
    const load = async () => {
      const db = new Datastore({ filename: testDb })
      await db.loadDatabaseAsync()
      return db
    }

    for (const inMemoryOnly of [false, true]) {
      describe(inMemoryOnly ? 'In memory only' : 'With a datafile', function () {
        beforeEach(async function () {
          if (inMemoryOnly) d = new Datastore()
          await d.insertAsync([{ _id: 1, a: { b: 1 }, list: [1] }, { _id: 2, a: new Date(5), list: [1] }, { _id: 3, a: {}, list: [1] }])
        })

        // Nothing has changed in memory or in the datafile, although the call was refused in the middle
        const unchanged = async () => {
          const expected = [{ _id: 1, a: { b: 1 }, list: [1] }, { _id: 2, a: new Date(5), list: [1] }, { _id: 3, a: {}, list: [1] }]
          deepStrictEqual(d.getAllData(), expected)
          if (!inMemoryOnly) deepStrictEqual((await load()).getAllData(), expected)
        }

        it('is not inserted unless it is an object, and neither are the other documents of the call', async function () {
          for (const value of notDocuments) {
            for (const docs of [value, [value], [{ _id: 4 }, value]]) await rejects(d.insertAsync(docs), { message: 'A document has to be an object' })
          }
          for (const docs of [[[{ a: 1 }]], [[]], [{ _id: 4 }, [{ a: 1 }]]]) await rejects(d.insertAsync(docs), { message: 'A document has to be an object' })
          deepStrictEqual(await d.insertAsync([]), [])
          await unchanged()
        })

        it('is not inserted with an empty array as its _id', async function () {
          const message = 'The _id of a document can\'t be an empty array'
          await rejects(d.insertAsync({ _id: [] }), { message })
          await rejects(d.insertAsync([{ _id: 4 }, { _id: [], a: 1 }]), { message })
          await rejects(d.updateAsync({ _id: [] }, { _id: [], a: 1 }, { upsert: true }), { message })
          await rejects(d.updateAsync({ _id: [] }, { $set: { a: 1 } }, { upsert: true }), /_id/)
          await unchanged()
        })

        it('does not replace a document, and is not inserted by an upsert', async function () {
          const message = 'An update has to be a document or an object with modifiers'
          for (const value of [...notDocuments, [], [{ a: 1 }]]) {
            await rejects(d.updateAsync({}, value), { message })
            await rejects(d.updateAsync({ _id: 4 }, value, { upsert: true }), { message })
          }
          await unchanged()
        })

        it('is refused for all documents if it is for one of them', async function () {
          for (const update of [{ $set: { 'a.by': 'x' } }, { $inc: { 'a.b': 1 } }, { $set: { c: 1 }, $push: { 'a.c': 1 } }, { $set: { 'list.-1': 1 } }]) {
            await rejects(d.updateAsync({}, update, { multi: true }), /^Error: Can't change the field "/)
          }
          await rejects(d.updateAsync({ a: new Date(6) }, { $set: { 'a.by': 'x' } }, { upsert: true }), /"a" holds a date/)
          await unchanged()
        })

        it('can not be made with a path through __proto__, nor with a projection', async function () {
          const { propertyIsEnumerable } = Object.prototype
          try {
            await rejects(d.updateAsync({ _id: 1 }, { $set: { '__proto__.x': 1 } }), /__proto__/)
            await rejects(d.updateAsync({ _id: 4 }, { $set: { 'a.__proto__.x': 1 } }, { upsert: true }), /__proto__/)
            for (const field of ['__proto__.propertyIsEnumerable', 'constructor.prototype.propertyIsEnumerable', 'constructor', '__proto__', 'a.constructor']) {
              deepStrictEqual(await d.findOneAsync({ _id: 1 }, { [field]: 1 }), { _id: 1 })
              deepStrictEqual(await d.findOneAsync({ _id: 1 }, { [field]: 0 }), { _id: 1, a: { b: 1 }, list: [1] })
              deepStrictEqual(await d.findAsync({ [field]: { $exists: true } }).sort({ [field]: 1 }), [])
            }
            assert.isUndefined(({}).x)
            assert.strictEqual(Object.prototype.propertyIsEnumerable, propertyIsEnumerable)
          } finally {
            Object.prototype.propertyIsEnumerable = propertyIsEnumerable // eslint-disable-line no-extend-native
            delete Object.prototype.x
          }
          await unchanged()
        })
      })
    }
  })

  describe('Values which change when they are saved', function () {
    const oddValues = [['NaN', NaN], ['an invalid date', new Date('nope')], ['Infinity', Infinity], ['-Infinity', -Infinity]]
    const load = async () => {
      const db = new Datastore({ filename: testDb })
      await db.loadDatabaseAsync()
      return db
    }

    for (const fieldName of ['n', '_id']) {
      for (const [name, odd] of oddValues) {
        for (const [order, first, second] of [['after null', null, odd], ['before null', odd, null]]) {
          it(`A unique index on ${fieldName} refuses ${name} ${order}, and the file loads afterwards`, async function () {
            await d.ensureIndexAsync({ fieldName, unique: true })
            await d.insertAsync({ [fieldName]: 1 })
            await d.insertAsync({ [fieldName]: first })

            await rejects(d.insertAsync({ [fieldName]: second }), { errorType: 'uniqueViolated' })

            const reloaded = new Datastore({ filename: testDb })
            await reloaded.loadDatabaseAsync()
            assert.sameMembers(reloaded.getAllData().map(doc => doc[fieldName]), [1, null])
          })
        }
      }
    }

    it('A unique index refuses what would be the same once saved', async function () {
      const pairs = [
        [-Infinity, Infinity], [[undefined], [null]], [new Array(1), [null]], [[Infinity], [null]], [{ p: undefined }, {}], [{ p: () => 1 }, {}],
        [{ $$date: 5 }, new Date(5)], [{ $$date: 5, p: 1 }, { $$date: 5, p: 2 }], [{ $$date: 1e300 }, null]
      ]
      for (const values of pairs) {
        for (const [first, second] of [values, [...values].reverse()]) {
          const name = util.inspect([first, second])
          // Each with its own index, so that a pair can't be refused because of another one
          const field = `x${Object.keys(d.indexes).length}`
          await d.ensureIndexAsync({ fieldName: field, unique: true, sparse: true })
          await d.insertAsync({ [field]: first })
          await rejects(d.insertAsync({ [field]: second }), { errorType: 'uniqueViolated' }, name)

          const { _id } = await d.insertAsync({ [field]: 'other' })
          await rejects(d.updateAsync({ _id }, { $set: { [field]: second } }), { errorType: 'uniqueViolated' }, name)
          await rejects(d.updateAsync({ _id }, { [field]: second }), { errorType: 'uniqueViolated' }, name)
          deepStrictEqual(await d.findOneAsync({ _id }), { [field]: 'other', _id })
        }
      }

      assert.lengthOf((await load()).getAllData(), 4 * pairs.length)
    })

    it('A field called __proto__ does not add fields which are not saved', async function () {
      await d.ensureIndexAsync({ fieldName: 'x', unique: true })
      const proto = JSON.parse('{"__proto__":{"x":1}}') // Only here is it a field
      await d.insertAsync({ _id: 1, ...proto })
      await rejects(d.insertAsync({ _id: 2 }), { errorType: 'uniqueViolated' })
      await d.insertAsync({ _id: 2, x: 2 })
      await rejects(d.updateAsync({ _id: 2 }, proto), { errorType: 'uniqueViolated' })
      await rejects(d.updateAsync({ _id: 1 }, { $set: proto }), /__proto__/)
      await d.updateAsync({ _id: 1 }, { $set: { a: proto } })

      deepStrictEqual((await load()).getAllData(), [{ _id: 1, a: {} }, { _id: 2, x: 2 }])
    })

    it('Documents are the same before and after loading', async function () {
      class List extends Array { toJSON () { return this.length } }
      const random = createRandom(1)
      const values = [
        NaN, Infinity, -Infinity, undefined, null, new Date(NaN), new Date(5), 0, 1.5, Number.MAX_VALUE, '', 'a', true, false, new Array(2), [], {},
        { $$date: 5 }, { $$date: NaN }, () => 1, Symbol('a'), 5n, List.from([1, NaN]), { a: undefined, b: 1 }, JSON.parse('{"__proto__":{"a":1}}')
      ]
      const paths = [
        'a', 'b', 'a.b', 'a.b.c', 'a.0', 'a.3', 'b.1.a', 'list', 'list.0', 'list.0.a', 'list.5.a', 'n', 'date', 'a.constructor.b', 'toString',
        'a.-1', 'list.foo', 'list.length', 'date.b', 'date.getTime', 'n.a', '__proto__', 'a.__proto__.b'
      ]
      const pick = list => list[random(list.length)]
      const createValue = depth => {
        const kind = depth > 0 ? random(4) : 0
        if (kind === 1) return Array.from({ length: random(4) }, () => createValue(depth - 1))
        if (kind === 2) return createFields(depth)
        return pick(values)
      }
      const createFields = depth => Object.fromEntries(Array.from({ length: random(4) }, (_, i) => ['abc'[i], createValue(depth - 1)]))
      const createArgument = {
        $set: () => createValue(2),
        $unset: () => true,
        $inc: () => pick([NaN, Infinity, Number.MAX_VALUE, 1]),
        $min: () => createValue(1),
        $max: () => createValue(1),
        $push: () => pick([createValue(2), { $each: [createValue(1), createValue(1)], $slice: random(5) - 2 }]),
        $addToSet: () => pick([createValue(1), { $each: [createValue(1), createValue(1)] }]),
        $pull: () => createValue(1),
        $pop: () => pick([1, -1])
      }
      const createUpdate = () => {
        if (random(8) === 0) return createFields(3)
        const modifiers = Array.from({ length: 1 + random(2) }, () => pick(Object.keys(createArgument)))
        return Object.fromEntries(modifiers.map(modifier => [modifier, { [random(3) === 0 ? 'list' : pick(paths)]: createArgument[modifier]() }]))
      }

      // What the datastore holds itself. The copies which it returns don't have all that can be wrong with a document
      const held = _id => d.getAllData().find(doc => doc._id === _id)
      let accepted = 0
      let refused = 0
      for (let _id = 0; _id < 300; _id++) {
        deepStrictEqual(await d.insertAsync({ ...createFields(3), list: [createValue(2)], n: Number.MAX_VALUE, date: new Date(7), _id }), held(_id))

        for (let i = 0; i < 4; i++) {
          const update = createUpdate()
          const before = util.inspect(held(_id), { depth: Infinity })
          const result = await d.updateAsync({ _id }, update, { returnUpdatedDocs: true }).catch(() => null)
          if (result === null) assert.strictEqual(util.inspect(held(_id), { depth: Infinity }), before, util.inspect(update))
          else deepStrictEqual(result.affectedDocuments, held(_id))
          deepStrictEqual(held(_id), model.deserialize(model.serialize(held(_id))), `After ${util.inspect(update, { depth: Infinity })}`)
          if (result === null) refused++
          else accepted++
        }
      }

      assert.isAbove(accepted, 300)
      assert.isAbove(refused, 300)
      const byId = (a, b) => a._id - b._id
      deepStrictEqual((await load()).getAllData().sort(byId), d.getAllData().sort(byId))
    })

    it('A list of a class of its own is saved as a list', async function () {
      class Sum extends Array { toJSON () { return this.length } }
      await d.ensureIndexAsync({ fieldName: 'list', unique: true })
      for (const list of [Sum.from([1, 2]), Sum.from([3, 4])]) {
        const doc = await d.insertAsync({ list })
        assert.strictEqual(Object.getPrototypeOf(doc.list), Array.prototype)
      }

      assert.sameDeepMembers((await load()).getAllData().map(doc => doc.list), [[1, 2], [3, 4]])
    })

    it('A datastore which is only in memory keeps Infinity', async function () {
      const db = new Datastore()
      await db.ensureIndexAsync({ fieldName: 'x', unique: true })
      const values = [Infinity, -Infinity, null, { p: undefined }, {}]
      for (const [_id, x] of values.entries()) deepStrictEqual(await db.insertAsync({ _id, x }), { _id, x })

      await db.updateAsync({ x: null }, { $set: { y: Infinity }, $addToSet: { list: { $each: [null, Infinity] } } })
      deepStrictEqual(await db.findAsync({ y: Infinity }), [{ _id: 2, x: null, y: Infinity, list: [null, Infinity] }])
      deepStrictEqual(await db.findOneAsync({ x: Infinity }), { _id: 0, x: Infinity })
    })

    it('Without a value that can be saved, an _id is chosen or null', async function () {
      expectWarnings(d)
      for (const _id of [undefined, () => 1]) assert.lengthOf((await d.insertAsync({ _id }))._id, 16)

      for (const _id of [Infinity, NaN]) {
        deepStrictEqual(await d.insertAsync({ _id, a: 1 }), { _id: null, a: 1 })
        await rejects(d.insertAsync({ _id: null }), { errorType: 'uniqueViolated' })
        deepStrictEqual(await (await load()).findOneAsync({ _id: null }), { _id: null, a: 1 })
        assert.strictEqual(await d.removeAsync({ _id: null }), 1)
      }
      assert.lengthOf((await load()).getAllData(), 2)
    })

    it('createdAt and updatedAt are dates, also after an update or an upsert', async function () {
      await d.insertAsync({ _id: 'old' })
      const db = new Datastore({ filename: testDb, timestampData: true })
      await db.loadDatabaseAsync()

      const inserted = await db.insertAsync({ _id: 'new', createdAt: undefined, updatedAt: undefined })
      const { affectedDocuments: updated } = await db.updateAsync({ _id: 'new' }, { a: Infinity }, { returnUpdatedDocs: true })
      const { affectedDocuments: upserted } = await db.updateAsync({ _id: 'other' }, { $set: { a: Infinity } }, { upsert: true })
      for (const doc of [inserted, updated, upserted]) {
        assert.isFalse(Number.isNaN(doc.createdAt.getTime()))
        assert.isFalse(Number.isNaN(doc.updatedAt.getTime()))
      }
      assert.isNull(updated.a)
      assert.isNull(upserted.a)

      // It was inserted without the option
      const { affectedDocuments: old } = await db.updateAsync({ _id: 'old' }, { $set: { a: 1 } }, { returnUpdatedDocs: true })
      assert.sameMembers(Object.keys(old), ['_id', 'a', 'updatedAt'])
      deepStrictEqual(await (await load()).findOneAsync({ _id: 'old' }), old)
    })

    it('$addToSet does not add the same value again each time', async function () {
      await d.insertAsync({ _id: 1 })
      for (const value of [Infinity, { a: 1, b: undefined }]) {
        await d.updateAsync({ _id: 1 }, { $set: { list: [] } })
        for (let i = 0; i < 2; i++) await d.updateAsync({ _id: 1 }, { $addToSet: { list: value } })
        assert.lengthOf((await d.findOneAsync({ _id: 1 })).list, 1)
      }
      const { affectedDocuments } = await d.updateAsync({ _id: 2 }, { $addToSet: { list: { $each: [Infinity, null] } } }, { upsert: true })
      deepStrictEqual(affectedDocuments, { _id: 2, list: [null] })

      // Nor if the value only comes with the same update, or from the query
      const value = { a: 1, b: undefined }
      for (const [query, update] of [
        [{ _id: 3 }, { $push: { list: value }, $addToSet: { list: value } }],
        [{ _id: 4 }, { $set: { list: [value, 1] }, $addToSet: { list: { $each: [1, value, { a: 1 }] } } }],
        [{ _id: 5, list: [value] }, { $addToSet: { list: value } }]
      ]) {
        const { affectedDocuments } = await d.updateAsync(query, update, { upsert: true })
        deepStrictEqual(affectedDocuments.list.filter(el => el !== 1), [{ a: 1 }])
      }
    })

    it('Names which are not allowed are still refused if their field would not be saved', async function () {
      await d.insertAsync({ _id: 1 })
      for (const fields of [{ $a: undefined }, { a: { $b: undefined } }, { 'a.b': undefined }, { $$date: 5 }]) {
        await rejects(d.insertAsync(fields), /^Error: Field names cannot/)
      }
      for (const fields of [{ a: { $b: undefined } }, { 'a.b': undefined }, { $addToSet: { list: { $b: undefined } } }]) {
        await rejects(d.updateAsync({ _id: 1 }, fields), /^Error: Field names cannot/)
      }
      await rejects(d.updateAsync({ _id: 1 }, { $push: { list: { $b: undefined } }, $addToSet: { list: 1 } }), /^Error: Field names cannot/)
      deepStrictEqual(d.getAllData(), [{ _id: 1 }])
    })

    it('If saving them fails, the previous documents are there', async function () {
      await d.ensureIndexAsync({ fieldName: 'x', unique: true })
      await d.insertAsync({ _id: 1, x: 1, nested: { a: 1 } })

      const appendFile = sinon.stub(fs.promises, 'appendFile').rejects(new Error('disk full'))
      try {
        await rejects(d.insertAsync({ x: Infinity }), /disk full/)
        await rejects(d.updateAsync({ _id: 1 }, { $set: { x: Infinity, 'nested.a': undefined } }), /disk full/)
      } finally {
        appendFile.restore()
      }

      deepStrictEqual(await d.findAsync({ x: 1 }), [{ _id: 1, x: 1, nested: { a: 1 } }])
      await d.insertAsync({ _id: 2, x: null })
      assert.lengthOf((await load()).getAllData(), 2)
    })

    it('An array with several of them and null does not conflict with itself in a unique index', async function () {
      await d.ensureIndexAsync({ fieldName: 'n', unique: true })
      await d.insertAsync({ _id: 'a', n: [null, NaN, new Date('nope'), 1] })
      await d.updateAsync({ _id: 'a' }, { $set: { seen: true } })

      const reloaded = new Datastore({ filename: testDb })
      await reloaded.loadDatabaseAsync()
      assert.deepEqual(await reloaded.findAsync({ n: 1 }), [{ _id: 'a', n: [null, null, null, 1], seen: true }])
      assert.strictEqual(await reloaded.removeAsync({ n: 1 }), 1)
      assert.strictEqual(reloaded.indexes.n.tree.getNumberOfKeys(), 0)
    })

    it('A find through an index returns the same documents as one without', async function () {
      // No valid dates: queries compare them with null, which indexes don't
      const values = [undefined, null, NaN, new Date('nope'), -Infinity, 0, 1, Infinity, '']
      const indexed = new Datastore()
      const plain = new Datastore()
      await indexed.ensureIndexAsync({ fieldName: 'n' })
      for (const db of [indexed, plain]) await db.insertAsync(values.map((n, i) => ({ _id: `${i}`, n })))

      const bounds = [null, NaN, new Date('nope'), -Infinity, 0, 1, Infinity]
      const queries = [null, NaN, { $in: [null] }, { $in: [NaN, 1] }]
      for (const bound of bounds) {
        queries.push(bound, { $gt: bound }, { $gte: bound }, { $lt: bound }, { $lte: bound })
      }
      const idsOf = async (db, n) => (await db.findAsync({ n })).map(doc => doc._id).sort()

      for (const n of queries) assert.deepEqual(await idsOf(indexed, n), await idsOf(plain, n), util.inspect(n))
    })
  })
})
