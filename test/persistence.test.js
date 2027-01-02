/* eslint-env mocha */
const chai = require('chai')
const testDb = 'workspace/test.db'
const fs = require('fs')
const zlib = require('zlib')
const sinon = require('sinon')
const { apply, assertRejects, expectWarnings, findCopies, removeCopies, waterfall, withoutCheckLines } = require('./utils.test.js')
const model = require('../lib/model')
const Datastore = require('../lib/datastore')
const Index = require('../lib/indexes')
const Persistence = require('../lib/persistence')
const storage = require('../lib/storage')
const { execFile, fork, spawnSync } = require('child_process')
const { callbackify } = require('util')
const { existsCallback, wait } = require('./utils.test')
const Readable = require('stream').Readable

const { assert } = chai
chai.should()

// As in browsers and React Native, where the size of a datafile is the length of its text
const readAsString = () => Object.assign(storage, { isUnchangedAsync: async () => true, readFileStream: undefined })

describe('Persistence', function () {
  let d

  afterEach(function () { removeCopies(testDb) })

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

  it('Every line represents a document', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort(function (a, b) { return a._id - b._id })
    treatedData.length.should.equal(3)
    assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepStrictEqual(treatedData[1], { _id: '2', hello: 'world' })
    assert.deepStrictEqual(treatedData[2], { _id: '3', nested: { today: now } })
  })

  it('Every line represents a document (with stream)', function (done) {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    callbackify(rawStream => d.persistence.treatRawStreamAsync(rawStream))(stream, function (err, result) {
      assert.isNull(err)
      const treatedData = result.data
      treatedData.sort(function (a, b) { return a._id - b._id })
      treatedData.length.should.equal(3)
      assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
      assert.deepStrictEqual(treatedData[1], { _id: '2', hello: 'world' })
      assert.deepStrictEqual(treatedData[2], { _id: '3', nested: { today: now } })
      done()
    })
  })

  it('Badly formatted lines have no impact on the treated data', async function () {
    d.persistence.corruptAlertThreshold = 1 // to prevent a corruption alert
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      'garbage\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort(function (a, b) { return a._id - b._id })
    treatedData.length.should.equal(2)
    assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepStrictEqual(treatedData[1], { _id: '3', nested: { today: now } })
  })

  it('Badly formatted lines have no impact on the treated data (with stream)', function (done) {
    d.persistence.corruptAlertThreshold = 1 // to prevent a corruption alert
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      'garbage\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    callbackify(rawStream => d.persistence.treatRawStreamAsync(rawStream))(stream, function (err, result) {
      assert.isNull(err)
      const treatedData = result.data
      treatedData.sort(function (a, b) { return a._id - b._id })
      treatedData.length.should.equal(2)
      assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
      assert.deepStrictEqual(treatedData[1], { _id: '3', nested: { today: now } })
      done()
    })
  })

  it('Well formatted lines that have no _id are not included in the data', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort(function (a, b) { return a._id - b._id })
    treatedData.length.should.equal(2)
    assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepStrictEqual(treatedData[1], { _id: '2', hello: 'world' })
  })

  it('Well formatted lines that have no _id are not included in the data (with stream)', function (done) {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    callbackify(rawStream => d.persistence.treatRawStreamAsync(rawStream))(stream, function (err, result) {
      assert.isNull(err)
      const treatedData = result.data
      treatedData.sort(function (a, b) { return a._id - b._id })
      treatedData.length.should.equal(2)
      assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
      assert.deepStrictEqual(treatedData[1], { _id: '2', hello: 'world' })
      done()
    })
  })

  it('If two lines concern the same doc (= same _id), the last one is the good version', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort(function (a, b) { return a._id - b._id })
    treatedData.length.should.equal(2)
    assert.deepStrictEqual(treatedData[0], { _id: '1', nested: { today: now } })
    assert.deepStrictEqual(treatedData[1], { _id: '2', hello: 'world' })
  })

  it('If two lines concern the same doc (= same _id), the last one is the good version (with stream)', function (done) {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    callbackify(rawStream => d.persistence.treatRawStreamAsync(rawStream))(stream, function (err, result) {
      assert.isNull(err)
      const treatedData = result.data
      treatedData.sort(function (a, b) { return a._id - b._id })
      treatedData.length.should.equal(2)
      assert.deepStrictEqual(treatedData[0], { _id: '1', nested: { today: now } })
      assert.deepStrictEqual(treatedData[1], { _id: '2', hello: 'world' })
      done()
    })
  })

  it('If a doc contains $$deleted: true, that means we need to remove it from the data', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort(function (a, b) { return a._id - b._id })
    treatedData.length.should.equal(2)
    assert.deepStrictEqual(treatedData[0], { _id: '2', hello: 'world' })
    assert.deepStrictEqual(treatedData[1], { _id: '3', today: now })
  })

  it('If a doc contains $$deleted: true, that means we need to remove it from the data (with stream)', function (done) {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    callbackify(rawStream => d.persistence.treatRawStreamAsync(rawStream))(stream, function (err, result) {
      assert.isNull(err)
      const treatedData = result.data
      treatedData.sort(function (a, b) { return a._id - b._id })
      treatedData.length.should.equal(2)
      assert.deepStrictEqual(treatedData[0], { _id: '2', hello: 'world' })
      assert.deepStrictEqual(treatedData[1], { _id: '3', today: now })
      done()
    })
  })

  it('If a doc contains $$deleted: true, no error is thrown if the doc wasnt in the list before', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort(function (a, b) { return a._id - b._id })
    treatedData.length.should.equal(2)
    assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepStrictEqual(treatedData[1], { _id: '3', today: now })
  })

  it('If a doc contains $$deleted: true, no error is thrown if the doc wasnt in the list before (with stream)', function (done) {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    callbackify(rawStream => d.persistence.treatRawStreamAsync(rawStream))(stream, function (err, result) {
      assert.isNull(err)
      const treatedData = result.data
      treatedData.sort(function (a, b) { return a._id - b._id })
      treatedData.length.should.equal(2)
      assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
      assert.deepStrictEqual(treatedData[1], { _id: '3', today: now })
      done()
    })
  })

  it('If a doc contains $$indexCreated, no error is thrown during treatRawData and we can get the index options', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ $$indexCreated: { fieldName: 'test', unique: true } }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const treatedData = (await d.persistence.treatRawData(rawData)).data
    const indexes = (await d.persistence.treatRawData(rawData)).indexes

    Object.keys(indexes).length.should.equal(1)
    assert.deepStrictEqual(indexes.test, { fieldName: 'test', unique: true })

    treatedData.sort(function (a, b) { return a._id - b._id })
    treatedData.length.should.equal(2)
    assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepStrictEqual(treatedData[1], { _id: '3', today: now })
  })

  it('An index can also be removed by a list of its fields in any order, as written by @seald-io/nedb 4.1.2', async function () {
    const lines = [
      { $$indexCreated: { fieldName: 'a,b', unique: true } },
      { $$indexCreated: { fieldName: 'c' } },
      { $$indexCreated: { fieldName: 'd' } },
      { $$indexRemoved: ['b', 'a'] },
      { $$indexRemoved: ['c'] }
    ]
    const { indexes } = await d.persistence.treatRawData(lines.map(line => model.serialize(line) + '\n').join(''))
    assert.deepEqual(indexes, { d: { fieldName: 'd' } })
  })

  describe('Lists of fields, as our versions up to 2.1.0 wrote them', function () {
    const created = (fieldName, options) => ({ $$indexCreated: { fieldName, ...options } })
    const unique = { unique: true }
    const sparse = { sparse: true }
    const sparseUnique = { unique: true, sparse: true }

    const load = async (...lines) => {
      fs.writeFileSync(testDb, lines.map(line => model.serialize(line) + '\n').join(''))
      const db = new Datastore({ filename: testDb })
      await db.loadDatabaseAsync()
      return db
    }

    it('A list in $$indexCreated is the path to one field', async function () {
      const doc = { _id: 1, a: { b: 1 }, b: 1 }
      const db = await load(created(['b'], unique), created(['a', 'b'], unique), doc)
      assert.deepEqual(Object.keys(db.indexes), ['_id', 'b', 'a.b'])
      assert.deepEqual(db.indexes['a.b'].getMatching(1), [doc])
      for (const duplicate of [{ b: 1 }, { a: { b: 1 } }]) {
        assert.equal((await db.insertAsync(duplicate).catch(e => e)).errorType, 'uniqueViolated')
      }
    })

    it('The same list in $$indexRemoved removes that index', async function () {
      const db = await load(
        created(['b'], unique), created(['b', 'a'], unique), created('a.b', unique), { $$indexRemoved: ['b'] }, { $$indexRemoved: ['b', 'a'] }
      )
      assert.deepEqual(Object.keys(db.indexes), ['_id', 'a.b'])

      // Nothing was unique anymore when the second document was inserted
      await load(created(['a', 'b'], unique), { $$indexRemoved: ['a', 'b'] }, { _id: 1, a: { b: 1 } }, { _id: 2, a: { b: 1 } })
    })

    it('A list in another order does not remove an index, since it is another path', async function () {
      const both = await load(created(['a', 'b'], unique), created(['b', 'a'], unique), { $$indexRemoved: ['b', 'a'] })
      assert.deepEqual(Object.keys(both.indexes), ['_id', 'a.b'])
      assert.equal(both.indexes['a.b'].unique, true)

      const one = await load(created(['a', 'b'], unique), { $$indexRemoved: ['b', 'a'] })
      assert.deepEqual(Object.keys(one.indexes), ['_id', 'a.b'])
    })

    it('Two indexes on the same path become one, which refuses the same documents', async function () {
      for (const [first, second, expected] of [
        [unique, {}, { unique: true, sparse: false }],
        [sparseUnique, {}, { unique: true, sparse: true }],
        [sparseUnique, unique, { unique: true, sparse: false }],
        [sparseUnique, sparseUnique, { unique: true, sparse: true }],
        [unique, sparse, { unique: true, sparse: false }],
        [sparse, {}, { unique: false, sparse: false }],
        [sparse, sparse, { unique: false, sparse: true }]
      ]) {
        for (const lines of [
          [created('a.b', first), created(['a', 'b'], second)], [created('a.b', second), created(['a', 'b'], first)],
          [created(['a', 'b'], first), created('a.b', second)], [created(['a', 'b'], second), created('a.b', first)]
        ]) {
          const db = await load(...lines)
          assert.deepEqual(Object.keys(db.indexes), ['_id', 'a.b'])
          assert.deepEqual(db._getIndexOptions('a.b'), { fieldName: 'a.b', ...expected }, JSON.stringify(lines))
        }
      }
    })

    it('Only the expiry which worked in these versions is kept, so that loading does not delete more documents', async function () {
      const expires = { expireAfterSeconds: 60 }
      const doc = { _id: 1, a: { b: new Date(Date.now() - 3600 * 1000) }, b: new Date() }
      for (const lines of [
        [created(['a', 'b'], expires)], [created('a.b'), created(['a', 'b'], expires)], [created(['a', 'b'], expires), created('a.b')]
      ]) {
        const db = await load(...lines, doc)
        assert.deepEqual(db.ttlIndexes, {})
        assert.deepEqual(await db.findAsync({}), [doc])
      }

      assert.deepEqual((await load(created(['b'], expires))).ttlIndexes, { b: 60 })
      for (const lines of [
        [created('a.b', expires), created(['a', 'b'])],
        [created(['a', 'b'], { expireAfterSeconds: 1 }), created('a.b', expires)],
        [created('a.b', expires), created(['a', 'b'], { expireAfterSeconds: 1 })]
      ]) assert.deepEqual((await load(...lines)).ttlIndexes, { 'a.b': 60 })
    })
  })

  it('If a doc contains $$indexCreated, no error is thrown during treatRawData and we can get the index options (with stream)', function (done) {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ $$indexCreated: { fieldName: 'test', unique: true } }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    callbackify(rawStream => d.persistence.treatRawStreamAsync(rawStream))(stream, function (err, result) {
      assert.isNull(err)
      const treatedData = result.data
      const indexes = result.indexes
      Object.keys(indexes).length.should.equal(1)
      assert.deepStrictEqual(indexes.test, { fieldName: 'test', unique: true })

      treatedData.sort(function (a, b) { return a._id - b._id })
      treatedData.length.should.equal(2)
      assert.deepStrictEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
      assert.deepStrictEqual(treatedData[1], { _id: '3', today: now })
      done()
    })
  })

  it('Compact database on load', function (done) {
    d.insert({ a: 2 }, function () {
      d.insert({ a: 4 }, function () {
        d.remove({ a: 2 }, {}, function () {
          // Here, the underlying file is 3 lines long for only one document, without the check lines
          const data = withoutCheckLines(fs.readFileSync(d.filename, 'utf8')).split('\n')
          let filledCount = 0

          data.forEach(function (item) { if (item.length > 0) { filledCount += 1 } })
          filledCount.should.equal(3)

          d.loadDatabase(function (err) {
            assert.isNull(err)

            // Now, the file has been compacted and is only 1 line long
            const data = withoutCheckLines(fs.readFileSync(d.filename, 'utf8')).split('\n')
            let filledCount = 0

            data.forEach(function (item) { if (item.length > 0) { filledCount += 1 } })
            filledCount.should.equal(1)

            done()
          })
        })
      })
    })
  })

  it('Calling loadDatabase after the data was modified doesnt change its contents', function (done) {
    d.loadDatabase(function () {
      d.insert({ a: 1 }, function (err) {
        assert.isNull(err)
        d.insert({ a: 2 }, function (err) {
          const data = d.getAllData()
          const doc1 = data.find(function (doc) { return doc.a === 1 })
          const doc2 = data.find(function (doc) { return doc.a === 2 })
          assert.isNull(err)
          data.length.should.equal(2)
          doc1.a.should.equal(1)
          doc2.a.should.equal(2)

          d.loadDatabase(function (err) {
            const data = d.getAllData()
            const doc1 = data.find(function (doc) { return doc.a === 1 })
            const doc2 = data.find(function (doc) { return doc.a === 2 })
            assert.isNull(err)
            data.length.should.equal(2)
            doc1.a.should.equal(1)
            doc2.a.should.equal(2)

            done()
          })
        })
      })
    })
  })

  it('Calling loadDatabase after the datafile was removed will reset the database', function (done) {
    d.loadDatabase(function () {
      d.insert({ a: 1 }, function (err) {
        assert.isNull(err)
        d.insert({ a: 2 }, function (err) {
          const data = d.getAllData()
          const doc1 = data.find(function (doc) { return doc.a === 1 })
          const doc2 = data.find(function (doc) { return doc.a === 2 })
          assert.isNull(err)
          data.length.should.equal(2)
          doc1.a.should.equal(1)
          doc2.a.should.equal(2)

          fs.unlink(testDb, function (err) {
            assert.isNull(err)
            d.loadDatabase(function (err) {
              assert.isNull(err)
              d.getAllData().length.should.equal(0)

              done()
            })
          })
        })
      })
    })
  })

  it('Calling loadDatabase after the datafile was modified loads the new data', function (done) {
    d.loadDatabase(function () {
      d.insert({ a: 1 }, function (err) {
        assert.isNull(err)
        d.insert({ a: 2 }, function (err) {
          const data = d.getAllData()
          const doc1 = data.find(function (doc) { return doc.a === 1 })
          const doc2 = data.find(function (doc) { return doc.a === 2 })
          assert.isNull(err)
          data.length.should.equal(2)
          doc1.a.should.equal(1)
          doc2.a.should.equal(2)

          fs.writeFile(testDb, '{"a":3,"_id":"aaa"}', 'utf8', function (err) {
            assert.isNull(err)
            d.loadDatabase(function (err) {
              const data = d.getAllData()
              const doc1 = data.find(function (doc) { return doc.a === 1 })
              const doc2 = data.find(function (doc) { return doc.a === 2 })
              const doc3 = data.find(function (doc) { return doc.a === 3 })
              assert.isNull(err)
              data.length.should.equal(1)
              doc3.a.should.equal(3)
              assert.isUndefined(doc1)
              assert.isUndefined(doc2)

              done()
            })
          })
        })
      })
    })
  })

  it('When treating raw data, refuse to proceed if too much data is corrupt, to avoid data loss', function (done) {
    const corruptTestFilename = 'workspace/corruptTest.db'
    const fakeData = '{"_id":"one","hello":"world"}\n' + 'Some corrupt data\n' + '{"_id":"two","hello":"earth"}\n' + '{"_id":"three","hello":"you"}\n'
    let d
    fs.writeFileSync(corruptTestFilename, fakeData, 'utf8')

    // Default corruptAlertThreshold
    d = new Datastore({ filename: corruptTestFilename })
    d.loadDatabase(function (err) {
      assert.isDefined(err)
      assert.isNotNull(err)
      assert.hasAllKeys(err, ['corruptionRate', 'corruptItems', 'dataLength'])
      assert.strictEqual(err.corruptionRate, 0.25)
      assert.strictEqual(err.corruptItems, 1)
      assert.strictEqual(err.dataLength, 4)

      fs.writeFileSync(corruptTestFilename, fakeData, 'utf8')
      d = new Datastore({ filename: corruptTestFilename, corruptAlertThreshold: 1 })
      d.on('warning', ({ type }) => assert.equal(type, 'damaged'))
      d.loadDatabase(function (err) {
        assert.isNull(err)

        fs.writeFileSync(corruptTestFilename, fakeData, 'utf8')
        d = new Datastore({ filename: corruptTestFilename, corruptAlertThreshold: 0 })
        d.loadDatabase(function (err) {
          assert.isDefined(err)
          assert.isNotNull(err)

          assert.hasAllKeys(err, ['corruptionRate', 'corruptItems', 'dataLength'])
          assert.strictEqual(err.corruptionRate, 0.25)
          assert.strictEqual(err.corruptItems, 1)
          assert.strictEqual(err.dataLength, 4)

          removeCopies(corruptTestFilename)
          done()
        })
      })
    })
  })

  describe('Reading the datafile', function () {
    const toLines = docs => docs.map(doc => model.serialize(doc) + '\n').join('')
    const makeDocs = n => Array.from({ length: n }, (_, i) => ({ _id: i + 1, value: 'some value' }))

    // Node.js reads the datafile as a stream, browsers and React Native read it as one string
    const readers = {
      treatRawData: (db, text) => db.persistence.treatRawData(text),
      treatRawStreamAsync: (db, text) => db.persistence.treatRawStreamAsync(Readable.from(text.match(/[^]{1,7}/g) || []))
    }

    const load = async (text, options) => {
      fs.writeFileSync(testDb, text, 'utf8')
      const db = new Datastore({ filename: testDb, ...options })
      db.on('warning', () => {}) // 'Reading check lines' is about them
      await db.loadDatabaseAsync()
      return db
    }

    for (const [name, char] of [['U+2028', '\u2028'], ['U+2029', '\u2029'], ['U+0085', '\u0085']]) {
      it(`Text containing ${name} survives a reload`, async function () {
        await d.insertAsync(makeDocs(50))
        await d.insertAsync({ _id: 'x', t: 'a' + char + 'b' })

        const reloaded = new Datastore({ filename: testDb })
        await reloaded.loadDatabaseAsync()
        assert.equal(reloaded.getAllData().length, 51)
        assert.deepEqual(await reloaded.findOneAsync({ _id: 'x' }), { _id: 'x', t: 'a' + char + 'b' })
      })
    }

    it('Characters cut between two binary chunks are read correctly', async function () {
      const doc = { _id: 'é€😀', t: '\u2028' }
      const stream = Readable.from([...Buffer.from(toLines([doc]))].map(byte => Buffer.from([byte])), { objectMode: false })
      assert.deepEqual((await d.persistence.treatRawStreamAsync(stream)).data, [doc])
    })

    it('A half-written last line does not prevent loading', async function () {
      const db = await load(toLines(makeDocs(5)) + '{"_id":6,"v', { corruptAlertThreshold: 0 })
      assert.sameDeepMembers(db.getAllData(), makeDocs(5))
      assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), toLines(db.getAllData()))
    })

    it('A last line without a line break is kept if it is complete', async function () {
      const db = await load(toLines(makeDocs(5)).slice(0, -1), { corruptAlertThreshold: 0 })
      assert.sameDeepMembers(db.getAllData(), makeDocs(5))
      assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), toLines(db.getAllData()))
    })

    for (const [name, read] of Object.entries(readers)) {
      it(`A crash during the very first insert does not prevent loading, with ${name}`, async function () {
        const db = new Datastore({ filename: testDb, corruptAlertThreshold: 0 })
        for (const text of ['{"_id":1,"v', '\uFEFF{"_id":1,"v', '\0\0\0\0']) {
          const { data, indexes, report } = await read(db, text)
          assert.deepEqual({ data, indexes }, { data: [], indexes: {} })
          assert.isTrue(report.isSaveUnfinished)
        }
      })

      it(`A half-written last line is not counted as corrupt, other lines still are, with ${name}`, async function () {
        const error = await read(d, toLines(makeDocs(3)) + 'corrupt\n{"_id":6,"v').catch(err => err)
        assert.instanceOf(error, Error)
        assert.equal(error.message, '25% of the data file is corrupt, more than given corruptAlertThreshold (10%). Cautiously refusing to start NeDB to prevent dataloss.')
        assert.deepEqual({ ...error }, { corruptionRate: 0.25, corruptItems: 1, dataLength: 4 })
      })
    }

    const loadAsString = async (...args) => {
      const { isUnchangedAsync, readFileStream } = storage
      readAsString()
      try {
        return await load(...args)
      } finally {
        Object.assign(storage, { isUnchangedAsync, readFileStream })
      }
    }

    for (const [name, loadText] of [['a stream', load], ['one string', loadAsString]]) {
      it(`Refuses a file that can't be a datafile and leaves it untouched, read as ${name}`, async function () {
        // JSON escapes \r, so a crash can't explain it. It's the line end of old Macs
        const oldMac = makeDocs(20).map(doc => model.serialize(doc)).join('\r')
        for (const text of ['not a datafile', '\uFEFFnot a datafile', '\n\r\nnot a datafile', oldMac, oldMac + '\r', '\uFEFF' + oldMac]) {
          const error = await loadText(text).catch(err => err)
          assert.instanceOf(error, Error)
          assert.match(error.message, /^100% of the data file is corrupt/)
          assert.deepEqual({ ...error }, { corruptionRate: 1, corruptItems: 1, dataLength: 1 })
          assert.equal(fs.readFileSync(testDb, 'utf8'), text)
        }
      })

      it(`Refuses a file whose lines can be read, but were not written by NeDB, and leaves it untouched, read as ${name}`, async function () {
        const json = '{"name":"my-app","version":"1.0.0"}'
        for (const [text, corruptItems] of [
          [json, 1], [json + '\n', 1], ['\uFEFF' + json + '\r\n', 1], ['[1,2,3]', 1], ['[{"_id":1},{"$$deleted":true}]\n', 1], ['42', 1], ['42\n', 1],
          ['"$$text"', 1], ['""', 1], ['true\n', 1], ['{"a":1}\n{"a":2}\n', 2], ['{"a":1}\n{"a":2}', 2], ['{"a":{"_id":1}}\n\n{"$a":1}\n', 2],
          ['{"a":1}\n{"_id":1,"b', 1], ['{}\n[]\n'.repeat(20) + '{"a":1}\n', 1], ['not a datafile\n{"a":1}\n', 2]
        ]) {
          const error = await loadText(text).catch(err => err)
          assert.instanceOf(error, Error, text)
          assert.match(error.message, /^100% of the data file is corrupt/)
          assert.deepEqual({ ...error }, { corruptionRate: 1, corruptItems, dataLength: corruptItems })
          assert.equal(fs.readFileSync(testDb, 'utf8'), text)
          assert.isFalse(fs.existsSync(testDb + '~'))

          assert.deepEqual((await loadText(text, { corruptAlertThreshold: 1 })).getAllData(), [])
        }
      })

      it(`Opens a datafile which contains such lines next to one of NeDB, or only empty ones, read as ${name}`, async function () {
        const options = { corruptAlertThreshold: 0 }
        // Written by 2.1.0 for removeIndex(), insert([[]]), insert('x'), insert(42), and an update to [1]. 4.1.2 also writes some of them
        const lines = '{}\n[]\n"x"\n42\n[1]\n{"a":1}\n'
        for (const text of [lines + '{"_id":1}\n', '{"_id":1}\n' + lines, '{"_id":1}\n' + lines + '{"a":1}', lines + '{"_id":1}']) {
          assert.deepEqual((await loadText(text, options)).getAllData(), [{ _id: 1 }])
          assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), '{"_id":1}\n')
        }
        // 2.1.0 also wrote the second one, for insert({ _id: 1, $$date: 5 }). It becomes a date when it is read
        for (const text of ['{"_id":1,"$$deleted":true}\n' + lines, '{"_id":1,"$$date":5}\n' + lines, lines + '{"$$indexRemoved":"a"}\n', '{}', '[]', '{}\n{}\n[]\n', '{}\n{"_id":1,"b']) {
          assert.deepEqual((await loadText(text, options)).getAllData(), [])
        }
        assert.property((await loadText(lines + '{"$$indexCreated":{"fieldName":"a"}}\n', options)).indexes, 'a')
      })

      it(`Lines which can't be read still count next to such lines, read as ${name}`, async function () {
        const error = await loadText(toLines(makeDocs(7)) + '{"a":1}\n{}\ncorrupt\n', { corruptAlertThreshold: 0.05 }).catch(err => err)
        assert.deepEqual({ ...error }, { corruptionRate: 0.1, corruptItems: 1, dataLength: 10 })

        const error2 = await loadText('{}\nnot a datafile').catch(err => err)
        assert.deepEqual({ ...error2 }, { corruptionRate: 0.5, corruptItems: 1, dataLength: 2 })

        const hooks = { afterSerialization: s => 'x' + s, beforeDeserialization: s => s.slice(1) }
        const error3 = await loadText('x{"a":1}\n', hooks).catch(err => err)
        assert.deepEqual({ ...error3 }, { corruptionRate: 1, corruptItems: 1, dataLength: 1 })
      })

      it(`Lines with an unknown key of NeDB are ignored, since a later version can write them, read as ${name}`, async function () {
        const lines = '{"$$unknown":1}\n{"a":1,"$$other":{"b":2}}\n{"$$deleted":true}\n{"$$date":1}\n{"$$indexRemoved":1}\n'
        const options = { corruptAlertThreshold: 0 }
        assert.deepEqual((await loadText(lines, options)).getAllData(), [])
        assert.sameDeepMembers((await loadText(toLines(makeDocs(2)) + lines + '{"$$unknown":1}', options)).getAllData(), makeDocs(2))
      })

      it(`Opens what a crash can leave behind, read as ${name}`, async function () {
        const options = { corruptAlertThreshold: 0 }
        for (const text of ['{"_id":"a","x', '{"_id":"a","x\r', '\uFEFF{"_id":"a","x']) {
          assert.deepEqual((await loadText(text, options)).getAllData(), [])
        }
        assert.deepEqual((await loadText('\0'.repeat(100), options)).getAllData(), [])
        assert.sameDeepMembers((await loadText(toLines(makeDocs(5)) + '\0'.repeat(100), options)).getAllData(), makeDocs(5))

        // It is a datafile if anything else could be read, whatever its last line looks like
        assert.sameDeepMembers((await loadText(toLines(makeDocs(5)) + 'garbage', options)).getAllData(), makeDocs(5))

        // A hook can return anything, so the start of the line says nothing
        const hooks = { afterSerialization: s => 'x' + s, beforeDeserialization: s => s.slice(1) }
        assert.deepEqual((await loadText('x{"_id":"a","x', { ...options, ...hooks })).getAllData(), [])
      })
    }

    it('Loads a datafile saved by a Windows editor', async function () {
      const text = '\uFEFF' + toLines(makeDocs(20)).replace(/\n/g, '\r\n')
      const db = await load(text, { corruptAlertThreshold: 0 })
      assert.sameDeepMembers(db.getAllData(), makeDocs(20))

      // Editors also leave blank lines
      for (const blanks of [text + '\r\n\r\n', '\uFEFF\r\n' + text.slice(1), '\uFEFF\n' + text.slice(1)]) {
        const db2 = await load(blanks, { corruptAlertThreshold: 0 })
        assert.sameDeepMembers(db2.getAllData(), makeDocs(20))
      }
      assert.deepEqual((await load('\uFEFF', { corruptAlertThreshold: 0 })).getAllData(), [])

      // Two such files joined
      const db3 = await load(text + '\uFEFF' + toLines([{ _id: 21 }]), { corruptAlertThreshold: 0 })
      assert.sameDeepMembers(db3.getAllData(), [...makeDocs(20), { _id: 21 }])
    })

    it('Documents are not lost or merged on reload whatever the type of their _id', async function () {
      const ids = ['7', 7, 0, '', false, new Date(1), new Date(2), { a: 1 }, { a: 2 }, '__proto__']
      const expected = ids.map(_id => _id === 0 ? { _id, updated: true } : { _id })

      await d.insertAsync([...ids, 'removed', new Date(3)].map(_id => ({ _id })))
      assert.equal(await d.removeAsync({ _id: { $in: ['removed', new Date(3)] } }, { multi: true }), 2)
      await d.updateAsync({ _id: 0 }, { $set: { updated: true } })

      const text = fs.readFileSync(testDb, 'utf8')
      for (const read of Object.values(readers)) assert.sameDeepMembers((await read(d, text)).data, expected)

      // The second load only sees what the first one kept when compacting
      const reloaded = new Datastore({ filename: testDb })
      await reloaded.loadDatabaseAsync()
      await reloaded.loadDatabaseAsync()
      assert.sameDeepMembers(reloaded.getAllData(), expected)
    })

    it('An error while reading is given to the callback', function () {
      const filename = 'workspace/unreadable.db'
      const child = spawnSync(process.execPath, ['-e', `
        const fs = require('fs')
        const Datastore = require('./lib/datastore')
        const db = new Datastore({ filename: '${filename}' })
        db.loadDatabase(err => {
          if (err) throw err
          fs.rmSync('${filename}')
          fs.mkdirSync('${filename}')
          db.loadDatabase(err => console.log(err.code))
        })
      `], { encoding: 'utf8', timeout: 8000 })
      fs.rmSync(filename, { recursive: true, force: true })

      assert.equal(child.stderr, '')
      assert.equal(child.stdout, 'EISDIR\n')
      assert.equal(child.status, 0)
    })

    describe('With hooks', function () {
      const as = s => 'before_' + s + '_after'
      const bd = s => {
        if (!s.startsWith('before_') || !s.endsWith('_after')) throw new Error('Not written by the other hook')
        return s.slice(7, -6)
      }
      const toHookedLines = docs => docs.map(doc => as(model.serialize(doc)) + '\n').join('')

      // Mocha ignores them, but they stop a normal process
      const unhandledRejections = []
      const onUnhandledRejection = reason => unhandledRejections.push(reason)

      beforeEach(function () {
        unhandledRejections.length = 0
        process.on('unhandledRejection', onUnhandledRejection)
      })

      afterEach(function () {
        process.off('unhandledRejection', onUnhandledRejection)
      })

      it('Hooks still run in parallel', async function () {
        let [running, most] = [0, 0]
        const beforeDeserialization = async s => {
          running += 1
          most = Math.max(most, running)
          await wait(1)
          running -= 1
          return s
        }
        const db = await load(toLines(makeDocs(50)), { afterSerialization: s => s, beforeDeserialization })
        assert.equal(most, 50)
        assert.equal(db.getAllData().length, 50)
      })

      it('Lines are applied in order, whichever hook ends first', async function () {
        const delays = [30, 1, 15]
        const text = toLines([{ _id: 1, v: 'old' }, { _id: 1, v: 'new' }, { _id: 2 }])
        const db = await load(text, {
          afterSerialization: s => s,
          beforeDeserialization: s => wait(delays.shift()).then(() => s),
          testSerializationHooks: false // The check would use up the delays
        })
        assert.sameDeepMembers(db.getAllData(), [{ _id: 1, v: 'new' }, { _id: 2 }])
      })

      it('Documents are kept if the hook returns a byte order mark at the start of a line', async function () {
        const xor = s => Array.from(s, c => String.fromCharCode(c.charCodeAt(0) ^ '{'.charCodeAt(0) ^ 0xFEFF)).join('')
        const options = { filename: testDb, afterSerialization: xor, beforeDeserialization: xor }

        const db = await load('', options)
        await db.insertAsync(makeDocs(20))
        assert.equal(fs.readFileSync(testDb, 'utf8')[0], '\uFEFF')

        for (let i = 0; i < 2; i++) {
          const reloaded = new Datastore(options)
          await reloaded.loadDatabaseAsync()
          assert.sameDeepMembers(reloaded.getAllData(), makeDocs(20))
        }
      })

      it('A byte order mark and carriage returns are accepted, whether the hook or an editor added them', async function () {
        const refusals = {
          throws: () => { throw new Error('Not written by the other hook') },
          rejects: async () => { throw new Error('Not written by the other hook') },
          'returns null': () => null
        }
        for (const hookMark of ['', '\uFEFF']) {
          for (const hookReturn of ['', '\r']) {
            for (const editorMark of ['', '\uFEFF']) {
              for (const editorReturn of ['', '\r']) {
                for (const [name, refuse] of Object.entries(refusals)) {
                  const [start, end] = [hookMark + '<', '>' + hookReturn]
                  const lines = makeDocs(20).map(doc => start + model.serialize(doc) + end + editorReturn + '\n')
                  const db = await load(editorMark + lines.join(''), {
                    afterSerialization: s => start + s + end,
                    beforeDeserialization: s => s.startsWith(start) && s.endsWith(end) ? s.slice(start.length, -end.length) : refuse(),
                    corruptAlertThreshold: 0
                  })
                  assert.sameDeepMembers(db.getAllData(), makeDocs(20), JSON.stringify({ hookMark, hookReturn, editorMark, editorReturn, name }))
                }
              }
            }
          }
        }
      })

      it('A line whose hook throws or rejects is corrupt', async function () {
        const text = toHookedLines(makeDocs(3)) + 'corrupt\n'
        const hooks = {
          sync: bd,
          async: async s => bd(s),
          // The last line fails long before the first one is done
          slow: async s => {
            const res = bd(s)
            await wait(20)
            return res
          }
        }
        for (const [name, beforeDeserialization] of Object.entries(hooks)) {
          const error = await load(text, { afterSerialization: as, beforeDeserialization }).catch(err => err)
          assert.deepEqual({ ...error }, { corruptionRate: 0.25, corruptItems: 1, dataLength: 4 }, name)
        }
        assert.deepEqual(unhandledRejections, [])
      })

      it('An error of the stream is the one reported, even if hooks are still running', async function () {
        const error = new Error('Disk failure')
        const stream = new Readable({ read () {} })
        stream.push('one\ntwo\n')
        setTimeout(() => stream.destroy(error), 5)

        const db = new Datastore({
          filename: testDb,
          afterSerialization: s => s,
          beforeDeserialization: s => wait(20).then(() => { throw new Error('Wrong key') })
        })
        assert.equal(await db.persistence.treatRawStreamAsync(stream).catch(err => err), error)
        await wait(30)
        assert.deepEqual(unhandledRejections, [])
      })
    })
  }) // ==== End of 'Reading the datafile' ==== //

  it('Can listen to compaction events', function (done) {
    d.on('compaction.done', function () {
      d.removeAllListeners('compaction.done') // Tidy up for next tests
      done()
    })

    d.compactDatafile()
  })

  describe('Serialization hooks', function () {
    const as = function (s) { return 'before_' + s + '_after' }
    const bd = function (s) { return s.substring(7, s.length - 6) }

    it('Declaring only one hook will throw an exception to prevent data loss', function (done) {
      const hookTestFilename = 'workspace/hookTest.db'
      fs.rm(hookTestFilename, { force: true }, function () {
        fs.writeFileSync(hookTestFilename, 'Some content', 'utf8');

        (function () {
          // eslint-disable-next-line no-new
          new Datastore({
            filename: hookTestFilename,
            autoload: true,
            afterSerialization: as
          })
        }).should.throw()

        // Data file left untouched
        fs.readFileSync(hookTestFilename, 'utf8').should.equal('Some content');

        (function () {
          // eslint-disable-next-line no-new
          new Datastore({
            filename: hookTestFilename,
            autoload: true,
            beforeDeserialization: bd
          })
        }).should.throw()

        // Data file left untouched
        fs.readFileSync(hookTestFilename, 'utf8').should.equal('Some content')

        done()
      })
    })

    it('Use serialization hook when persisting cached database or compacting', function (done) {
      const hookTestFilename = 'workspace/hookTest.db'
      fs.rm(hookTestFilename, { force: true }, function () {
        const d = new Datastore({
          filename: hookTestFilename,
          autoload: true,
          afterSerialization: as,
          beforeDeserialization: bd
        })

        d.insert({ hello: 'world' }, function () {
          d.update({ hello: 'world' }, { $set: { hello: 'earth' } }, {}, function () {
            d.ensureIndex({ fieldName: 'idefix' }, function () {
              const _data = withoutCheckLines(fs.readFileSync(hookTestFilename, 'utf8'), bd)
              const data = _data.split('\n')
              let doc0 = bd(data[0])
              let doc1 = bd(data[1])
              let idx = bd(data[2])

              data.length.should.equal(4)

              doc0 = model.deserialize(doc0)
              Object.keys(doc0).length.should.equal(2)
              doc0.hello.should.equal('world')

              doc1 = model.deserialize(doc1)
              Object.keys(doc1).length.should.equal(2)
              doc1.hello.should.equal('earth')

              doc0._id.should.equal(doc1._id)
              const _id = doc0._id

              idx = model.deserialize(idx)
              assert.deepStrictEqual(idx, { $$indexCreated: { fieldName: 'idefix' } })

              callbackify(() => d.persistence.persistCachedDatabaseAsync())(function () {
                const _data = withoutCheckLines(fs.readFileSync(hookTestFilename, 'utf8'), bd)
                const data = _data.split('\n')
                let doc0 = bd(data[0])
                let idx = bd(data[1])

                data.length.should.equal(3)

                doc0 = model.deserialize(doc0)
                Object.keys(doc0).length.should.equal(2)
                doc0.hello.should.equal('earth')

                doc0._id.should.equal(_id)

                idx = model.deserialize(idx)
                assert.deepStrictEqual(idx, { $$indexCreated: { fieldName: 'idefix', unique: false, sparse: false } })

                done()
              })
            })
          })
        })
      })
    })

    it('Deserialization hook is correctly used when loading data', function (done) {
      const hookTestFilename = 'workspace/hookTest.db'
      fs.rm(hookTestFilename, { force: true }, function () {
        const d = new Datastore({
          filename: hookTestFilename,
          autoload: true,
          afterSerialization: as,
          beforeDeserialization: bd
        })

        // eslint-disable-next-line n/handle-callback-err
        d.insert({ hello: 'world' }, function (err, doc) {
          const _id = doc._id
          d.insert({ yo: 'ya' }, function () {
            d.update({ hello: 'world' }, { $set: { hello: 'earth' } }, {}, function () {
              d.remove({ yo: 'ya' }, {}, function () {
                d.ensureIndex({ fieldName: 'idefix' }, function () {
                  const _data = withoutCheckLines(fs.readFileSync(hookTestFilename, 'utf8'), bd)
                  const data = _data.split('\n')

                  data.length.should.equal(6)

                  // Everything is deserialized correctly, including deletes and indexes
                  const d = new Datastore({
                    filename: hookTestFilename,
                    afterSerialization: as,
                    beforeDeserialization: bd
                  })
                  d.loadDatabase(function () {
                    // eslint-disable-next-line n/handle-callback-err
                    d.find({}, function (err, docs) {
                      docs.length.should.equal(1)
                      docs[0].hello.should.equal('earth')
                      docs[0]._id.should.equal(_id)

                      Object.keys(d.indexes).length.should.equal(2)
                      Object.keys(d.indexes).indexOf('idefix').should.not.equal(-1)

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

    const hooksDb = 'workspace/hooks/test.db'
    const mismatched = 'beforeDeserialization is not the reverse of afterSerialization, cautiously refusing to start NeDB to prevent dataloss'
    const lineBreak = 'afterSerialization must not return a line break, the document would be lost'
    const kinds = { sync: hook => hook, async: hook => async s => hook(s) }

    const removeHooksDb = () => fs.rmSync('workspace/hooks', { recursive: true, force: true })
    beforeEach(removeHooksDb)
    afterEach(removeHooksDb)

    const countingHooks = () => {
      const calls = { after: 0, before: 0 }
      return {
        calls,
        afterSerialization: s => { calls.after += 1; return as(s) },
        beforeDeserialization: s => { calls.before += 1; return bd(s) }
      }
    }

    // Puts a line break where a document has a |
    const breakingHooks = {
      afterSerialization: s => s.replace('|', '\n'),
      beforeDeserialization: s => s.replace('\n', '|')
    }

    for (const [kind, wrap] of Object.entries(kinds)) {
      it(`Loading refuses hooks that are not the reverse of one another, ${kind}`, async function () {
        const db = new Datastore({ filename: hooksDb, afterSerialization: wrap(as), beforeDeserialization: wrap(s => s) })
        await assertRejects(db.loadDatabaseAsync(), { message: mismatched })
        assert.isFalse(fs.existsSync('workspace/hooks'))
      })

      it(`Loading rejects with the error of a hook which fails, ${kind}`, async function () {
        const error = new Error('No key')
        const fail = wrap(() => { throw error })
        for (const hooks of [
          { afterSerialization: fail, beforeDeserialization: bd },
          { afterSerialization: as, beforeDeserialization: fail }
        ]) {
          const db = new Datastore({ filename: hooksDb, ...hooks })
          assert.strictEqual(await db.loadDatabaseAsync().catch(err => err), error)
          assert.isFalse(fs.existsSync('workspace/hooks'))
        }
      })
    }

    it('Loading does not change an existing datafile if the hooks don\'t match', async function () {
      const text = as(model.serialize({ _id: '1' })) + '\n'
      fs.mkdirSync('workspace/hooks')
      fs.writeFileSync(hooksDb, text)
      const db = new Datastore({ filename: hooksDb, afterSerialization: as, beforeDeserialization: s => s })
      await assertRejects(db.loadDatabaseAsync(), { message: mismatched })
      assert.equal(fs.readFileSync(hooksDb, 'utf8'), text)
      assert.deepEqual(db.getAllData(), [])
    })

    it('After a check which failed, calls keep waiting and the next load checks again', async function () {
      let key = 'wrong'
      const db = new Datastore({
        filename: hooksDb,
        afterSerialization: as,
        beforeDeserialization: s => key === 'wrong' ? s : bd(s)
      })
      let inserted = false
      const insert = db.insertAsync({ _id: '1' }).then(() => { inserted = true })

      await assertRejects(db.loadDatabaseAsync(), { message: mismatched })
      await assertRejects(db.loadDatabaseAsync(), { message: mismatched })
      assert.isFalse(inserted)

      key = 'right'
      await db.loadDatabaseAsync()
      await insert
      assert.equal(withoutCheckLines(fs.readFileSync(hooksDb, 'utf8'), bd), as(model.serialize({ _id: '1' })) + '\n')
    })

    it('testSerializationHooks: false skips the check', async function () {
      const db = new Datastore({ filename: hooksDb, afterSerialization: as, beforeDeserialization: s => s, testSerializationHooks: false })
      await db.loadDatabaseAsync()
    })

    it('In-memory datastores skip the check', async function () {
      const hooks = countingHooks()
      const db = new Datastore({ inMemoryOnly: true, ...hooks })
      await db.loadDatabaseAsync()
      assert.deepEqual(hooks.calls, { after: 0, before: 0 })
    })

    it('The check runs once per datastore', async function () {
      const hooks = countingHooks()
      const db = new Datastore({ filename: hooksDb, ...hooks })
      await db.loadDatabaseAsync()
      assert.deepEqual(hooks.calls, { after: 29, before: 29 })
      await db.loadDatabaseAsync()
      assert.deepEqual(hooks.calls, { after: 29, before: 29 })
      await db.insertAsync({ a: 1 })
      assert.deepEqual(hooks.calls, { after: 31, before: 29 }) // The document and the check line
    })

    it('A save fails if the hook returns a line break', async function () {
      const db = new Datastore({ filename: hooksDb, ...breakingHooks })
      await db.loadDatabaseAsync()
      await db.insertAsync({ _id: '1' })
      const text = fs.readFileSync(hooksDb, 'utf8')

      await assertRejects(db.insertAsync({ t: 'a|b' }), { message: lineBreak })
      await assertRejects(db.insertAsync([{ _id: '2' }, { t: 'a|b' }]), { message: lineBreak })
      await assertRejects(db.updateAsync({ _id: '1' }, { $set: { t: 'a|b' } }), { message: lineBreak })
      assert.deepEqual(await db.findAsync({}), [{ _id: '1' }])
      assert.equal(fs.readFileSync(hooksDb, 'utf8'), text)
    })

    it('A compaction fails and changes nothing if the hook returns a line break', async function () {
      let broken = false
      const db = new Datastore({
        filename: hooksDb,
        afterSerialization: s => broken ? breakingHooks.afterSerialization(s) : s,
        beforeDeserialization: breakingHooks.beforeDeserialization
      })
      await db.loadDatabaseAsync()
      await db.insertAsync([{ _id: '1' }, { _id: '2', t: 'a|b' }])
      const text = fs.readFileSync(hooksDb, 'utf8')

      broken = true
      await assertRejects(db.compactDatafileAsync(), { message: lineBreak })
      await assertRejects(db.loadDatabaseAsync(), { message: lineBreak })
      assert.equal(fs.readFileSync(hooksDb, 'utf8'), text)
      assert.isFalse(fs.existsSync(hooksDb + '~'))
      assert.equal(db.getAllData().length, 2)
    })

    it('A hook can return other line breaks, or something which only converts to a string', async function () {
      const hooks = {
        afterSerialization: s => ({ toString: () => '\r\u2028' + s }),
        beforeDeserialization: s => String(s).slice(2)
      }
      const db = new Datastore({ filename: hooksDb, ...hooks })
      await db.loadDatabaseAsync()
      await db.insertAsync({ _id: '1' })
      await db.compactDatafileAsync()

      const reloaded = new Datastore({ filename: hooksDb, corruptAlertThreshold: 0, ...hooks })
      await reloaded.loadDatabaseAsync()
      assert.deepEqual(reloaded.getAllData(), [{ _id: '1' }])
    })
  }) // ==== End of 'Serialization hooks' ==== //

  describe('Prevent dataloss when persisting data', function () {
    it('Creating a datastore with in memory as true and a bad filename wont cause an error', function () {
      // eslint-disable-next-line no-new
      new Datastore({ filename: 'workspace/bad.db~', inMemoryOnly: true })
    })

    it('Creating a persistent datastore with a bad filename will cause an error', function () {
      // eslint-disable-next-line no-new
      (function () { new Datastore({ filename: 'workspace/bad.db~' }) }).should.throw()
    })

    it('If no file stat, ensureDatafileIntegrity creates an empty datafile', function (done) {
      const p = new Persistence({ db: { inMemoryOnly: false, filename: 'workspace/it.db' } })

      if (fs.existsSync('workspace/it.db')) { fs.unlinkSync('workspace/it.db') }
      if (fs.existsSync('workspace/it.db~')) { fs.unlinkSync('workspace/it.db~') }

      fs.existsSync('workspace/it.db').should.equal(false)
      fs.existsSync('workspace/it.db~').should.equal(false)

      callbackify(storage.ensureDatafileIntegrityAsync)(p.filename, function (err) {
        assert.isNull(err)

        fs.existsSync('workspace/it.db').should.equal(true)
        fs.existsSync('workspace/it.db~').should.equal(false)

        fs.readFileSync('workspace/it.db', 'utf8').should.equal('')

        done()
      })
    })

    it('If only datafile stat, ensureDatafileIntegrity will use it', function (done) {
      const p = new Persistence({ db: { inMemoryOnly: false, filename: 'workspace/it.db' } })

      if (fs.existsSync('workspace/it.db')) { fs.unlinkSync('workspace/it.db') }
      if (fs.existsSync('workspace/it.db~')) { fs.unlinkSync('workspace/it.db~') }

      fs.writeFileSync('workspace/it.db', 'something', 'utf8')

      fs.existsSync('workspace/it.db').should.equal(true)
      fs.existsSync('workspace/it.db~').should.equal(false)

      callbackify(storage.ensureDatafileIntegrityAsync)(p.filename, function (err) {
        assert.isNull(err)

        fs.existsSync('workspace/it.db').should.equal(true)
        fs.existsSync('workspace/it.db~').should.equal(false)

        fs.readFileSync('workspace/it.db', 'utf8').should.equal('something')

        done()
      })
    })

    it('If temp datafile stat and datafile doesnt, ensureDatafileIntegrity will use it (cannot happen except upon first use)', function (done) {
      const p = new Persistence({ db: { inMemoryOnly: false, filename: 'workspace/it.db' } })

      if (fs.existsSync('workspace/it.db')) { fs.unlinkSync('workspace/it.db') }
      if (fs.existsSync('workspace/it.db~')) { fs.unlinkSync('workspace/it.db~~') }

      fs.writeFileSync('workspace/it.db~', 'something', 'utf8')

      fs.existsSync('workspace/it.db').should.equal(false)
      fs.existsSync('workspace/it.db~').should.equal(true)

      callbackify(storage.ensureDatafileIntegrityAsync)(p.filename, function (err) {
        assert.isNull(err)

        fs.existsSync('workspace/it.db').should.equal(true)
        fs.existsSync('workspace/it.db~').should.equal(false)

        fs.readFileSync('workspace/it.db', 'utf8').should.equal('something')

        done()
      })
    })

    // Technically it could also mean the write was successful but the rename wasn't, but there is in any case no guarantee that the data in the temp file is whole so we have to discard the whole file
    it('If both temp and current datafiles exist, ensureDatafileIntegrity will use the datafile, as it means that the write of the temp file failed', function (done) {
      const theDb = new Datastore({ filename: 'workspace/it.db' })

      if (fs.existsSync('workspace/it.db')) { fs.unlinkSync('workspace/it.db') }
      if (fs.existsSync('workspace/it.db~')) { fs.unlinkSync('workspace/it.db~') }

      fs.writeFileSync('workspace/it.db', '{"_id":"0","hello":"world"}', 'utf8')
      fs.writeFileSync('workspace/it.db~', '{"_id":"0","hello":"other"}', 'utf8')

      fs.existsSync('workspace/it.db').should.equal(true)
      fs.existsSync('workspace/it.db~').should.equal(true)

      callbackify(storage.ensureDatafileIntegrityAsync)(theDb.persistence.filename, function (err) {
        assert.isNull(err)

        fs.existsSync('workspace/it.db').should.equal(true)
        fs.existsSync('workspace/it.db~').should.equal(true)

        fs.readFileSync('workspace/it.db', 'utf8').should.equal('{"_id":"0","hello":"world"}')

        theDb.loadDatabase(function (err) {
          assert.isNull(err)
          theDb.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(1)
            docs[0].hello.should.equal('world')
            fs.existsSync('workspace/it.db').should.equal(true)
            fs.existsSync('workspace/it.db~').should.equal(false)
            done()
          })
        })
      })
    })

    it('persistCachedDatabase should update the contents of the datafile and leave a clean state', function (done) {
      expectWarnings(d)
      d.insert({ hello: 'world' }, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(1)

          if (fs.existsSync(testDb)) { fs.unlinkSync(testDb) }
          if (fs.existsSync(testDb + '~')) { fs.unlinkSync(testDb + '~') }
          fs.existsSync(testDb).should.equal(false)

          fs.writeFileSync(testDb + '~', 'something', 'utf8')
          fs.existsSync(testDb + '~').should.equal(true)

          callbackify(() => d.persistence.persistCachedDatabaseAsync())(function (err) {
            const contents = withoutCheckLines(fs.readFileSync(testDb, 'utf8'))
            assert.isNull(err)
            fs.existsSync(testDb).should.equal(true)
            fs.existsSync(testDb + '~').should.equal(false)
            if (!contents.match(/^{"hello":"world","_id":"[0-9a-zA-Z]{16}"}\n$/)) {
              throw new Error('Datafile contents not as expected')
            }
            done()
          })
        })
      })
    })

    it('After a persistCachedDatabase, there should be no temp or old filename', function (done) {
      expectWarnings(d)
      d.insert({ hello: 'world' }, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(1)

          if (fs.existsSync(testDb)) { fs.unlinkSync(testDb) }
          if (fs.existsSync(testDb + '~')) { fs.unlinkSync(testDb + '~') }
          fs.existsSync(testDb).should.equal(false)
          fs.existsSync(testDb + '~').should.equal(false)

          fs.writeFileSync(testDb + '~', 'bloup', 'utf8')
          fs.existsSync(testDb + '~').should.equal(true)

          callbackify(() => d.persistence.persistCachedDatabaseAsync())(function (err) {
            const contents = withoutCheckLines(fs.readFileSync(testDb, 'utf8'))
            assert.isNull(err)
            fs.existsSync(testDb).should.equal(true)
            fs.existsSync(testDb + '~').should.equal(false)
            if (!contents.match(/^{"hello":"world","_id":"[0-9a-zA-Z]{16}"}\n$/)) {
              throw new Error('Datafile contents not as expected')
            }
            done()
          })
        })
      })
    })

    it('persistCachedDatabase should update the contents of the datafile and leave a clean state even if there is a temp datafile', function (done) {
      expectWarnings(d)
      d.insert({ hello: 'world' }, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(1)

          if (fs.existsSync(testDb)) { fs.unlinkSync(testDb) }
          fs.writeFileSync(testDb + '~', 'blabla', 'utf8')
          fs.existsSync(testDb).should.equal(false)
          fs.existsSync(testDb + '~').should.equal(true)

          callbackify(() => d.persistence.persistCachedDatabaseAsync())(function (err) {
            const contents = withoutCheckLines(fs.readFileSync(testDb, 'utf8'))
            assert.isNull(err)
            fs.existsSync(testDb).should.equal(true)
            fs.existsSync(testDb + '~').should.equal(false)
            if (!contents.match(/^{"hello":"world","_id":"[0-9a-zA-Z]{16}"}\n$/)) {
              throw new Error('Datafile contents not as expected')
            }
            done()
          })
        })
      })
    })

    it('persistCachedDatabase should update the contents of the datafile and leave a clean state even if there is a temp datafile', function (done) {
      const dbFile = 'workspace/test2.db'

      if (fs.existsSync(dbFile)) { fs.unlinkSync(dbFile) }
      if (fs.existsSync(dbFile + '~')) { fs.unlinkSync(dbFile + '~') }

      const theDb = new Datastore({ filename: dbFile })

      theDb.loadDatabase(function (err) {
        const contents = fs.readFileSync(dbFile, 'utf8')
        assert.isNull(err)
        fs.existsSync(dbFile).should.equal(true)
        fs.existsSync(dbFile + '~').should.equal(false)
        if (contents !== '') {
          throw new Error('Datafile contents not as expected')
        }
        done()
      })
    })

    it('Persistence works as expected when everything goes fine', function (done) {
      const dbFile = 'workspace/test2.db'
      let theDb, theDb2, doc1, doc2

      waterfall([
        apply(fs.rm, dbFile, { force: true }),
        apply(fs.rm, dbFile + '~', { force: true }),
        function (cb) {
          theDb = new Datastore({ filename: dbFile })
          theDb.loadDatabase(cb)
        },
        function (cb) {
          theDb.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(0)
            return cb()
          })
        },
        function (cb) {
          theDb.insert({ a: 'hello' }, function (err, _doc1) {
            assert.isNull(err)
            doc1 = _doc1
            theDb.insert({ a: 'world' }, function (err, _doc2) {
              assert.isNull(err)
              doc2 = _doc2
              return cb()
            })
          })
        },
        function (cb) {
          theDb.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(2)
            docs.find(function (item) { return item._id === doc1._id }).a.should.equal('hello')
            docs.find(function (item) { return item._id === doc2._id }).a.should.equal('world')
            return cb()
          })
        },
        function (cb) {
          theDb.loadDatabase(cb)
        },
        function (cb) { // No change
          theDb.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(2)
            docs.find(function (item) { return item._id === doc1._id }).a.should.equal('hello')
            docs.find(function (item) { return item._id === doc2._id }).a.should.equal('world')
            return cb()
          })
        },
        function (cb) {
          fs.existsSync(dbFile).should.equal(true)
          fs.existsSync(dbFile + '~').should.equal(false)
          return cb()
        },
        function (cb) {
          theDb2 = new Datastore({ filename: dbFile })
          theDb2.loadDatabase(cb)
        },
        function (cb) { // No change in second db
          theDb2.find({}, function (err, docs) {
            assert.isNull(err)
            docs.length.should.equal(2)
            docs.find(function (item) { return item._id === doc1._id }).a.should.equal('hello')
            docs.find(function (item) { return item._id === doc2._id }).a.should.equal('world')
            return cb()
          })
        },
        function (cb) {
          fs.existsSync(dbFile).should.equal(true)
          fs.existsSync(dbFile + '~').should.equal(false)
          return cb()
        }
      ], done)
    })

    // The child process will load the database with the given datafile, but the fs.writeFile function
    // is rewritten to crash the process before it finished (after 5000 bytes), to ensure data was not lost
    it('If system crashes during a loadDatabase, the former version is not lost', function (done) {
      const N = 500
      let toWrite = ''
      let i
      let docI

      // Ensuring the state is clean
      if (fs.existsSync('workspace/lac.db')) { fs.unlinkSync('workspace/lac.db') }
      if (fs.existsSync('workspace/lac.db~')) { fs.unlinkSync('workspace/lac.db~') }

      // Creating a db file with 150k records (a bit long to load)
      for (i = 0; i < N; i += 1) {
        toWrite += model.serialize({ _id: 'anid_' + i, hello: 'world' }) + '\n'
      }
      fs.writeFileSync('workspace/lac.db', toWrite, 'utf8')

      const datafileLength = fs.readFileSync('workspace/lac.db', 'utf8').length

      assert(datafileLength > 5000)

      // Loading it in a separate process that we will crash before finishing the loadDatabase
      fork('test_lac/loadAndCrash.test').on('exit', function (code) {
        code.should.equal(1) // See test_lac/loadAndCrash.test.js

        fs.existsSync('workspace/lac.db').should.equal(true)
        fs.existsSync('workspace/lac.db~').should.equal(true)
        fs.readFileSync('workspace/lac.db', 'utf8').length.should.equal(datafileLength)
        fs.readFileSync('workspace/lac.db~', 'utf8').length.should.equal(5000)

        // Reload database without a crash, check that no data was lost and fs state is clean (no temp file)
        const db = new Datastore({ filename: 'workspace/lac.db' })
        db.loadDatabase(function (err) {
          assert.isNull(err)

          fs.existsSync('workspace/lac.db').should.equal(true)
          fs.existsSync('workspace/lac.db~').should.equal(false)
          withoutCheckLines(fs.readFileSync('workspace/lac.db', 'utf8')).length.should.equal(datafileLength)

          // eslint-disable-next-line n/handle-callback-err
          db.find({}, function (err, docs) {
            docs.length.should.equal(N)
            for (i = 0; i < N; i += 1) {
              docI = docs.find(function (d) { return d._id === 'anid_' + i })
              assert.isDefined(docI)
              assert.deepStrictEqual({ hello: 'world', _id: 'anid_' + i }, docI)
            }
            return done()
          })
        })
      })
    })

    // Not run on Windows as there is no clean way to set maximum file descriptors. Not an issue as the code itself is tested.
    it('Cannot cause EMFILE errors by opening too many file descriptors', function (done) {
      this.timeout(5000)
      if (process.platform === 'win32' || process.platform === 'win64') { return done() }
      execFile('test_lac/openFdsLaunch.sh', function (err, stdout, stderr) {
        if (err) { return done(err) }

        // The subprocess will not output anything to stdout unless part of the test fails
        if (stdout.length !== 0) {
          return done(stdout)
        } else {
          return done()
        }
      })
    })
  }) // ==== End of 'Prevent dataloss when persisting data' ====

  const base64 = {
    afterSerialization: line => Buffer.from(line).toString('base64'),
    beforeDeserialization: line => Buffer.from(line, 'base64').toString()
  }
  const checksumOf = line => zlib.crc32(line).toString(16).padStart(8, '0')
  const withCheckLine = (kind, lines) => [JSON.stringify({ [kind]: lines.map(checksumOf) }), ...lines, ''].join('\n')

  describe('Writing check lines', function () {
    const { appendFileAsync, crashSafeWriteFileLinesAsync } = storage

    afterEach(function () { Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync }) })

    const read = () => fs.readFileSync(testDb, 'utf8')
    const makeDocs = count => Array.from({ length: count }, (_, i) => ({ _id: `id${i}` }))
    const open = async options => {
      const db = new Datastore({ filename: testDb, ...options })
      await db.loadDatabaseAsync()
      return db
    }

    it('Every save starts with a check line, and is written at once', async function () {
      const appended = []
      storage.appendFileAsync = (filename, data, options) => {
        appended.push(data)
        return appendFileAsync(filename, data, options)
      }
      await d.insertAsync([{ _id: '1', a: 1 }, { _id: '2', a: 1 }])
      await d.updateAsync({ a: 1 }, { $set: { a: 2 } }, { multi: true })
      await d.removeAsync({ _id: '1' })
      await d.ensureIndexAsync({ fieldName: 'a' })
      await d.removeIndexAsync('a')
      await d.updateAsync({ _id: 'unknown' }, { $set: { a: 2 } })

      const saves = [
        ['{"_id":"1","a":1}', '{"_id":"2","a":1}'],
        ['{"_id":"1","a":2}', '{"_id":"2","a":2}'],
        ['{"$$deleted":true,"_id":"1"}'],
        ['{"$$indexCreated":{"fieldName":"a"}}'],
        ['{"$$indexRemoved":"a"}']
      ].map(lines => withCheckLine('$$batch', lines))
      assert.deepEqual(appended, saves)
      assert.equal(read(), saves.join(''))
      assert.deepEqual((await open({ corruptAlertThreshold: 0 })).getAllData(), [{ _id: '2', a: 2 }])
    })

    it('A rewrite has a check line for every 1,000 lines', async function () {
      const expected = () => {
        const indexLines = Object.keys(d.indexes).slice(1).map(name => model.serialize({ $$indexCreated: d._getIndexOptions(name) }))
        const lines = [...d.getAllData().map(doc => model.serialize(doc)), ...indexLines]
        const blocks = []
        for (let i = 0; i < lines.length; i += 1000) blocks.push(lines.slice(i, i + 1000))
        return { sizes: blocks.map(block => block.length), contents: blocks.map(block => withCheckLine('$$block', block)).join('') }
      }

      await d.insertAsync(makeDocs(1000))
      await d.compactDatafileAsync()
      assert.deepEqual(expected().sizes, [1000])
      assert.equal(read(), expected().contents)

      await d.insertAsync(Array.from({ length: 1500 }, (_, i) => ({ _id: `é${i}` })))
      await d.ensureIndexAsync({ fieldName: 'a' })
      await d.compactDatafileAsync()
      assert.deepEqual(expected().sizes, [1000, 1000, 501])
      assert.equal(read(), expected().contents)

      d = await open({ corruptAlertThreshold: 0 })
      assert.lengthOf(d.getAllData(), 2500)
      assert.equal(read(), expected().contents)
    })

    // The longest string has about 500 million characters, which 1,000 documents can exceed
    for (const character of ['x', 'é']) {
      it(`Large documents make blocks of fewer lines, which depends on their characters and not on their bytes, ${character}`, async function () {
        const text = character.repeat(6 * 1024 * 1024)
        for (let i = 0; i < 4; i += 1) await d.insertAsync({ _id: `${i}`, text })
        await d.compactDatafileAsync()
        const lines = d.getAllData().map(doc => model.serialize(doc))
        assert.isTrue(read() === withCheckLine('$$block', lines.slice(0, 3)) + withCheckLine('$$block', lines.slice(3)))
      })
    }

    it('The bytes of the datafile do not depend on how long the lines are', async function () {
      const texts = ['', 'a', 'é€😀\u2028', 'a'.repeat(1000), 'é'.repeat(460), '€'.repeat(70000), 'b', '', '😀a'.repeat(3000), 'c'.repeat(200000)]
      for (let length = 470; length < 500; length += 1) texts.push('d'.repeat(length), 'é'.repeat(length))
      const docs = texts.map((text, i) => ({ _id: `${i}`, text }))
      // In JSON, half a surrogate pair is escaped, but a hook can return one. It is written as U+FFFD
      const halves = { afterSerialization: line => `\udc00${line}\ud800`, beforeDeserialization: line => line.slice(1, -1) }

      for (const hooks of [{}, base64, halves]) {
        const toLine = hooks.afterSerialization ?? (line => line)
        const toBytes = (kind, docs) => {
          const lines = docs.map(doc => toLine(model.serialize(doc)))
          return Buffer.from([toLine(JSON.stringify({ [kind]: lines.map(checksumOf) })), ...lines, ''].join('\n'))
        }
        fs.rmSync(testDb, { force: true })
        const db = await open(hooks)

        let expected = Buffer.alloc(0)
        for (const saved of [docs, [{ _id: 'long', text: texts[3] }], [{ _id: 'short' }]]) {
          await db.insertAsync(saved)
          expected = Buffer.concat([expected, toBytes('$$batch', saved)])
          assert.isTrue(fs.readFileSync(testDb).equals(expected))
        }
        for (const saved of [[{ _id: 'long2', text: texts[3] }], [{ _id: 'short2' }]]) {
          db.persistence._hasUnfinishedLine = true // Then a line feed comes first
          await db.insertAsync(saved)
          expected = Buffer.concat([expected, Buffer.from('\n'), toBytes('$$batch', saved)])
          assert.isTrue(fs.readFileSync(testDb).equals(expected))
        }

        await db.compactDatafileAsync()
        assert.isTrue(fs.readFileSync(testDb).equals(toBytes('$$block', db.getAllData())))
        assert.lengthOf((await open({ ...hooks, corruptAlertThreshold: 0 })).getAllData(), docs.length + 4)
      }
    })

    it('An empty datastore is an empty file', async function () {
      await d.insertAsync({ _id: '1' })
      await d.removeAsync({ _id: '1' })
      await d.compactDatafileAsync()
      assert.equal(read(), '')
    })

    for (const [kind, wrap] of [['sync', hook => hook], ['async', hook => async line => hook(line)]]) {
      it(`Check lines go through the hooks, after the lines they are for, ${kind}`, async function () {
        const given = []
        const hooks = {
          afterSerialization: wrap(line => { given.push(line); return base64.afterSerialization(line) }),
          beforeDeserialization: wrap(base64.beforeDeserialization)
        }
        const db = await open(hooks)
        given.length = 0
        const lines = ['{"_id":"1"}', '{"_id":"2"}'].map(base64.afterSerialization)

        for (const [kind, run] of [['$$batch', () => db.insertAsync([{ _id: '1' }, { _id: '2' }])], ['$$block', () => db.compactDatafileAsync()]]) {
          await run()
          const checkLine = JSON.stringify({ [kind]: lines.map(checksumOf) })
          assert.deepEqual(given, ['{"_id":"1"}', '{"_id":"2"}', checkLine])
          assert.equal(read(), [base64.afterSerialization(checkLine), ...lines, ''].join('\n'))
          given.length = 0
        }
        assert.notInclude(read(), '$$')
        assert.lengthOf((await open({ ...hooks, corruptAlertThreshold: 0 })).getAllData(), 2)
      })
    }

    it('A save or compaction fails and changes nothing if the hook fails for the check line', async function () {
      let problem = null
      const db = await open({
        afterSerialization: line => {
          if (!problem || !line.startsWith('{"$$b')) return line
          if (problem instanceof Error) throw problem
          return problem
        },
        beforeDeserialization: line => line
      })
      await db.insertAsync({ _id: '1' })
      const contents = read()
      for (const [value, message] of [[new Error('No key'), 'No key'], ['two\nlines', /must not return a line break/]]) {
        problem = value
        await assertRejects(db.insertAsync({ _id: '2' }), message)
        await assertRejects(db.compactDatafileAsync(), message)
        assert.equal(read(), contents)
        assert.isFalse(fs.existsSync(testDb + '~'))
        assert.deepEqual(db.getAllData(), [{ _id: '1' }])
      }
    })

    it('A compaction reports an error if the hook fails without a reason', async function () {
      let fail = null
      const db = await open({ afterSerialization: line => fail ? fail() : line, beforeDeserialization: line => line })
      await db.insertAsync({ _id: '1' })
      let reason
      fail = () => Promise.reject(reason)
      const error = await new Promise(resolve => { db.compactDatafile(resolve) })
      assert.equal(error.code, 'ERR_FALSY_VALUE_REJECTION')
    })

    it('A rewrite does not hold the whole file in memory', async function () {
      let serialized = 0
      const db = await open({ afterSerialization: line => { serialized += 1; return line }, beforeDeserialization: line => line })
      await db.insertAsync(makeDocs(5000))

      serialized = 0
      storage.crashSafeWriteFileLinesAsync = async (filename, lines) => {
        const pieces = lines[Symbol.asyncIterator]()
        for (const expected of [1001, 2002]) {
          await pieces.next()
          await new Promise(resolve => setImmediate(resolve)) // The disk needs time for it
          assert.equal(serialized, expected)
        }
      }
      await db.compactDatafileAsync()
    })

    it('If the hook fails during a rewrite, the datafile stays', async function () {
      let calls = -Infinity
      const db = await open({
        afterSerialization: async line => {
          calls += 1
          if (calls === 1500) throw new Error('No key')
          return line
        },
        beforeDeserialization: line => line
      })
      await db.insertAsync(makeDocs(2500))
      const contents = read()
      for (const run of [() => db.compactDatafileAsync(), () => db.loadDatabaseAsync()]) {
        calls = 0
        await assertRejects(run(), 'No key')
        assert.equal(read(), contents)
        assert.isFalse(fs.existsSync(testDb + '~'))
        assert.lengthOf(db.getAllData(), 2500)
      }
      await db.compactDatafileAsync()
      assert.lengthOf(withoutCheckLines(read()).split('\n'), 2501)
    })

    it('crashSafeWriteFileLinesAsync ends each item with a line feed, also those of an async iterable', async function () {
      const lines = async function * () {
        yield 'a\nb'
        yield 'é\ud800'
      }
      await storage.crashSafeWriteFileLinesAsync(testDb, lines())
      assert.equal(read(), 'a\nb\né\uFFFD\n')
      await storage.crashSafeWriteFileLinesAsync(testDb, ['c', 'd'])
      assert.equal(read(), 'c\nd\n')
      for (const nothing of [[], (async function * () {})()]) {
        await storage.crashSafeWriteFileLinesAsync(testDb, nothing)
        assert.equal(read(), '')
      }
    })

    it('crashSafeWriteFileLinesAsync also writes the rest if the system writes only a part at a time', async function () {
      const { open } = fs.promises
      fs.promises.open = async (...args) => {
        const handle = await open(...args)
        const write = handle.write.bind(handle)
        handle.write = async buffer => write(buffer.subarray(0, 3))
        return handle
      }
      try {
        await storage.crashSafeWriteFileLinesAsync(testDb, ['a line', Buffer.from('é€😀'), '', 'b'])
      } finally {
        fs.promises.open = open
      }
      assert.equal(read(), 'a line\né€😀\n\nb\n')
    })

    for (const failsIn of ['write', 'the hook', 'close']) {
      it(`A rewrite which fails in ${failsIn} closes its file, and reports the first error`, async function () {
        const openFile = fs.promises.open
        const errors = Object.fromEntries(['write', 'the hook', 'close'].map(name => [name, new Error(name)]))
        let isRewriting = false
        const db = await open({
          afterSerialization: line => {
            if (isRewriting && failsIn === 'the hook') throw errors[failsIn]
            return line
          },
          beforeDeserialization: line => line
        })
        await db.insertAsync({ _id: '1' })
        const contents = read()

        for (const closeFails of failsIn === 'close' ? [true] : [false, true]) {
          let file
          fs.promises.open = async (name, flags, ...args) => {
            const handle = await openFile(name, flags, ...args)
            if (name !== testDb + '~' || flags !== 'wx') return handle
            file = handle
            isRewriting = true
            if (failsIn === 'write') handle.write = async () => { throw errors.write }
            const close = handle.close.bind(handle)
            handle.close = async () => {
              await close()
              if (closeFails) throw errors.close
            }
            return handle
          }
          try {
            assert.strictEqual(await db.compactDatafileAsync().catch(err => err), errors[failsIn])
          } finally {
            fs.promises.open = openFile
            isRewriting = false
          }
          assert.equal(file.fd, -1) // It is closed
          assert.equal(read(), contents)
          assert.isFalse(fs.existsSync(testDb + '~'))
        }
      })
    }
  })

  describe('Reading check lines', function () {
    const { crashSafeWriteFileLinesAsync, isUnchangedAsync, readFileStream } = storage

    afterEach(function () {
      Object.assign(storage, { crashSafeWriteFileLinesAsync, isUnchangedAsync, readFileStream })
      sinon.restore()
    })

    const blockDocs = [{ _id: 'k1', name: 'Ada' }, { _id: 'k2', name: 'Grace' }, { _id: 'k3', name: 'Zoë' }]
    const single = { _id: 'k4', name: 'Alan' }
    const batchDocs = [{ _id: 'k5', name: 'Edsger' }, { _id: 'k6', name: 'Barbara' }, { _id: 'k7', name: 'Tony' }]
    const allDocs = [...blockDocs, single, ...batchDocs]
    const linesOf = docs => docs.map(doc => model.serialize(doc))
    const saves = [['$$block', blockDocs], ['$$batch', [single]], ['$$batch', batchDocs]]
    const toFile = (saves, write = line => line) => saves.map(([kind, docs]) => {
      const lines = linesOf(docs).map(write)
      return [write(JSON.stringify({ [kind]: lines.map(checksumOf) })), ...lines, ''].join('\n')
    }).join('')
    const small = toFile(saves)

    // Loads a file, and gives the documents or the error, and the warnings. They come from timers, which run in their order
    const load = async (contents, options) => {
      fs.writeFileSync(testDb, contents)
      const db = new Datastore({ filename: testDb, ...options })
      const warnings = []
      db.on('warning', warning => warnings.push(warning))
      const error = await db.loadDatabaseAsync().then(() => null, err => err)
      await new Promise(resolve => setTimeout(resolve, 0))
      return { db, docs: db.getAllData(), error, warnings, types: warnings.map(({ type }) => type) }
    }

    it('What NeDB has written is read without a warning', async function () {
      assert.equal(small.split('\n').length, 11)
      for (const text of ['', small, small.slice(0, -1)]) {
        const { docs, warnings } = await load(text, { corruptAlertThreshold: 0 })
        assert.deepEqual(docs, text ? allDocs : [])
        assert.deepEqual(warnings, [])
      }
    })

    // What has to be there if `contents`, which holds `saves`, is cut after some bytes, and then has zero bytes
    const expectedAfterCut = (contents, length, nbZeros, { hasHooks = false } = {}) => {
      // Where each line ends, without its line feed
      const ends = []
      for (let end = contents.indexOf('\n'); end !== -1; end = contents.indexOf('\n', end + 1)) ends.push(end)
      // Base64 can be read without the `=` at its end
      const isReadable = end => length >= end - /=*$/.exec(contents.toString('latin1', 0, end))[0].length
      const [blockCheckLine, k1, k2, k3, , k4, , , , k7] = ends

      const nbDocs = length >= k7 ? 7 : length >= k4 ? 4 : [k1, k2, k3].filter(isReadable).length
      // A complete file can end here, with or without its last line feed
      const isComplete = nbZeros === 0 && (length === 0 || [k3, k4, k7].some(end => [end, end + 1].includes(length)))
      // Base64 also ignores zero bytes
      const isBlockStarted = length > blockCheckLine || (isReadable(blockCheckLine) && (nbZeros === 0 || hasHooks))
      const isBlockCut = isBlockStarted && length < k3
      return { docs: allDocs.slice(0, nbDocs), types: isComplete ? [] : [isBlockCut ? 'damaged' : 'incomplete-save'] }
    }

    it('Cut at any byte, a file opens without a part of a save', async function () {
      this.timeout(60000)
      const contents = Buffer.from(small)
      for (let length = 0; length <= contents.length; length += 1) {
        const text = contents.subarray(0, length)
        const { docs, error, types } = await load(text)
        assert.isNull(error)
        assert.deepEqual({ docs, types }, expectedAfterCut(contents, length, 0), `${length} bytes`)

        // What was left out is in the copy
        const copies = findCopies(testDb)
        assert.lengthOf(copies, types.length)
        for (const copy of copies) assert.isTrue(fs.readFileSync(copy).equals(text))
        removeCopies(testDb)
      }
    })

    for (const [name, hooks] of [['without hooks', {}], ['with hooks for Base64', base64]]) {
      it(`The same with zero bytes at the end, and with corruptAlertThreshold 0, ${name}`, async function () {
        this.timeout(60000)
        const contents = Buffer.from(toFile(saves, hooks.afterSerialization))
        const strict = new Datastore({ filename: testDb, corruptAlertThreshold: 0, ...hooks }).persistence
        const lenient = new Datastore({ filename: testDb, ...hooks }).persistence
        for (let length = 0; length <= contents.length; length += 1) {
          for (const nbZeros of [0, 1, 50]) {
            const text = contents.subarray(0, length).toString() + '\0'.repeat(nbZeros)
            const what = `${length} bytes and ${nbZeros} zero bytes`
            const { docs, types } = expectedAfterCut(contents, length, nbZeros, { hasHooks: hooks === base64 })

            const { data, report } = await lenient.treatRawData(text)
            assert.deepEqual(data, docs, what)
            assert.equal(report.isSaveUnfinished, types.includes('incomplete-save'), what)
            assert.equal(report.damaged > 0, types.includes('damaged'), what)

            if (types.includes('damaged')) await assertRejects(strict.treatRawData(text), /corruptAlertThreshold is 0/)
            else assert.deepEqual((await strict.treatRawData(text)).data, docs, what)
          }
        }
      })
    }

    it('A changed byte is reported, or changes nothing', async function () {
      this.timeout(60000)
      const contents = Buffer.from(small)
      for (let i = 0; i < contents.length; i += 1) {
        for (const char of ['x', '"', '\0']) {
          const changed = Buffer.from(contents)
          changed[i] = char.charCodeAt(0)
          const { docs, error, types } = await load(changed, { corruptAlertThreshold: 1 })
          const what = `byte ${i} is ${JSON.stringify(char)}`
          assert.isNull(error, what)

          const text = changed.toString()
          const untouched = allDocs.filter(doc => text.split('\n').includes(model.serialize(doc)))
          for (const doc of untouched) assert.deepEqual(docs.find(({ _id }) => _id === doc._id), doc, what)
          assert.isAtLeast(untouched.length, 5)

          assert.isAtMost(types.length, 1, what)
          if (types.length === 0) assert.deepEqual(docs, allDocs, what)
          else assert.include(['damaged', 'incomplete-save'], types[0])
        }
      }
    })

    it('Changed line ends are not damage', async function () {
      for (const text of [small.replaceAll('\n', '\r\n'), '\uFEFF' + small, '\uFEFF' + small.replaceAll('\n', '\r\n') + '\r\n\r\n']) {
        const { docs, warnings } = await load(text, { corruptAlertThreshold: 0 })
        assert.deepEqual(docs, allDocs)
        assert.deepEqual(warnings, [])
      }
    })

    it('A document edited by hand is kept', async function () {
      for (const [from, to, line] of [['Grace', 'Grace Hopper', 3], ['Alan', 'Alan Turing', 6], ['Tony', 'Tony Hoare', 10]]) {
        for (const text of [small, small.slice(0, -1)]) {
          const { docs, warnings } = await load(text.replace(from, to))
          assert.deepEqual(docs, allDocs.map(doc => doc.name === from ? { ...doc, name: to } : doc))
          assert.lengthOf(warnings, 1)
          const { message, copy, ...rest } = warnings[0]
          assert.deepEqual(rest, { type: 'damaged', filename: testDb, count: 1, lines: [line] })
          assert.include(message, testDb)
          assert.include(message, `see line ${line}; a missing line has the number of the line with its checksum`)
          assert.include(message, 'Every document which could be read was kept')
          assert.notInclude(message, from)
        }
      }
    })

    it('A line removed or moved by hand does not affect the others', async function () {
      const lines = small.split('\n')
      const [checkLine, k1, k2, ...rest] = lines

      const removed = await load([checkLine, k1, ...rest].join('\n'))
      assert.deepEqual(removed.docs, allDocs.filter(({ _id }) => _id !== 'k2'))
      assert.deepEqual(removed.warnings.map(({ type, count, lines }) => ({ type, count, lines })), [{ type: 'damaged', count: 1, lines: [1] }])

      // The checksums are still found within the block
      const swapped = await load([checkLine, k2, k1, ...rest].join('\n'))
      assert.sameDeepMembers(swapped.docs, allDocs)
      assert.deepEqual(swapped.warnings, [])

      const moved = await load([checkLine, k1, ...rest.slice(0, -1), k2, ''].join('\n'))
      assert.sameDeepMembers(moved.docs, allDocs)
      assert.deepEqual(moved.types, ['damaged'])

      // Without its check line, a line counts as written by an older version
      const without = await load(lines.slice(1).join('\n'))
      assert.deepEqual(without.docs, allDocs)
      assert.deepEqual(without.warnings, [])
    })

    for (const [name, readsStream] of [['a stream', true], ['one string', false]]) {
      it(`A save which was cut short is left out completely, and reported once, read as ${name}`, async function () {
        if (!readsStream) readAsString()
        const saved = withCheckLine('$$batch', linesOf(blockDocs))
        const unfinished = withCheckLine('$$batch', linesOf(batchDocs)).slice(0, -10)
        for (const end of ['', '\0', '\0'.repeat(3 * 1024 * 1024)]) {
          const { docs, warnings } = await load(saved + unfinished + end, { corruptAlertThreshold: 0 })
          assert.deepEqual(docs, blockDocs)
          assert.lengthOf(warnings, 1)
          const { message, copy, ...rest } = warnings[0]
          assert.deepEqual(rest, { type: 'incomplete-save', filename: testDb })
          assert.include(message, testDb)
          assert.include(message, 'In a file from an older version of NeDB, only its last line was')
          for (const { name } of batchDocs) assert.notInclude(message, name)
          assert.equal(fs.readFileSync(testDb, 'utf8'), withCheckLine('$$block', linesOf(blockDocs)))
        }
      })

      it(`Zero bytes after the last save don't affect it, read as ${name}`, async function () {
        if (!readsStream) readAsString()
        for (const text of [small, small.slice(0, -1)]) { // They can also replace the line feed
          const { docs, types } = await load(text + '\0'.repeat(3 * 1024 * 1024), { corruptAlertThreshold: 0 })
          assert.deepEqual(docs, allDocs)
          assert.deepEqual(types, ['incomplete-save'])
        }
      })
    }

    it('An unfinished line in the middle of a file is damage, and so is the rest of its save', async function () {
      const unfinished = withCheckLine('$$batch', linesOf(batchDocs)).slice(0, -10)
      const saved = withCheckLine('$$batch', linesOf([...blockDocs, single, ...Array.from({ length: 10 }, (_, _id) => ({ _id }))]))
      for (const zeros of ['', '\0'.repeat(1000)]) {
        const { docs, warnings } = await load(`${unfinished}${zeros}\n${saved}`)
        assert.lengthOf(docs, 16)
        assert.deepEqual(warnings.map(({ type, count, lines }) => ({ type, count, lines })), [{ type: 'damaged', count: 1, lines: [4] }])
      }
    })

    it('There is at most one warning of each type, and damage has the first ten lines', async function () {
      const texts = Array.from({ length: 30 }, (_, _id) => model.serialize({ _id }))
      const changed = withCheckLine('$$block', texts).split('\n').map((line, i) => i > 0 && i % 2 === 0 ? line.replace('}', ',"a":1}') : line).join('\n')
      const { docs, warnings, types } = await load(changed + withCheckLine('$$batch', linesOf(batchDocs)).slice(0, -10))
      assert.lengthOf(docs, 30)
      assert.sameMembers(types, ['incomplete-save', 'damaged'])
      const { count, lines, message } = warnings.find(({ type }) => type === 'damaged')
      assert.equal(count, 15)
      assert.deepEqual(lines, [3, 5, 7, 9, 11, 13, 15, 17, 19, 21])
      assert.include(message, '15 lines were')
      assert.include(message, '19, 21, the first 10;')
    })

    it('With hooks, the checksums are the ones of the lines as they are in the file', async function () {
      const { afterSerialization } = base64
      const text = toFile([['$$block', blockDocs], ['$$batch', batchDocs]], afterSerialization)
      for (const hooks of [base64, { ...base64, beforeDeserialization: async line => base64.beforeDeserialization(line) }]) {
        assert.deepEqual((await load(text, { ...hooks, corruptAlertThreshold: 0 })).warnings, [])

        const unfinished = await load(text.slice(0, -10), { ...hooks, corruptAlertThreshold: 0 })
        assert.deepEqual(unfinished.docs, blockDocs)
        assert.deepEqual(unfinished.types, ['incomplete-save'])

        const edited = await load(text.replace(afterSerialization(model.serialize(blockDocs[1])), afterSerialization('{"_id":"k2","edited":true}')), hooks)
        assert.deepEqual(edited.docs, [blockDocs[0], { _id: 'k2', edited: true }, blockDocs[2], ...batchDocs])
        assert.deepEqual(edited.warnings.map(({ type, lines }) => ({ type, lines })), [{ type: 'damaged', lines: [3] }])
      }
      // The wrong hook can't read the check lines either
      const { error, warnings } = await load(text, { afterSerialization: line => line, beforeDeserialization: line => line })
      assert.deepEqual({ ...error }, { corruptionRate: 1, corruptItems: 8, dataLength: 8 })
      assert.equal(fs.readFileSync(testDb, 'utf8'), text)
      assert.deepEqual(warnings, [])
    })

    it('Zero bytes which a hook ignores do not hide that lines are gone, also without replaceAll, which Chrome 80 does not have', async function () {
      sinon.stub(String.prototype, 'replaceAll').value(undefined)
      const text = toFile([single, ...batchDocs].map(doc => ['$$batch', [doc]]), base64.afterSerialization)
      const lines = text.match(/.*\n/g)
      for (const [first, next, docs] of [
        [2, 4, [single, batchDocs[1], batchDocs[2]]], // In front of a check line
        [2, 5, [single, batchDocs[1], batchDocs[2]]], // In front of a document
        [0, 6, [batchDocs[2]]]
      ]) {
        const nbZeros = lines.slice(first, next).join('').length
        const damaged = [...lines.slice(0, first), '\0'.repeat(nbZeros), ...lines.slice(next)].join('')
        const { docs: loaded, warnings } = await load(damaged, base64)
        assert.deepEqual(loaded, docs)
        assert.deepEqual(warnings.map(({ type, count, lines }) => ({ type, count, lines })), [{ type: 'damaged', count: 1, lines: [first + 1] }])
      }
    })

    it('The same if a hook stops at the first zero byte, and the lines have no checksums', async function () {
      const hex = {
        afterSerialization: text => Buffer.from(text).toString('hex'),
        beforeDeserialization: text => Buffer.from(text, 'hex').toString()
      }
      const lines = allDocs.map(doc => hex.afterSerialization(model.serialize(doc)))
      // They took the place of a line feed, and of the beginning of the third line
      const damaged = [lines[0], lines[1] + '\0'.repeat(10) + lines[2].slice(9), ...lines.slice(3), ''].join('\n')
      const { docs, warnings } = await load(damaged, hex)
      assert.deepEqual(docs, allDocs.toSpliced(2, 1))
      assert.deepEqual(warnings.map(({ type, count, lines }) => ({ type, count, lines })), [{ type: 'damaged', count: 1, lines: [2] }])
    })

    it('Zero bytes which a hook writes itself are not damage', async function () {
      const swap = text => text.replace(/[a\0]/g, char => char === 'a' ? '\0' : 'a') // So each check line has some, too
      const swapAsync = async text => swap(text)
      const strict = text => {
        if (!text.endsWith('\0')) throw new Error('not written by this hook')
        return text.slice(0, -1)
      }
      for (const hooks of [
        { afterSerialization: swap, beforeDeserialization: swap },
        { afterSerialization: swapAsync, beforeDeserialization: swapAsync },
        { afterSerialization: text => text + '\0', beforeDeserialization: strict }
      ]) {
        const options = { ...hooks, corruptAlertThreshold: 0 }
        const lines = []
        for (const doc of batchDocs) lines.push(await hooks.afterSerialization(model.serialize(doc)))
        for (const end of ['\r\n', '\n']) { // As an older version writes it, and something else can have changed the line ends
          const { docs, warnings, error } = await load(lines.join(end) + end, options)
          assert.deepEqual(docs, batchDocs)
          assert.deepEqual([...warnings, error], [null])
        }
        const { db } = await load(fs.readFileSync(testDb), options)
        await db.insertAsync(single)

        const contents = fs.readFileSync(testDb, 'utf8')
        assert.include(contents, '\0')
        const again = await load(contents, options)
        assert.sameDeepMembers(again.docs, [...batchDocs, single])
        assert.deepEqual([...again.warnings, again.error], [null])
      }
    })

    it('Only check lines and lines without a checksum are read again because of zero bytes', async function () {
      let nbCalls = 0
      const swap = text => text.replace(/[a\0]/g, char => char === 'a' ? '\0' : 'a')
      const beforeDeserialization = text => { nbCalls += 1; return swap(text) }
      const lines = Array.from({ length: 20 }, (_, i) => model.serialize({ _id: `a${i}` }))
      await load(toFile([['$$batch', lines.map(line => JSON.parse(line))]], swap), { afterSerialization: swap, beforeDeserialization, testSerializationHooks: false })
      assert.equal(nbCalls, 21 + 3)
    })

    it('If damage brings back a value which is unique, the error says so', async function () {
      const db = (await load('')).db
      await db.ensureIndexAsync({ fieldName: 'mail', unique: true })
      await db.insertAsync(Array.from({ length: 20 }, (_, _id) => ({ _id, mail: `mail${_id}` })))
      await db.updateAsync({ _id: 3 }, { $set: { mail: 'new' } })
      await db.insertAsync({ _id: 'later', mail: 'mail3' })

      const contents = fs.readFileSync(testDb, 'utf8')
      const damaged = contents.replace('"mail":"new"', '"mail":"new')
      const { error, warnings } = await load(damaged)
      assert.equal(error.errorType, 'uniqueViolated')
      assert.equal(error.key, 'mail3')
      const expected = /^Can't insert key "mail3", it violates the unique constraint\. The datafile is damaged, .* 1 line was .*see line 25\b/
      assert.match(error.message, expected)
      assert.include(error.stack, error.message) // That is printed if nobody handles it
      assert.deepEqual(warnings, [])
      assert.equal(fs.readFileSync(testDb, 'utf8'), damaged)

      // Without damage, it stays as it is
      const lines = ['{"_id":1,"mail":"a"}', '{"_id":2,"mail":"a"}', '{"$$indexCreated":{"fieldName":"mail","unique":true}}']
      const { error: other } = await load(withCheckLine('$$batch', lines))
      assert.equal(other.message, 'Can\'t insert key "a", it violates the unique constraint')
    })

    describe('corruptAlertThreshold', function () {
      const docs = Array.from({ length: 10 }, (_, _id) => ({ _id }))

      it('Does not count a last line which was cut off, unless it is 0', async function () {
        for (const [text, expected] of [
          [withCheckLine('$$block', linesOf(blockDocs)).slice(0, -5), blockDocs.slice(0, 2)],
          [small.replace('Edsger', 'Edsger W.').slice(0, -5), allDocs.slice(0, 6).map(doc => doc.name === 'Edsger' ? { ...doc, name: 'Edsger W.' } : doc)]
        ]) {
          const { docs, error, types } = await load(text, { corruptAlertThreshold: 0.01 })
          assert.isNull(error)
          assert.deepEqual(docs, expected)
          assert.deepEqual(types, ['damaged'])
          assert.match((await load(text, { corruptAlertThreshold: 0 })).error.message, /corruptAlertThreshold is 0/)
        }
      })

      it('Counts unreadable lines against all lines except check lines and those of an unfinished save', async function () {
        const saves = docs.map(doc => withCheckLine('$$batch', linesOf([doc]))).join('')
        const text = saves.replace('{"_id":3}', '{"_id":') + withCheckLine('$$batch', linesOf(batchDocs)).slice(0, -10)
        const { error, warnings } = await load(text, { corruptAlertThreshold: 0.09 })
        assert.deepEqual({ ...error }, { corruptionRate: 0.1, corruptItems: 1, dataLength: 10 })
        assert.deepEqual(warnings, [])
        assert.equal(fs.readFileSync(testDb, 'utf8'), text)

        const accepted = await load(text, { corruptAlertThreshold: 0.1 })
        assert.isNull(accepted.error)
        assert.deepEqual(accepted.docs, docs.filter(({ _id }) => _id !== 3))
      })

      it('Only unreadable lines count, unless it is 0', async function () {
        const text = withCheckLine('$$block', linesOf(docs))
        for (const [damaged, line, expected] of [
          [text.replaceAll('}\n', ',"a":1}\n'), 2, docs.map(doc => ({ ...doc, a: 1 }))],
          [text.slice(0, text.indexOf('{"_id":1}')), 1, docs.slice(0, 1)],
          [text.slice(0, text.indexOf('\n') + 1), 1, []]
        ]) {
          const { docs, error, types } = await load(damaged, { corruptAlertThreshold: 0.01 })
          assert.isNull(error)
          assert.deepEqual(docs, expected)
          assert.deepEqual(types, ['damaged'])

          const refused = await load(damaged, { corruptAlertThreshold: 0 })
          assert.match(refused.error.message, new RegExp(`corruptAlertThreshold is 0.*see lines? ${line}\\b`))
          assert.deepEqual(refused.warnings, [])
          assert.equal(fs.readFileSync(testDb, 'utf8'), damaged)
        }
      })
    })

    it('Each load warns about damage, until one could rewrite the datafile', async function () {
      const text = small.replace('Grace', 'Grace Hopper')
      const contents = text + withCheckLine('$$batch', ['{"_id":"k8"}']).slice(0, -5)
      fs.writeFileSync(testDb, contents)
      const db = new Datastore({ filename: testDb })
      const types = []
      db.on('warning', ({ type }) => types.push(type))

      storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('ENOSPC') }
      const both = ['incomplete-save', 'damaged']
      for (const expected of [both, [...both, ...both]]) {
        await db.loadDatabaseAsync()
        await new Promise(resolve => setTimeout(resolve, 0))
        assert.deepEqual(types, expected)
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
      }

      storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
      for (let i = 0; i < 2; i += 1) {
        await db.loadDatabaseAsync()
        await new Promise(resolve => setTimeout(resolve, 0))
        assert.deepEqual(types, [...both, ...both, ...both])
      }
    })

    it('Empty lines and lines which only match without their line end don\'t count as plain', async function () {
      const text = withCheckLine('$$block', linesOf(blockDocs))
      for (const [contents, isPlain] of [
        ['', true], [text, true], [text + withCheckLine('$$block', linesOf(batchDocs)), true],
        [text + '\n', false], ['\uFEFF' + text, false], [text.replace('\n', '\r\n'), false], [text.replace(/\n$/, '\r\n'), false], [small, false]
      ]) {
        const { report } = await d.persistence.treatRawData(contents)
        assert.deepEqual(report, { isSaveUnfinished: false, damaged: 0, damagedLines: [], isPlain }, JSON.stringify(contents))
      }
    })
  })

  describe('Loading a datafile which is already compact', function () {
    const { crashSafeWriteFileLinesAsync } = storage
    const docs = [{ _id: 'k1', a: 1, at: new Date(4e12) }, { _id: 'k2', a: 2 }]
    const a = { fieldName: 'a', unique: true, sparse: true }
    const at = { fieldName: 'at', unique: false, sparse: false, expireAfterSeconds: 3600 }
    const compact = withCheckLine('$$block', [...docs, { $$indexCreated: a }, { $$indexCreated: at }].map(line => model.serialize(line)))

    beforeEach(function () { fs.rmSync(testDb + '~', { force: true }) })
    afterEach(function () { storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync })

    // Loads the datafile, and tells whether that has replaced it
    const isRewrittenBy = async (db, contents) => {
      if (contents !== undefined) fs.writeFileSync(testDb, contents)
      db.on('warning', () => {})
      let nbCompactions = 0
      db.on('compaction.done', () => { nbCompactions += 1 })
      const { ino } = fs.statSync(testDb, { bigint: true })
      await db.loadDatabaseAsync()
      assert.equal(nbCompactions, 1)
      return fs.statSync(testDb, { bigint: true }).ino !== ino
    }
    const open = options => new Datastore({ filename: testDb, ...options })

    it('It stays as it is, and everything works', async function () {
      assert.isFalse(await isRewrittenBy(open(), ''))

      await d.ensureIndexAsync(a)
      await d.ensureIndexAsync(at)
      await d.insertAsync(docs)
      await d.compactDatafileAsync()
      assert.equal(fs.readFileSync(testDb, 'utf8'), compact)
      assert.isFalse(await isRewrittenBy(d))

      const db = open()
      // What the datafile already has changes nothing
      await db.ensureIndexAsync(at)
      await db.ensureIndexAsync({ fieldName: 'a', unique: true, sparse: true })
      await db.removeIndexAsync('c')
      assert.isFalse(await isRewrittenBy(db))
      assert.equal(fs.readFileSync(testDb, 'utf8'), compact)
      assert.deepEqual(db.getAllData(), docs)
      assert.deepEqual(['a', 'at'].map(name => db._getIndexOptions(name)), [a, at])

      await db.insertAsync({ _id: 'k3', a: 3 })
      assert.equal(fs.readFileSync(testDb, 'utf8'), compact + withCheckLine('$$batch', ['{"_id":"k3","a":3}']))
      const reloaded = open()
      assert.isTrue(await isRewrittenBy(reloaded))
      assert.lengthOf(reloaded.getAllData(), 3)
    })

    it('With more than 1,000 documents, too', async function () {
      await d.insertAsync(Array.from({ length: 2500 }, (_, _id) => ({ _id })))
      await d.compactDatafileAsync()
      const db = open()
      assert.isFalse(await isRewrittenBy(db))
      assert.lengthOf(db.getAllData(), 2500)
    })

    const [line1, line2] = docs.map(doc => model.serialize(doc))
    for (const [what, contents] of [
      ['something was saved after the compaction', compact + withCheckLine('$$batch', ['{"_id":"k3"}'])],
      ['it was written by an older version', `${line1}\n${line2}\n`],
      ['a line was added which no check line lists', compact + '{"_id":"k3"}\n'],
      ['the last line feed is missing', compact.slice(0, -1)],
      ['a document has two lines', withCheckLine('$$block', [line1, line2, line1])],
      ['a document was removed', withCheckLine('$$block', [line1, '{"$$deleted":true,"_id":"k2"}'])],
      ['an index has two lines', withCheckLine('$$block', [line1, '{"$$indexCreated":{"fieldName":"a"}}', '{"$$indexCreated":{"fieldName":"a","unique":false,"sparse":false}}'])],
      ['an index was removed', withCheckLine('$$block', [line1, '{"$$indexRemoved":"a"}'])],
      ['an index is written in another way', withCheckLine('$$block', [line1, '{"$$indexCreated":{"fieldName":"a"}}'])],
      ['it has the index of _id', withCheckLine('$$block', [line1, '{"$$indexCreated":{"fieldName":"_id","unique":true,"sparse":false}}'])],
      ['it has a line which means nothing to NeDB', withCheckLine('$$block', [line1, '{"a":1}'])],
      ['it has other line ends', compact.replaceAll('\n', '\r\n')],
      ['it has an empty line', compact + '\n'],
      ['a line was changed', compact.replace('"a":2', '"a":5')],
      ['a line is missing', compact.replace(`${line2}\n`, '')],
      ['a line can\'t be read', withCheckLine('$$block', [line1, ...Array.from({ length: 10 }, (_, _id) => `{"_id":${_id}}`)]).replace(line1, line1.slice(1))],
      ['it ends with an unfinished save', compact + withCheckLine('$$batch', ['{"_id":"k3"}']).slice(0, -5)],
      ['loading drops one of its indexes', withCheckLine('$$block', ['{"_id":1,"at":{"$$date":1}}', '{"_id":2,"at":{"$$date":1}}', '{"$$indexCreated":{"fieldName":"at","unique":true,"sparse":true}}'])]
    ]) {
      it(`It is rewritten if ${what}`, async function () {
        const db = open()
        assert.isTrue(await isRewrittenBy(db, contents))
        const written = fs.readFileSync(testDb, 'utf8')
        assert.isFalse(await isRewrittenBy(open()))
        assert.equal(fs.readFileSync(testDb, 'utf8'), written)
        assert.match(written, /^{"\$\$block":/)
      })
    }

    for (const [what, prepare] of [
      ['has one more index', db => db.ensureIndexAsync({ fieldName: 'b' })],
      ['has an index with other options', db => db.ensureIndexAsync({ fieldName: 'a', unique: true })],
      ['has another expiry', db => db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 7200 })],
      ['has no expiry', db => db.ensureIndexAsync({ fieldName: 'at' })],
      ['has one index less', db => db.removeIndexAsync('a')]
    ]) {
      it(`It is rewritten if memory ${what}`, async function () {
        const db = open()
        await prepare(db)
        assert.isTrue(await isRewrittenBy(db, compact))
        const reloaded = open()
        assert.isFalse(await isRewrittenBy(reloaded))
        assert.sameDeepMembers(
          Object.keys(reloaded.indexes).map(name => reloaded._getIndexOptions(name)),
          Object.keys(db.indexes).map(name => db._getIndexOptions(name))
        )
      })
    }

    it('It is rewritten if memory has an index or an expiry from an earlier load', async function () {
      const without = (...lines) => withCheckLine('$$block', [line1, line2, ...lines.map(line => JSON.stringify({ $$indexCreated: line }))])
      for (const isLoaded of [true, false]) {
        for (const contents of [without(at), without(a, { ...at, expireAfterSeconds: undefined })]) {
          const db = open()
          fs.writeFileSync(testDb, compact + '\n')
          if (!isLoaded) storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
          assert.equal(await db.loadDatabaseAsync().catch(err => err.message), isLoaded ? undefined : 'EIO')
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          assert.isTrue(await isRewrittenBy(db, contents))
          const reloaded = open()
          await reloaded.loadDatabaseAsync()
          assert.sameDeepMembers(['a', 'at'].map(name => reloaded._getIndexOptions(name)), [a, at])
        }
      }
    })

    it('It is rewritten if there is a fileMode, which has to be applied', async function () {
      assert.isTrue(await isRewrittenBy(open({ modes: { fileMode: 0o600 } }), compact))
      assert.isFalse(await isRewrittenBy(open({ modes: { dirMode: 0o700 } }), compact))
    })

    it('It is rewritten if an interrupted rewrite has left its file, so that it is never taken for the datafile', async function () {
      fs.writeFileSync(testDb + '~', '{"_id":"old"}\n')
      assert.isTrue(await isRewrittenBy(open(), compact))
      assert.isFalse(fs.existsSync(testDb + '~'))
    })

    it('With hooks, it is always rewritten, so nothing stays readable once an app encrypts it', async function () {
      // These hooks can also read what isn't encrypted yet, as an app needs for the first time
      const encrypt = key => line => `${key}:${Buffer.from(line).toString('base64')}`
      const decrypt = line => line.startsWith('{') ? line : Buffer.from(line.split(':')[1], 'base64').toString()
      const hooksWith = key => ({ afterSerialization: encrypt(key), beforeDeserialization: decrypt })

      assert.isTrue(await isRewrittenBy(open(hooksWith('key1')), compact))
      const contents = fs.readFileSync(testDb, 'utf8')
      assert.match(contents, /^(key1:[\w+/]+=*\n){5}$/)
      for (const text of ['k1', '_id', '$$', 'fieldName']) assert.notInclude(contents.replaceAll('key1', ''), text)

      const db = open(hooksWith('key2'))
      assert.isTrue(await isRewrittenBy(db))
      assert.match(fs.readFileSync(testDb, 'utf8'), /^(key2:[\w+/]+=*\n){5}$/)
      assert.deepEqual(db.getAllData(), docs)
      assert.isTrue(await isRewrittenBy(open(hooksWith('key2'))))
    })
  })

  describe('Copies of a damaged datafile', function () {
    const { copyFileAsync, crashSafeWriteFileLinesAsync, getStateAsync, unlinkAsync } = storage
    const { open, rename } = fs.promises
    const from = 'workspace/original'
    const to = 'workspace/copy'
    const temp = to + '~'
    const removeFiles = () => { for (const name of [from, to, temp]) fs.rmSync(name, { force: true }) }
    let clock

    beforeEach(removeFiles)
    afterEach(function () {
      clock?.restore()
      clock = null
      Object.assign(storage, { copyFileAsync, crashSafeWriteFileLinesAsync, getStateAsync, unlinkAsync })
      Object.assign(fs.promises, { open, rename })
      removeFiles()
    })

    const healthy = withCheckLine('$$block', ['{"_id":"k1"}', '{"_id":"k2"}'])
    const damaged = healthy.replace('k2', 'k3')
    const unfinished = healthy + withCheckLine('$$batch', ['{"_id":"k4"}', '{"_id":"k5"}']).slice(0, -5)

    const load = async (contents, { onCompaction = () => {} } = {}) => {
      if (contents !== undefined) fs.writeFileSync(testDb, contents)
      const db = new Datastore({ filename: testDb })
      const warnings = []
      db.on('warning', warning => warnings.push(warning))
      db.on('compaction.done', onCompaction)
      const error = await db.loadDatabaseAsync().then(() => null, err => err)
      await wait(5) // Warnings are sent from a timer
      return { db, error, warnings }
    }

    it('copyFileAsync copies a file, which gets its name once it is complete and flushed, and flushes the folder', async function () {
      const contents = Buffer.from([0, 255, 10, ...Array(200000).fill(7)]) // Not only text
      fs.writeFileSync(from, contents)
      const calls = []
      fs.promises.open = async (name, ...args) => {
        const handle = await open(name, ...args)
        const sync = handle.sync.bind(handle)
        handle.sync = () => { // Windows refuses this for a folder
          calls.push(['flush', name, [to, temp].filter(name => fs.existsSync(name))])
          return sync()
        }
        return handle
      }
      fs.promises.rename = async (...args) => {
        assert.isTrue(fs.readFileSync(temp).equals(contents))
        await rename(...args)
        calls.push(['rename', ...args])
      }
      await storage.copyFileAsync(from, to)
      assert.deepEqual(calls, [['flush', temp, [temp]], ['rename', temp, to], ['flush', 'workspace', [to]]])
      for (const name of [from, to]) assert.isTrue(fs.readFileSync(name).equals(contents))
    })

    it('copyFileAsync never changes or removes a file which exists already', async function () {
      fs.writeFileSync(from, 'a')
      fs.writeFileSync(to, 'b')
      assert.equal((await storage.copyFileAsync(from, to).catch(err => err)).code, 'EEXIST')
      assert.equal(fs.readFileSync(to, 'utf8'), 'b')
      assert.isFalse(fs.existsSync(temp))

      // Another program writes the same copy
      fs.rmSync(to)
      fs.writeFileSync(temp, 'c')
      assert.equal((await storage.copyFileAsync(from, to).catch(err => err)).code, 'EEXIST')
      assert.equal(fs.readFileSync(temp, 'utf8'), 'c')
      assert.isFalse(fs.existsSync(to))
      await assertRejects(storage.copyFileAsync('workspace/missing', 'workspace/other'), /ENOENT/)
      assert.isFalse(fs.existsSync('workspace/other'))
    })

    for (const method of ['writeFile', 'sync', 'close']) {
      it(`copyFileAsync leaves nothing behind if it fails in ${method}`, async function () {
        fs.writeFileSync(from, 'a'.repeat(1000))
        let size
        fs.promises.open = async (...args) => {
          const handle = await open(...args)
          const original = handle[method].bind(handle)
          handle[method] = async () => {
            if (method === 'writeFile') await original('a'.repeat(500))
            else await original()
            size = fs.statSync(temp).size
            throw new Error('ENOSPC')
          }
          return handle
        }
        await assertRejects(storage.copyFileAsync(from, to), 'ENOSPC')
        assert.equal(size, method === 'writeFile' ? 500 : 1000)
        for (const name of [to, temp]) assert.isFalse(fs.existsSync(name))
      })
    }

    it('copyFileAsync closes the original before it fails, since Windows can not replace an open file', async function () {
      fs.writeFileSync(from, 'a'.repeat(200000))
      const { createReadStream } = fs
      let original
      fs.createReadStream = (...args) => {
        original = createReadStream(...args)
        return original
      }
      try {
        // The first one fails after a part, and the second one before it reads anything
        for (const writeFileAsync of [() => original[Symbol.asyncIterator]().next(), async () => {}]) {
          fs.promises.open = async (...args) => {
            const handle = await open(...args)
            handle.writeFile = async () => {
              await writeFileAsync()
              throw new Error('ENOSPC')
            }
            return handle
          }
          await assertRejects(storage.copyFileAsync(from, to), 'ENOSPC')
          assert.isTrue(original.closed)
        }
      } finally {
        fs.createReadStream = createReadStream
      }
    })

    it('copyFileAsync reports the first error if the copy can not be closed either', async function () {
      fs.writeFileSync(from, 'a')
      fs.promises.open = async (...args) => {
        const handle = await open(...args)
        const close = handle.close.bind(handle)
        handle.sync = async () => { throw new Error('sync') }
        handle.close = async () => {
          await close()
          throw new Error('close')
        }
        return handle
      }
      await assertRejects(storage.copyFileAsync(from, to), 'sync')
      for (const name of [to, temp]) assert.isFalse(fs.existsSync(name))
    })

    it('copyFileAsync leaves nothing behind if the copy can not get its name', async function () {
      fs.writeFileSync(from, 'a')
      fs.promises.rename = async () => { throw new Error('EIO') }
      await assertRejects(storage.copyFileAsync(from, to), 'EIO')
      for (const name of [to, temp]) assert.isFalse(fs.existsSync(name))
    })

    it('copyFileAsync leaves nothing behind if the folder can not be flushed', async function () {
      fs.writeFileSync(from, 'a')
      fs.promises.open = async (name, ...args) => {
        if (name === 'workspace') throw new Error('EIO')
        return open(name, ...args)
      }
      await assertRejects(storage.copyFileAsync(from, to), 'EIO')
      for (const name of [to, temp]) assert.isFalse(fs.existsSync(name))
    })

    it('A healthy datafile is not copied', async function () {
      for (const contents of ['', healthy, healthy + withCheckLine('$$batch', ['{"_id":"k4"}']), '{"_id":"k1"}\n', healthy.replaceAll('\n', '\r\n')]) {
        const { warnings } = await load(contents)
        assert.deepEqual(warnings, [])
        assert.deepEqual(findCopies(testDb), [])
      }
    })

    for (const [what, contents, type] of [['is damaged', damaged, 'damaged'], ['ends with an unfinished save', unfinished, 'incomplete-save']]) {
      it(`If the datafile ${what}, it is copied before it is rewritten, and the warning has the name of the copy`, async function () {
        clock = sinon.useFakeTimers({ now: Date.parse('2027-01-01T14:54:56.446Z'), toFake: ['Date'] })
        const calls = []
        storage.copyFileAsync = async (...args) => {
          calls.push(['copy', ...args.slice(0, 2)])
          await copyFileAsync(...args)
          calls.push('copied')
        }
        storage.crashSafeWriteFileLinesAsync = async (...args) => {
          calls.push('rewrite')
          return crashSafeWriteFileLinesAsync(...args)
        }
        const copy = `${testDb}.damaged-2027-01-01T14-54-56-446Z`
        const { warnings } = await load(contents)
        assert.deepEqual(calls, [['copy', testDb, copy], 'copied', 'rewrite'])
        assert.equal(fs.readFileSync(copy, 'utf8'), contents)
        assert.notEqual(fs.readFileSync(testDb, 'utf8'), contents)
        assert.deepEqual(warnings.map(({ type, copy }) => ({ type, copy })), [{ type, copy }])
        assert.include(warnings[0].message, copy)

        // It is repaired now
        assert.deepEqual((await load()).warnings, [])
        assert.deepEqual(findCopies(testDb), [copy])
      })
    }

    it('A copy never replaces another file', async function () {
      clock = sinon.useFakeTimers({ now: Date.parse('2027-01-01T00:00:00.000Z'), toFake: ['Date'] })
      const name = `${testDb}.damaged-2027-01-01T00-00-00-000Z`
      fs.writeFileSync(name, 'mine')
      for (const contents of [damaged, unfinished]) await load(contents)
      assert.deepEqual([name, `${name}-2`, `${name}-3`].map(name => fs.readFileSync(name, 'utf8')), ['mine', damaged, unfinished])
      assert.lengthOf(findCopies(testDb), 3)
    })

    it('Another program can be writing a copy with the same name', async function () {
      clock = sinon.useFakeTimers({ now: Date.parse('2027-01-01T00:00:00.000Z'), toFake: ['Date'] })
      const name = `${testDb}.damaged-2027-01-01T00-00-00-000Z`
      fs.writeFileSync(`${name}~`, 'theirs')
      const { warnings } = await load(damaged)
      assert.equal(warnings[0].copy, `${name}-2`)
      assert.equal(fs.readFileSync(`${name}~`, 'utf8'), 'theirs')
      assert.isFalse(fs.existsSync(name))
    })

    it('Both warnings name the same copy', async function () {
      const { warnings } = await load(damaged + withCheckLine('$$batch', ['{"_id":"k4"}', '{"_id":"k5"}']).slice(0, -5))
      const [copy] = findCopies(testDb)
      assert.isString(copy)
      assert.deepEqual(warnings.map(({ type, copy }) => [type, copy]), [['incomplete-save', copy], ['damaged', copy]])
      assert.lengthOf(findCopies(testDb), 1)
    })

    it('If the datafile is gone when it should be copied, it is written again from memory', async function () {
      let calls = 0
      storage.getStateAsync = async filename => {
        calls += 1
        if (calls === 2) fs.rmSync(testDb) // The first one is for reading it
        return getStateAsync(filename)
      }
      const { error, warnings } = await load(damaged)
      assert.isNull(error)
      assert.deepEqual(findCopies(testDb), [])
      assert.deepEqual(warnings.map(({ type, copy }) => [type, copy]), [['changed-elsewhere', undefined], ['damaged', null]])
      storage.getStateAsync = getStateAsync
      assert.deepEqual((await load()).db.getAllData(), [{ _id: 'k1' }, { _id: 'k3' }])
    })

    it('If a load was refused because of the damage, compacting copies the datafile, too, but only once', async function () {
      const { db } = await load(healthy)
      const garbage = healthy.replaceAll('{', '#') // Its size is the same, as if the disk had damaged it
      fs.writeFileSync(testDb, garbage)
      await assertRejects(db.loadDatabaseAsync(), /corrupt/)
      await db.insertAsync({ _id: 'k4' })
      assert.deepEqual(findCopies(testDb), [])

      for (let i = 0; i < 2; i += 1) await db.compactDatafileAsync()
      const copies = findCopies(testDb)
      assert.deepEqual(copies.map(copy => fs.readFileSync(copy, 'utf8')), [garbage + withCheckLine('$$batch', ['{"_id":"k4"}'])])
      assert.deepEqual((await load()).db.getAllData().map(({ _id }) => _id), ['k1', 'k2', 'k4'])
    })

    const diskFull = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })

    // With room for one more file of this size, but not for two, it can be copied, but not rewritten
    const methods = { copied: 'copyFileAsync', 'rewritten after that': 'crashSafeWriteFileLinesAsync' }
    for (const [what, method] of Object.entries(methods)) {
      describe(`If it can not be ${what}`, function () {
        const fail = () => { storage[method] = async () => { throw diskFull } }
        const stopFailing = () => Object.assign(storage, { copyFileAsync, crashSafeWriteFileLinesAsync })

        for (const [what, contents, type] of [['is damaged', damaged, 'damaged'], ['ends with an unfinished save', unfinished, 'incomplete-save']]) {
          it(`A datafile which ${what} is loaded but stays as it is, and saves fail until both work`, async function () {
            fail()
            let nbCompactions = 0
            const { db, error, warnings } = await load(contents, { onCompaction: () => { nbCompactions += 1 } })
            assert.isNull(error)
            assert.deepEqual(warnings.map(({ type, copy }) => ({ type, copy })), [{ type, copy: null }])
            assert.include(warnings[0].message, 'could not be copied and rewritten (ENOSPC)')
            assert.equal(nbCompactions, 0)

            const docs = await db.findAsync({})
            assert.lengthOf(docs, 2)
            for (const change of [
              () => db.insertAsync({ _id: 'new' }),
              () => db.updateAsync({ _id: 'k1' }, { $set: { a: 1 } }),
              () => db.removeAsync({ _id: 'k1' }),
              () => db.ensureIndexAsync({ fieldName: 'a' }),
              () => db.compactDatafileAsync()
            ]) {
              assert.strictEqual(await change().catch(err => err), diskFull)
              assert.deepEqual(db.getAllData(), docs)
              assert.deepEqual(Object.keys(db.indexes), ['_id'])
              assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
            }
            // Nothing to save
            assert.equal(await db.removeAsync({ _id: 'missing' }), 0)
            await db.removeIndexAsync('a')
            assert.deepEqual(findCopies(testDb), [])

            stopFailing()
            await db.insertAsync({ _id: 'new' })
            assert.equal(nbCompactions, 1)
            const copies = findCopies(testDb)
            assert.deepEqual(copies.map(copy => fs.readFileSync(copy, 'utf8')), [contents])
            const saved = fs.readFileSync(testDb, 'utf8')
            assert.equal(saved, withCheckLine('$$block', [...docs, { _id: 'new' }].map(doc => model.serialize(doc))))

            // From now on, everything is as always
            await db.insertAsync({ _id: 'new2' })
            assert.equal(fs.readFileSync(testDb, 'utf8'), saved + withCheckLine('$$batch', ['{"_id":"new2"}']))
            assert.deepEqual(findCopies(testDb), copies)
            await wait(5)
            assert.lengthOf(warnings, 1)
          })
        }

        it('Each load tries again, and a compaction is enough to save everything', async function () {
          fail()
          const { db, warnings } = await load(damaged)
          await db.loadDatabaseAsync()
          await wait(5)
          assert.deepEqual(warnings.map(({ type, copy }) => [type, copy]), [['damaged', null], ['damaged', null]])

          stopFailing()
          await db.compactDatafileAsync()
          assert.deepEqual(findCopies(testDb).map(copy => fs.readFileSync(copy, 'utf8')), [damaged])
          assert.deepEqual((await load()).warnings, [])
        })

        it('Asking for an index which the datafile has already succeeds, as most apps do after loading', async function () {
          fail()
          const options = [{ fieldName: 'mail', unique: true, sparse: true }, { fieldName: 'a', unique: false, sparse: false }, { fieldName: 'at', expireAfterSeconds: 3600 }]
          const contents = damaged + options.map(options => JSON.stringify({ $$indexCreated: options }) + '\n').join('')
          const { db, error } = await load(contents)
          assert.isNull(error)
          for (const option of options) await db.ensureIndexAsync(option)
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
          await assertRejects(db.ensureIndexAsync({ fieldName: 'a', expireAfterSeconds: 60 }), /ENOSPC/)
          await assertRejects(db.removeIndexAsync('a'), /ENOSPC/)
          for (const option of options) await db.ensureIndexAsync(option)
        })

        it('Asking again for an index which the datafile has with other options fails until that is saved', async function () {
          for (const options of [{ unique: true, sparse: false }, { unique: false, sparse: true }]) {
            fail()
            fs.writeFileSync(testDb, '{"_id":"k1"}\n{"_id":"unreadable\n{"$$indexCreated":{"fieldName":"a"}}\n')
            const db = new Datastore({ filename: testDb, corruptAlertThreshold: 1 })
            db.on('warning', () => {})
            await db.ensureIndexAsync({ fieldName: 'a', ...options })
            await db.loadDatabaseAsync()
            await assertRejects(db.ensureIndexAsync({ fieldName: 'a', ...options }), /ENOSPC/)
            stopFailing()
            await db.ensureIndexAsync({ fieldName: 'a', ...options })
            assert.deepEqual((await load()).db._getIndexOptions('a'), { fieldName: 'a', ...options })
          }
        })

        it('Removing an index again which the datafile still has fails until that is saved', async function () {
          fail()
          fs.writeFileSync(testDb, damaged + '{"$$indexCreated":{"fieldName":"a"}}\n')
          const db = new Datastore({ filename: testDb })
          db.on('warning', () => {})
          await db.removeIndexAsync('a')
          await db.loadDatabaseAsync()
          await assertRejects(db.removeIndexAsync('a'), /ENOSPC/)
          stopFailing()
          await db.removeIndexAsync('a')
          assert.deepEqual(Object.keys((await load()).db.indexes), ['_id'])
        })

        it('An index which was asked for before loading is saved with the next save', async function () {
          fail()
          fs.writeFileSync(testDb, damaged)
          const db = new Datastore({ filename: testDb })
          db.on('warning', () => {})
          await db.ensureIndexAsync({ fieldName: 'a' })
          await db.loadDatabaseAsync()
          await assertRejects(db.ensureIndexAsync({ fieldName: 'a' }), /ENOSPC/) // It isn't in the datafile yet
          stopFailing()
          await db.ensureIndexAsync({ fieldName: 'a' })
          assert.deepEqual(Object.keys((await load()).db.indexes), ['_id', 'a'])
        })

        it('What was asked for before loading also counts for the loads after that one', async function () {
          fail()
          const index = '{"$$indexCreated":{"fieldName":"a","sparse":true}}\n{"$$indexCreated":{"fieldName":"b"}}\n'
          fs.writeFileSync(testDb, damaged + index)
          const db = new Datastore({ filename: testDb })
          db.on('warning', () => {})
          await db.ensureIndexAsync({ fieldName: 'a', expireAfterSeconds: 3600 })
          await db.removeIndexAsync('b')
          const check = db => {
            assert.deepEqual(Object.keys(db.indexes), ['_id', 'a'])
            assert.deepEqual(db._getIndexOptions('a'), { fieldName: 'a', unique: false, sparse: false, expireAfterSeconds: 3600 })
          }
          for (let i = 0; i < 2; i += 1) {
            await db.loadDatabaseAsync()
            check(db)
          }
          stopFailing()
          await db.loadDatabaseAsync()
          for (const loaded of [db, (await load()).db]) check(loaded)
        })

        it('If the datafile is moved away, the next save writes everything to a new one', async function () {
          fail()
          const { db } = await load(damaged)
          fs.unlinkSync(testDb)
          if (method !== 'copyFileAsync') stopFailing() // Otherwise, there is enough space now
          await db.insertAsync({ _id: 'new' })
          assert.deepEqual(findCopies(testDb), [])
          assert.deepEqual((await load()).db.getAllData().map(({ _id }) => _id), ['k1', 'k3', 'new'])
        })

        it('dropDatabase still deletes the datafile, and the next one is not copied', async function () {
          fail()
          const { db } = await load(damaged)
          await db.dropDatabaseAsync()
          assert.isFalse(fs.existsSync(testDb))
          await db.loadDatabaseAsync()
          await db.insertAsync({ _id: 'new' })
          assert.equal(fs.readFileSync(testDb, 'utf8'), withCheckLine('$$batch', ['{"_id":"new"}']))
        })
      })
    }

    it('If the datafile was replaced, the copy stays, also if the save comes later', async function () {
      storage.crashSafeWriteFileLinesAsync = async () => { throw diskFull }
      const { db } = await load(damaged)
      storage.crashSafeWriteFileLinesAsync = async (...args) => {
        const datafileReplaced = await crashSafeWriteFileLinesAsync(...args)
        throw Object.assign(new Error('last flush'), { datafileReplaced })
      }
      await db.insertAsync({ _id: 'k4' })
      assert.deepEqual(findCopies(testDb).map(copy => fs.readFileSync(copy, 'utf8')), [damaged])
      await assertRejects(db.compactDatafileAsync(), 'last flush')
      assert.lengthOf(findCopies(testDb), 1) // Nothing is damaged anymore
    })

    it('An index which 2.1.0 wrote with a list is removed for good, also if the load could not rewrite the datafile', async function () {
      const list = '{"$$indexCreated":{"fieldName":["a","b"],"unique":true,"sparse":false}}\n'
      const path = '{"$$indexCreated":{"fieldName":"a.b","unique":true,"sparse":false}}\n'
      for (const indexes of [list, list + path, path + list]) {
        const db = (await load('')).db
        fs.writeFileSync(testDb, '{"_id":"1","a":{"b":1}}\n' + indexes) // Such as a backup
        storage.crashSafeWriteFileLinesAsync = async () => { throw diskFull }
        await assertRejects(db.loadDatabaseAsync(), /ENOSPC/)
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        await db.removeIndexAsync('a.b')
        await db.insertAsync({ _id: '2', a: { b: 1 } })
        const reloaded = await load()
        assert.isNull(reloaded.error)
        assert.deepEqual(Object.keys(reloaded.db.indexes), ['_id'])
      }
    })

    it('If the copy can not be removed after that, the reason is still why the rewrite has failed', async function () {
      storage.crashSafeWriteFileLinesAsync = async () => { throw diskFull }
      storage.unlinkAsync = async () => { throw new Error('EACCES') }
      const { db, error, warnings } = await load(damaged)
      assert.isNull(error)
      assert.include(warnings[0].message, '(ENOSPC)')
      assert.strictEqual(await db.insertAsync({ _id: 'k4' }).catch(err => err), diskFull)
    })

    it('If a document can not be saved again, it can be found and removed, and then saves work again', async function () {
      const contents = '{"$$block":["00000000"]}\n{"_id":"1",".":1}\n'
      const { db, error, warnings } = await load(contents)
      assert.isNull(error)
      assert.include(warnings[0].message, 'could not be copied and rewritten (Error)')
      await assertRejects(db.insertAsync({ _id: '2' }), 'Field names cannot contain a .')
      assert.deepEqual(await db.findAsync({}), [{ _id: '1', '.': 1 }])
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)

      await db.removeAsync({ _id: '1' })
      await db.insertAsync({ _id: '2' })
      assert.deepEqual((await load()).db.getAllData(), [{ _id: '2' }])
      assert.deepEqual(findCopies(testDb).map(copy => fs.readFileSync(copy, 'utf8')), [contents])
    })

    it('The warning says why it could not be copied and rewritten', async function () {
      const eio = Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })
      for (const [error, reason] of [
        [eio, 'EIO'],
        [Object.assign(new Error('Failed to flush to storage'), { errorOnFsync: eio }), 'EIO'],
        [Object.assign(new Error('Failed to flush to storage'), { errorOnFsync: undefined, errorOnClose: eio }), 'EIO'],
        [new TypeError('contents of a document'), 'TypeError'],
        [new DOMException('The storage is full', 'QuotaExceededError'), 'QuotaExceededError'], // Its code is a number
        [new DOMException('Something failed', 'UnknownError'), 'UnknownError'], // Its code is 0
        [Object.assign(new Error(), { name: '' }), 'unknown reason'],
        [undefined, 'unknown reason'] // A hook can fail without giving one
      ]) {
        storage.crashSafeWriteFileLinesAsync = () => Promise.reject(error)
        const { error: failure, warnings } = await load(damaged)
        assert.isNull(failure)
        assert.include(warnings[0].message, ` could not be copied and rewritten (${reason}), so nothing in it was changed.`)
      }
    })

    it('If a load fails after it has replaced the datafile, it still warns, since the next one finds no damage', async function () {
      storage.crashSafeWriteFileLinesAsync = async (...args) => {
        const datafileReplaced = await crashSafeWriteFileLinesAsync(...args)
        throw Object.assign(new Error('last flush'), { datafileReplaced })
      }
      const { db, error, warnings } = await load(damaged)
      assert.equal(error.message, 'last flush')
      const copies = findCopies(testDb)
      assert.deepEqual(copies.map(copy => fs.readFileSync(copy, 'utf8')), [damaged])
      assert.deepEqual(warnings.map(({ type, copy }) => [type, copy]), [['damaged', copies[0]]])

      storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
      await db.loadDatabaseAsync()
      await wait(5)
      assert.lengthOf(warnings, 1)
    })
  })

  describe('Flushing to storage', function () {
    const { open } = fs.promises
    afterEach(() => { fs.promises.open = open })

    const failWith = code => async () => { throw Object.assign(new Error(code), { code }) }

    // Returns the handle which the next flush gets
    const fakeHandle = ({ sync = async () => {}, close = async () => {} } = {}) => {
      const handle = { isClosed: false, sync, close: () => { handle.isClosed = true; return close() } }
      fs.promises.open = async () => handle
      return handle
    }

    const folder = { filename: 'x', isDir: true }

    it('The folder is also flushed after a rewrite has replaced the datafile', async function () {
      const { rename } = fs.promises
      const calls = []
      fs.promises.open = async (name, ...args) => {
        const handle = await open(name, ...args)
        const sync = handle.sync.bind(handle)
        handle.sync = () => {
          calls.push(`flush ${name}`)
          return sync()
        }
        return handle
      }
      fs.promises.rename = (...args) => {
        calls.push('rename')
        return rename(...args)
      }
      try {
        await storage.crashSafeWriteFileLinesAsync(testDb, ['a'])
      } finally {
        fs.promises.rename = rename
      }
      assert.deepEqual(calls, ['flush workspace', `flush ${testDb}`, `flush ${testDb}~`, 'rename', 'rename', 'flush workspace'])
    })

    it('A folder that can\'t be opened for flushing is ignored', async function () {
      fs.promises.open = failWith('EISDIR')
      await storage.flushToStorageAsync(folder)
    })

    it('A folder that can\'t be flushed is ignored, and closed', async function () {
      for (const code of ['EPERM', 'EISDIR']) {
        const handle = fakeHandle({ sync: failWith(code) })
        await storage.flushToStorageAsync(folder)
        assert.isTrue(handle.isClosed)
      }
    })

    it('Other errors of a folder are reported', async function () {
      fs.promises.open = failWith('EACCES')
      await assertRejects(storage.flushToStorageAsync(folder), 'EACCES')
      const handle = fakeHandle({ sync: failWith('EIO') })
      await assertRejects(storage.flushToStorageAsync(folder), 'Failed to flush to storage')
      assert.isTrue(handle.isClosed)
    })

    it('An error when flushing a file is always reported', async function () {
      fs.promises.open = failWith('EISDIR')
      await assertRejects(storage.flushToStorageAsync('x'), 'EISDIR')
      for (const code of ['EPERM', 'EISDIR']) {
        const handle = fakeHandle({ sync: failWith(code) })
        await assertRejects(storage.flushToStorageAsync({ filename: 'x' }), 'Failed to flush to storage')
        assert.isTrue(handle.isClosed)
      }
    })

    it('An error while closing is reported', async function () {
      for (const options of ['x', folder]) {
        fakeHandle({ close: failWith('EIO') })
        const error = await storage.flushToStorageAsync(options).then(() => assert.fail('should reject'), err => err)
        assert.equal(error.message, 'Failed to flush to storage')
        assert.equal(error.errorOnClose.code, 'EIO')
      }
    })
  })

  describe('Leftover temporary file', function () {
    const { open, rename, rm } = fs.promises
    const file = 'workspace/leftover.db'

    const clean = () => { for (const name of [file, file + '~']) fs.rmSync(name, { force: true }) }
    beforeEach(clean)
    afterEach(() => {
      Object.assign(fs.promises, { open, rename, rm })
      clean()
    })

    const load = async () => {
      const db = new Datastore({ filename: file })
      await db.loadDatabaseAsync()
      return db
    }
    const ioError = async () => { throw new Error('EIO') }
    const failRename = () => { fs.promises.rename = ioError }
    const failFlushingTempFile = () => {
      fs.promises.open = (name, flags, ...args) => name === file + '~' && flags === 'r+' ? ioError() : open(name, flags, ...args)
    }

    it('A rewrite which fails before the rename removes it, and leaves the datafile unchanged', async function () {
      const db = await load()
      await db.insertAsync({ a: 1 })
      await db.removeAsync({ a: 1 })
      await db.insertAsync({ a: 2 })
      const contents = fs.readFileSync(file, 'utf8')
      for (const fail of [failRename, failFlushingTempFile]) {
        fail()
        await assertRejects(db.compactDatafileAsync(), 'EIO')
        Object.assign(fs.promises, { open, rename })
        assert.isFalse(fs.existsSync(file + '~'))
        assert.equal(fs.readFileSync(file, 'utf8'), contents)
      }
    })

    it('The disk is full during a rewrite: the datafile stays as it is, and the next save works', async function () {
      const diskFull = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
      const db = await load()
      await db.insertAsync([{ _id: '1' }, { _id: '2' }, { _id: '3' }])
      await db.removeAsync({ _id: '2' })
      await db.insertAsync({ _id: '4' })
      const contents = fs.readFileSync(file, 'utf8')
      let written = 0
      fs.promises.open = async (...args) => {
        const handle = await open(...args)
        const write = handle.write.bind(handle)
        handle.write = async buffer => {
          if (written > 0) throw diskFull
          const result = await write(buffer.subarray(0, 50))
          written += result.bytesWritten
          return result
        }
        return handle
      }
      assert.strictEqual(await db.compactDatafileAsync().catch(err => err), diskFull)
      fs.promises.open = open
      assert.equal(written, 50)
      assert.equal(fs.readFileSync(file, 'utf8'), contents)
      assert.isFalse(fs.existsSync(file + '~'))

      await db.insertAsync({ _id: '5' })
      assert.equal(withoutCheckLines(fs.readFileSync(file, 'utf8')), withoutCheckLines(contents) + '{"_id":"5"}\n')
      await db.compactDatafileAsync()
      assert.deepEqual((await load()).getAllData().map(({ _id }) => _id).sort(), ['1', '3', '4', '5'])
    })

    it('The error of the rewrite is reported if it can\'t be removed', async function () {
      const db = await load()
      failRename()
      fs.promises.rm = async (...args) => {
        if (fs.existsSync(file + '~')) throw new Error('EBUSY')
        return rm(...args)
      }
      await assertRejects(db.compactDatafileAsync(), 'EIO')
    })

    it('It is removed if there is no datafile too, so that no later rewrite has to delete the only copy', async function () {
      const db = await load()
      expectWarnings(db)
      await db.insertAsync([{ _id: '1' }, { _id: '2' }])
      fs.unlinkSync(file)
      failRename()
      await assertRejects(db.compactDatafileAsync(), 'EIO')
      assert.isFalse(fs.existsSync(file + '~'))
      fs.promises.rename = rename
      await db.compactDatafileAsync()
      assert.isFalse(fs.existsSync(file + '~'))
      assert.deepEqual((await load()).getAllData().map(({ _id }) => _id).sort(), ['1', '2'])
    })

    it('No document comes back after a failed compaction and dropDatabase', async function () {
      const db = await load()
      await db.insertAsync({ a: 1 })
      failRename()
      await assertRejects(db.compactDatafileAsync(), 'EIO')
      fs.promises.rename = rename
      await db.dropDatabaseAsync()
      assert.deepEqual((await load()).getAllData(), [])
    })

    it('No document comes back after dropDatabase if an earlier process left it', async function () {
      const db = await load()
      await db.insertAsync({ a: 1 })
      fs.copyFileSync(file, file + '~')
      await db.dropDatabaseAsync()
      assert.isFalse(fs.existsSync(file + '~'))
      assert.deepEqual((await load()).getAllData(), [])
    })

    it('dropDatabase also removes it if there is no datafile', async function () {
      const db = await load()
      await db.insertAsync({ a: 1 })
      fs.renameSync(file, file + '~')
      await db.dropDatabaseAsync()
      assert.deepEqual((await load()).getAllData(), [])
    })

    it('dropDatabase removes it before the datafile, so that stopping in between brings nothing back', async function () {
      const db = await load()
      await db.insertAsync({ a: 1 })
      fs.writeFileSync(file + '~', '{"_id":"old"}\n')
      const { unlinkAsync } = storage
      const removed = []
      storage.unlinkAsync = async name => { removed.push(name); return unlinkAsync(name) }
      try {
        await db.dropDatabaseAsync()
      } finally {
        storage.unlinkAsync = unlinkAsync
      }
      assert.deepEqual(removed, [file + '~', file])
    })
  })

  describe('Looking for the datafile fails', function () {
    const { access } = fs.promises
    const directory = 'workspace/lookup'
    const file = directory + '/data.db'
    const contents = '{"_id":"1"}\n'
    const old = '{"_id":"old"}\n'

    beforeEach(() => {
      fs.rmSync(directory, { recursive: true, force: true })
      fs.mkdirSync(directory, { recursive: true })
    })

    afterEach(() => {
      fs.promises.access = access
      fs.rmSync(directory, { recursive: true, force: true })
    })

    const failAccessOnce = (failing, code = 'EIO') => {
      fs.promises.access = async (name, ...args) => {
        if (name !== failing) return access(name, ...args)
        fs.promises.access = access
        throw Object.assign(new Error(`${code}: lookup failed`), { code })
      }
    }
    const read = name => fs.readFileSync(name, 'utf8')

    it('A load fails and leaves the datafile and a temporary file next to it alone', async function () {
      fs.writeFileSync(file, contents)
      fs.writeFileSync(file + '~', old)
      const db = new Datastore({ filename: file })
      failAccessOnce(file)
      await assertRejects(db.loadDatabaseAsync(), 'EIO: lookup failed')
      assert.equal(read(file), contents)
      assert.equal(read(file + '~'), old)
      await db.loadDatabaseAsync()
      assert.deepEqual(db.getAllData(), [{ _id: '1' }])
    })

    it('A load fails and keeps the temporary file if that can not be looked for', async function () {
      fs.writeFileSync(file + '~', contents)
      const db = new Datastore({ filename: file })
      failAccessOnce(file + '~')
      await assertRejects(db.loadDatabaseAsync(), 'EIO: lookup failed')
      assert.isFalse(fs.existsSync(file))
      assert.equal(read(file + '~'), contents)
      await db.loadDatabaseAsync()
      assert.deepEqual(db.getAllData(), [{ _id: '1' }])
    })

    it('A datafile which exists after all is not emptied', async function () {
      fs.writeFileSync(file, contents)
      failAccessOnce(file, 'ENOENT')
      await storage.ensureDatafileIntegrityAsync(file)
      assert.equal(read(file), contents)
    })

    it('dropDatabase fails instead of reporting success', async function () {
      const db = new Datastore({ filename: file })
      await db.loadDatabaseAsync()
      await db.insertAsync({ _id: '1' })
      failAccessOnce(file)
      await assertRejects(db.dropDatabaseAsync(), 'EIO: lookup failed')
      assert.equal(withoutCheckLines(read(file)), contents)
    })

    it('A missing datafile is still created, also in a folder which does not exist yet', async function () {
      for (const filename of [file, directory + '/new/folder/data.db']) {
        await new Datastore({ filename }).loadDatabaseAsync()
        assert.equal(read(filename), '')
      }
    })

    it('A link whose target does not exist yet still works', async function () {
      if (process.platform === 'win32') this.skip()
      fs.symlinkSync('target.db', file)
      const db = new Datastore({ filename: file })
      await db.loadDatabaseAsync()
      await db.insertAsync({ _id: '1' })
      assert.include(read(file), '"_id":"1"')
    })
  })

  describe('Partial writes', function () {
    const { appendFile, rename, stat, truncate } = fs.promises
    const newDb = 'workspace/partial.db'
    let diskFull

    beforeEach(function () {
      diskFull = new Error('ENOSPC: no space left on device') // Storage marks it if the file can't be cut back
      fs.rmSync(newDb, { force: true })
    })

    afterEach(function () {
      Object.assign(fs.promises, { appendFile, rename, stat, truncate })
      fs.rmSync(newDb, { force: true })
    })

    // The next append writes part of its data then fails, the following ones work
    const failNextAppendAfter = nbBytes => {
      fs.promises.appendFile = async (filename, data) => {
        fs.promises.appendFile = appendFile
        fs.appendFileSync(filename, data.subarray(0, nbBytes))
        throw diskFull
      }
    }

    const failsWith = async (promise, expected) => assert.strictEqual(await promise.catch(e => e), expected)

    const checkReloadedIds = async expected => {
      const db = new Datastore({ filename: testDb, corruptAlertThreshold: 0 })
      await db.loadDatabaseAsync()
      assert.deepEqual(db.getAllData().map(doc => doc._id).sort(), expected)
    }

    it('A line that was partially written does not corrupt the next one', async function () {
      failNextAppendAfter(8)
      await failsWith(d.insertAsync({ _id: 'failed' }), diskFull)
      await d.insertAsync({ _id: 'next' })
      await checkReloadedIds(['next'])
    })

    it('Documents of a failed batch insert do not come back after a reload, even if their line was fully written', async function () {
      failNextAppendAfter('{"$$batch":["01234567","01234567"]}\n{"_id":"failed1"}\n{"_id"'.length)
      await failsWith(d.insertAsync([{ _id: 'failed1' }, { _id: 'failed2' }]), diskFull)
      await checkReloadedIds([])
    })

    it('Undoing a failed index write does not affect documents inserted at the same time', async function () {
      failNextAppendAfter(8)
      const creation = d.ensureIndexAsync({ fieldName: 'a' })
      const insertion = d.insertAsync({ _id: 'next' })
      await failsWith(creation, diskFull)
      await insertion
      assert.deepEqual(Object.keys(d.indexes), ['_id'])
      await checkReloadedIds(['next'])
    })

    it('A failed append leaves the file at its previous size in bytes, or empty if it did not exist', async function () {
      failNextAppendAfter(3)
      await failsWith(storage.appendFileAsync(newDb, 'line\n', 'utf8'), diskFull)
      assert.equal(fs.readFileSync(newDb, 'utf8'), '')

      await storage.appendFileAsync(newDb, 'é€😀\n', 'utf8')
      failNextAppendAfter(3)
      await failsWith(storage.appendFileAsync(newDb, 'line\n', 'utf8'), diskFull)
      assert.equal(fs.readFileSync(newDb, 'utf8'), 'é€😀\n')
    })

    it('The error of the append is returned even if the file can not be cut back', async function () {
      for (const brokenTruncate of [async () => { throw new Error('truncate') }, () => { throw new Error('truncate') }]) {
        fs.promises.truncate = brokenTruncate
        failNextAppendAfter(3)
        await failsWith(storage.appendFileAsync(newDb, 'line\n', 'utf8'), diskFull)
      }
    })

    it('Only if the file can not be cut back, the error says that its end is unknown', async function () {
      failNextAppendAfter(3)
      await failsWith(storage.appendFileAsync(newDb, 'line\n', 'utf8'), diskFull)
      assert.notProperty(diskFull, 'isEndUnknown')

      fs.promises.truncate = async () => { throw new Error('truncate') }
      failNextAppendAfter(3)
      await failsWith(storage.appendFileAsync(newDb, 'line\n', 'utf8'), diskFull)
      assert.isTrue(diskFull.isEndUnknown)
    })

    describe('If a failed save can not be cut off again', function () {
      const failTruncate = () => {
        fs.promises.truncate = async () => {
          fs.promises.truncate = truncate
          throw new Error('truncate')
        }
      }
      const first = withCheckLine('$$batch', ['{"_id":"1","a":1}'])
      const failed = withCheckLine('$$batch', ['{"_id":"failed1","a":2}', '{"_id":"failed2","a":3}'])

      beforeEach(async function () {
        await d.ensureIndexAsync({ fieldName: 'a', unique: true })
        await d.compactDatafileAsync()
        await d.insertAsync({ _id: '1', a: 1 })
      })

      const failInsertAsync = async length => {
        failTruncate()
        failNextAppendAfter(length)
        await failsWith(d.insertAsync([{ _id: 'failed1', a: 2 }, { _id: 'failed2', a: 3 }]), diskFull)
        assert.isTrue(fs.readFileSync(testDb, 'utf8').endsWith(first + failed.slice(0, length)))
        assert.deepEqual(d.getAllData(), [{ _id: '1', a: 1 }])
      }

      for (const length of [0, 5, failed.indexOf('\n') + 1, failed.length - 5, failed.length]) {
        it(`The next save rewrites the datafile, which has only what was confirmed then, after ${length} of ${failed.length} characters`, async function () {
          await failInsertAsync(length)

          // If that can't be done, the save fails, too, and the next one tries again
          const before = fs.readFileSync(testDb, 'utf8')
          const renameError = new Error('EIO')
          fs.promises.rename = async () => {
            fs.promises.rename = rename
            throw renameError
          }
          await failsWith(d.insertAsync({ _id: 'failed3' }), renameError)
          assert.equal(fs.readFileSync(testDb, 'utf8'), before)

          await d.insertAsync({ _id: '2', a: 2 }) // The value which the failed save has, too
          await d.insertAsync({ _id: '3', a: 3 })
          assert.equal(fs.readFileSync(testDb, 'utf8'),
            withCheckLine('$$block', ['{"_id":"1","a":1}', '{"_id":"2","a":2}', '{"$$indexCreated":{"fieldName":"a","unique":true,"sparse":false}}']) +
            withCheckLine('$$batch', ['{"_id":"3","a":3}']))
          await checkReloadedIds(['1', '2', '3'])
          assert.deepEqual(findCopies(testDb), []) // Nobody was told that this save is there
        })
      }

      it('If that was a change of an index, undoing it is saved, although memory does not change', async function () {
        for (const [change, undo, names] of [
          [() => d.ensureIndexAsync({ fieldName: 'b' }), () => d.removeIndexAsync('b'), ['_id', 'a']],
          [() => d.removeIndexAsync('a'), () => d.ensureIndexAsync({ fieldName: 'a', unique: true }), ['_id', 'a']]
        ]) {
          failTruncate()
          failNextAppendAfter(1000) // All of it
          await failsWith(change(), diskFull)
          await undo()
          assert.deepEqual(Object.keys(d.indexes), names)
          const reloaded = new Datastore({ filename: testDb })
          await reloaded.loadDatabaseAsync()
          assert.deepEqual(Object.keys(reloaded.indexes), names)
        }
      })

      it('So does a compaction, and a change of an index', async function () {
        for (const change of [() => d.compactDatafileAsync(), () => d.ensureIndexAsync({ fieldName: 'b' })]) {
          await failInsertAsync(failed.length - 5)
          await change()
          assert.notInclude(fs.readFileSync(testDb, 'utf8'), 'failed')
          await d.removeAsync({ _id: '1' })
          await checkReloadedIds([])
          await d.loadDatabaseAsync() // The other datastore has compacted the file
          await d.insertAsync({ _id: '1', a: 1 })
        }
      })
    })

    it('Nothing is written or cut if the size of the file can not be read', async function () {
      const statError = Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })
      fs.writeFileSync(newDb, 'line\n')
      fs.promises.stat = async () => { throw statError }
      failNextAppendAfter(3)
      await failsWith(storage.appendFileAsync(newDb, 'next\n', 'utf8'), statError)
      assert.equal(fs.readFileSync(newDb, 'utf8'), 'line\n')
    })
  }) // ==== End of 'Partial writes' ====

  describe('TTL indexes', function () {
    const { appendFileAsync } = storage
    const hour = 3600 * 1000

    afterEach(function () { storage.appendFileAsync = appendFileAsync })

    const load = async () => {
      const db = new Datastore({ filename: testDb })
      await db.loadDatabaseAsync()
      return db
    }

    const checkIds = async (db, expected) => {
      const docs = await db.findAsync({})
      assert.deepEqual(docs.map(doc => doc._id).sort(), expected)
    }

    const writeDatafile = (indexOptions, oldDate = new Date(Date.now() - 2 * hour)) => {
      fs.writeFileSync(testDb, [
        { _id: 'old', at: oldDate },
        { _id: 'recent', at: new Date() },
        { $$indexCreated: indexOptions }
      ].map(line => model.serialize(line) + '\n').join(''), 'utf8')
    }

    it('Documents still expire after a reload', async function () {
      await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
      await d.insertAsync([{ _id: 'old', at: new Date(Date.now() - 2 * hour) }, { _id: 'recent', at: new Date() }])
      await checkIds(await load(), ['recent'])
    })

    it('Documents still expire after the datafile was compacted, even with a TTL of 0', async function () {
      await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 0 })
      await d.insertAsync([{ _id: 'old', at: new Date(Date.now() - 2 * hour) }, { _id: 'future', at: new Date(Date.now() + hour) }])
      // Loading compacts the datafile, so the second load only sees what compaction wrote
      await load()
      await checkIds(await load(), ['future'])
    })

    it('A datafile whose index lost its TTL loads, and ensureIndex brings the TTL back without changing the index', async function () {
      writeDatafile({ fieldName: 'at', unique: true, sparse: false })

      const db = await load()
      await checkIds(db, ['old', 'recent'])
      await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
      await checkIds(db, ['recent'])

      const reloaded = await load()
      assert.equal(reloaded.ttlIndexes.at, 3600)
      assert.equal(reloaded.indexes.at.unique, true)
    })

    it('ensureIndex does not change the TTL of an index that already has one', async function () {
      writeDatafile({ fieldName: 'at', expireAfterSeconds: 3 * 3600 })

      const db = await load()
      await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
      await checkIds(db, ['old', 'recent'])
    })

    it('If the TTL added to an existing index can not be persisted, it is not applied', async function () {
      writeDatafile({ fieldName: 'at', unique: false, sparse: false })

      const db = await load()
      storage.appendFileAsync = async () => { throw new Error('ENOSPC') }
      await assertRejects(db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 }), 'ENOSPC')
      assert.deepEqual(Object.keys(db.indexes), ['_id', 'at'])
      await checkIds(db, ['old', 'recent'])
    })

    it('A TTL that JSON can not represent, such as Infinity, does not become an immediate expiry', async function () {
      writeDatafile({ fieldName: 'at', expireAfterSeconds: Infinity })
      assert.include(fs.readFileSync(testDb, 'utf8'), '"expireAfterSeconds":null')
      await checkIds(await load(), ['old', 'recent'])
    })

    it('Removing a TTL index removes its TTL, which is not persisted if the index is created again without one', async function () {
      writeDatafile({ fieldName: 'at', expireAfterSeconds: 3600 })

      const db = await load()
      await db.removeIndexAsync('at')
      await db.ensureIndexAsync({ fieldName: 'at' })
      await checkIds(db, ['old', 'recent'])
      await checkIds(await load(), ['old', 'recent'])
    })

    it('An index that could not be created does not leave its TTL behind', async function () {
      const date = new Date(Date.now() - 2 * hour)
      await d.insertAsync([{ _id: '1', at: date }, { _id: '2', at: date }])
      const err = await d.ensureIndexAsync({ fieldName: 'at', unique: true, expireAfterSeconds: 3600 }).catch(e => e)
      assert.equal(err.errorType, 'uniqueViolated')
      await checkIds(d, ['1', '2'])
    })

    it('Calling ensureIndex with a null expireAfterSeconds does not add a TTL', async function () {
      writeDatafile({ fieldName: 'at', unique: false, sparse: false })

      const db = await load()
      await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: null })
      await checkIds(db, ['old', 'recent'])

      await db.removeIndexAsync('at')
      await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: null })
      await checkIds(db, ['old', 'recent'])
      await checkIds(await load(), ['old', 'recent'])
    })

    it('Documents expire if the TTL index is on a nested field', async function () {
      await d.ensureIndexAsync({ fieldName: 'nested.at', expireAfterSeconds: 3600 })
      await d.insertAsync([
        { _id: 'old', nested: { at: new Date(Date.now() - 2 * hour) } },
        { _id: 'recent', nested: { at: new Date() } },
        { _id: 'array', nested: [{ at: new Date(Date.now() - 2 * hour) }] },
        { _id: 'null', nested: null },
        { _id: 'none' }
      ])
      await checkIds(d, ['array', 'none', 'null', 'recent'])
    })

    it('An expiry of null is not written', async function () {
      await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: null })
      assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), '{"$$indexCreated":{"fieldName":"at"}}\n')
    })

    it('ensureIndex without a TTL before the load has ended turns off the one which the datafile has', async function () {
      for (const waits of [true, false]) {
        writeDatafile({ fieldName: 'at', expireAfterSeconds: 3600 })
        const db = new Datastore({ filename: testDb })
        const creation = waits ? await db.ensureIndexAsync({ fieldName: 'at' }) : null
        await Promise.all([creation, db.loadDatabaseAsync(), waits ? null : db.ensureIndexAsync({ fieldName: 'at' })])
        await checkIds(db, ['old', 'recent'])
        assert.deepEqual((await load()).ttlIndexes, {})
      }
    })

    it('The _id index can not be given a TTL', async function () {
      await d.insertAsync({ _id: new Date(0) })
      await d.ensureIndexAsync({ fieldName: '_id', expireAfterSeconds: 3600 })
      await checkIds(d, [new Date(0)])
    })

    it('A datafile with expireAfterSeconds on several fields loads, and nothing expires', async function () {
      const both = { _id: 'both', at: new Date(0), b: new Date(0) }
      // An index on a field with a comma in its name is dropped, so it doesn't expire anything either
      for (const [doc, expected] of [[both, ['_id', 'at,b']], [{ ...both, 'at,b': new Date(0) }, ['_id']]]) {
        writeDatafile({ fieldName: 'at,b', unique: false, sparse: false, expireAfterSeconds: 3600 })
        fs.appendFileSync(testDb, model.serialize(doc) + '\n')

        for (let i = 0; i < 2; i += 1) {
          const db = new Datastore({ filename: testDb })
          db.on('warning', () => {})
          await db.loadDatabaseAsync()
          assert.deepEqual(Object.keys(db.indexes), expected)
          assert.deepEqual(db.ttlIndexes, {})
          await checkIds(db, ['both', 'old', 'recent'])
        }
      }
    })
  }) // ==== End of 'TTL indexes' ====

  describe('Loading again', function () {
    const { appendFileAsync, crashSafeWriteFileLinesAsync, readFileStream } = storage
    const diskError = Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })

    afterEach(function () { Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync, readFileStream }) })

    const load = async (filename = testDb) => {
      const db = new Datastore({ filename })
      db.on('warning', () => {}) // Some of these files have an unfinished line
      await db.loadDatabaseAsync()
      return db
    }

    const stateOf = db => ({
      docs: db.getAllData(),
      indexes: Object.keys(db.indexes).map(name => [db._getIndexOptions(name), db.indexes[name].getAll().length])
    })

    it('A load that fails leaves the datastore as it was, and compacting does not erase the datafile', async () => {
      expectWarnings(d)
      await d.insertAsync(Array.from({ length: 20 }, (_, i) => ({ _id: 'k' + i })))
      await d.ensureIndexAsync({ fieldName: 'a' })
      const contents = fs.readFileSync(testDb, 'utf8')
      fs.writeFileSync(testDb, 'garbage\n'.repeat(5) + contents)
      await assertRejects(d.loadDatabaseAsync(), /corrupt/)
      assert.equal(d.getAllData().length, 20)
      assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])
      await assertRejects(d.compactDatafileAsync(), /changed/)
      assert.equal(fs.readFileSync(testDb, 'utf8'), 'garbage\n'.repeat(5) + contents)

      fs.rmSync(testDb)
      await d.compactDatafileAsync()
      const reloaded = new Datastore({ filename: testDb })
      await reloaded.loadDatabaseAsync()
      assert.equal(reloaded.getAllData().length, 20)
    })

    const failures = {
      'the datafile can not be read': {
        prepare: () => {
          storage.readFileStream = () => {
            storage.readFileStream = readFileStream
            return new Readable({ read () { this.destroy(diskError) } })
          }
        },
        check: err => assert.equal(err.code, 'EIO')
      },
      'the datafile violates a unique index that is set in memory': {
        prepare: () => fs.writeFileSync(testDb, '{"_id":"x","a":1}\n{"_id":"y","a":1}\n'),
        check: err => assert.equal(err.errorType, 'uniqueViolated')
      }
    }
    for (const [reason, { prepare, check }] of Object.entries(failures)) {
      it(`Nothing changes and nothing is lost if ${reason}`, async function () {
        expectWarnings(d)
        await d.insertAsync(Array.from({ length: 20 }, (_, i) => ({ _id: 'k' + i, a: i, at: new Date() })))
        await d.ensureIndexAsync({ fieldName: 'a', unique: true })
        await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
        const before = stateOf(d)
        prepare()
        check(await d.loadDatabaseAsync().then(() => null, e => e))
        assert.deepEqual(stateOf(d), before)

        fs.rmSync(testDb) // Otherwise a compaction is refused if something else has changed it
        await d.compactDatafileAsync()
        assert.deepEqual(stateOf(await load()), before)
      })
    }

    const failRewrite = () => {
      storage.crashSafeWriteFileLinesAsync = async () => {
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        throw diskError
      }
    }

    it('If only the rewrite of a load fails, what it has read is kept, also by the next compaction', async function () {
      await d.insertAsync({ _id: 'mine', a: 1, at: new Date() })
      await d.ensureIndexAsync({ fieldName: 'a', unique: true })
      await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
      fs.appendFileSync(testDb, '{"_id":"external","a":2}\n{"$$indexCreated":{"fieldName":"c","sparse":true}}\n')
      failRewrite()
      await assertRejects(d.loadDatabaseAsync(), /EIO/)
      await assertRejects(d.insertAsync({ _id: 'other', a: 2 }), /unique/)
      await d.insertAsync({ _id: 'later', a: 3 })
      for (const compacts of [false, true]) {
        if (compacts) await d.compactDatafileAsync()
        fs.copyFileSync(testDb, 'workspace/copy.db') // Loading the file itself would compact it, which is a change for d
        const reloaded = await load('workspace/copy.db')
        assert.deepEqual(stateOf(reloaded), stateOf(d))
        assert.sameMembers(reloaded.getAllData().map(doc => doc._id), ['mine', 'external', 'later'])
        assert.deepEqual(Object.keys(reloaded.indexes), ['_id', 'a', 'at', 'c'])
      }
    })

    it('After a load which could not rewrite the datafile, the next save does, and later ones append again', async function () {
      await d.ensureIndexAsync({ fieldName: 'a', unique: true })
      const old = '{"_id":"1","a":1}\n{"_id":"2"}\n{"_id":"2","a":2}' // Without a line feed at the end
      fs.writeFileSync(testDb, old)
      failRewrite()
      await assertRejects(d.loadDatabaseAsync(), /EIO/)

      // If a save can't do it either, nothing changes
      const before = stateOf(d)
      for (const change of [
        () => d.insertAsync({ _id: 'failed', a: 3 }),
        () => d.updateAsync({ _id: '1' }, { $set: { a: 3 } }),
        () => d.removeAsync({}, { multi: true }),
        () => d.ensureIndexAsync({ fieldName: 'b' }),
        () => d.removeIndexAsync('a')
      ]) {
        failRewrite()
        assert.strictEqual(await change().catch(err => err), diskError)
        assert.deepEqual(stateOf(d), before)
        assert.equal(fs.readFileSync(testDb, 'utf8'), old)
      }

      await d.insertAsync({ _id: 'later', a: 3 })
      const saved = fs.readFileSync(testDb, 'utf8')
      assert.equal(saved, withCheckLine('$$block', [
        '{"_id":"1","a":1}', '{"_id":"2","a":2}', '{"_id":"later","a":3}', '{"$$indexCreated":{"fieldName":"a","unique":true,"sparse":false}}'
      ]))
      await d.insertAsync({ _id: 'later2' })
      assert.equal(fs.readFileSync(testDb, 'utf8'), saved + withCheckLine('$$batch', ['{"_id":"later2"}']))
      assert.deepEqual(stateOf(await load()), stateOf(d))
    })

    it('If only old lines are left in the datafile, the next save is appended, and keeps what something else has added', async function () {
      // ensureIndex has saved only the options which it was given, and older versions did, too
      const indexes = [{ fieldName: 'a' }, { fieldName: 'b', unique: true, sparse: true }, { fieldName: 'at', expireAfterSeconds: 3600 }, { fieldName: 'c', expireAfterSeconds: null }]
      const old = ['{"_id":"1","b":1}', '{"_id":"1","b":2}', ...indexes.map(options => JSON.stringify({ $$indexCreated: options }))].map(line => line + '\n').join('')
      for (const isFirst of [true, false]) {
        fs.writeFileSync(testDb, old)
        const db = isFirst ? new Datastore({ filename: testDb }) : d
        expectWarnings(db)
        if (isFirst) await db.loadDatabaseAsync()
        fs.writeFileSync(testDb, old)
        failRewrite()
        await assertRejects(db.loadDatabaseAsync(), /EIO/)

        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        storage.crashSafeWriteFileLinesAsync = () => assert.fail('should append')
        await db.insertAsync({ _id: '2' })
        await db.ensureIndexAsync({ fieldName: 'a' })
        await db.removeIndexAsync('missing')
        assert.equal(fs.readFileSync(testDb, 'utf8'), old + '{"_id":"external"}\n' + withCheckLine('$$batch', ['{"_id":"2"}']))
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        const reloaded = await load()
        assert.deepEqual(reloaded.getAllData(), [{ _id: '1', b: 2 }, { _id: '2' }, { _id: 'external' }])
        assert.deepEqual(stateOf(reloaded).indexes.map(([options]) => options), stateOf(db).indexes.map(([options]) => options))
      }
    })

    it('If such a save has replaced the datafile, and only flushing its folder fails, it is done', async function () {
      await d.ensureIndexAsync({ fieldName: 'a' })
      fs.writeFileSync(testDb, '{"_id":"1"}\n{"_id":"1","a":1}\n')
      failRewrite()
      await assertRejects(d.loadDatabaseAsync(), /EIO/)
      storage.crashSafeWriteFileLinesAsync = async (...args) => {
        const datafileReplaced = await crashSafeWriteFileLinesAsync(...args)
        throw Object.assign(new Error('last flush'), { datafileReplaced })
      }
      await d.insertAsync({ _id: '2' })
      assert.deepEqual(d.getAllData(), [{ _id: '1', a: 1 }, { _id: '2' }])
      const saved = fs.readFileSync(testDb, 'utf8')
      await d.insertAsync({ _id: '3' })
      assert.equal(fs.readFileSync(testDb, 'utf8'), saved + withCheckLine('$$batch', ['{"_id":"3"}']))
      storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
      assert.deepEqual(stateOf(await load()), stateOf(d))
    })

    it('If a load could not rewrite the datafile, an unfinished save which it has left out never comes back', async function () {
      d.on('warning', () => {})
      await d.ensureIndexAsync({ fieldName: 'a', unique: true })
      await d.insertAsync({ _id: '1', a: 1 })
      fs.appendFileSync(testDb, withCheckLine('$$batch', ['{"_id":"cut","a":2}', '{"_id":"cut2","a":3}']).slice(0, -5))
      failRewrite()
      await d.loadDatabaseAsync()
      await d.insertAsync({ _id: '2', a: 2 }) // The value which the unfinished save has, too
      const reloaded = new Datastore({ filename: testDb })
      reloaded.on('warning', ({ type }) => assert.fail(type))
      await reloaded.loadDatabaseAsync()
      await wait(5)
      assert.deepEqual(reloaded.getAllData(), [{ _id: '1', a: 1 }, { _id: '2', a: 2 }])
    })

    it('An index which such a load has dropped is gone with the next save, which could violate it', async function () {
      expectWarnings(d, 'index-dropped')
      const at = { $$date: 1 }
      fs.writeFileSync(testDb, [{ _id: '1', at }, { _id: '2', at }, { $$indexCreated: { fieldName: 'at', unique: true, sparse: true } }].map(line => JSON.stringify(line) + '\n').join(''))
      failRewrite()
      await assertRejects(d.loadDatabaseAsync(), /EIO/)
      await d.insertAsync([{ _id: '3', at: 'x' }, { _id: '4', at: 'x' }])
      const reloaded = await load()
      assert.lengthOf(reloaded.getAllData(), 4)
      assert.deepEqual(Object.keys(reloaded.indexes), ['_id'])
    })

    it('Loading again takes the options from the datafile, also if something has changed them after a load which could not rewrite it', async function () {
      for (const [options, first, then, expected] of [
        [{ expireAfterSeconds: 3600 }, { unique: true }, {}, { unique: false, expireAfterSeconds: 3600 }],
        [{ unique: true }, null, {}, { unique: false }],
        [{ expireAfterSeconds: 3600 }, {}, { unique: true }, { unique: true, expireAfterSeconds: 3600 }]
      ]) {
        const write = (docs, options) => {
          const lines = options ? [...docs, { $$indexCreated: { fieldName: 'at', ...options } }] : docs
          fs.writeFileSync(testDb, lines.map(line => JSON.stringify(line) + '\n').join(''))
        }
        await d.ensureIndexAsync({ fieldName: 'at', ...options })
        write([{ _id: '1', at: 1 }], first)
        failRewrite()
        await assertRejects(d.loadDatabaseAsync(), /EIO/)
        write([{ _id: '1', at: 1 }, { _id: '2', at: expected.unique ? 2 : 1 }], then)
        await d.loadDatabaseAsync()
        for (const db of [d, await load()]) {
          assert.deepEqual(db._getIndexOptions('at'), { fieldName: 'at', sparse: false, ...expected })
          assert.lengthOf(db.getAllData(), 2)
        }
        await d.removeIndexAsync('at')
        await d.removeAsync({}, { multi: true })
      }
    })

    it('If the first load can not rewrite the datafile, an index which it has dropped is tried again by the next one', async function () {
      const at = { $$date: 1 }
      const contents = [{ _id: '1', at }, { _id: '2', at }].map(line => JSON.stringify(line) + '\n').join('')
      fs.writeFileSync(testDb, contents)
      const db = new Datastore({ filename: testDb })
      const warnings = []
      db.on('warning', ({ type }) => warnings.push(type))
      await db.ensureIndexAsync({ fieldName: 'at', unique: true, sparse: true })
      failRewrite()
      await assertRejects(db.loadDatabaseAsync(), /EIO/)
      await wait(5)
      assert.deepEqual(warnings, [])
      assert.deepEqual(Object.keys(db.indexes), ['_id', 'at'])

      fs.writeFileSync(testDb, '{"_id":"1"}\n')
      await db.loadDatabaseAsync()
      for (const loaded of [db, await load()]) assert.isTrue(loaded.indexes.at.unique)
    })

    it('removeIndex writes nothing if the index does not exist', async function () {
      await d.insertAsync({ _id: '1' })
      const contents = fs.readFileSync(testDb, 'utf8')
      storage.appendFileAsync = async () => { throw diskError }
      await d.removeIndexAsync('a')
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
    })

    describe('The datafile ends without a line feed, and the load does not rewrite it', function () {
      const garbage = 'garbage\n'.repeat(5)
      const external = '{"_id":"external"}'
      const failAppend = () => {
        storage.appendFileAsync = async () => {
          storage.appendFileAsync = appendFileAsync
          throw diskError
        }
      }
      const readAnywayAsync = async () => {
        const db = new Datastore({ filename: testDb, corruptAlertThreshold: 1 })
        db.on('warning', () => {})
        await db.loadDatabaseAsync()
        return db.getAllData().map(doc => doc._id)
      }

      for (const count of [1, 30]) {
        it(`What is written next starts a new line, after ${count} documents`, async function () {
          await d.insertAsync(Array.from({ length: count }, (_, i) => ({ _id: 'k' + i })))
          fs.appendFileSync(testDb, external)
          const contents = fs.readFileSync(testDb, 'utf8')
          failRewrite()
          await assertRejects(d.loadDatabaseAsync(), /EIO/)
          failAppend()
          await assertRejects(d.insertAsync({ _id: 'failed' }), /EIO/) // The line is still unfinished
          await d.insertAsync({ _id: 'later' })
          await d.ensureIndexAsync({ fieldName: 'a' })
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents + '\n' +
            withCheckLine('$$batch', ['{"_id":"later"}']) + withCheckLine('$$batch', ['{"$$indexCreated":{"fieldName":"a"}}']))
          assert.deepEqual(stateOf(await load()), stateOf(d))
          assert.lengthOf(d.getAllData(), count + 2)
        })

        it(`The same if the load was refused, after ${count} documents`, async function () {
          expectWarnings(d)
          await d.ensureIndexAsync({ fieldName: 'a', unique: true })
          await d.insertAsync(Array.from({ length: count }, (_, i) => ({ _id: 'k' + i, a: i })))
          fs.appendFileSync(testDb, '{"_id":"external","a":0}')
          const contents = fs.readFileSync(testDb, 'utf8')
          await assertRejects(d.loadDatabaseAsync(), /unique/)
          failAppend()
          await assertRejects(d.insertAsync({ _id: 'failed', a: -1 }), /EIO/) // The line is still unfinished
          await d.insertAsync({ _id: 'later', a: -2 })
          await d.insertAsync({ _id: 'later2', a: -3 })
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents + '\n' +
            withCheckLine('$$batch', ['{"_id":"later","a":-2}']) + withCheckLine('$$batch', ['{"_id":"later2","a":-3}']))
        })
      }

      it('An index change starts a new line, too', async function () {
        expectWarnings(d)
        fs.writeFileSync(testDb, garbage + external)
        await assertRejects(d.loadDatabaseAsync(), /corrupt/)
        await d.ensureIndexAsync({ fieldName: 'a' })
        assert.equal(fs.readFileSync(testDb, 'utf8'), garbage + external + '\n' + withCheckLine('$$batch', ['{"$$indexCreated":{"fieldName":"a"}}']))
      })

      const docs = Array.from({ length: 20 }, (_, i) => `{"_id":"${i}"}\n`).join('')

      it('A line which was only partly written stays as it is, also if it ends within a character', async function () {
        expectWarnings(d)
        const line = Buffer.from('{"_id":"€"}')
        for (const length of [3, 9, 10, 11]) { // 9 and 10 end within the character
          const contents = Buffer.concat([Buffer.from(garbage + docs), line.subarray(0, length)])
          fs.writeFileSync(testDb, contents)
          await assertRejects(d.loadDatabaseAsync(), /corrupt/)
          failAppend()
          await assertRejects(d.insertAsync({ _id: 'failed' }), /EIO/)
          for (const _id of ['later', 'later2']) await d.insertAsync({ _id })
          const later = Buffer.from('\n{"_id":"later"}\n{"_id":"later2"}\n')
          assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'latin1')), Buffer.concat([contents, later]).toString('latin1'))
          const ids = await readAnywayAsync()
          assert.includeMembers(ids, ['0', '19', 'later', 'later2'])
          assert.equal(ids.includes('€'), length === line.length)
          await d.removeAsync({}, { multi: true })
        }
      })

      for (const [what, change, otherIds] of [
        ['finishes that line', () => fs.appendFileSync(testDb, 'ternal"}'), ['external']],
        ['finishes that line and adds another one', () => fs.appendFileSync(testDb, 'ternal"}\n{"_id":"external2"}'), ['external', 'external2']],
        ['replaces the datafile', () => fs.writeFileSync(testDb, external), ['external']],
        ['deletes the datafile', () => fs.unlinkSync(testDb), []]
      ]) {
        it(`Nothing is lost if something else ${what} before the next write`, async function () {
          expectWarnings(d)
          fs.writeFileSync(testDb, garbage + docs + '{"_id":"ex')
          await assertRejects(d.loadDatabaseAsync(), /corrupt/)
          change()
          const before = fs.existsSync(testDb) ? fs.readFileSync(testDb, 'utf8') : ''
          await d.insertAsync({ _id: 'later' })
          assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), before + '\n{"_id":"later"}\n')
          assert.includeMembers(await readAnywayAsync(), [...otherIds, 'later'])
        })
      }

      it('Compacting ends this, and a failed read does not', async function () {
        expectWarnings(d)
        for (const [before, error] of [[garbage, /corrupt/], ['', /EIO/]]) {
          const loadAsync = async () => {
            fs.writeFileSync(testDb, before + external)
            if (!before) failRewrite()
            await assertRejects(d.loadDatabaseAsync(), error)
          }
          await loadAsync()
          failures['the datafile can not be read'].prepare()
          await assertRejects(d.loadDatabaseAsync(), /EIO/)
          await d.insertAsync({ _id: '1' })
          assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), before + external + '\n{"_id":"1"}\n')

          await loadAsync()
          if (before) fs.rmSync(testDb) // Otherwise this is refused, since the garbage isn't from this datastore
          await d.compactDatafileAsync()
          const contents = fs.readFileSync(testDb, 'utf8')
          await d.insertAsync({ _id: '2' })
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents + withCheckLine('$$batch', ['{"_id":"2"}']))
          await d.removeAsync({}, { multi: true })
        }
      })
    })

    it('ensureIndex saves the expiry if the datafile has another one or none, and the load could not rewrite it', async function () {
      await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
      for (const expireAfterSeconds of [undefined, 7200]) {
        fs.writeFileSync(testDb, model.serialize({ $$indexCreated: { fieldName: 'at', expireAfterSeconds } }) + '\n')
        failRewrite()
        await assertRejects(d.loadDatabaseAsync(), /EIO/)
        await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
        for (const db of [d, await load()]) assert.deepEqual(db.ttlIndexes, { at: 3600 })
      }
      const contents = fs.readFileSync(testDb, 'utf8')
      await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
    })

    it('If the datafile lacks an index on a field such as constructor, and the load could not rewrite it, the next save does', async function () {
      await d.ensureIndexAsync({ fieldName: 'constructor' })
      fs.writeFileSync(testDb, '{"_id":"1"}\n')
      failRewrite()
      await assertRejects(d.loadDatabaseAsync(), /EIO/)
      await d.insertAsync({ _id: '2' })
      assert.deepEqual(Object.keys((await load()).indexes), ['_id', 'constructor'])
    })

    for (const [before, now, docs] of [
      ['unique', 'not unique', [{ _id: '1', b: 1 }, { _id: '2', b: 1 }]],
      ['not sparse', 'sparse', [{ _id: '1' }, { _id: '2' }]]
    ]) {
      it(`An expiry is saved with the options which the index has in the datafile by then, if it was ${before} and is ${now}`, async function () {
        await d.ensureIndexAsync({ fieldName: 'b', unique: true })
        const options = now === 'sparse' ? { fieldName: 'b', unique: true, sparse: true } : { fieldName: 'b' }
        fs.writeFileSync(testDb, [...docs, { $$indexCreated: options }].map(line => model.serialize(line) + '\n').join(''))
        const loading = d.loadDatabaseAsync()
        const changes = [d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 3600 }), d.removeIndexAsync('b')]
        const errors = []
        const loadAfter = write => async (filename, ...args) => {
          const result = await write(filename, ...args)
          const contents = fs.readFileSync(filename, 'utf8')
          const mocks = { ...storage }
          Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync })
          errors.push(await load().then(() => null, e => e)) // This can rewrite the datafile
          Object.assign(storage, mocks)
          fs.writeFileSync(filename, contents)
          return result
        }
        storage.appendFileAsync = loadAfter(appendFileAsync)
        storage.crashSafeWriteFileLinesAsync = async () => {
          storage.crashSafeWriteFileLinesAsync = loadAfter(crashSafeWriteFileLinesAsync)
          throw diskError
        }
        await assertRejects(loading, /EIO/)
        await Promise.all(changes)
        assert.deepEqual(errors, [null, null])
        assert.deepEqual(Object.keys((await load()).indexes), ['_id'])
      })
    }

    it('Calls of ensureIndex around the reading of the datafile win over its expiry before the first load, and not when loading again', async function () {
      for (const isLoaded of [true, false]) {
        fs.writeFileSync(testDb, '{"$$indexCreated":{"fieldName":"at","expireAfterSeconds":7200}}\n')
        const db = isLoaded ? d : new Datastore({ filename: testDb })
        const changes = []
        storage.crashSafeWriteFileLinesAsync = async () => {
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          assert.deepEqual(db.ttlIndexes, isLoaded ? { at: 7200 } : {})
          changes.push(db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 }))
          throw diskError
        }
        const loading = db.loadDatabaseAsync()
        changes.push(db.ensureIndexAsync({ fieldName: 'at' }))
        await assertRejects(loading, /EIO/)
        await Promise.all(changes)
        if (!isLoaded) await db.loadDatabaseAsync()
        for (const loaded of [db, await load()]) assert.deepEqual(loaded.ttlIndexes, { at: isLoaded ? 7200 : 3600 })
      }
    })

    it('An index which something else has removed from the datafile is saved again, also if the load could not do it', async function () {
      await d.ensureIndexAsync({ fieldName: 'a' })
      fs.writeFileSync(testDb, '{"_id":"1"}\n')
      failRewrite()
      await assertRejects(d.loadDatabaseAsync(), /EIO/)
      assert.deepEqual(Object.keys(d.indexes), ['_id', 'a'])
      await d.ensureIndexAsync({ fieldName: 'a' })
      assert.deepEqual(stateOf(await load()), stateOf(d))
    })

    it('Loading again keeps an index which only memory has, and every expiry, and takes the rest from the datafile', async function () {
      const a = { fieldName: 'a', unique: true, sparse: true, expireAfterSeconds: 3600 }
      await d.ensureIndexAsync(a)
      await d.ensureIndexAsync({ fieldName: 'b', unique: true, expireAfterSeconds: 3600 })
      await d.ensureIndexAsync({ fieldName: 'c', expireAfterSeconds: 3600 })
      await d.removeIndexAsync('c')
      fs.writeFileSync(testDb, [
        '{"_id":"1","a":1,"b":1}',
        '{"$$indexCreated":{"fieldName":"b"}}', // @seald-io/nedb leaves out the expiry like this
        '{"$$indexCreated":{"fieldName":"c","expireAfterSeconds":7200}}'
      ].join('\n') + '\n')
      await d.loadDatabaseAsync()
      for (const db of [d, await load()]) {
        assert.sameDeepMembers(stateOf(db).indexes, [
          [{ fieldName: '_id', unique: true, sparse: false }, 1],
          [a, 1],
          [{ fieldName: 'b', unique: false, sparse: false, expireAfterSeconds: 3600 }, 1],
          [{ fieldName: 'c', unique: false, sparse: false, expireAfterSeconds: 7200 }, 1]
        ])
        await assertRejects(db.insertAsync({ _id: '2', a: 1 }), /unique/)
      }
    })

    it('An index which a load could not save is only saved once by ensureIndex or a compaction, and can be removed', async function () {
      const a = { fieldName: 'a', unique: true, sparse: false, expireAfterSeconds: 3600 }
      for (const [save, savedOptions] of [
        [() => d.ensureIndexAsync({ fieldName: 'a' }), a],
        [() => d.compactDatafileAsync(), a],
        [() => d.removeIndexAsync('a'), undefined]
      ]) {
        await d.ensureIndexAsync(a)
        fs.writeFileSync(testDb, '{"_id":"1"}\n')
        failRewrite()
        await assertRejects(d.loadDatabaseAsync(), /EIO/)
        await save()
        const contents = fs.readFileSync(testDb, 'utf8')
        if (savedOptions) await d.ensureIndexAsync({ fieldName: 'a' })
        await d.ensureIndexAsync({ fieldName: '_id' }) // Never saved
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        const reloaded = await load()
        assert.deepEqual(reloaded.indexes.a && reloaded._getIndexOptions('a'), savedOptions)

        // Then the options of the datafile count again
        fs.writeFileSync(testDb, '{"_id":"1"}\n{"$$indexCreated":{"fieldName":"a","sparse":true,"expireAfterSeconds":3600}}\n')
        await d.loadDatabaseAsync()
        assert.deepEqual(d._getIndexOptions('a'), { fieldName: 'a', unique: false, sparse: true, expireAfterSeconds: 3600 })
        await d.removeIndexAsync('a')
      }
    })

    it('Index changes called right after a load which is refused are saved, so that the next one can work', async function () {
      expectWarnings(d)
      await d.ensureIndexAsync({ fieldName: 'b', unique: true })
      fs.writeFileSync(testDb, [
        '{"$$indexCreated":{"fieldName":"b","unique":true}}', '{"_id":"1","b":1,"at":1}', '{"_id":"2","b":1,"at":2}',
        '{"$$indexCreated":{"fieldName":"at","expireAfterSeconds":7200}}'
      ].join('\n') + '\n')
      const loading = d.loadDatabaseAsync()
      const changes = [d.removeIndexAsync('b'), d.ensureIndexAsync({ fieldName: 'at', unique: true, expireAfterSeconds: 3600 })]
      await assertRejects(loading, /unique/)
      await Promise.all(changes)
      await d.loadDatabaseAsync()
      for (const db of [d, await load()]) {
        assert.equal(db.getAllData().length, 2)
        assert.equal(db.indexes.at.unique, true)
        assert.deepEqual(Object.keys(db.indexes), ['_id', 'at'])
        assert.deepEqual(db.ttlIndexes, { at: 3600 })
      }
    })

    it('An expiry is not lost if neither the rewrite of a load nor the removal of its index can be saved', async function () {
      await d.ensureIndexAsync({ fieldName: 'at' })
      failRewrite()
      const loading = d.loadDatabaseAsync()
      const creation = d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3600 })
      const removal = d.removeIndexAsync('at')
      storage.appendFileAsync = async (filename, data, ...args) => {
        if (data.includes('$$indexRemoved')) throw diskError
        return appendFileAsync(filename, data, ...args)
      }
      await assertRejects(loading, /EIO/)
      await creation
      await assertRejects(removal, /EIO/)
      for (const db of [d, await load()]) assert.deepEqual(db.ttlIndexes, { at: 3600 })
    })

    it('Index changes around a load which can not rewrite the datafile are all made', async function () {
      await d.insertAsync([{ _id: '1', a: 1, b: 1, f: 1 }, { _id: '2', a: 2, b: 2, f: 2 }])
      for (const fieldName of ['a', 'b', 'e']) await d.ensureIndexAsync({ fieldName, unique: fieldName !== 'e' })

      const changes = []
      storage.crashSafeWriteFileLinesAsync = async () => {
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        changes.push(
          d.removeIndexAsync('b'),
          d.ensureIndexAsync({ fieldName: 'c', expireAfterSeconds: 3600 }), // was already waiting
          d.ensureIndexAsync({ fieldName: 'e', expireAfterSeconds: 3600 }),
          d.ensureIndexAsync({ fieldName: 'f', sparse: true })
        )
        throw diskError
      }
      const loading = d.loadDatabaseAsync()
      changes.push(d.removeIndexAsync('a'), d.ensureIndexAsync({ fieldName: 'c' }))
      await assertRejects(loading, /EIO/)
      await Promise.all(changes)

      await d.insertAsync({ _id: '3', a: 1, b: 1 })
      for (const db of [d, await load()]) {
        assert.sameDeepMembers(stateOf(db).indexes, [
          [{ fieldName: '_id', unique: true, sparse: false }, 3],
          [{ fieldName: 'c', unique: false, sparse: false, expireAfterSeconds: 3600 }, 3],
          [{ fieldName: 'e', unique: false, sparse: false, expireAfterSeconds: 3600 }, 3],
          [{ fieldName: 'f', unique: false, sparse: true }, 2]
        ])
      }
      // They hold the documents which are in use, not the ones that were loaded
      for (const index of Object.values(d.indexes)) {
        assert.sameMembers(index.getAll(), d.getAllData().filter(doc => !index.sparse || doc.f))
      }
    })

    it('If an error comes after the datafile was replaced, memory is what the datafile holds', async function () {
      const replaceThenFail = async (...args) => {
        const datafileReplaced = await crashSafeWriteFileLinesAsync(...args)
        throw Object.assign(new Error('last flush'), { datafileReplaced })
      }
      fs.writeFileSync(testDb, '{"_id":"1","b":1}\n')
      storage.crashSafeWriteFileLinesAsync = replaceThenFail
      const loading = d.loadDatabaseAsync()
      const creation = d.ensureIndexAsync({ fieldName: 'b', unique: true })
      await assertRejects(loading, /last flush/)
      Object.assign(storage, { crashSafeWriteFileLinesAsync })
      await creation

      storage.appendFileAsync = async () => { throw diskError }
      await assertRejects(d.removeIndexAsync('b'), /EIO/)
      storage.appendFileAsync = appendFileAsync
      await assertRejects(d.insertAsync({ _id: '2', b: 1 }), /unique/)
      assert.deepEqual(stateOf(await load()), stateOf(d))
    })

    it('A first load which can not rewrite the datafile keeps what it has read, but the calls which wait for a load still wait', async function () {
      const contents = '{"_id":"1","b":1}\n{"_id":"2","b":1}\n{"$$indexCreated":{"fieldName":"a","unique":true,"sparse":true}}\n{"$$indexCreated":{"fieldName":"b"}}\n'
      for (const isReplaced of [false, true]) {
        fs.writeFileSync(testDb, contents)
        const db = new Datastore({ filename: testDb })
        let isInserted = false
        const insertion = db.insertAsync({ _id: '3' }).then(() => { isInserted = true })
        const changes = []
        storage.crashSafeWriteFileLinesAsync = async (...args) => {
          const datafileReplaced = isReplaced && await crashSafeWriteFileLinesAsync(...args)
          changes.push(db.ensureIndexAsync({ fieldName: 'b' }), db.ensureIndexAsync({ fieldName: 'c' }), db.removeIndexAsync('a'))
          throw Object.assign(new Error('EIO'), isReplaced ? { datafileReplaced } : {})
        }
        await assertRejects(db.loadDatabaseAsync(), 'EIO')
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        await Promise.all(changes)
        await assertRejects(db.ensureIndexAsync({ fieldName: 'd', unique: true }), /unique/)
        await wait(5)
        assert.equal(isInserted, false)
        assert.deepEqual(db.getAllData().map(doc => doc._id), ['1', '2'])
        assert.deepEqual(Object.keys(db.indexes), ['_id', 'b', 'c'])
        assert.notInclude(fs.readFileSync(testDb, 'utf8'), '"c"')

        await db.loadDatabaseAsync()
        await insertion
        for (const loaded of [db, await load()]) {
          assert.equal(loaded.getAllData().length, 3)
          assert.deepEqual(Object.keys(loaded.indexes), ['_id', 'b', 'c'])
        }
      }
    })

    it('Loading a datastore which is only in memory still empties it and keeps its indexes', async function () {
      const db = new Datastore()
      await db.ensureIndexAsync({ fieldName: 'a', expireAfterSeconds: 3600 })
      await db.insertAsync({ a: 1 })
      await db.loadDatabaseAsync()
      assert.deepEqual(db.getAllData(), [])
      assert.deepEqual(Object.keys(db.indexes), ['_id', 'a'])
      assert.deepEqual(db.ttlIndexes, { a: 3600 })
      await db.insertAsync({ a: 1 })
      assert.equal(db.indexes.a.getAll().length, 1)
    })

    it('Loading a datastore which is only in memory after dropDatabase lets the waiting calls run', async function () {
      const db = new Datastore()
      await db.insertAsync({ _id: '1', b: 1 })
      await db.dropDatabaseAsync()
      const insertion = db.insertAsync({ _id: '2', b: 1 })
      await db.loadDatabaseAsync()
      await insertion
      assert.deepEqual(db.getAllData(), [{ _id: '2', b: 1 }])

      // But not if it's dropped once more
      const loading = db.loadDatabaseAsync()
      const drop = db.dropDatabaseAsync()
      let isInserted = false
      const waiting = db.insertAsync({ _id: '3' }).then(() => { isInserted = true })
      await Promise.all([loading, drop])
      await wait(5)
      assert.equal(isInserted, false)
      await db.loadDatabaseAsync()
      await waiting
      assert.deepEqual(db.getAllData(), [{ _id: '3' }])
    })
  }) // ==== End of 'Loading again' ====

  describe('Something else changes the datafile', function () {
    const { appendFileAsync, copyFileAsync, crashSafeWriteFileLinesAsync, existsAsync, readFileStream } = storage
    const { appendFile, open, rename, stat, truncate } = fs.promises
    const { createReadStream } = fs
    const temp = testDb + '~'
    // While it replaces the datafile, a rewrite has a file with such a name
    const findOwnFiles = () => fs.readdirSync('workspace').filter(name => /^test\.db~.+~$/.test(name)).map(name => `workspace/${name}`)
    const other = 'workspace/other.db'
    let a, b, clock

    // `warnings` has the types of those which were sent
    const openAsync = async (options = {}) => {
      const db = new Datastore({ filename: testDb, ...options })
      db.warnings = []
      db.on('warning', warning => db.warnings.push(warning))
      await db.loadDatabaseAsync()
      return db
    }
    const idsOf = db => db.getAllData().map(({ _id }) => _id).sort()
    const readIdsAsync = async options => idsOf(await openAsync(options))
    // Warnings are sent from a timer
    const typesOf = async db => {
      await wait(5)
      return db.warnings.map(({ type }) => type)
    }
    const changeStats = change => {
      const withChange = stats => {
        if (typeof stats.ino === 'bigint' && stats.isFile()) change(stats) // Only these are compared
        return stats
      }
      fs.promises.stat = async (...args) => withChange(await stat(...args))
      fs.promises.open = async (...args) => {
        const file = await open(...args)
        const statFile = file.stat.bind(file)
        file.stat = async (...args) => withChange(await statFile(...args))
        return file
      }
    }
    const assertRefusedAsync = async promise => {
      const err = await promise.then(() => null, err => err)
      assert.equal(err?.errorType, 'datafileChanged')
      assert.include(err.message, testDb)
      assert.include(err.message, 'loadDatabase')
      assert.include(err.message, 'move')
      return err
    }

    beforeEach(async function () {
      fs.rmSync(testDb)
      a = await openAsync()
      await a.insertAsync([{ _id: 'é€😀' }, { _id: 'old', n: 1 }])
      await a.updateAsync({ _id: 'old' }, { $set: { n: 2 } })
    })

    afterEach(function () {
      clock?.restore()
      clock = null
      Object.assign(storage, { appendFileAsync, copyFileAsync, crashSafeWriteFileLinesAsync, existsAsync, readFileStream })
      Object.assign(fs.promises, { appendFile, open, rename, stat, truncate })
      fs.createReadStream = createReadStream
      for (const name of [temp, other, ...findOwnFiles()]) fs.rmSync(name, { force: true })
    })

    describe('A change is noticed', function () {
      it('A confirmed document of another datastore is not deleted by a compaction', async function () {
        b = await openAsync()
        await b.insertAsync({ _id: 'b' })
        const contents = fs.readFileSync(testDb, 'utf8')
        let nbCompactions = 0
        a.on('compaction.done', () => { nbCompactions += 1 })
        for (let i = 0; i < 2; i += 1) await assertRefusedAsync(a.compactDatafileAsync())
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        assert.isFalse(fs.existsSync(temp))
        assert.equal(nbCompactions, 0)
        assert.deepEqual(await typesOf(a), []) // The caller knows it
        assert.deepEqual(idsOf(a), ['old', 'é€😀'])
      })

      it('A save is added, and the warning does not come back with each save', async function () {
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        const contents = fs.readFileSync(testDb, 'utf8')
        await a.insertAsync({ _id: 'a1' })
        await a.ensureIndexAsync({ fieldName: 'n' })
        await a.removeAsync({ _id: 'old' })
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents + withCheckLine('$$batch', ['{"_id":"a1"}']) +
          withCheckLine('$$batch', ['{"$$indexCreated":{"fieldName":"n"}}']) + withCheckLine('$$batch', ['{"$$deleted":true,"_id":"old"}']))
        assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
        assert.equal(a.warnings[0].filename, testDb)
        assert.include(a.warnings[0].message, testDb)
        assert.notInclude(a.warnings[0].message, 'external')

        // Our own saves don't change that
        await assertRefusedAsync(a.compactDatafileAsync())
        assert.deepEqual(await readIdsAsync(), ['a1', 'external', 'é€😀'])
      })

      it('A save after a compaction which was refused still warns', async function () {
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        await assertRefusedAsync(a.compactDatafileAsync())
        for (let i = 0; i < 2; i += 1) await a.insertAsync({ _id: `a${i}` })
        assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
      })

      it('After a load, everything works again, and the next change is reported again', async function () {
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        await a.insertAsync({ _id: 'a1' })
        await a.loadDatabaseAsync()
        assert.deepEqual(idsOf(a), ['a1', 'external', 'old', 'é€😀'])
        await a.insertAsync({ _id: 'a2' })
        await a.compactDatafileAsync()
        await a.insertAsync({ _id: 'a3' })
        assert.deepEqual(await typesOf(a), ['changed-elsewhere'])

        fs.appendFileSync(testDb, '{"_id":"external2"}\n')
        await a.insertAsync({ _id: 'a4' })
        assert.deepEqual(await typesOf(a), ['changed-elsewhere', 'changed-elsewhere'])
        assert.deepEqual(await readIdsAsync(), ['a1', 'a2', 'a3', 'a4', 'external', 'external2', 'old', 'é€😀'])
      })

      it('A load which is refused changes nothing about that', async function () {
        fs.appendFileSync(testDb, 'garbage\n'.repeat(5))
        await a.insertAsync({ _id: 'a1' })
        const contents = fs.readFileSync(testDb, 'utf8')
        await assertRejects(a.loadDatabaseAsync(), /corrupt/)
        await assertRefusedAsync(a.compactDatafileAsync())
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        assert.deepEqual(findCopies(testDb), [])

        // As the error says, moving it away keeps what is in memory
        fs.renameSync(testDb, other)
        await a.insertAsync({ _id: 'a2' })
        assert.deepEqual(findCopies(testDb), [])
        assert.deepEqual(await readIdsAsync(), ['a1', 'a2', 'old', 'é€😀'])
      })

      for (const end of ['{"_id":"exter', '{"_id":"external"}']) {
        it(`If something else leaves a last line without a line feed, the save starts a new one, after ${end}`, async function () {
          fs.appendFileSync(testDb, end)
          const contents = fs.readFileSync(testDb, 'utf8')
          await a.insertAsync({ _id: 'a1' })
          await a.insertAsync({ _id: 'a2' })
          assert.equal(fs.readFileSync(testDb, 'utf8'), `${contents}\n${withCheckLine('$$batch', ['{"_id":"a1"}'])}${withCheckLine('$$batch', ['{"_id":"a2"}'])}`)
        })

        it(`The same for a long document, which is not handled as text, after ${end}`, async function () {
          const text = '€'.repeat(1000)
          for (const hasUnfinishedLine of [false, true]) { // Then the save starts a new line anyway
            a.persistence._hasUnfinishedLine = hasUnfinishedLine
            fs.appendFileSync(testDb, end)
            const contents = fs.readFileSync(testDb, 'utf8')
            await a.insertAsync({ _id: 'a1', text })
            assert.equal(fs.readFileSync(testDb, 'utf8'), `${contents}\n${withCheckLine('$$batch', [`{"_id":"a1","text":"${text}"}`])}`)
            await a.removeAsync({ _id: 'a1' })
          }
          assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
          const ids = await readIdsAsync({ corruptAlertThreshold: 1 })
          assert.deepEqual(ids, end.endsWith('}') ? ['external', 'old', 'é€😀'] : ['old', 'é€😀'])
        })
      }

      it('So is a file of the same size, also if it has the same number on the disk', async function () {
        const contents = fs.readFileSync(testDb, 'utf8')
        const changed = contents.replaceAll('old', 'new')
        for (const act of [() => assertRefusedAsync(a.compactDatafileAsync()), () => a.insertAsync({ _id: 'a1' })]) {
          fs.writeFileSync(testDb, contents)
          await a.loadDatabaseAsync()
          const before = fs.statSync(testDb)
          const { size } = before
          const rows = fs.readFileSync(testDb, 'utf8').replaceAll('old', 'new')
          // Many file systems use the number of a deleted file again at once
          for (let i = 0, ino = null; i < 10 && ino !== before.ino; i += 1) {
            fs.writeFileSync(temp, rows)
            fs.renameSync(temp, testDb)
            ino = fs.statSync(testDb).ino
          }
          assert.equal(fs.statSync(testDb).size, size)
          await act()
          assert.include(fs.readFileSync(testDb, 'utf8'), 'new')
        }
        assert.notEqual(changed, contents)
        assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
      })

      it('After something has copied the file, a save only compares its size, but a compaction still notices every change', async function () {
        fs.copyFileSync(testDb, other)
        fs.renameSync(other, testDb)
        await a.insertAsync({ _id: 'a1' })
        fs.writeFileSync(testDb, fs.readFileSync(testDb, 'utf8').replaceAll('old', 'new'))
        await a.insertAsync({ _id: 'a2' })
        const contents = fs.readFileSync(testDb, 'utf8')
        await assertRefusedAsync(a.compactDatafileAsync())
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        assert.include(contents, 'new')
      })

      it('A compaction notices it also if the file system does not know when a file was created', async function () {
        // Windows doesn't need that time, since it never gives the number of a file to another one
        changeStats(stats => Object.assign(stats, { birthtimeNs: 0n }, process.platform === 'win32' ? {} : { ino: 1n }))
        await a.loadDatabaseAsync()
        fs.writeFileSync(other, fs.readFileSync(testDb, 'utf8').replaceAll('old', 'new'))
        fs.renameSync(other, testDb)
        await assertRefusedAsync(a.compactDatafileAsync())
        assert.include(fs.readFileSync(testDb, 'utf8'), 'new')
      })

      it('Automatic compactions are skipped, with the same single warning', async function () {
        clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
        b = await openAsync()
        for (const db of [a, b]) db.setAutocompactionInterval(5000)
        const tick = async () => {
          clock.tick(5000)
          for (const db of [a, b]) await db.executor.pushAsync(async () => {})
        }
        await tick() // Of b, since a compacts first
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        const contents = fs.readFileSync(testDb, 'utf8')
        for (let i = 0; i < 3; i += 1) await tick()
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        await a.insertAsync({ _id: 'a1' })
        for (const db of [a, b]) {
          db.stopAutocompaction()
          assert.deepEqual(await typesOf(db), ['changed-elsewhere'])
        }
      })

      it('Other failures of an automatic compaction are still reported as such', async function () {
        clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
        storage.crashSafeWriteFileLinesAsync = async () => { throw Object.assign(new Error('EIO'), { code: 'EIO' }) }
        a.setAutocompactionInterval(5000)
        clock.tick(5000)
        await a.executor.pushAsync(async () => {})
        a.stopAutocompaction()
        assert.deepEqual(await typesOf(a), ['unhandled-error'])
        assert.equal(a.warnings[0].operation, 'compactDatafile')
      })
    })

    describe('The datafile is gone', function () {
      const ways = { deleted: () => fs.rmSync(testDb), emptied: () => fs.writeFileSync(testDb, '') }
      for (const [what, remove] of Object.entries(ways)) {
        it(`If it was ${what}, the next save writes everything again, with a warning, and the file is ours again`, async function () {
          for (const change of [() => a.insertAsync({ _id: 'a1' }), () => a.compactDatafileAsync(), () => a.ensureIndexAsync({ fieldName: 'n' })]) {
            a.warnings.length = 0
            remove()
            await change()
            assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
            assert.include(a.warnings[0].message, 'written again')
            assert.deepEqual(await readIdsAsync(), ['a1', 'old', 'é€😀'])
            await a.loadDatabaseAsync() // The one before could rewrite it
            await a.insertAsync({ _id: 'a2' })
            await a.removeAsync({ _id: 'a2' })
            await a.compactDatafileAsync()
            assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
          }
          assert.deepEqual(Object.keys((await openAsync()).indexes), ['_id', 'n'])
        })
      }

      it('If it was changed before that, it is the same', async function () {
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        await a.insertAsync({ _id: 'a1' })
        fs.renameSync(testDb, other)
        await a.insertAsync({ _id: 'a2' })
        await a.compactDatafileAsync()
        assert.deepEqual(await readIdsAsync(), ['a1', 'a2', 'old', 'é€😀'])
      })

      it('The same if it was empty at the last load', async function () {
        for (const remove of Object.values(ways)) {
          fs.writeFileSync(testDb, '')
          await a.loadDatabaseAsync()
          a.warnings.length = 0
          b = await openAsync()
          await b.insertAsync({ _id: 'b1' })
          await assertRefusedAsync(a.compactDatafileAsync())
          remove()
          await a.insertAsync({ _id: 'a1' })
          await a.compactDatafileAsync()
          await a.insertAsync({ _id: 'a2' })
          await a.compactDatafileAsync()
          assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
          assert.include(a.warnings[0].message, 'missing or empty')
          assert.deepEqual(await readIdsAsync(), ['a1', 'a2'])
        }
      })

      it('If it can not be written again, the save fails, and the next one tries again', async function () {
        fs.rmSync(testDb)
        const failure = new Error('EIO')
        fs.promises.rename = async () => { throw failure }
        assert.strictEqual(await a.insertAsync({ _id: 'a1' }).catch(err => err), failure)
        assert.deepEqual(idsOf(a), ['old', 'é€😀'])
        assert.isFalse(fs.existsSync(testDb))
        assert.deepEqual(await typesOf(a), [])
        fs.promises.rename = rename
        await a.insertAsync({ _id: 'a2' })
        assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
        assert.deepEqual(await readIdsAsync(), ['a2', 'old', 'é€😀'])
      })

      it('If something else writes one meanwhile, that is not overwritten', async function () {
        fs.rmSync(testDb)
        storage.crashSafeWriteFileLinesAsync = (filename, lines, ...args) => {
          const write = async function * () {
            yield * lines
            fs.writeFileSync(testDb, '{"_id":"external"}\n')
          }
          return crashSafeWriteFileLinesAsync(filename, write(), ...args)
        }
        await assertRefusedAsync(a.insertAsync({ _id: 'a1' }))
        assert.equal(fs.readFileSync(testDb, 'utf8'), '{"_id":"external"}\n')
        assert.deepEqual(idsOf(a), ['old', 'é€😀'])
      })

      it('If it disappears during a load, what was read is written again', async function () {
        storage.crashSafeWriteFileLinesAsync = (...args) => {
          fs.rmSync(testDb)
          return crashSafeWriteFileLinesAsync(...args)
        }
        b = await openAsync()
        assert.deepEqual(await typesOf(b), ['changed-elsewhere'])
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        assert.deepEqual(await readIdsAsync(), ['old', 'é€😀'])
      })

      it('If something else removes all documents during a load, they do not come back', async function () {
        storage.crashSafeWriteFileLinesAsync = async (...args) => {
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          fs.writeFileSync(testDb, '')
          return crashSafeWriteFileLinesAsync(...args)
        }
        b = await openAsync()
        assert.deepEqual(idsOf(b), [])
        assert.equal(fs.readFileSync(testDb, 'utf8'), '')
        assert.deepEqual(await typesOf(b), [])
      })

      it('A datastore without anything in it may lose its file', async function () {
        fs.writeFileSync(testDb, '')
        b = await openAsync()
        fs.rmSync(testDb)
        await b.insertAsync({ _id: 'b1' })
        await b.insertAsync({ _id: 'b2' })
        await b.compactDatafileAsync()
        assert.deepEqual(await typesOf(b), [])
        assert.deepEqual(await readIdsAsync(), ['b1', 'b2'])
      })
    })

    describe('While something rewrites it', function () {
      // Something else saves a document each time when a rewrite starts, or when it has written everything and is about to replace the file
      const changeDuringRewrites = (nbChanges, when) => {
        const rewrites = { count: 0 }
        storage.crashSafeWriteFileLinesAsync = (filename, lines, ...args) => {
          rewrites.count += 1
          const change = () => { if (rewrites.count <= nbChanges) fs.appendFileSync(testDb, `{"_id":"external${rewrites.count}"}\n`) }
          if (when === 'before') change()
          const write = async function * () {
            yield * lines
            if (when === 'after') change()
          }
          return crashSafeWriteFileLinesAsync(filename, write(), ...args)
        }
        return rewrites
      }

      for (const when of ['before', 'after']) {
        it(`A load reads the file again if it was changed since, ${when} writing the new one`, async function () {
          const rewrites = changeDuringRewrites(2, when)
          b = await openAsync()
          assert.equal(rewrites.count, 3)
          const expected = ['external1', 'external2', 'old', 'é€😀']
          assert.deepEqual(idsOf(b), expected)
          await b.compactDatafileAsync()
          assert.deepEqual(await typesOf(b), [])
          assert.deepEqual(await readIdsAsync(), expected)
        })

        it(`After the third time, the load succeeds without rewriting it, and nothing is lost, ${when} writing the new one`, async function () {
          const rewrites = changeDuringRewrites(Infinity, when)
          const contents = fs.readFileSync(testDb, 'utf8')
          b = new Datastore({ filename: testDb })
          b.warnings = []
          b.on('warning', warning => b.warnings.push(warning))
          let nbCompactions = 0
          b.on('compaction.done', () => { nbCompactions += 1 })
          const insertion = b.insertAsync({ _id: 'b1' }) // It waits for the load
          await b.loadDatabaseAsync()
          await insertion
          assert.equal(rewrites.count, 3)
          assert.equal(nbCompactions, 0)
          assert.isFalse(fs.existsSync(temp))
          // As if the third change had come right after the load
          assert.deepEqual(idsOf(b), ['b1', 'external1', 'external2', 'old', 'é€😀'])
          const external = [1, 2, 3].map(i => `{"_id":"external${i}"}\n`).join('')
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents + external + withCheckLine('$$batch', ['{"_id":"b1"}']))
          assert.deepEqual(await typesOf(b), ['changed-elsewhere'])
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          await assertRefusedAsync(b.compactDatafileAsync())
          await b.insertAsync({ _id: 'b2' })
          assert.lengthOf(await typesOf(b), 1)

          // Loading again: memory is what was read last
          changeDuringRewrites(Infinity, when)
          await a.loadDatabaseAsync()
          assert.deepEqual(idsOf(a), ['b1', 'b2', 'external1', 'external2', 'external3', 'old', 'é€😀'])
          assert.deepEqual(await typesOf(a), ['changed-elsewhere']) // Also without a save
          assert.include(a.warnings[0].message, 'saves are added to the file, but it isn\'t compacted')

          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          await b.loadDatabaseAsync()
          await b.compactDatafileAsync()
          assert.deepEqual(await readIdsAsync(), ['b1', 'b2', 'external1', 'external2', 'external3', 'old', 'é€😀'])
        })
      }

      it('If it is damaged then, it is not repaired, and saves fail until the next load', async function () {
        fs.appendFileSync(testDb, 'garbage\n')
        changeDuringRewrites(Infinity, 'after')
        b = await openAsync({ corruptAlertThreshold: 1 })
        const copies = findCopies(testDb)
        assert.lengthOf(copies, 3)
        assert.deepEqual((await typesOf(b)), ['damaged', 'damaged', 'damaged', 'changed-elsewhere'])
        assert.include(b.warnings[3].message, 'saves fail, and it isn\'t compacted')
        for (const { copy, message } of b.warnings.slice(0, 3)) {
          assert.include(copies, copy)
          assert.include(message, copy)
          assert.include(message, 'This load didn\'t repair it, since something else has changed it meanwhile.')
        }
        const contents = fs.readFileSync(testDb, 'utf8')
        for (let i = 0; i < 2; i += 1) await assertRefusedAsync(b.insertAsync({ _id: 'b1' }))
        await assertRefusedAsync(b.compactDatafileAsync())
        assert.deepEqual(idsOf(b), ['external1', 'external2', 'old', 'é€😀'])
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        assert.deepEqual(findCopies(testDb), copies)
        assert.lengthOf(await typesOf(b), 4)

        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        await b.loadDatabaseAsync()
        await b.insertAsync({ _id: 'b1' })
        assert.deepEqual(await readIdsAsync({ corruptAlertThreshold: 0 }), ['b1', 'external1', 'external2', 'external3', 'old', 'é€😀'])
      })

      it('The same if it changes before it could be copied', async function () {
        fs.appendFileSync(testDb, 'garbage\n')
        let nbChanges = 0
        // Right after reading it
        fs.createReadStream = (...args) => {
          const stream = createReadStream(...args)
          stream.on('close', () => {
            nbChanges += 1
            fs.appendFileSync(testDb, `{"_id":"external${nbChanges}"}\n`)
          })
          return stream
        }
        b = await openAsync({ corruptAlertThreshold: 1 })
        fs.createReadStream = createReadStream
        assert.equal(nbChanges, 3)
        assert.deepEqual(findCopies(testDb), [])
        assert.deepEqual(await typesOf(b), ['damaged', 'changed-elsewhere'])
        assert.isNull(b.warnings[0].copy)
        assert.include(b.warnings[0].message, 'This load didn\'t repair it, since something else has changed it meanwhile.')
        await assertRefusedAsync(b.insertAsync({ _id: 'b1' }))
        assert.deepEqual(idsOf(b), ['external1', 'external2', 'old', 'é€😀'])
      })

      it('The same if an index could not be saved', async function () {
        changeDuringRewrites(Infinity, 'before')
        b = new Datastore({ filename: testDb })
        b.warnings = []
        b.on('warning', warning => b.warnings.push(warning))
        b.ensureIndex({ fieldName: 'n' })
        await b.loadDatabaseAsync()
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        assert.deepEqual(await typesOf(b), ['changed-elsewhere'])
        assert.include(b.warnings[0].message, 'saves fail, and it isn\'t compacted')
        await assertRefusedAsync(b.insertAsync({ _id: 'b1' }))
        assert.deepEqual(idsOf(b), ['external1', 'external2', 'old', 'é€😀'])
        await b.loadDatabaseAsync()
        await b.insertAsync({ _id: 'b1' })
        b = await openAsync()
        assert.property(b.indexes, 'n')
        assert.deepEqual(idsOf(b), ['b1', 'external1', 'external2', 'external3', 'old', 'é€😀'])
      })

      it('If another program only writes its temporary file each time, there is a warning, but the datafile does not count as changed', async function () {
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        let count = 0
        fs.promises.rename = async (from, to) => {
          if (from === temp) {
            count += 1
            fs.rmSync(temp)
            throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
          }
          return rename(from, to)
        }
        b = await openAsync()
        fs.promises.rename = rename
        assert.equal(count, 3)
        await b.insertAsync({ _id: 'b1' })
        await b.compactDatafileAsync()
        assert.deepEqual(await typesOf(b), ['changed-elsewhere'])
        assert.deepEqual(await readIdsAsync(), ['b1', 'external', 'old', 'é€😀'])
      })

      it('A compaction is refused if the file changes while it runs', async function () {
        changeDuringRewrites(1, 'after')
        await assertRefusedAsync(a.compactDatafileAsync())
        assert.isFalse(fs.existsSync(temp))
        assert.deepEqual(await readIdsAsync(), ['external1', 'old', 'é€😀'])
      })

      it('Nothing of a reading counts once the file is read again', async function () {
        const at = JSON.stringify({ $$indexCreated: { fieldName: 'n', unique: true, expireAfterSeconds: 5 } }) + '\n'
        fs.appendFileSync(testDb, at)
        storage.crashSafeWriteFileLinesAsync = (...args) => {
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          fs.appendFileSync(testDb, '{"$$indexRemoved":"n"}\n{"_id":"1","n":1}\n{"_id":"2","n":1}\n')
          return crashSafeWriteFileLinesAsync(...args)
        }
        b = await openAsync()
        assert.deepEqual([Object.keys(b.indexes), Object.keys(b.ttlIndexes)], [['_id'], []])
        assert.deepEqual(await readIdsAsync(), ['1', '2', 'old', 'é€😀'])
      })

      it('If the file which is read again is refused, everything is as before the load', async function () {
        await a.ensureIndexAsync({ fieldName: 'n', unique: true })
        fs.appendFileSync(testDb, '{"_id":"external","n":0}\n')
        storage.crashSafeWriteFileLinesAsync = (...args) => {
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          fs.appendFileSync(testDb, '{"_id":"1","n":1}\n{"_id":"2","n":1}\n')
          return crashSafeWriteFileLinesAsync(...args)
        }
        const err = await a.loadDatabaseAsync().catch(err => err)
        assert.equal(err.errorType, 'uniqueViolated')
        assert.deepEqual(idsOf(a), ['old', 'é€😀'])
        await assertRefusedAsync(a.compactDatafileAsync())
        await a.insertAsync({ _id: 'a1', n: 3 })
        assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
      })

      it('The same if it can not be read again, and only the temporary file of another program was in the way', async function () {
        for (const [line, types] of [['{"_id":"external"}\n', []], ['{"_id":"external"}\ngarbage\n', ['damaged']]]) { // The first reading finds it
          fs.writeFileSync(testDb, '{"_id":"old"}\n')
          a = await openAsync({ corruptAlertThreshold: 1 })
          fs.appendFileSync(testDb, line)
          const contents = fs.readFileSync(testDb, 'utf8')
          let reads = 0
          storage.readFileStream = (...args) => {
            reads += 1
            if (reads === 2) throw new Error('EIO')
            return readFileStream(...args)
          }
          fs.promises.rename = async (from, to) => {
            if (from === temp) fs.rmSync(temp)
            return rename(from, to)
          }
          await assertRejects(a.loadDatabaseAsync(), 'EIO')
          assert.equal(reads, 2)
          Object.assign(storage, { readFileStream })
          Object.assign(fs.promises, { rename })

          // Memory doesn't have what the first reading has found
          assert.deepEqual(idsOf(a), ['old'])
          await assertRefusedAsync(a.compactDatafileAsync())
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
          await a.insertAsync({ _id: 'a1' })
          assert.deepEqual(await readIdsAsync({ corruptAlertThreshold: 1 }), ['a1', 'external', 'old'])
          fs.rmSync(testDb)
          await a.insertAsync({ _id: 'a2' })
          assert.deepEqual(await typesOf(a), [...types, 'changed-elsewhere', 'changed-elsewhere'])
          assert.deepEqual(await readIdsAsync(), ['a1', 'a2', 'old'])
        }
      })

      const garbage = 'x'.repeat(8) + '\n'
      for (const [what, contents] of [['another size', 'x\n'], ['the same size', garbage]]) {
        it(`The file of another rewrite never becomes the datafile, with ${what}`, async function () {
          fs.writeFileSync(testDb, 'before\n')
          const lines = async function * () {
            yield '1234'
            // Another program uses the same name meanwhile
            fs.rmSync(temp)
            fs.writeFileSync(temp, contents)
            yield '567'
          }
          assert.equal((await storage.crashSafeWriteFileLinesAsync(testDb, lines(), {}, async () => true).catch(err => err)).errorType, 'datafileChanged')
          assert.equal(fs.readFileSync(testDb, 'utf8'), 'before\n')
          assert.equal(fs.readFileSync(temp, 'utf8'), contents) // That program still needs it
        })
      }

      it('The same if there is nothing to write, or if the file is gone', async function () {
        for (const [pieces, change] of [
          [[], () => fs.writeFileSync(temp, 'x')],
          [[], () => fs.rmSync(temp)],
          [['a'], () => fs.rmSync(temp)]
        ]) {
          fs.writeFileSync(testDb, 'before\n')
          const lines = async function * () {
            yield * pieces
            change()
          }
          assert.equal((await storage.crashSafeWriteFileLinesAsync(testDb, lines(), {}).catch(err => err)).errorType, 'datafileChanged')
          assert.equal(fs.readFileSync(testDb, 'utf8'), 'before\n')
          fs.rmSync(temp, { force: true })
        }
      })

      // Runs `change` before the call number `n` of a function of `fs.promises` which gets the temporary file as its first argument
      const beforeCall = (name, n, change) => {
        const original = fs.promises[name]
        let count = 0
        fs.promises[name] = async (filename, ...args) => {
          if (filename === temp) count += 1
          if (filename === temp && count === n) await change()
          return original(filename, ...args)
        }
      }
      const rewriteAsync = (lines = ['12345678']) => storage.crashSafeWriteFileLinesAsync(testDb, lines, {}, async () => true).then(() => null, err => err)

      for (const [what, contents] of [['another size', 'x\n'], ['the same size', garbage], ['nothing in it yet', '']]) {
        it(`The same if it comes right before the rename, with ${what}`, async function () {
          fs.writeFileSync(testDb, 'before\n')
          beforeCall('rename', 1, () => {
            fs.rmSync(temp)
            fs.writeFileSync(temp, contents)
          })
          assert.equal((await rewriteAsync()).errorType, 'datafileChanged')
          assert.equal(fs.readFileSync(testDb, 'utf8'), 'before\n')
          assert.equal(fs.readFileSync(temp, 'utf8'), contents) // That program still needs it
          assert.deepEqual(findOwnFiles(), [])
        })
      }

      it('The same if it comes even later', async function () {
        fs.writeFileSync(testDb, 'before\n')
        fs.promises.rename = (from, to) => {
          if (to === testDb) fs.writeFileSync(temp, 'x')
          return rename(from, to)
        }
        assert.isNull(await rewriteAsync())
        assert.equal(fs.readFileSync(testDb, 'utf8'), '12345678\n')
        assert.equal(fs.readFileSync(temp, 'utf8'), 'x')
      })

      it('Two rewrites never write to the same file', async function () {
        fs.writeFileSync(testDb, 'before\n')
        fs.writeFileSync(temp, 'left over')
        beforeCall('open', 1, () => fs.writeFileSync(temp, 'x'))
        assert.equal((await rewriteAsync()).errorType, 'datafileChanged')
        assert.equal(fs.readFileSync(testDb, 'utf8'), 'before\n')
        assert.equal(fs.readFileSync(temp, 'utf8'), 'x')
      })

      // For checking the permissions, twice, for changing them, for flushing, and for giving it another name
      for (const [name, n] of [['stat', 1], ['stat', 2], ['chmod', 1], ['open', 2], ['rename', 1]]) {
        it(`The same if another program has deleted the file before ${name} (${n}), and writes the same again`, async function () {
          if (process.platform === 'win32' && name === 'chmod') this.skip() // It has no permissions which could be kept
          const original = fs.promises[name]
          fs.chmodSync(testDb, 0o640)
          const contents = fs.readFileSync(testDb, 'utf8')
          let count = 0
          fs.promises[name] = async (filename, ...args) => {
            if (filename === temp) count += 1
            if (filename !== temp || count !== n) return original(filename, ...args)
            fs.rmSync(temp)
            try {
              return await original(filename, ...args)
            } finally {
              fs.writeFileSync(temp, '12345678\n')
            }
          }
          try {
            assert.equal((await rewriteAsync()).errorType, 'datafileChanged')
          } finally {
            fs.promises[name] = original
          }
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
          assert.isTrue(fs.existsSync(temp))
        })
      }

      it('A datafile can have a name of 254 bytes, which is the longest one that leaves a byte for the temporary file', async function () {
        for (const name of ['n'.repeat(254), '€'.repeat(84) + 'nn', '😀'.repeat(63) + 'nn']) {
          const filename = `workspace/${name}`
          assert.equal(Buffer.byteLength(name), 254)
          try {
            fs.writeFileSync(filename, '{"_id":"1"}\n{"_id":"1"}\n')
            const db = new Datastore({ filename })
            await db.loadDatabaseAsync()
            await db.insertAsync({ _id: '2' })
            await db.compactDatafileAsync()
            assert.equal(withoutCheckLines(fs.readFileSync(filename, 'utf8')), '{"_id":"1"}\n{"_id":"2"}\n')
            assert.deepEqual(fs.readdirSync('workspace').filter(other => other.startsWith(name.slice(0, 40))), [name])
          } finally {
            fs.rmSync(filename, { force: true })
          }
        }
      })

      it('The own name is in the folder of the datafile, also if its path goes up from a link', async function () {
        if (process.platform === 'win32') this.skip() // There, `link/..` is the folder which has the link
        const folder = 'workspace/linked'
        try {
          fs.mkdirSync(`${folder}/releases/1`, { recursive: true })
          fs.mkdirSync(`${folder}/releases/shared`)
          fs.symlinkSync('releases/1', `${folder}/current`)
          fs.writeFileSync(`${folder}/releases/shared/data.db`, '{"_id":"1"}\n{"_id":"1"}\n')
          const db = new Datastore({ filename: `${folder}/current/../shared/data.db` })
          await db.loadDatabaseAsync()
          await db.insertAsync({ _id: '2' })
          await db.compactDatafileAsync()
          assert.equal(withoutCheckLines(fs.readFileSync(`${folder}/releases/shared/data.db`, 'utf8')), '{"_id":"1"}\n{"_id":"2"}\n')
          assert.deepEqual(fs.readdirSync(`${folder}/releases/shared`), ['data.db'])
        } finally {
          fs.rmSync(folder, { recursive: true, force: true })
        }
      })

      it('If something fails after that, no file is left', async function () {
        const error = new Error('EIO')
        for (const isOursAsync of [async () => true, async () => { if (findOwnFiles().length > 0) throw error; return true }]) {
          fs.promises.rename = (from, to) => to === testDb ? Promise.reject(error) : rename(from, to)
          const contents = fs.readFileSync(testDb, 'utf8')
          assert.strictEqual(await storage.crashSafeWriteFileLinesAsync(testDb, ['a'], {}, isOursAsync).catch(err => err), error)
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
          assert.isFalse(fs.existsSync(temp))
          assert.deepEqual(findOwnFiles(), [])
        }

        // The file of another program can't get its name back either. That program makes a new one
        fs.promises.rename = (from, to) => to === temp ? Promise.reject(error) : rename(from, to)
        const withOther = async function * () {
          yield 'a'
          fs.rmSync(temp)
          fs.writeFileSync(temp, 'x')
        }
        assert.isNotNull(await rewriteAsync(withOther()))
        assert.deepEqual(findOwnFiles(), [])
      })

      it('What a crash leaves while the datafile is replaced can not be taken for a datafile', async function () {
        const names = []
        fs.promises.rename = (from, to) => {
          names.push(from, to)
          return rename(from, to)
        }
        for (let i = 0; i < 2; i += 1) await a.compactDatafileAsync()
        const [, first, from, to, , second] = names
        assert.match(first, /^workspace[\\/]test\.db~\w{8}~$/)
        assert.deepEqual([from, to], [first, testDb])
        assert.notEqual(second, first)
        assert.throws(() => new Datastore({ filename: first }), 'end with a ~')
      })

      describe('On Windows, where a virus scanner can keep a file open for a moment', function () {
        const platform = Object.getOwnPropertyDescriptor(process, 'platform')
        const originalSetTimeout = global.setTimeout
        let pauses

        beforeEach(function () {
          Object.defineProperty(process, 'platform', { ...platform, value: 'win32' })
          pauses = []
          global.setTimeout = (callback, ms) => {
            pauses.push(ms)
            return originalSetTimeout(callback, 0)
          }
        })

        afterEach(function () {
          Object.defineProperty(process, 'platform', platform)
          global.setTimeout = originalSetTimeout
        })

        const failRenames = (concerns, count, code, change = () => {}) => {
          fs.promises.rename = async (from, to) => {
            if (!concerns(from, to) || count === 0) return rename(from, to)
            count -= 1
            change()
            throw Object.assign(new Error(code), { code })
          }
        }
        const isTemp = from => from === temp
        const isLast = (from, to) => to === testDb

        for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
          it(`Renaming the files of a rewrite is tried again after ${code}`, async function () {
            for (const concerns of [isTemp, isLast]) {
              pauses.length = 0
              failRenames(concerns, 3, code)
              assert.isNull(await rewriteAsync())
              assert.equal(fs.readFileSync(testDb, 'utf8'), '12345678\n')
              assert.deepEqual(findOwnFiles(), [])
              assert.deepEqual(pauses, [16, 32, 64])
            }
          })
        }

        it('It fails after about a second, and leaves nothing behind', async function () {
          const contents = fs.readFileSync(testDb, 'utf8')
          for (const concerns of [isTemp, isLast]) {
            pauses.length = 0
            failRenames(concerns, Infinity, 'EPERM')
            assert.equal((await rewriteAsync()).code, 'EPERM')
            assert.equal(pauses.reduce((sum, ms) => sum + ms), 1008)
            assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
            assert.isFalse(fs.existsSync(temp))
            assert.deepEqual(findOwnFiles(), [])
          }
        })

        it('Other errors are reported at once, and so are these on other systems', async function () {
          for (const [value, code] of [['win32', 'EIO'], ['linux', 'EPERM']]) {
            Object.defineProperty(process, 'platform', { ...platform, value })
            failRenames(isLast, Infinity, code)
            assert.equal((await rewriteAsync()).code, code)
          }
          assert.deepEqual(pauses, [])
        })

        it('What something else saves meanwhile is not lost', async function () {
          failRenames(isLast, 2, 'EPERM', () => fs.appendFileSync(testDb, '{"_id":"external"}\n'))
          await assertRefusedAsync(a.compactDatafileAsync())
          assert.deepEqual(pauses, [16])
          assert.deepEqual(findOwnFiles(), [])
          assert.deepEqual(await readIdsAsync(), ['external', 'old', 'é€😀'])
        })

        it('The same for the copy of a damaged datafile, and for what an interrupted rewrite has left', async function () {
          failRenames(from => from.endsWith('~'), 3, 'EBUSY')
          await storage.copyFileAsync(testDb, other)
          assert.equal(fs.readFileSync(other, 'utf8'), fs.readFileSync(testDb, 'utf8'))
          assert.deepEqual(pauses, [16, 32, 64])

          fs.renameSync(testDb, temp)
          failRenames(isTemp, 3, 'EBUSY')
          assert.deepEqual(await readIdsAsync(), ['old', 'é€😀'])
        })
      })

      it('Two loads with slow hooks at the same time never cut the datafile', async function () {
        const docs = Array.from({ length: 2500 }, (_, i) => ({ _id: `k${i}` }))
        await a.insertAsync(docs)
        const hooks = { testSerializationHooks: false, beforeDeserialization: line => line }
        // The second one starts when the first one has written a part, and has only written a part itself when the first one has
        // noticed that and waits for it
        const events = {}
        const reached = Object.fromEntries(['firstHasPart', 'secondHasPart', 'firstWaits'].map(name => [name, new Promise(resolve => { events[name] = resolve })]))
        let rewrites = 0
        storage.crashSafeWriteFileLinesAsync = (...args) => {
          rewrites += 1
          return crashSafeWriteFileLinesAsync(...args).catch(err => {
            storage.existsAsync = async filename => {
              events.firstWaits()
              return existsAsync(filename)
            }
            throw err
          })
        }
        const pauseAt = (n, event, next) => {
          let count = 0
          return async line => {
            count += 1
            if (count === n) {
              events[event]()
              await reached[next]
            }
            return line
          }
        }
        const first = openAsync({ ...hooks, afterSerialization: pauseAt(2000, 'firstHasPart', 'secondHasPart') })
        await reached.firstHasPart
        const second = openAsync({ ...hooks, afterSerialization: pauseAt(1500, 'secondHasPart', 'firstWaits') })
        for (const db of await Promise.all([first, second])) assert.lengthOf(db.getAllData(), 2502)
        assert.equal(rewrites, 3) // With hooks, each load ends with one
        assert.lengthOf(await readIdsAsync(), 2502)
      })

      it('A load does not wait forever for another program, which can have crashed', async function () {
        let now = Date.now()
        clock = { restore: () => { Date.now = originalNow } }
        const originalNow = Date.now
        Date.now = () => now
        let looks = 0
        storage.crashSafeWriteFileLinesAsync = (filename, lines, ...args) => {
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          const write = async function * () {
            yield * lines
            fs.rmSync(temp)
            fs.writeFileSync(temp, '{"_id":"unfin')
            storage.existsAsync = async filename => {
              if (filename === temp) {
                looks += 1
                if (looks === 3) now += 5000
              }
              return existsAsync(filename)
            }
          }
          return crashSafeWriteFileLinesAsync(filename, write(), ...args)
        }
        b = await openAsync()
        assert.isAtLeast(looks, 3)
        assert.deepEqual(idsOf(b), ['old', 'é€😀'])
        assert.isFalse(fs.existsSync(temp))
      })

      it('crashSafeWriteFileLinesAsync asks before it starts and before it replaces the file', async function () {
        for (const nbAnswers of [0, 1]) {
          fs.writeFileSync(testDb, 'before\n')
          const calls = []
          const isOursAsync = async () => {
            calls.push([temp, ...findOwnFiles()].filter(name => fs.existsSync(name)).map(name => fs.readFileSync(name, 'utf8')))
            return calls.length <= nbAnswers
          }
          const err = await storage.crashSafeWriteFileLinesAsync(testDb, ['a'], {}, isOursAsync).catch(err => err)
          assert.equal(err.errorType, 'datafileChanged')
          assert.deepEqual(calls, [[], ['a\n']].slice(0, nbAnswers + 1))
          assert.equal(fs.readFileSync(testDb, 'utf8'), 'before\n')
          assert.isFalse(fs.existsSync(temp))
          assert.deepEqual(findOwnFiles(), [])
        }
        await storage.crashSafeWriteFileLinesAsync(testDb, ['a'], {}, async () => true)
        assert.equal(fs.readFileSync(testDb, 'utf8'), 'a\n')
      })
    })

    describe('If a save has to rewrite it', function () {
      const damaged = withCheckLine('$$block', ['{"_id":"k1"}', '{"_id":"k2"}']).replace('k2', 'k3')
      const failCopying = () => { storage.copyFileAsync = async () => { throw new Error('ENOSPC') } }

      it('It fails as long as the file is not ours, and a load makes everything right again', async function () {
        fs.writeFileSync(testDb, damaged)
        failCopying()
        a = await openAsync()
        storage.copyFileAsync = copyFileAsync
        b = await openAsync() // Repairs it
        await b.insertAsync({ _id: 'b1' })
        const contents = fs.readFileSync(testDb, 'utf8')
        const copies = findCopies(testDb)
        assert.lengthOf(copies, 1)
        for (let i = 0; i < 2; i += 1) await assertRefusedAsync(a.insertAsync({ _id: 'a1' }))
        await assertRefusedAsync(a.compactDatafileAsync())
        assert.deepEqual(idsOf(a), ['k1', 'k3'])
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        assert.deepEqual(findCopies(testDb), copies) // Nothing is wrong with the file now

        await a.loadDatabaseAsync()
        await a.insertAsync({ _id: 'a1' })
        assert.deepEqual(await readIdsAsync(), ['a1', 'b1', 'k1', 'k3'])
        assert.deepEqual(await typesOf(a), ['damaged'])
      })

      it('The same after a load which could not save an index', async function () {
        await a.ensureIndexAsync({ fieldName: 'n' })
        fs.writeFileSync(testDb, '{"_id":"1"}\n{"_id":"1"}\n')
        storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
        await assertRejects(a.loadDatabaseAsync(), 'EIO')
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        await assertRefusedAsync(a.insertAsync({ _id: 'a1' }))
        await a.loadDatabaseAsync()
        await a.insertAsync({ _id: 'a1' })
        assert.deepEqual(await readIdsAsync(), ['1', 'a1', 'external'])
      })

      const failAppend = nbBytes => {
        fs.promises.appendFile = async (filename, data) => {
          fs.promises.appendFile = appendFile
          fs.appendFileSync(filename, data.slice(0, nbBytes))
          throw new Error('EIO')
        }
        fs.promises.truncate = async () => {
          fs.promises.truncate = truncate
          throw new Error('EIO')
        }
      }
      const failed = withCheckLine('$$batch', ['{"_id":"failed€"}'])

      it('What is left of our own save which has failed is not a change', async function () {
        for (let nbBytes = 0; nbBytes <= Buffer.byteLength(failed); nbBytes += 1) { // Also within a character
          failAppend(nbBytes)
          await assertRejects(a.insertAsync({ _id: 'failed€' }), 'EIO')
          await a.insertAsync({ _id: 'a1' })
          await a.removeAsync({ _id: 'a1' })
        }
        assert.deepEqual(await typesOf(a), [])
        assert.deepEqual(await readIdsAsync(), ['old', 'é€😀'])
      })

      it('The same for a long document, which is not handled as text', async function () {
        const text = '€'.repeat(1000)
        for (const nbBytes of [0, 1, 1500, 1501, undefined]) {
          failAppend(nbBytes)
          await assertRejects(a.insertAsync({ _id: 'failed', text }), 'EIO')
          await a.insertAsync({ _id: 'a1', text })
          await a.removeAsync({ _id: 'a1' })
        }
        failAppend(1500)
        await assertRejects(a.insertAsync({ _id: 'failed', text }), 'EIO')
        fs.appendFileSync(testDb, '\n{"_id":"b"}\n')
        await assertRefusedAsync(a.insertAsync({ _id: 'a1', text }))
        assert.deepEqual(await typesOf(a), [])
      })

      it('But the same save of something else is one, if it was there before', async function () {
        b = await openAsync()
        await a.loadDatabaseAsync()
        await b.insertAsync({ _id: 'failed€' })
        failAppend(0)
        await assertRejects(a.insertAsync({ _id: 'failed€' }), 'EIO')
        await assertRefusedAsync(a.compactDatafileAsync())
        assert.deepEqual(await readIdsAsync(), ['failed€', 'old', 'é€😀'])
      })

      it('And so it is if it comes later, but before the next save of ours', async function () {
        b = await openAsync()
        await a.loadDatabaseAsync()
        failAppend(0)
        await assertRejects(a.insertAsync({ _id: 'failed€' }), 'EIO')
        await b.insertAsync({ _id: 'failed€' })
        await assertRefusedAsync(a.insertAsync({ _id: 'a1' }))
        assert.deepEqual(await readIdsAsync(), ['failed€', 'old', 'é€😀'])
      })

      it('A save which could not open the file has written nothing, so what something else saves after it is a usual change', async function () {
        const fail = async () => { throw Object.assign(new Error('EMFILE'), { syscall: 'open' }) } // Too many open files
        Object.assign(fs.promises, { appendFile: fail, truncate: fail })
        await assertRejects(a.insertAsync({ _id: 'failed' }), 'EMFILE')
        Object.assign(fs.promises, { appendFile, truncate })
        fs.appendFileSync(testDb, '{"_id":"external"}\n')
        for (const _id of ['a1', 'a2']) await a.insertAsync({ _id })
        assert.deepEqual(await typesOf(a), ['changed-elsewhere'])
        assert.deepEqual(await readIdsAsync(), ['a1', 'a2', 'external', 'old', 'é€😀'])
      })

      for (const [what, nbBytes, external] of [
        ['saved before anything of it was written', 0, '{"_id":"external"}\n'],
        ['saved something longer', 10, `\n{"_id":"external","text":"${'x'.repeat(100)}"}\n`],
        ['saved something shorter', 10, '\n{"_id":"external"}\n'],
        ['saved after all of it was written', undefined, '{"_id":"external"}\n'],
        ['removed documents and compacted the datafile', 10, null]
      ]) {
        it(`A failed save is not cut off if something else has ${what}`, async function () {
          a = await openAsync({ corruptAlertThreshold: 1 })
          const contents = external ? fs.readFileSync(testDb, 'utf8') : ''
          const end = external ?? '{"_id":"external"}\n'
          fs.promises.appendFile = async (filename, data) => {
            fs.promises.appendFile = appendFile
            fs.appendFileSync(filename, data.slice(0, nbBytes))
            if (external) fs.appendFileSync(filename, external)
            else fs.writeFileSync(filename, end)
            throw new Error('EIO')
          }
          await assertRejects(a.insertAsync({ _id: 'failed', text: 'x'.repeat(50) }), 'EIO')
          const found = fs.readFileSync(testDb, 'utf8')
          assert.isTrue(found.startsWith(contents + (external ? '' : end)))
          assert.isTrue(found.endsWith(end))
          for (let i = 0; i < 2; i += 1) await assertRefusedAsync(a.insertAsync({ _id: 'a1' }))
          assert.deepEqual(idsOf(a), ['old', 'é€😀'])
          assert.equal(fs.readFileSync(testDb, 'utf8'), found)

          await a.loadDatabaseAsync()
          await a.insertAsync({ _id: 'a1' })
          // In one case, all of the failed save is there, and nobody can tell that it has failed
          assert.deepEqual((await readIdsAsync()).filter(id => id !== 'failed'), external ? ['a1', 'external', 'old', 'é€😀'] : ['a1', 'external'])
        })
      }

      it('If another load has removed what was left, this is not a change, and the file is not gone', async function () {
        const contents = fs.readFileSync(testDb, 'utf8')
        for (const [before, ids] of [['', []], [contents, ['old', 'é€😀']]]) {
          fs.writeFileSync(testDb, before)
          await a.loadDatabaseAsync()
          const loaded = fs.readFileSync(testDb, 'utf8')
          failAppend(10)
          await assertRejects(a.insertAsync({ _id: 'failed€' }), 'EIO')
          await openAsync({ corruptAlertThreshold: 1 })
          assert.equal(fs.readFileSync(testDb, 'utf8'), loaded)
          await a.insertAsync({ _id: 'a1' })
          assert.deepEqual(await readIdsAsync(), ['a1', ...ids])
        }
        assert.deepEqual(await typesOf(a), [])
      })

      it('If nothing can tell how much is left, any part of it can be ours', async function () {
        for (const nbBytes of [0, 10, Buffer.byteLength(failed)]) {
          failAppend(nbBytes)
          fs.promises.open = async () => {
            fs.promises.open = open
            throw new Error('EIO')
          }
          await assertRejects(a.insertAsync({ _id: 'failed€' }), 'EIO')
          assert.strictEqual(fs.promises.open, open) // It has looked
          await a.insertAsync({ _id: 'a1' })
          await a.removeAsync({ _id: 'a1' })
        }
        assert.deepEqual(await typesOf(a), [])
        assert.deepEqual(await readIdsAsync(), ['old', 'é€😀'])
      })

      it('But what something else has written after that is one, however long it is', async function () {
        for (const nbBytes of [0, 10, Buffer.byteLength(failed)]) {
          failAppend(nbBytes)
          await assertRejects(a.insertAsync({ _id: 'failed€' }), 'EIO')
          fs.appendFileSync(testDb, '\n{"_id":"b"}\n')
          const contents = fs.readFileSync(testDb, 'utf8')
          await assertRefusedAsync(a.insertAsync({ _id: 'a1' }))
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
          fs.writeFileSync(testDb, '{"_id":"1"}\n')
          await a.loadDatabaseAsync()
        }
      })
    })

    describe('Copies of a damaged datafile', function () {
      const damaged = withCheckLine('$$block', ['{"_id":"k1"}', '{"_id":"k2"}']).replace('k2', 'k3')

      it('If something else repairs the file between the copy and the rewrite, the copy stays, and a warning has its name', async function () {
        fs.writeFileSync(testDb, damaged)
        storage.copyFileAsync = async (...args) => {
          await copyFileAsync(...args)
          fs.writeFileSync(other, withCheckLine('$$block', ['{"_id":"k1"}', '{"_id":"k4"}']))
          fs.renameSync(other, testDb)
        }
        b = await openAsync()
        const copies = findCopies(testDb)
        assert.deepEqual(copies.map(copy => fs.readFileSync(copy, 'utf8')), [damaged])
        assert.deepEqual(idsOf(b), ['k1', 'k4'])
        assert.deepEqual(await typesOf(b), ['damaged'])
        assert.equal(b.warnings[0].copy, copies[0])
        storage.copyFileAsync = copyFileAsync
        await b.insertAsync({ _id: 'b1' })
        await b.compactDatafileAsync()
        assert.deepEqual(findCopies(testDb), copies)
      })

      it('If the rewrite fails for another reason, the copy also stays if it is the only one which still has the original', async function () {
        await a.compactDatafileAsync()
        const original = fs.readFileSync(testDb, 'utf8').replaceAll('old', 'bad')
        fs.writeFileSync(testDb, original) // As if the disk had damaged it: it still is the same file, with the same size, so a compacts it
        storage.copyFileAsync = async (...args) => {
          Object.assign(storage, { copyFileAsync })
          await copyFileAsync(...args)
          await a.compactDatafileAsync()
          storage.crashSafeWriteFileLinesAsync = async () => { throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }) }
        }
        b = await openAsync()
        const copies = findCopies(testDb)
        assert.deepEqual(copies.map(copy => fs.readFileSync(copy, 'utf8')), [original])
        assert.deepEqual(await typesOf(b), ['damaged'])
        assert.equal(b.warnings[0].copy, copies[0])
        assert.include(b.warnings[0].message, copies[0])
        assert.notInclude(b.warnings[0].message, 'nothing in it was changed')

        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        await assertRefusedAsync(b.insertAsync({ _id: 'b1' }))
        await b.loadDatabaseAsync()
        assert.deepEqual(idsOf(b), ['old', 'é€😀'])
        assert.deepEqual(findCopies(testDb), copies)
      })

      it('If it was repaired before the copy, none is made', async function () {
        fs.writeFileSync(testDb, damaged)
        const { _replaceContents } = Datastore.prototype
        Datastore.prototype._replaceContents = function (...args) {
          Datastore.prototype._replaceContents = _replaceContents
          fs.writeFileSync(testDb, withCheckLine('$$block', ['{"_id":"k1"}']))
          return _replaceContents.apply(this, args)
        }
        b = await openAsync()
        assert.deepEqual(findCopies(testDb), [])
        assert.deepEqual(idsOf(b), ['k1'])
        assert.deepEqual(await typesOf(b), [])
      })
    })

    describe('Nothing is reported', function () {
      const base64 = {
        afterSerialization: line => Buffer.from(line).toString('base64'),
        beforeDeserialization: line => Buffer.from(line, 'base64').toString()
      }
      const replaceByCopy = () => {
        fs.copyFileSync(testDb, other)
        fs.renameSync(other, testDb)
      }
      const changeNumbers = () => {
        let n = 0n
        changeStats(stats => {
          n += 1n
          stats.ino = n
        })
      }
      const failOnce = (method, before = async () => {}) => {
        const original = fs.promises[method]
        fs.promises[method] = async (...args) => {
          fs.promises[method] = original
          await before(...args)
          throw new Error('EIO')
        }
      }

      const cases = {
        'if nothing else happens': () => {},
        // A backup which is put back, or a program which synchronizes the folder
        'if a copy of the same contents takes its place': replaceByCopy,
        'if the same contents are written over it': () => {
          fs.copyFileSync(testDb, other)
          fs.copyFileSync(other, testDb)
        },
        'if its times and its permissions change': () => {
          fs.utimesSync(testDb, 1, 1)
          fs.chmodSync(testDb, 0o600)
        },
        'if it has a hard link': () => fs.linkSync(testDb, other),
        'if it gets another number each time, as on some file systems': changeNumbers,
        'if the file system does not know when it was created': () => changeStats(stats => { stats.birthtimeNs = 0n }),
        'if it has to be read again and again for that': async db => {
          for (let i = 0; i < 3; i += 1) {
            replaceByCopy()
            await db.insertAsync({ _id: 'more', i })
            replaceByCopy()
            await db.removeAsync({ _id: 'more' })
          }
        },
        'if it is loaded again': db => db.loadDatabaseAsync(),
        'if it is compacted': db => db.compactDatafileAsync(),
        'if another datastore only opens it once it is compact': async (db, options) => {
          await db.compactDatafileAsync()
          await openAsync(options)
        },
        'if an index is created': async db => {
          await db.ensureIndexAsync({ fieldName: 'ä', unique: true, sparse: true })
          await db.removeIndexAsync('ä')
        },
        'if a search removes an expired document': async db => {
          await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 1 })
          await db.insertAsync({ _id: 'expired', at: new Date(0) })
          assert.lengthOf(await db.findAsync({}), 2)
        },
        'if the datastore is dropped and loaded again': async db => {
          const docs = db.getAllData()
          await db.dropDatabaseAsync()
          await db.loadDatabaseAsync()
          await db.insertAsync(docs)
        },
        'if everything is removed': async db => {
          const docs = db.getAllData()
          await db.removeAsync({}, { multi: true })
          await db.compactDatafileAsync()
          assert.equal(fs.statSync(testDb).size, 0)
          await db.compactDatafileAsync()
          await db.insertAsync(docs)
        },
        'if a save has failed': async db => {
          failOnce('appendFile', (filename, data) => appendFile(filename, data.slice(0, 20)))
          await assertRejects(db.insertAsync({ _id: 'failed' }), 'EIO')
        },
        'if a save which has failed could not be cut off': async db => {
          failOnce('appendFile', (filename, data) => appendFile(filename, data.slice(0, 20)))
          failOnce('truncate')
          await assertRejects(db.insertAsync({ _id: 'failed' }), 'EIO')
        },
        'if a compaction has failed': async db => {
          failOnce('rename')
          await assertRejects(db.compactDatafileAsync(), 'EIO')
        },
        'if only flushing the folder fails after a compaction': async db => {
          fs.promises.rename = async (...args) => {
            fs.promises.rename = rename
            await rename(...args)
            failOnce('open')
          }
          await assertRejects(db.compactDatafileAsync(), 'EIO')
        },
        'if a load can not rewrite it': async db => {
          failOnce('rename')
          const length = db.persistence._hasHooks ? undefined : 'EIO' // It was compacted right before this
          await db.insertAsync({ _id: 'more' })
          await db.removeAsync({ _id: 'more' })
          await assertRejects(db.loadDatabaseAsync(), length ?? 'EIO')
        },
        'if it can not be read': async db => {
          fs.createReadStream = () => {
            fs.createReadStream = createReadStream
            return new Readable({ read () { this.destroy(new Error('EIO')) } })
          }
          await assertRejects(db.loadDatabaseAsync(), 'EIO')
        }
      }
      for (const [name, options] of [['', {}], [' with hooks', base64], [' with a fileMode', { modes: { fileMode: 0o600 } }]]) {
        for (const [when, act] of Object.entries(cases)) {
          it(`${when},${name} saves and compactions work as always`, async function () {
            fs.rmSync(testDb)
            const db = await openAsync(options)
            await db.insertAsync([{ _id: 'é€😀' }, { _id: 'old' }])
            await act(db, options)
            await db.insertAsync({ _id: 'ä', text: '漢字'.repeat(10) })
            await db.compactDatafileAsync()
            await db.updateAsync({ _id: 'ä' }, { $set: { n: 1 } })
            await db.loadDatabaseAsync()
            await db.compactDatafileAsync()
            assert.deepEqual(await typesOf(db), [])
            assert.deepEqual(await readIdsAsync(options), ['old', 'ä', 'é€😀'])
          })
        }
      }

      it('if a datafile of someone else has zero bytes or characters which are not valid, and can not be repaired', async function () {
        fs.writeFileSync(testDb, Buffer.concat([Buffer.from('\uFEFF{"_id":"1"}\n{"_id":"2","t":"'), Buffer.from([0xFF, 0xC3]), Buffer.from('"}\n{"_id":'), Buffer.from([0xE2, 0x82])]))
        storage.copyFileAsync = async () => { throw new Error('ENOSPC') }
        const db = await openAsync()
        storage.copyFileAsync = copyFileAsync
        replaceByCopy() // So the contents are compared
        await db.insertAsync({ _id: '3' })
        await db.compactDatafileAsync()
        assert.deepEqual(await typesOf(db), ['incomplete-save'])
        assert.deepEqual(await readIdsAsync(), ['1', '2', '3'])
      })

      it('And only a file which has taken its place is read for that, once', async function () {
        let nbReads = 0
        fs.createReadStream = (...args) => {
          nbReads += 1
          return createReadStream(...args)
        }
        const saveAsync = async () => {
          for (let i = 0; i < 3; i += 1) await a.updateAsync({ _id: 'old' }, { $inc: { n: 1 } })
        }
        await saveAsync()
        await a.compactDatafileAsync()
        await saveAsync()
        await a.compactDatafileAsync()
        assert.equal(nbReads, 0)
        replaceByCopy()
        await saveAsync()
        assert.equal(nbReads, 1)
      })
    })

    describe('What storage tells about a file', function () {
      it('getStateAsync gives its size in bytes, and a number which stays the same as long as it is the same file', async function () {
        fs.writeFileSync(testDb, '€\n')
        const state = await storage.getStateAsync(testDb)
        assert.equal(state.size, 4)
        assert.isString(state.id)
        fs.appendFileSync(testDb, '€\n')
        fs.utimesSync(testDb, 1, 1)
        assert.deepEqual(await storage.getStateAsync(testDb), { size: 8, id: state.id })
        fs.copyFileSync(testDb, other)
        assert.notEqual((await storage.getStateAsync(other)).id, state.id)
      })

      it('getStateAsync gives null if it is missing or empty, and other errors are reported', async function () {
        fs.writeFileSync(other, '')
        for (const name of [other, 'workspace/missing', 'workspace/missing/file', `${other}/file`]) assert.isNull(await storage.getStateAsync(name))
        fs.promises.open = async () => { throw new Error('EIO') }
        await assertRejects(storage.getStateAsync(testDb), 'EIO')
      })

      it('appendFileAsync says what the file is after it, and whether it was as expected before', async function () {
        fs.writeFileSync(other, '€\n')
        const { id } = await storage.getStateAsync(other)
        const expected = { size: 4, id, crc: zlib.crc32('€\n') }
        const first = await storage.appendFileAsync(other, 'ä\n', { expected })
        assert.deepEqual(first, { size: 7, id, crc: zlib.crc32('€\nä\n'), isChanged: false, isGone: false })
        assert.deepEqual(await storage.appendFileAsync(other, 'b\n', { expected: first }), { size: 9, id, crc: zlib.crc32('€\nä\nb\n'), isChanged: false, isGone: false })
        const { isChanged, size } = await storage.appendFileAsync(other, 'c\n', { expected: first })
        assert.deepEqual([isChanged, size], [true, 11])
        fs.rmSync(other)
        const { isChanged: isChangedToo, isGone } = await storage.appendFileAsync(other, 'd\n', { expected: first })
        assert.deepEqual([isChangedToo, isGone, fs.existsSync(other)], [true, true, false])
      })
    })
  }) // ==== End of 'Something else changes the datafile' ====

  describe('Indexes changed around loading', function () {
    const { appendFileAsync, crashSafeWriteFileLinesAsync, readFileStream, unlinkAsync } = storage
    const newFolder = 'workspace/missing'
    const uniqueB = { fieldName: 'b', unique: true }
    const duplicates = [{ _id: '1', b: 1 }, { _id: '2', b: 1 }]

    beforeEach(() => fs.rmSync(newFolder, { recursive: true, force: true }))

    afterEach(function () {
      Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync, readFileStream, unlinkAsync })
      fs.rmSync(newFolder, { recursive: true, force: true })
    })

    const writeLines = (...lines) => fs.writeFileSync(testDb, lines.map(line => model.serialize(line) + '\n').join(''))
    const indexNames = db => Object.keys(db.indexes).slice(1) // without _id
    const open = options => {
      const db = new Datastore({ filename: testDb, ...options })
      db.warnings = []
      db.on('warning', w => db.warnings.push(w))
      return db
    }
    const load = async (filename = testDb) => {
      const db = open({ filename })
      await db.loadDatabaseAsync()
      return db
    }

    it('ensureIndex before loading writes nothing, calls back, and is saved by the load', async function () {
      const filename = newFolder + '/test.db'
      const db = new Datastore({ filename })
      const err = await new Promise(resolve => db.ensureIndex(uniqueB, resolve))
      assert.isNull(err)
      assert.equal(fs.existsSync(newFolder), false)

      await db.loadDatabaseAsync()
      assert.equal(db._requestedIndexes.size, 0)
      for (const loaded of [db, await load(filename)]) assert.equal(loaded.indexes.b.unique, true)
    })

    it('ensureIndex before loading does not damage a datafile with an unfinished last line', async function () {
      writeLines(...[1, 2, 3, 4, 5].map(i => ({ _id: i })))
      fs.appendFileSync(testDb, '{"_id":6,"b')
      const db = open()
      await db.ensureIndexAsync({ fieldName: 'b' })
      await db.loadDatabaseAsync()
      for (const loaded of [db, await load()]) {
        assert.equal(loaded.getAllData().length, 5)
        assert.deepEqual(indexNames(loaded), ['b'])
      }
    })

    it('removeIndex before loading removes an index stored in the datafile', async function () {
      writeLines(duplicates[0], { $$indexCreated: uniqueB })
      const contents = fs.readFileSync(testDb, 'utf8')
      const db = open()
      await db.removeIndexAsync('b')
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)

      // It is also remembered if the first loads fail
      storage.readFileStream = () => { throw new Error('EIO') }
      await assertRejects(db.loadDatabaseAsync(), 'EIO')
      storage.readFileStream = readFileStream
      storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
      await assertRejects(db.loadDatabaseAsync(), 'EIO')
      storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
      await db.loadDatabaseAsync()
      assert.equal(db._requestedIndexes.size, 0)
      await db.insertAsync(duplicates[1])
      for (const loaded of [db, await load()]) assert.deepEqual(indexNames(loaded), [])
    })

    it('removeIndex then ensureIndex before loading keeps the index', async function () {
      for (const waits of [true, false]) {
        writeLines(duplicates[0], { $$indexCreated: { ...uniqueB, expireAfterSeconds: 3600 } })
        const db = open()
        const loading = waits ? null : db.loadDatabaseAsync()
        const changes = [db.removeIndexAsync('b'), db.ensureIndexAsync({ fieldName: 'b', sparse: true })]
        if (waits) await Promise.all(changes)
        await (loading || db.loadDatabaseAsync())
        await Promise.all(changes)

        // With the new options, since the old index was removed
        await db.insertAsync(duplicates[1])
        for (const loaded of [db, await load()]) {
          assert.deepEqual(loaded._getIndexOptions('b'), { fieldName: 'b', unique: false, sparse: true })
        }
      }
    })

    it('An index created before loading is only filled once, whatever the datafile has', async function () {
      const now = Date.now()
      const docs = [{ _id: 1, at: new Date(now) }, { _id: 2, at: new Date(now - 1) }]
      const fills = async (inFile, options) => {
        writeLines(...docs, { $$indexCreated: { fieldName: 'at', ...inFile } })
        const db = open()
        await db.ensureIndexAsync({ fieldName: 'at', ...options })
        const { insert } = Index.prototype
        let nbFills = 0
        Index.prototype.insert = function (doc) {
          if (this.fieldName === 'at' && Array.isArray(doc)) nbFills += 1
          return insert.call(this, doc)
        }
        try {
          await db.loadDatabaseAsync()
        } finally {
          Index.prototype.insert = insert
        }
        assert.equal(db._requestedIndexes.size, 0)
        for (const loaded of [db, await load()]) {
          assert.deepEqual(loaded._getIndexOptions('at'), { fieldName: 'at', unique: false, sparse: false, ...options })
          assert.sameDeepMembers(loaded.indexes.at.getAll(), docs)
        }
        return nbFills
      }

      const all = { unique: true, sparse: true, expireAfterSeconds: 3600 }
      for (const options of [{}, all]) assert.equal(await fills(options, options), 1)
      assert.equal(await fills({ unique: false, sparse: false }, {}), 1)
      for (const other of [{ unique: false }, { sparse: false }, { expireAfterSeconds: 3601 }, { expireAfterSeconds: undefined }]) {
        assert.equal(await fills({ ...all, ...other }, all), 1)
      }
    })

    it('ensureIndex called right after loadDatabase, without waiting, is kept after a reload', async function () {
      for (const autoload of [false, true]) {
        writeLines(duplicates[0])
        const db = open({ autoload, onload: () => {} })
        const loading = autoload ? db.autoloadPromise : db.loadDatabaseAsync()
        await Promise.all([loading, db.ensureIndexAsync(uniqueB)])
        for (const loaded of [db, await load()]) {
          assert.equal(loaded.indexes.b.unique, true)
          assert.equal(loaded.indexes.b.getAll().length, 1)
        }
      }
    })

    it('removeIndex called right after loadDatabase, without waiting, stays removed after a reload', async function () {
      writeLines(duplicates[0], { $$indexCreated: uniqueB })
      const db = open()
      await Promise.all([db.loadDatabaseAsync(), db.removeIndexAsync('b')])
      for (const loaded of [db, await load()]) assert.deepEqual(indexNames(loaded), [])
    })

    for (const moment of ['read', 'rewritten']) {
      it(`removeIndex called while the datafile is being ${moment} again stays removed`, async function () {
        await d.insertAsync(duplicates[0])
        await d.ensureIndexAsync(uniqueB)
        let removal
        const change = () => { removal = d.removeIndexAsync('b') }
        if (moment === 'read') storage.readFileStream = (...args) => { change(); return readFileStream(...args) }
        else storage.crashSafeWriteFileLinesAsync = (...args) => { change(); return crashSafeWriteFileLinesAsync(...args) }
        await d.loadDatabaseAsync()
        Object.assign(storage, { readFileStream, crashSafeWriteFileLinesAsync })
        assert.deepEqual(indexNames(d), [])

        await removal
        await d.insertAsync(duplicates[1])
        for (const loaded of [d, await load()]) assert.deepEqual(indexNames(loaded), [])
      })

      it(`ensureIndex called while the datafile is being ${moment} again is saved`, async function () {
        await d.insertAsync(duplicates[0])
        let creation
        const change = () => { creation = d.ensureIndexAsync(uniqueB) }
        if (moment === 'read') storage.readFileStream = (...args) => { change(); return readFileStream(...args) }
        else storage.crashSafeWriteFileLinesAsync = (...args) => { change(); return crashSafeWriteFileLinesAsync(...args) }
        await d.loadDatabaseAsync()
        Object.assign(storage, { readFileStream, crashSafeWriteFileLinesAsync })

        await creation
        await assertRejects(d.insertAsync(duplicates[1]), /unique/)
        for (const loaded of [d, await load()]) {
          assert.deepEqual(indexNames(loaded), ['b'])
          assert.equal(loaded.indexes.b.getAll().length, 1)
        }
      })
    }

    it('After a failed first load, index changes do not write to the datafile', async function () {
      const contents = 'garbage\n{"_id":"1"}\n{"$$indexCreated":{"fieldName":"a"}}\n'
      fs.writeFileSync(testDb, contents)
      const db = open()
      await assertRejects(db.loadDatabaseAsync(), /corrupt/)
      await db.removeIndexAsync('a')
      await db.ensureIndexAsync({ fieldName: 'b' })
      await db.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 3600 })
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)

      fs.writeFileSync(testDb, contents.replace('garbage\n', ''))
      await db.loadDatabaseAsync()
      for (const loaded of [db, await load()]) {
        assert.deepEqual(indexNames(loaded), ['b'])
        assert.deepEqual(loaded.ttlIndexes, { b: 3600 })
      }
    })

    it('A TTL set by ensureIndex before the load takes precedence over the one in the datafile', async function () {
      for (const waits of [true, false]) {
        writeLines({ _id: 'old', at: new Date(Date.now() - 2 * 3600 * 1000) }, { _id: 'recent', at: new Date() }, { $$indexCreated: { fieldName: 'at', expireAfterSeconds: 3600 } })
        const db = open()
        const loading = waits ? null : db.loadDatabaseAsync()
        await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 3 * 3600 })
        await (loading || db.loadDatabaseAsync())
        for (const loaded of [db, await load()]) {
          assert.equal((await loaded.findAsync({})).length, 2)
          assert.deepEqual(loaded.ttlIndexes, { at: 3 * 3600 })
        }
      }
    })

    // When ensureIndex is called. Returns what it and the load have returned
    const moments = {
      'before loading': async (db, options) => {
        await db.ensureIndexAsync(options)
        return [db.loadDatabaseAsync()]
      },
      'right after loadDatabase': async (db, options) => [db.loadDatabaseAsync(), db.ensureIndexAsync(options)],
      'while the datafile is read': async (db, options) => {
        let creation
        storage.readFileStream = (...args) => {
          creation = db.ensureIndexAsync(options)
          return readFileStream(...args)
        }
        await db.loadDatabaseAsync()
        return [creation]
      }
    }

    const variants = [{}, { unique: true }, { sparse: true }, { unique: true, sparse: true, expireAfterSeconds: 3600 }, { expireAfterSeconds: 7200 }]

    for (const [moment, call] of Object.entries(moments)) {
      it(`Options given to ensureIndex ${moment} win over the ones in the datafile, and are saved`, async function () {
        for (const inFile of variants) {
          for (const given of variants) {
            writeLines({ _id: '1', b: 1 }, { _id: '2', b: 2 }, { $$indexCreated: { fieldName: 'b', ...inFile } })
            const db = open()
            await Promise.all(await call(db, { fieldName: 'b', ...given }))
            Object.assign(storage, { readFileStream })
            assert.equal(db._requestedIndexes.size, 0)
            for (const loaded of [db, await load()]) {
              // What the call leaves out is off
              assert.deepEqual(loaded._getIndexOptions('b'), { fieldName: 'b', unique: false, sparse: false, ...given })
              assert.equal(loaded.indexes.b.getAll().length, 2)
            }
          }
        }
      })
    }

    it('ensureIndex called while the datafile is rewritten comes after the load, so it only adds an expiry', async function () {
      for (const inFile of variants) {
        for (const given of variants) {
          writeLines({ _id: '1', b: 1 }, { _id: '2', b: 2 }, { $$indexCreated: { fieldName: 'b', ...inFile } })
          const db = open()
          let creation
          storage.crashSafeWriteFileLinesAsync = (...args) => {
            creation = db.ensureIndexAsync({ fieldName: 'b', ...given })
            return crashSafeWriteFileLinesAsync(...args)
          }
          await db.loadDatabaseAsync()
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          await creation
          const expected = { fieldName: 'b', unique: false, sparse: false, ...inFile }
          if (!inFile.expireAfterSeconds && given.expireAfterSeconds) expected.expireAfterSeconds = given.expireAfterSeconds
          for (const loaded of [db, await load()]) {
            assert.deepEqual(loaded._getIndexOptions('b'), expected)
            assert.equal(loaded.indexes.b.getAll().length, 2)
          }
        }
      }
    })

    it('An index change comes after the ones which still wait for their turn, also if the first load has failed', async function () {
      writeLines(duplicates[0])
      const db = open()
      const changes = []
      const names = Array.from({ length: 50 }, (_, i) => 'f' + i) // Enough that the last one still waits when the load has failed
      storage.crashSafeWriteFileLinesAsync = async () => {
        for (const fieldName of names) changes.push(db.ensureIndexAsync({ fieldName }))
        throw new Error('EIO')
      }
      await assertRejects(db.loadDatabaseAsync(), 'EIO')
      storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
      changes.push(db.removeIndexAsync(names.pop()))
      await Promise.all(changes)
      await db.loadDatabaseAsync()
      for (const loaded of [db, await load()]) assert.deepEqual(indexNames(loaded), names)
    })

    it('With autoload, options given to ensureIndex win over the ones in the datafile', async function () {
      writeLines(duplicates[0], { $$indexCreated: { fieldName: 'b' } })
      const db = open({ autoload: true })
      await db.ensureIndexAsync(uniqueB)
      await assertRejects(db.insertAsync(duplicates[1]), /unique/)
      await assertRejects((await load()).insertAsync(duplicates[1]), /unique/)
    })

    it('If the documents violate an option given before loading, each load fails and leaves the datafile as it is, until they don\'t', async function () {
      for (const waits of [true, false]) {
        writeLines(...duplicates, { $$indexCreated: { fieldName: 'b' } })
        const contents = fs.readFileSync(testDb, 'utf8')
        const db = open()
        let inserted = false
        const insertion = db.insertAsync({ _id: '3', b: 3 }).then(() => { inserted = true })
        const creation = waits ? await db.ensureIndexAsync(uniqueB) : null
        const results = await Promise.allSettled([db.loadDatabaseAsync(), waits ? creation : db.ensureIndexAsync(uniqueB)])
        assert.deepEqual(results.map(({ reason }) => reason?.errorType), ['uniqueViolated', undefined])
        assert.equal((await db.loadDatabaseAsync().catch(e => e)).errorType, 'uniqueViolated')
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        assert.deepEqual(db.getAllData(), [])
        assert.equal(inserted, false)

        writeLines(duplicates[0], { $$indexCreated: { fieldName: 'b' } })
        await db.loadDatabaseAsync()
        await insertion
        for (const loaded of [db, await load()]) {
          assert.equal(loaded.indexes.b.unique, true)
          assert.equal(loaded.getAllData().length, 2)
        }
      }
    })

    it('ensureIndex before loading does not replace the index on _id', async function () {
      writeLines(duplicates[0])
      const db = open()
      await db.ensureIndexAsync({ fieldName: '_id', expireAfterSeconds: 0 })
      await db.loadDatabaseAsync()
      await assertRejects(db.insertAsync(duplicates[0]), /unique/)
      assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), model.serialize(duplicates[0]) + '\n')
    })

    it('Once loaded, ensureIndex does not change the options of an index', async function () {
      writeLines(...duplicates, { $$indexCreated: { fieldName: 'b' } })
      const db = await load()
      const contents = fs.readFileSync(testDb, 'utf8')
      await db.ensureIndexAsync(uniqueB)
      await Promise.all([db.loadDatabaseAsync(), db.ensureIndexAsync(uniqueB)])
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
      for (const loaded of [db, await load()]) {
        assert.equal(loaded.indexes.b.unique, false)
        assert.equal(loaded.indexes.b.getAll().length, 2)
      }
    })

    it('Of two calls of ensureIndex before loading, the first one decides, and the second one can add an expiry', async function () {
      writeLines({ _id: '1' }, { $$indexCreated: { fieldName: 'b', expireAfterSeconds: 7200 } })
      const db = open()
      await db.ensureIndexAsync({ fieldName: 'b', sparse: true })
      await db.ensureIndexAsync({ fieldName: 'b', unique: true })
      const loading = db.loadDatabaseAsync()
      await db.ensureIndexAsync({ fieldName: 'b', unique: true, expireAfterSeconds: 3600 })
      await db.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 1800 })
      await loading
      for (const loaded of [db, await load()]) {
        assert.deepEqual(loaded._getIndexOptions('b'), { fieldName: 'b', unique: false, sparse: true, expireAfterSeconds: 3600 })
      }
    })

    it('If the first load could only read the datafile, options given to ensureIndex after it still win', async function () {
      for (const lines of [duplicates, duplicates.slice(1)]) {
        writeLines(...lines, { $$indexCreated: { fieldName: 'b', sparse: true, expireAfterSeconds: 3600 } })
        const contents = fs.readFileSync(testDb, 'utf8')
        const db = open()
        storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
        await assertRejects(db.loadDatabaseAsync(), 'EIO')
        const creation = await db.ensureIndexAsync(uniqueB).catch(e => e.errorType)
        await assertRejects(db.loadDatabaseAsync(), 'EIO')
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        await db.loadDatabaseAsync()

        // If the documents violate it, ensureIndex fails, since they are already in memory
        const isViolated = lines === duplicates
        assert.equal(creation, isViolated ? 'uniqueViolated' : undefined)
        const expected = isViolated ? { fieldName: 'b', unique: false, sparse: true, expireAfterSeconds: 3600 } : { fieldName: 'b', unique: true, sparse: false }
        for (const loaded of [db, await load()]) assert.deepEqual(loaded._getIndexOptions('b'), expected)
      }
    })

    it('Loading again, the options in the datafile win, also over the ones given to ensureIndex right after it', async function () {
      for (const canRewrite of [true, false]) {
        await d.ensureIndexAsync({ fieldName: 'a' })
        writeLines({ _id: '1', a: 1, b: 1 }, { $$indexCreated: { fieldName: 'a', unique: true } }, { $$indexCreated: { fieldName: 'b', sparse: true, expireAfterSeconds: 3600 } })
        if (!canRewrite) {
          storage.crashSafeWriteFileLinesAsync = async () => {
            storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
            throw new Error('EIO')
          }
        }
        const loading = d.loadDatabaseAsync().catch(e => e.message)
        const creation = d.ensureIndexAsync(uniqueB)
        assert.equal(await loading, canRewrite ? undefined : 'EIO')
        await creation
        for (const loaded of [d, await load()]) {
          assert.deepEqual(loaded._getIndexOptions('a'), { fieldName: 'a', unique: true, sparse: false })
          assert.deepEqual(loaded._getIndexOptions('b'), { fieldName: 'b', unique: false, sparse: true, expireAfterSeconds: 3600 })
        }
        await d.dropDatabaseAsync()
        await d.loadDatabaseAsync()
      }
    })

    it('If an expiry asked for during the load can not be saved after it, the index is what the datafile holds', async function () {
      writeLines(duplicates[0], { $$indexCreated: { fieldName: 'b' } })
      const db = open()
      let creation
      storage.crashSafeWriteFileLinesAsync = (...args) => {
        creation = db.ensureIndexAsync({ ...uniqueB, expireAfterSeconds: 3600 }).catch(e => e.message)
        return crashSafeWriteFileLinesAsync(...args)
      }
      storage.appendFileAsync = async () => { throw new Error('EIO') }
      await db.loadDatabaseAsync()
      assert.equal(await creation, 'EIO')
      Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync })
      await db.insertAsync(duplicates[1])
      for (const loaded of [db, await load()]) {
        assert.deepEqual(loaded._getIndexOptions('b'), { fieldName: 'b', unique: false, sparse: false })
        assert.equal(loaded.indexes.b.getAll().length, 2)
      }
    })

    it('A unique index which the documents of the datafile violate makes the load fail, and is not written', async function () {
      expectWarnings(d)
      writeLines(...duplicates)
      const contents = fs.readFileSync(testDb, 'utf8')
      const db = open()
      const loading = db.loadDatabaseAsync()
      const creation = db.ensureIndexAsync(uniqueB)
      assert.equal((await loading.catch(e => e)).errorType, 'uniqueViolated')
      await creation
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
      await db.removeIndexAsync('b')
      await db.loadDatabaseAsync()
      assert.equal(db.getAllData().length, 2)

      // When loading again, ensureIndex comes after it, so only that fails
      await d.insertAsync({ _id: '3', b: 1 })
      fs.writeFileSync(testDb, contents)
      const results = await Promise.allSettled([d.loadDatabaseAsync(), d.ensureIndexAsync(uniqueB)])
      assert.deepEqual(results.map(({ reason }) => reason?.errorType), [undefined, 'uniqueViolated'])
      assert.deepEqual(indexNames(d), [])
      assert.equal(d.getAllData().length, 2)
      assert.equal(withoutCheckLines(fs.readFileSync(testDb, 'utf8')), contents)
    })

    it('After dropDatabase, index changes write nothing until the next load, which saves them', async function () {
      await d.ensureIndexAsync({ fieldName: 'a' })
      await d.dropDatabaseAsync()
      await d.ensureIndexAsync(uniqueB)
      await d.removeIndexAsync('a')
      assert.equal(fs.existsSync(testDb), false)
      await d.loadDatabaseAsync()
      for (const loaded of [d, await load()]) assert.deepEqual(indexNames(loaded), ['b'])
    })

    it('dropDatabase forgets index changes from before it, also if it can not delete the datafile', async function () {
      writeLines(duplicates[0], { $$indexCreated: uniqueB })
      const db = open()
      await db.removeIndexAsync('b')
      storage.unlinkAsync = async () => { throw new Error('EBUSY') }
      await assertRejects(db.dropDatabaseAsync(), 'EBUSY')
      await db.loadDatabaseAsync()
      for (const loaded of [db, await load()]) assert.equal(loaded.indexes.b.unique, true)
    })

    it('If dropDatabase can not delete the datafile, index changes do not damage it', async function () {
      await d.insertAsync(duplicates)
      const contents = fs.readFileSync(testDb, 'utf8')
      storage.unlinkAsync = async () => { throw new Error('EBUSY') }
      await assertRejects(d.dropDatabaseAsync(), 'EBUSY')
      await d.ensureIndexAsync(uniqueB)
      assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
      assert.equal((await load()).getAllData().length, 2)
    })

    it('An index removed right before dropDatabase is not in the datafile, even if that can not be deleted', async function () {
      await d.ensureIndexAsync(uniqueB)
      storage.unlinkAsync = async () => { throw new Error('EBUSY') }
      const [, insertion, drop] = await Promise.allSettled([d.removeIndexAsync('b'), d.insertAsync(duplicates), d.dropDatabaseAsync()])
      assert.equal(insertion.status, 'fulfilled')
      assert.equal(drop.reason.message, 'EBUSY')
      const loaded = await load()
      assert.deepEqual(indexNames(loaded), [])
      assert.equal(loaded.getAllData().length, 2)
    })

    describe('Dropped with a warning', function () {
      // Also checks that it isn't in the datafile anymore
      const checkDropped = async (db, indexName, nbDocs, otherIndexes = []) => {
        await wait(5) // Warnings are sent from a timer
        assert.deepEqual(db.warnings.map(w => [w.type, w.indexName, w.filename]), [['index-dropped', indexName, testDb]])
        assert.include(db.warnings[0].message, `"${indexName}"`)
        assert.notInclude(db.warnings[0].message, 'secret')
        const reloaded = await load()
        await wait(5)
        assert.deepEqual(reloaded.warnings, [])
        for (const loaded of [db, reloaded]) {
          assert.equal(loaded.getAllData().length, nbDocs)
          assert.deepEqual(indexNames(loaded), otherIndexes)
          assert.deepEqual(loaded.ttlIndexes, {})
        }
      }

      it('An index of 2.x on a field whose name contains a comma is dropped with a warning', async function () {
        fs.writeFileSync(testDb, [
          '{"_id":1,"a,b":1}',
          '{"_id":2,"a,b":2}',
          '{"$$indexCreated":{"fieldName":"a,b","unique":true,"sparse":false}}'
        ].join('\n') + '\n')
        await checkDropped(await load(), 'a,b', 2)
      })

      it('An index over several fields is kept, also if one of them is in a list, or if it is already in memory', async function () {
        expectWarnings(d)
        const index = { $$indexCreated: { fieldName: 'list.a,owner', unique: true, sparse: false } }
        writeLines({ _id: 1, list: [{ a: 1 }, {}], owner: 1 }, { _id: 2, list: [], owner: 2 }, index)
        const db = await load()
        assert.deepEqual(indexNames(db), ['list.a,owner'])

        await db.ensureIndexAsync({ fieldName: ['a', 'b'] })
        await db.insertAsync({ _id: 3, 'a,b': 1 })
        await db.loadDatabaseAsync()
        assert.deepEqual(indexNames(db), ['list.a,owner', 'a,b'])
        await wait(5)
        assert.deepEqual(db.warnings, [])

        // Also if the datafile can't be rewritten
        await d.ensureIndexAsync({ fieldName: ['a', 'b'] })
        writeLines({ _id: 1, a: 1, 'a,b': 1 }, { $$indexCreated: { fieldName: 'a,b', unique: true } })
        storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
        await assertRejects(d.loadDatabaseAsync(), 'EIO')
        assert.equal(d.indexes['a,b'].unique, true)
        await assertRejects(d.insertAsync({ _id: 2, a: 1 }), /unique/)
      })

      // Written by version 4.1.2 of @seald-io/nedb
      const writeSealdFile = fieldName => fs.writeFileSync(testDb, [
        `{"$$indexCreated":{"fieldName":"${fieldName}","unique":true,"sparse":true}}`,
        '{"$$indexCreated":{"fieldName":"n","unique":true,"sparse":true}}',
        '{"_id":"secret1","n":1,"at":{"$$date":1000000000000},"o":{},"list":[{"y":"secret"}]}',
        '{"_id":"secret2","n":2,"at":{"$$date":1000000000000},"o":{},"list":[{"y":"secret"}]}',
        '{"_id":"secret3","at":5,"o":{"x":"secret"},"list":[{"x":"secret"}]}'
      ].join('\n') + '\n')

      for (const fieldName of ['at', 'o', 'list.x']) {
        it(`A unique sparse index of @seald-io/nedb on ${fieldName}, which left out documents that violate it, is dropped with a warning`, async function () {
          writeSealdFile(fieldName)
          await checkDropped(await load(), fieldName, 3, ['n'])
        })
      }

      it('An index which is dropped is undone if ensureIndex was called before the load has read the datafile, and fails after that', async function () {
        const options = { fieldName: 'at', unique: true, sparse: true, expireAfterSeconds: 1e10 }
        for (const waits of [true, false]) {
          writeSealdFile('at')
          const db = open()
          const loading = waits ? null : db.loadDatabaseAsync()
          await db.ensureIndexAsync(options)
          await (loading || db.loadDatabaseAsync())
          assert.equal(db._requestedIndexes.size, 0)
          assert.equal((await db.ensureIndexAsync(options).catch(e => e)).errorType, 'uniqueViolated')
          await checkDropped(db, 'at', 3, ['n'])
        }
      })

      it('If the datafile has the index with other options, the load fails instead and leaves it as it is, until the documents allow it', async function () {
        const options = { fieldName: 'at', unique: true, sparse: true }
        for (const at of [new Date(1e12), {}]) {
          for (const inFile of [{}, { sparse: true }, { expireAfterSeconds: 1e10 }, { sparse: true, unique: false, expireAfterSeconds: 1e10 }]) {
            for (const changes of [db => [db.ensureIndexAsync(options)], db => [db.removeIndexAsync('at'), db.ensureIndexAsync(options)]]) {
              writeLines({ _id: 1, at }, { _id: 2, at }, { $$indexCreated: { fieldName: 'at', ...inFile } })
              const contents = fs.readFileSync(testDb, 'utf8')
              const db = open()
              await Promise.all(changes(db))
              for (let i = 0; i < 2; i++) assert.equal((await db.loadDatabaseAsync().catch(e => e)).errorType, 'uniqueViolated')
              await wait(1)
              assert.deepEqual(db.warnings, [])
              assert.equal(fs.readFileSync(testDb, 'utf8'), contents)

              writeLines({ _id: 1, at }, { $$indexCreated: { fieldName: 'at', ...inFile } })
              await db.loadDatabaseAsync()
              for (const loaded of [db, await load()]) assert.deepEqual(loaded._getIndexOptions('at'), options)
            }
          }
        }
      })

      it('With ensureIndex before every load, such a datafile of @seald-io/nedb can be opened every time', async function () {
        const options = { fieldName: 'at', unique: true, sparse: true }
        writeSealdFile('at')
        for (let i = 0; i < 3; i += 1) {
          const db = open()
          await db.ensureIndexAsync(options)
          if (i === 2) { // A load that fails does not make it forget the index
            fs.appendFileSync(testDb, '\n') // Otherwise nothing would have to be rewritten
            storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
            await assertRejects(db.loadDatabaseAsync(), 'EIO')
            storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          }
          const loading = db.loadDatabaseAsync()
          const creation = db.ensureIndexAsync({ ...options, fieldName: 'o' }).catch(e => e.errorType)
          await loading
          // After the failed load, the documents are already in memory when the second index is asked for
          assert.equal(await creation, i === 2 ? 'uniqueViolated' : undefined)
          await wait(5)
          assert.deepEqual(db.warnings.map(w => w.indexName), i === 2 ? ['at'] : ['at', 'o'])
          db.warnings = db.warnings.slice(0, 1)
          await checkDropped(db, 'at', 3, ['n'])
        }
      })

      it('An index which was left out by a load that fails is created by the next one, if the documents allow it then', async function () {
        writeSealdFile('o')
        const db = open()
        await db.ensureIndexAsync({ fieldName: 'at', unique: true, sparse: true, expireAfterSeconds: 1e10 })
        storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
        await assertRejects(db.loadDatabaseAsync(), 'EIO')
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        writeLines({ _id: 1, at: new Date(1) }, { _id: 2, at: new Date(2) })
        await db.loadDatabaseAsync()
        for (const loaded of [db, await load()]) {
          assert.equal(loaded.indexes.at.getAll().length, 2)
          assert.deepEqual(loaded.ttlIndexes, { at: 1e10 })
        }
      })

      for (const [what, change, indexes] of [
        ['removed', () => d.removeIndexAsync('at'), ['n']],
        ['created with other options', () => d.ensureIndexAsync({ fieldName: 'at' }), ['n', 'at']]
      ]) {
        it(`An index which was dropped while the datafile could not be rewritten can still be ${what}`, async function () {
          await d.ensureIndexAsync({ fieldName: 'at', unique: true, sparse: true })
          d.on('warning', () => {})
          writeSealdFile('at')
          storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
          await assertRejects(d.loadDatabaseAsync(), 'EIO')
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          await change()
          const reloaded = await load()
          await wait(5)
          assert.deepEqual(reloaded.warnings, [])
          for (const db of [d, reloaded]) assert.sameMembers(indexNames(db), indexes)
        })
      }

      it('If a load again can not rewrite the datafile, the warning comes when it has ended, and only once', async function () {
        const db = open()
        await db.loadDatabaseAsync()
        writeSealdFile('at')
        storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
        await assertRejects(db.loadDatabaseAsync(), 'EIO')
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        await wait(5)
        assert.equal(db.warnings.length, 1)
        await db.compactDatafileAsync()
        await db.compactDatafileAsync()
        await checkDropped(db, 'at', 3, ['n'])
      })

      it('If the datafile does not have the index which the load has dropped, the warning comes when the load has ended, too', async function () {
        const db = open()
        await db.loadDatabaseAsync()
        await db.ensureIndexAsync({ fieldName: 'at', unique: true, sparse: true })
        writeSealdFile('at')
        fs.writeFileSync(testDb, fs.readFileSync(testDb, 'utf8').split('\n').slice(1).join('\n'))
        storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
        await assertRejects(db.loadDatabaseAsync(), 'EIO')
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        await db.removeIndexAsync('n') // Another one
        await db.compactDatafileAsync()
        await checkDropped(db, 'at', 3)
      })

      it('An index which a load has left out only comes back when loading again if the datafile has it', async function () {
        for (const canRewrite of [true, false]) {
          const db = open()
          const loadAgain = async (...lines) => {
            writeLines(...lines)
            if (!canRewrite) storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
            assert.equal(await db.loadDatabaseAsync().catch(e => e.message), canRewrite ? undefined : 'EIO')
            storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          }
          await db.loadDatabaseAsync()
          await db.ensureIndexAsync({ fieldName: 'at', unique: true, sparse: true })
          await loadAgain({ _id: 1 })
          assert.deepEqual(indexNames(db), ['at']) // Only memory had it
          await loadAgain({ _id: 1, at: new Date(1) }, { _id: 2, at: new Date(1) })
          assert.deepEqual(indexNames(db), [])
          await loadAgain({ _id: 1 })
          assert.deepEqual(indexNames(db), [])
          await loadAgain({ _id: 1 }, { $$indexCreated: { fieldName: 'at' } })
          assert.deepEqual(indexNames(db), ['at'])
          await wait(5)
          assert.deepEqual(db.warnings.map(w => w.indexName), ['at'])
          await db.dropDatabaseAsync()
        }
      })

      it('If the first load only fails after it has replaced the datafile, the warning comes, since the index is gone', async function () {
        for (const isRequested of [true, false]) {
          writeSealdFile('at')
          const db = open()
          if (isRequested) await db.ensureIndexAsync({ fieldName: 'at', unique: true, sparse: true })
          storage.crashSafeWriteFileLinesAsync = async (...args) => {
            const datafileReplaced = await crashSafeWriteFileLinesAsync(...args)
            throw Object.assign(new Error('last flush'), { datafileReplaced })
          }
          await assertRejects(db.loadDatabaseAsync(), 'last flush')
          storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          await db.loadDatabaseAsync()
          await checkDropped(db, 'at', 3, ['n'])
        }
      })

      it('There is no warning if the load fails, and the index is still in the datafile', async function () {
        writeSealdFile('at')
        const contents = fs.readFileSync(testDb, 'utf8')
        storage.crashSafeWriteFileLinesAsync = async () => { throw new Error('EIO') }
        const db = open()
        await assertRejects(db.loadDatabaseAsync(), 'EIO')
        storage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
        await wait(5)
        assert.deepEqual(db.warnings, [])
        assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        await db.loadDatabaseAsync()
        await checkDropped(db, 'at', 3, ['n'])
      })

      it('Any other violation still makes the load fail', async function () {
        const at = new Date(1e12)
        for (const [lines, options] of [
          [[{ _id: 1, at: 5 }, { _id: 2, at: 5 }, { _id: 3, at }, { _id: 4, at }], { sparse: true }],
          [[{ _id: 1, at: null }, { _id: 2, at: null }], { sparse: true }],
          [[{ _id: 1, at }, { _id: 2, at }], { sparse: false }],
          [[{ _id: 1 }, { _id: 2 }], { sparse: false }]
        ]) {
          writeLines(...lines, { $$indexCreated: { fieldName: 'at', unique: true, ...options } })
          const contents = fs.readFileSync(testDb, 'utf8')
          const db = open()
          assert.equal((await db.loadDatabaseAsync().catch(e => e)).errorType, 'uniqueViolated')
          assert.equal(fs.readFileSync(testDb, 'utf8'), contents)
        }
      })
    })
  }) // ==== End of 'Indexes changed around loading' ====

  describe('dropDatabase', function () {
    it('deletes data in memory', done => {
      const inMemoryDB = new Datastore({ inMemoryOnly: true })
      inMemoryDB.insert({ hello: 'world' }, err => {
        assert.equal(err, null)
        inMemoryDB.dropDatabase(err => {
          assert.equal(err, null)
          assert.equal(inMemoryDB.getAllData().length, 0)
          return done()
        })
      })
    })

    it('deletes data in memory & on disk', done => {
      d.insert({ hello: 'world' }, err => {
        if (err) return done(err)
        d.dropDatabase(err => {
          if (err) return done(err)
          assert.equal(d.getAllData().length, 0)
          existsCallback(testDb, bool => {
            assert.equal(bool, false)
            done()
          })
        })
      })
    })

    it('check that executor is drained before drop', done => {
      for (let i = 0; i < 100; i++) {
        d.insert({ hello: 'world' }) // no await
      }
      d.dropDatabase(err => { // it should await the end of the inserts
        if (err) return done(err)
        assert.equal(d.getAllData().length, 0)
        existsCallback(testDb, bool => {
          assert.equal(bool, false)
          done()
        })
      })
    })

    it('check that autocompaction is stopped', done => {
      d.setAutocompactionInterval(5000)
      d.insert({ hello: 'world' }, err => {
        if (err) return done(err)
        d.dropDatabase(err => {
          if (err) return done(err)
          assert.equal(d.autocompactionIntervalId, null)
          assert.equal(d.getAllData().length, 0)
          existsCallback(testDb, bool => {
            assert.equal(bool, false)
            done()
          })
        })
      })
    })

    it('check that we can reload and insert afterwards', done => {
      d.insert({ hello: 'world' }, err => {
        if (err) return done(err)
        d.dropDatabase(err => {
          if (err) return done(err)
          assert.equal(d.getAllData().length, 0)
          existsCallback(testDb, bool => {
            assert.equal(bool, false)
            d.loadDatabase(err => {
              if (err) return done(err)
              d.insert({ hello: 'world' }, err => {
                if (err) return done(err)
                assert.equal(d.getAllData().length, 1)
                d.compactDatafile(err => {
                  if (err) return done(err)
                  existsCallback(testDb, bool => {
                    assert.equal(bool, true)
                    done()
                  })
                })
              })
            })
          })
        })
      })
    })

    it('check that we can dropDatatabase if the file is already deleted', done => {
      fs.rm(testDb, { force: true }, err => {
        if (err) return done(err)
        existsCallback(testDb, bool => {
          assert.equal(bool, false)
          d.dropDatabase(err => {
            if (err) return done(err)
            existsCallback(testDb, bool => {
              assert.equal(bool, false)
              done()
            })
          })
        })
      })
    })

    it('Check that TTL indexes are reset', done => {
      d.ensureIndex({ fieldName: 'expire', expireAfterSeconds: 10 })
      const date = new Date()
      d.insert({ hello: 'world', expire: new Date(date.getTime() - 1000 * 20) }, err => { // expired by 10 seconds
        if (err) return done(err)
        d.find({}, (err, docs) => {
          if (err) return done(err)
          assert.equal(docs.length, 0) // the TTL makes it so that the document is not returned
          d.dropDatabase(err => {
            if (err) return done(err)
            assert.equal(d.getAllData().length, 0)
            existsCallback(testDb, bool => {
              assert.equal(bool, false)
              d.loadDatabase(err => {
                if (err) return done(err)
                d.insert({ hello: 'world', expire: new Date(date.getTime() - 1000 * 20) }, err => {
                  if (err) return done(err)
                  d.find({}, (err, docs) => {
                    if (err) return done(err)
                    assert.equal(docs.length, 1) // the TTL makes it so that the document is not returned
                    d.compactDatafile(err => {
                      if (err) return done(err)
                      existsCallback(testDb, bool => {
                        assert.equal(bool, true)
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
    })

    it('Check that index changes made meanwhile are kept for the next load', async () => {
      await d.ensureIndexAsync({ fieldName: 'a' })
      await d.ensureIndexAsync({ fieldName: 'b' })
      await d.insertAsync([{ _id: '1', c: 1 }])
      const before = d.ensureIndexAsync({ fieldName: 'before' })
      const drop = d.dropDatabaseAsync()
      await Promise.all([before, drop, d.ensureIndexAsync({ fieldName: 'b' }), d.ensureIndexAsync({ fieldName: 'c', expireAfterSeconds: 3600 })])
      assert.deepEqual(Object.keys(d.indexes), ['_id', 'b', 'c'])
      assert.equal(d.indexes.c.getAll().length, 0)
      assert.equal(fs.existsSync(testDb), false)

      await d.loadDatabaseAsync()
      const reloaded = new Datastore({ filename: testDb })
      await reloaded.loadDatabaseAsync()
      for (const db of [d, reloaded]) {
        assert.deepEqual(Object.keys(db.indexes), ['_id', 'b', 'c'])
        assert.deepEqual(db.ttlIndexes, { c: 3600 })
      }
    })

    const calls = {
      'the same index that was created right before': {
        before: () => { d.ensureIndex({ fieldName: 'b', unique: true }) },
        options: { fieldName: 'b', unique: true, sparse: false }
      },
      'an index with other options': {
        before: () => d.ensureIndexAsync({ fieldName: 'b' }),
        options: { fieldName: 'b', unique: true, sparse: false }
      },
      'another expiry': {
        before: () => d.ensureIndexAsync({ fieldName: 'b', expireAfterSeconds: 1 }),
        options: { fieldName: 'b', unique: false, sparse: false, expireAfterSeconds: 3600 }
      }
    }
    for (const [what, { before, options }] of Object.entries(calls)) {
      it(`Check that ensureIndex called after it without waiting creates ${what}`, async () => {
        await before()
        await Promise.all([d.dropDatabaseAsync(), d.ensureIndexAsync(options)])
        await d.loadDatabaseAsync()
        const reloaded = new Datastore({ filename: testDb })
        await reloaded.loadDatabaseAsync()
        for (const db of [d, reloaded]) assert.deepEqual(db._getIndexOptions('b'), options)
      })
    }

    it('Check that ensureIndex called after it does not concern the documents from before', async () => {
      fs.writeFileSync(testDb, '{"_id":"1","b":1}\n{"_id":"2","b":1}\n')
      const db = new Datastore({ filename: testDb, autoload: true, onload: () => {} })
      await Promise.all([db.autoloadPromise, db.dropDatabaseAsync(), db.ensureIndexAsync({ fieldName: 'b', unique: true })])
      await db.loadDatabaseAsync()
      assert.deepEqual(db.getAllData(), [])
      assert.equal(db.indexes.b.unique, true)
    })

    it('Check that index changes called after it are made in the order of the calls', async () => {
      const { readFileStream } = storage
      await d.insertAsync({ _id: '1' })
      const removals = []
      storage.readFileStream = (...args) => {
        storage.readFileStream = readFileStream
        removals.push(d.removeIndexAsync('b')) // dropDatabase has ended, but the creation still waits
        return readFileStream(...args)
      }
      const options = { fieldName: 'c' }
      const changes = [d.dropDatabaseAsync(), d.loadDatabaseAsync(), d.ensureIndexAsync({ fieldName: 'b' }), d.ensureIndexAsync(options)]
      options.unique = true // It's too late for this
      await Promise.all(changes)
      assert.equal(removals.length, 1)
      await removals[0]
      const reloaded = new Datastore({ filename: testDb })
      await reloaded.loadDatabaseAsync()
      for (const db of [d, reloaded]) {
        assert.deepEqual(Object.keys(db.indexes), ['_id', 'c'])
        assert.equal(db.indexes.c.unique, false)
      }
    })

    it('Check that index changes made around a load after it are saved', async () => {
      const { unlinkAsync } = storage
      for (const fails of [false, true]) {
        fs.writeFileSync(testDb, '{"_id":"1"}\n{"$$indexCreated":{"fieldName":"a"}}\n{"$$indexCreated":{"fieldName":"b"}}\n')
        await d.loadDatabaseAsync()
        if (fails) storage.unlinkAsync = async () => { throw new Error('EBUSY') }
        const drop = d.dropDatabaseAsync().catch(e => e.message)
        const changes = [d.removeIndexAsync('a'), d.loadDatabaseAsync(), d.removeIndexAsync('b'), d.ensureIndexAsync({ fieldName: 'c' })]
        assert.equal(await drop, fails ? 'EBUSY' : undefined)
        storage.unlinkAsync = unlinkAsync
        await Promise.all(changes)

        const reloaded = new Datastore({ filename: testDb })
        await reloaded.loadDatabaseAsync()
        for (const db of [d, reloaded]) {
          assert.equal(db.getAllData().length, fails ? 1 : 0)
          assert.deepEqual(Object.keys(db.indexes), ['_id', 'c'])
        }
      }
    })

    it('Check that the buffer is reset', done => {
      d.dropDatabase(err => {
        if (err) return done(err)
        // these 3 will hang until load
        d.insert({ hello: 'world' })
        d.insert({ hello: 'world' })
        d.insert({ hello: 'world' })
        assert.equal(d.getAllData().length, 0)
        d.dropDatabase(err => {
          if (err) return done(err)
          d.insert({ hi: 'world' })
          d.loadDatabase(err => {
            if (err) return done(err)
            assert.equal(d.getAllData().length, 1)
            assert.equal(d.getAllData()[0].hi, 'world')
            done()
          })
        })
      })
    })
  }) // ==== End of 'dropDatabase' ====
})
