/* eslint-env mocha */
const chai = require('chai')
const testDb = 'workspace/test.db'
const fs = require('fs')
const { apply, assertRejects, waterfall } = require('./utils.test.js')
const model = require('../lib/model')
const Datastore = require('../lib/datastore')
const Persistence = require('../lib/persistence')
const storage = require('../lib/storage')
const { execFile, fork, spawnSync } = require('child_process')
const { callbackify } = require('util')
const { existsCallback, wait } = require('./utils.test')
const { ensureFileDoesntExistAsync } = require('../lib/storage')
const Readable = require('stream').Readable

const { assert } = chai
chai.should()

describe('Persistence', function () {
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
          // Here, the underlying file is 3 lines long for only one document
          const data = fs.readFileSync(d.filename, 'utf8').split('\n')
          let filledCount = 0

          data.forEach(function (item) { if (item.length > 0) { filledCount += 1 } })
          filledCount.should.equal(3)

          d.loadDatabase(function (err) {
            assert.isNull(err)

            // Now, the file has been compacted and is only 1 line long
            const data = fs.readFileSync(d.filename, 'utf8').split('\n')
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
      assert.equal(fs.readFileSync(testDb, 'utf8'), toLines(db.getAllData()))
    })

    it('A last line without a line break is kept if it is complete', async function () {
      const db = await load(toLines(makeDocs(5)).slice(0, -1), { corruptAlertThreshold: 0 })
      assert.sameDeepMembers(db.getAllData(), makeDocs(5))
      assert.equal(fs.readFileSync(testDb, 'utf8'), toLines(db.getAllData()))
    })

    for (const [name, read] of Object.entries(readers)) {
      it(`A crash during the very first insert does not prevent loading, with ${name}`, async function () {
        const db = new Datastore({ filename: testDb, corruptAlertThreshold: 0 })
        for (const text of ['{"_id":1,"v', '\uFEFF{"_id":1,"v', '\0\0\0\0']) {
          assert.deepEqual(await read(db, text), { data: [], indexes: {} })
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
      const { readFileStream } = storage
      storage.readFileStream = undefined // as in browsers and React Native
      try {
        return await load(...args)
      } finally {
        storage.readFileStream = readFileStream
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
        const text = toLines(makeDocs(50))
        const start = Date.now()
        const db = await load(text, { afterSerialization: s => s, beforeDeserialization: s => wait(20).then(() => s) })
        assert.isBelow(Date.now() - start, 500)
        assert.equal(db.getAllData().length, 50)
      })

      it('Lines are applied in order, whichever hook ends first', async function () {
        const delays = [30, 1, 15]
        const text = toLines([{ _id: 1, v: 'old' }, { _id: 1, v: 'new' }, { _id: 2 }])
        const db = await load(text, {
          afterSerialization: s => s,
          beforeDeserialization: s => wait(delays.shift()).then(() => s)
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
      callbackify(storage.ensureFileDoesntExistAsync)(hookTestFilename, function () {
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
      callbackify(storage.ensureFileDoesntExistAsync)(hookTestFilename, function () {
        const d = new Datastore({
          filename: hookTestFilename,
          autoload: true,
          afterSerialization: as,
          beforeDeserialization: bd
        })

        d.insert({ hello: 'world' }, function () {
          d.update({ hello: 'world' }, { $set: { hello: 'earth' } }, {}, function () {
            d.ensureIndex({ fieldName: 'idefix' }, function () {
              const _data = fs.readFileSync(hookTestFilename, 'utf8')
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
                const _data = fs.readFileSync(hookTestFilename, 'utf8')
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
      callbackify(storage.ensureFileDoesntExistAsync)(hookTestFilename, function () {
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
                  const _data = fs.readFileSync(hookTestFilename, 'utf8')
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
            const contents = fs.readFileSync(testDb, 'utf8')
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
            const contents = fs.readFileSync(testDb, 'utf8')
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
      d.insert({ hello: 'world' }, function () {
        // eslint-disable-next-line n/handle-callback-err
        d.find({}, function (err, docs) {
          docs.length.should.equal(1)

          if (fs.existsSync(testDb)) { fs.unlinkSync(testDb) }
          fs.writeFileSync(testDb + '~', 'blabla', 'utf8')
          fs.existsSync(testDb).should.equal(false)
          fs.existsSync(testDb + '~').should.equal(true)

          callbackify(() => d.persistence.persistCachedDatabaseAsync())(function (err) {
            const contents = fs.readFileSync(testDb, 'utf8')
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
        apply(callbackify(storage.ensureFileDoesntExistAsync), dbFile),
        apply(callbackify(storage.ensureFileDoesntExistAsync), dbFile + '~'),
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
          fs.readFileSync('workspace/lac.db', 'utf8').length.should.equal(datafileLength)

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

  describe('Partial writes', function () {
    const { appendFile, stat, truncate } = fs.promises
    const diskFull = new Error('ENOSPC: no space left on device')
    const newDb = 'workspace/partial.db'

    beforeEach(() => fs.rmSync(newDb, { force: true }))

    afterEach(function () {
      Object.assign(fs.promises, { appendFile, stat, truncate })
      fs.rmSync(newDb, { force: true })
    })

    // The next append writes part of its data then fails, the following ones work
    const failNextAppendAfter = nbChars => {
      fs.promises.appendFile = async (filename, data) => {
        fs.promises.appendFile = appendFile
        fs.appendFileSync(filename, data.substring(0, nbChars))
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
      failNextAppendAfter(20) // First line and part of the second one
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

    it('An expiry of null is not written, and the index does not wait for it', async function () {
      await d.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: null })
      assert.equal(fs.readFileSync(testDb, 'utf8'), '{"$$indexCreated":{"fieldName":"at"}}\n')
      assert.equal(d._unsavedIndexes.size, 0)
    })

    it('ensureIndex while loading does not remove the TTL which the datafile has', async function () {
      writeDatafile({ fieldName: 'at', expireAfterSeconds: 3600 })
      const db = new Datastore({ filename: testDb })
      await Promise.all([db.loadDatabaseAsync(), db.ensureIndexAsync({ fieldName: 'at' })])
      await checkIds(db, ['recent'])
      assert.equal((await load()).ttlIndexes.at, 3600)
    })

    it('The _id index can not be given a TTL', async function () {
      await d.insertAsync({ _id: new Date(0) })
      await d.ensureIndexAsync({ fieldName: '_id', expireAfterSeconds: 3600 })
      await checkIds(d, [new Date(0)])
    })

    it('A datafile with expireAfterSeconds on several fields loads, and nothing expires', async function () {
      writeDatafile({ fieldName: 'at,b', unique: false, sparse: false, expireAfterSeconds: 3600 })
      fs.appendFileSync(testDb, model.serialize({ _id: 'both', at: new Date(0), b: new Date(0), 'at,b': new Date(0) }) + '\n')

      for (let i = 0; i < 2; i += 1) {
        const db = await load()
        assert.deepEqual(Object.keys(db.indexes), ['_id', 'at,b'])
        assert.deepEqual(db.ttlIndexes, {})
        await checkIds(db, ['both', 'old', 'recent'])
      }
    })
  }) // ==== End of 'TTL indexes' ====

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
      callbackify(ensureFileDoesntExistAsync)(testDb, err => {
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

    it('Check that an index change that fails afterwards does not stay around', async () => {
      await d.dropDatabaseAsync()
      const { appendFileAsync } = storage
      storage.appendFileAsync = async () => { throw new Error('ENOSPC') }
      try {
        await assertRejects(d.removeIndexAsync('a'), 'ENOSPC')
        await assertRejects(d.ensureIndexAsync({ fieldName: 'a' }), 'ENOSPC')
      } finally { storage.appendFileAsync = appendFileAsync }
      assert.equal(d._unsavedIndexes.size, 0)
    })

    it('Check that an index created meanwhile is not kept', async () => {
      const drop = d.dropDatabaseAsync()
      await Promise.all([drop, d.ensureIndexAsync({ fieldName: 'a' })])
      assert.deepEqual(Object.keys(d.indexes), ['_id'])
      assert.equal(fs.existsSync(testDb), false)
      await d.loadDatabaseAsync()
      assert.deepEqual(Object.keys(d.indexes), ['_id'])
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
