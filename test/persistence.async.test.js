/* eslint-env mocha */
const testDb = 'workspace/test.db'
const { promises: fs } = require('fs')
const path = require('path')
const assert = require('assert').strict
const sinon = require('sinon')
const { exists, expectWarnings, findCopies, removeCopies, withoutCheckLines } = require('./utils.test.js')
const model = require('../lib/model')
const Datastore = require('../lib/datastore')
const Persistence = require('../lib/persistence')
const storage = require('../lib/storage')
const { execFile, fork } = require('child_process')
const { promisify } = require('util')
const { ensureFileDoesntExistAsync } = require('../lib/storage')
const { once } = require('events')
const { wait } = require('./utils.test')
const Readable = require('stream').Readable

describe('Persistence async', function () {
  let d

  afterEach(function () { removeCopies(testDb) })

  beforeEach(async () => {
    d = new Datastore({ filename: testDb })
    assert.equal(d.filename, testDb)
    assert.equal(d.inMemoryOnly, false)
    await Persistence.ensureParentDirectoryExistsAsync(testDb)
    if (await exists(testDb)) await fs.unlink(testDb)
    await d.loadDatabaseAsync()
    assert.equal(d.getAllData().length, 0)
  })

  it('Every line represents a document', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 3)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '2', hello: 'world' })
    assert.deepEqual(treatedData[2], { _id: '3', nested: { today: now } })
  })

  it('Every line represents a document (with stream)', async () => {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    const result = await d.persistence.treatRawStreamAsync(stream)
    const treatedData = result.data
    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 3)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '2', hello: 'world' })
    assert.deepEqual(treatedData[2], { _id: '3', nested: { today: now } })
  })

  it('Badly formatted lines have no impact on the treated data', async function () {
    d.persistence.corruptAlertThreshold = 1 // to prevent a corruption alert
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      'garbage\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '3', nested: { today: now } })
  })

  it('Badly formatted lines have no impact on the treated data (with stream)', async () => {
    d.persistence.corruptAlertThreshold = 1 // to prevent a corruption alert
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      'garbage\n' +
      model.serialize({ _id: '3', nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    const result = await d.persistence.treatRawStreamAsync(stream)
    const treatedData = result.data
    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '3', nested: { today: now } })
  })

  it('Well formatted lines that have no _id are not included in the data', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '2', hello: 'world' })
  })

  it('Well formatted lines that have no _id are not included in the data (with stream)', async () => {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    const result = await d.persistence.treatRawStreamAsync(stream)
    const treatedData = result.data
    treatedData.sort(function (a, b) { return a._id - b._id })
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '2', hello: 'world' })
  })

  it('If two lines concern the same doc (= same _id), the last one is the good version', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', nested: { today: now } })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', nested: { today: now } })
    assert.deepEqual(treatedData[1], { _id: '2', hello: 'world' })
  })

  it('If two lines concern the same doc (= same _id), the last one is the good version (with stream)', async () => {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', nested: { today: now } })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    const result = await d.persistence.treatRawStreamAsync(stream)
    const treatedData = result.data
    treatedData.sort(function (a, b) { return a._id - b._id })
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', nested: { today: now } })
    assert.deepEqual(treatedData[1], { _id: '2', hello: 'world' })
  })

  it('If a doc contains $$deleted: true, that means we need to remove it from the data', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '2', hello: 'world' })
    assert.deepEqual(treatedData[1], { _id: '3', today: now })
  })

  it('If a doc contains $$deleted: true, that means we need to remove it from the data (with stream)', async () => {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', hello: 'world' }) + '\n' +
      model.serialize({ _id: '1', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    const result = await d.persistence.treatRawStreamAsync(stream)
    const treatedData = result.data
    treatedData.sort(function (a, b) { return a._id - b._id })
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '2', hello: 'world' })
    assert.deepEqual(treatedData[1], { _id: '3', today: now })
  })

  it('If a doc contains $$deleted: true, no error is thrown if the doc wasnt in the list before', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const treatedData = (await d.persistence.treatRawData(rawData)).data

    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '3', today: now })
  })

  it('If a doc contains $$deleted: true, no error is thrown if the doc wasnt in the list before (with stream)', async () => {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ _id: '2', $$deleted: true }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    const result = await d.persistence.treatRawStreamAsync(stream)
    const treatedData = result.data
    treatedData.sort(function (a, b) { return a._id - b._id })
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '3', today: now })
  })

  it('If a doc contains $$indexCreated, no error is thrown during treatRawData and we can get the index options', async function () {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ $$indexCreated: { fieldName: 'test', unique: true } }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const treatedData = (await d.persistence.treatRawData(rawData)).data
    const indexes = (await d.persistence.treatRawData(rawData)).indexes

    assert.equal(Object.keys(indexes).length, 1)
    assert.deepEqual(indexes.test, { fieldName: 'test', unique: true })

    treatedData.sort((a, b) => a._id - b._id)
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '3', today: now })
  })

  it('If a doc contains $$indexCreated, no error is thrown during treatRawData and we can get the index options (with stream)', async () => {
    const now = new Date()
    const rawData = model.serialize({ _id: '1', a: 2, ages: [1, 5, 12] }) + '\n' +
      model.serialize({ $$indexCreated: { fieldName: 'test', unique: true } }) + '\n' +
      model.serialize({ _id: '3', today: now })
    const stream = new Readable()

    stream.push(rawData)
    stream.push(null)

    const result = await d.persistence.treatRawStreamAsync(stream)
    const treatedData = result.data
    const indexes = result.indexes
    assert.equal(Object.keys(indexes).length, 1)
    assert.deepEqual(indexes.test, { fieldName: 'test', unique: true })

    treatedData.sort(function (a, b) { return a._id - b._id })
    assert.equal(treatedData.length, 2)
    assert.deepEqual(treatedData[0], { _id: '1', a: 2, ages: [1, 5, 12] })
    assert.deepEqual(treatedData[1], { _id: '3', today: now })
  })

  it('Compact database on load', async () => {
    await d.insertAsync({ a: 2 })
    await d.insertAsync({ a: 4 })
    await d.removeAsync({ a: 2 }, {})
    // Here, the underlying file is 3 lines long for only one document, without the check lines
    const data = withoutCheckLines(await fs.readFile(d.filename, 'utf8')).split('\n')
    let filledCount = 0

    data.forEach(item => { if (item.length > 0) { filledCount += 1 } })
    assert.equal(filledCount, 3)

    await d.loadDatabaseAsync()

    // Now, the file has been compacted and is only 1 line long
    const data2 = withoutCheckLines(await fs.readFile(d.filename, 'utf8')).split('\n')
    filledCount = 0

    data2.forEach(function (item) { if (item.length > 0) { filledCount += 1 } })
    assert.equal(filledCount, 1)
  })

  it('Calling loadDatabase after the data was modified doesnt change its contents', async () => {
    await d.loadDatabaseAsync()
    await d.insertAsync({ a: 1 })
    await d.insertAsync({ a: 2 })
    const data = d.getAllData()
    const doc1 = data.find(doc => doc.a === 1)
    const doc2 = data.find(doc => doc.a === 2)
    assert.equal(data.length, 2)
    assert.equal(doc1.a, 1)
    assert.equal(doc2.a, 2)

    await d.loadDatabaseAsync()
    const dataReloaded = d.getAllData()
    const doc1Reloaded = dataReloaded.find(doc => doc.a === 1)
    const doc2Reloaded = dataReloaded.find(doc => doc.a === 2)
    assert.equal(data.length, 2)
    assert.equal(doc1Reloaded.a, 1)
    assert.equal(doc2Reloaded.a, 2)
  })

  it('Calling loadDatabase after the datafile was removed will reset the database', async () => {
    await d.loadDatabaseAsync()
    await d.insertAsync({ a: 1 })
    await d.insertAsync({ a: 2 })
    const data = d.getAllData()
    const doc1 = data.find(doc => doc.a === 1)
    const doc2 = data.find(doc => doc.a === 2)
    assert.equal(data.length, 2)
    assert.equal(doc1.a, 1)
    assert.equal(doc2.a, 2)

    await fs.unlink(testDb)
    await d.loadDatabaseAsync()
    assert.equal(d.getAllData().length, 0)
  })

  it('Calling loadDatabase after the datafile was modified loads the new data', async () => {
    await d.loadDatabaseAsync()
    await d.insertAsync({ a: 1 })
    await d.insertAsync({ a: 2 })
    const data = d.getAllData()
    const doc1 = data.find(doc => doc.a === 1)
    const doc2 = data.find(doc => doc.a === 2)
    assert.equal(data.length, 2)
    assert.equal(doc1.a, 1)
    assert.equal(doc2.a, 2)

    await fs.writeFile(testDb, '{"a":3,"_id":"aaa"}', 'utf8')
    await d.loadDatabaseAsync()
    const dataReloaded = d.getAllData()
    const doc1Reloaded = dataReloaded.find(function (doc) { return doc.a === 1 })
    const doc2Reloaded = dataReloaded.find(function (doc) { return doc.a === 2 })
    const doc3Reloaded = dataReloaded.find(function (doc) { return doc.a === 3 })
    assert.equal(dataReloaded.length, 1)
    assert.equal(doc3Reloaded.a, 3)
    assert.equal(doc1Reloaded, undefined)
    assert.equal(doc2Reloaded, undefined)
  })

  it('When treating raw data, refuse to proceed if too much data is corrupt, to avoid data loss', async () => {
    const corruptTestFilename = 'workspace/corruptTest.db'
    const fakeData = '{"_id":"one","hello":"world"}\n' + 'Some corrupt data\n' + '{"_id":"two","hello":"earth"}\n' + '{"_id":"three","hello":"you"}\n'
    let d
    await fs.writeFile(corruptTestFilename, fakeData, 'utf8')

    // Default corruptAlertThreshold
    d = new Datastore({ filename: corruptTestFilename })
    await assert.rejects(() => d.loadDatabaseAsync(), {
      corruptionRate: 0.25,
      corruptItems: 1,
      dataLength: 4,
      message: '25% of the data file is corrupt, more than given corruptAlertThreshold (10%). Cautiously refusing to start NeDB to prevent dataloss.'
    })

    await fs.writeFile(corruptTestFilename, fakeData, 'utf8')
    d = new Datastore({ filename: corruptTestFilename, corruptAlertThreshold: 1 })
    d.on('warning', ({ type }) => assert.equal(type, 'damaged'))
    await d.loadDatabaseAsync()
    await fs.writeFile(corruptTestFilename, fakeData, 'utf8')
    d = new Datastore({ filename: corruptTestFilename, corruptAlertThreshold: 0 })
    await assert.rejects(() => d.loadDatabaseAsync(), {
      corruptionRate: 0.25,
      corruptItems: 1,
      dataLength: 4,
      message: '25% of the data file is corrupt, more than given corruptAlertThreshold (0%). Cautiously refusing to start NeDB to prevent dataloss.'
    })
    removeCopies(corruptTestFilename)
  })

  it('Can listen to compaction events', async () => {
    const compacted = new Promise(resolve => {
      d.once('compaction.done', function () {
        resolve()
      })
    })
    await d.compactDatafileAsync()
    await compacted // should already be resolved when the function returns, but still awaiting for it
  })

  it('setAutocompaction fails gracefully when passed a NaN', async () => {
    assert.throws(() => {
      d.setAutocompactionInterval(Number.NaN)
    }, {
      message: 'Interval must be a non-NaN number'
    })
  })

  it('setAutocompaction fails gracefully when passed a string non castable to a number', async () => {
    assert.throws(() => {
      d.setAutocompactionInterval('a')
    }, {
      message: 'Interval must be a non-NaN number'
    })
  })

  describe('Autocompaction', () => {
    let clock
    let compactions

    beforeEach(() => {
      clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      compactions = 0
      const compactDatafile = d.compactDatafile
      d.compactDatafile = () => {
        compactDatafile.call(d)
        compactions++
      }
    })

    afterEach(() => clock.restore())

    it('setAutocompaction works if passed a number castable to a number below 5000ms', async () => {
      d.setAutocompactionInterval('0') // it should set the actual interval to 5000
      clock.tick(4999)
      assert.equal(compactions, 0)
      const done = once(d, 'compaction.done')
      clock.tick(1)
      assert.equal(compactions, 1)
      await done
      d.stopAutocompaction()
      assert.equal(d._autocompactionIntervalId, null)
      clock.tick(20000)
      assert.equal(compactions, 1)
    })

    it('A second interval ends the first one', async () => {
      d.setAutocompactionInterval(5000)
      d.setAutocompactionInterval(7000)
      clock.tick(6999)
      assert.equal(compactions, 0)
      const done = once(d, 'compaction.done')
      clock.tick(1)
      assert.equal(compactions, 1)
      await done
    })
  })

  describe('Serialization hooks', async () => {
    const as = s => `before_${s}_after`
    const bd = s => s.substring(7, s.length - 6)

    it('Declaring only one hook will throw an exception to prevent data loss', async () => {
      const hookTestFilename = 'workspace/hookTest.db'
      await storage.ensureFileDoesntExistAsync(hookTestFilename)
      await fs.writeFile(hookTestFilename, 'Some content', 'utf8')
      assert.throws(() => {
        // eslint-disable-next-line no-new
        new Datastore({
          filename: hookTestFilename,
          autoload: true,
          afterSerialization: as
        })
      })
      // Data file left untouched
      assert.equal(await fs.readFile(hookTestFilename, 'utf8'), 'Some content')
      assert.throws(() => {
        // eslint-disable-next-line no-new
        new Datastore({
          filename: hookTestFilename,
          autoload: true,
          beforeDeserialization: bd
        })
      })

      // Data file left untouched
      assert.equal(await fs.readFile(hookTestFilename, 'utf8'), 'Some content')
    })

    it('A serialization hook can be used to transform data before writing new state to disk', async () => {
      const hookTestFilename = 'workspace/hookTest.db'
      await storage.ensureFileDoesntExistAsync(hookTestFilename)
      const d = new Datastore({
        filename: hookTestFilename,
        autoload: true,
        afterSerialization: as,
        beforeDeserialization: bd
      })

      await d.insertAsync({ hello: 'world' })
      const data = withoutCheckLines(await fs.readFile(hookTestFilename, 'utf8'), bd).split('\n')
      let doc0 = bd(data[0])

      assert.equal(data.length, 2)

      assert.equal(data[0].substring(0, 7), 'before_')
      assert.equal(data[0].substring(data[0].length - 6), '_after')

      doc0 = model.deserialize(doc0)
      assert.equal(Object.keys(doc0).length, 2)
      assert.equal(doc0.hello, 'world')

      await d.insertAsync({ p: 'Mars' })
      const data2 = withoutCheckLines(await fs.readFile(hookTestFilename, 'utf8'), bd).split('\n')
      doc0 = bd(data2[0])
      let doc1 = bd(data2[1])

      assert.equal(data2.length, 3)

      assert.equal(data2[0].substring(0, 7), 'before_')
      assert.equal(data2[0].substring(data2[0].length - 6), '_after')
      assert.equal(data2[1].substring(0, 7), 'before_')
      assert.equal(data2[1].substring(data2[1].length - 6), '_after')

      doc0 = model.deserialize(doc0)
      assert.equal(Object.keys(doc0).length, 2)
      assert.equal(doc0.hello, 'world')

      doc1 = model.deserialize(doc1)
      assert.equal(Object.keys(doc1).length, 2)
      assert.equal(doc1.p, 'Mars')

      await d.ensureIndexAsync({ fieldName: 'idefix' })
      const data3 = withoutCheckLines(await fs.readFile(hookTestFilename, 'utf8'), bd).split('\n')
      doc0 = bd(data3[0])
      doc1 = bd(data3[1])
      let idx = bd(data3[2])

      assert.equal(data3.length, 4)

      assert.equal(data3[0].substring(0, 7), 'before_')
      assert.equal(data3[0].substring(data3[0].length - 6), '_after')
      assert.equal(data3[1].substring(0, 7), 'before_')
      assert.equal(data3[1].substring(data3[1].length - 6), '_after')

      doc0 = model.deserialize(doc0)
      assert.equal(Object.keys(doc0).length, 2)
      assert.equal(doc0.hello, 'world')

      doc1 = model.deserialize(doc1)
      assert.equal(Object.keys(doc1).length, 2)
      assert.equal(doc1.p, 'Mars')

      idx = model.deserialize(idx)
      assert.deepEqual(idx, { $$indexCreated: { fieldName: 'idefix' } })
    })

    it('Use serialization hook when persisting cached database or compacting', async () => {
      const hookTestFilename = 'workspace/hookTest.db'
      await storage.ensureFileDoesntExistAsync(hookTestFilename)
      const d = new Datastore({
        filename: hookTestFilename,
        autoload: true,
        afterSerialization: as,
        beforeDeserialization: bd
      })

      await d.insertAsync({ hello: 'world' })
      await d.updateAsync({ hello: 'world' }, { $set: { hello: 'earth' } }, {})
      await d.ensureIndexAsync({ fieldName: 'idefix' })
      const data = withoutCheckLines(await fs.readFile(hookTestFilename, 'utf8'), bd).split('\n')
      let doc0 = bd(data[0])
      let doc1 = bd(data[1])
      let idx = bd(data[2])

      assert.equal(data.length, 4)

      doc0 = model.deserialize(doc0)
      assert.equal(Object.keys(doc0).length, 2)
      assert.equal(doc0.hello, 'world')

      doc1 = model.deserialize(doc1)
      assert.equal(Object.keys(doc1).length, 2)
      assert.equal(doc1.hello, 'earth')

      assert.equal(doc0._id, doc1._id)
      const _id = doc0._id

      idx = model.deserialize(idx)
      assert.deepEqual(idx, { $$indexCreated: { fieldName: 'idefix' } })

      await d.persistence.persistCachedDatabaseAsync()
      const data2 = withoutCheckLines(await fs.readFile(hookTestFilename, 'utf8'), bd).split('\n')
      doc0 = bd(data2[0])
      idx = bd(data2[1])

      assert.equal(data2.length, 3)

      doc0 = model.deserialize(doc0)
      assert.equal(Object.keys(doc0).length, 2)
      assert.equal(doc0.hello, 'earth')

      assert.equal(doc0._id, _id)

      idx = model.deserialize(idx)
      assert.deepEqual(idx, { $$indexCreated: { fieldName: 'idefix', unique: false, sparse: false } })
    })

    it('Deserialization hook is correctly used when loading data', async () => {
      const hookTestFilename = 'workspace/hookTest.db'
      await storage.ensureFileDoesntExistAsync(hookTestFilename)
      const d = new Datastore({
        filename: hookTestFilename,
        autoload: true,
        afterSerialization: as,
        beforeDeserialization: bd
      })

      const doc = await d.insertAsync({ hello: 'world' })
      const _id = doc._id
      await d.insertAsync({ yo: 'ya' })
      await d.updateAsync({ hello: 'world' }, { $set: { hello: 'earth' } }, {})
      await d.removeAsync({ yo: 'ya' }, {})
      await d.ensureIndexAsync({ fieldName: 'idefix' })
      const data = withoutCheckLines(await fs.readFile(hookTestFilename, 'utf8'), bd).split('\n')

      assert.equal(data.length, 6)

      // Everything is deserialized correctly, including deletes and indexes
      const d2 = new Datastore({
        filename: hookTestFilename,
        afterSerialization: as,
        beforeDeserialization: bd
      })
      await d2.loadDatabaseAsync()
      const docs = await d2.findAsync({})
      assert.equal(docs.length, 1)
      assert.equal(docs[0].hello, 'earth')
      assert.equal(docs[0]._id, _id)

      assert.equal(Object.keys(d2.indexes).length, 2)
      assert.notEqual(Object.keys(d2.indexes).indexOf('idefix'), -1)
    })

    it('afterSerialization hook can throw synchronously without triggering an uncaught exception', async () => {
      const hookTestFilename = 'workspace/hookTest.db'
      await storage.ensureFileDoesntExistAsync(hookTestFilename)
      const error = new Error('should reject, not throw')
      const d = new Datastore({
        filename: hookTestFilename,
        autoload: true,
        afterSerialization: () => { throw error },
        beforeDeserialization: bd,
        testSerializationHooks: false // The check would fail the load, this is about the hook failing later
      })

      await assert.rejects(d.insertAsync({ hello: 'world' }), error)
    })

    it('beforeDeserialization hooks can throw synchronously without triggering an uncaught exception', async () => {
      const hookTestFilename = 'workspace/hookTest.db'
      await storage.ensureFileDoesntExistAsync(hookTestFilename)

      const error = new Error('should reject, not throw')

      const d = new Datastore({
        filename: hookTestFilename,
        autoload: true,
        afterSerialization: as,
        beforeDeserialization: bd
      })

      await d.insertAsync({ hello: 'world' })
      await d.insertAsync({ yo: 'ya' })
      await d.updateAsync({ hello: 'world' }, { $set: { hello: 'earth' } }, {})
      await d.removeAsync({ yo: 'ya' }, {})
      await d.ensureIndexAsync({ fieldName: 'idefix' })
      const data = withoutCheckLines(await fs.readFile(hookTestFilename, 'utf8'), bd).split('\n')

      assert.equal(data.length, 6)

      // Everything is deserialized correctly, including deletes and indexes
      const d2 = new Datastore({
        filename: hookTestFilename,
        afterSerialization: as,
        beforeDeserialization: () => { throw error },
        testSerializationHooks: false // The check would fail the load, this is about the hook failing later
      })
      await assert.rejects(d2.loadDatabaseAsync(), new Error('100% of the data file is corrupt, more than given corruptAlertThreshold (10%). Cautiously refusing to start NeDB to prevent dataloss.'))
    })
  }) // ==== End of 'Serialization hooks' ==== //

  describe('Prevent dataloss when persisting data', function () {
    it('Creating a datastore with in memory as true and a bad filename wont cause an error', () => {
      // eslint-disable-next-line no-new
      new Datastore({ filename: 'workspace/bad.db~', inMemoryOnly: true })
    })

    it('Creating a persistent datastore with a bad filename will cause an error', function () {
      assert.throws(() => {
        // eslint-disable-next-line no-new
        new Datastore({ filename: 'workspace/bad.db~' })
      })
    })

    it('If no file stat, ensureDatafileIntegrity creates an empty datafile', async () => {
      const p = new Persistence({ db: { inMemoryOnly: false, filename: 'workspace/it.db' } })
      if (await exists('workspace/it.db')) await fs.unlink('workspace/it.db')
      if (await exists('workspace/it.db~')) await fs.unlink('workspace/it.db~')

      assert.equal(await exists('workspace/it.db'), false)
      assert.equal(await exists('workspace/it.db~'), false)

      await storage.ensureDatafileIntegrityAsync(p.filename)

      assert.equal(await exists('workspace/it.db'), true)
      assert.equal(await exists('workspace/it.db~'), false)

      assert.equal(await fs.readFile('workspace/it.db', 'utf8'), '')
    })

    it('If only datafile stat, ensureDatafileIntegrity will use it', async () => {
      const p = new Persistence({ db: { inMemoryOnly: false, filename: 'workspace/it.db' } })

      if (await exists('workspace/it.db')) { await fs.unlink('workspace/it.db') }
      if (await exists('workspace/it.db~')) { await fs.unlink('workspace/it.db~') }

      await fs.writeFile('workspace/it.db', 'something', 'utf8')

      assert.equal(await exists('workspace/it.db'), true)
      assert.equal(await exists('workspace/it.db~'), false)

      await storage.ensureDatafileIntegrityAsync(p.filename)

      assert.equal(await exists('workspace/it.db'), true)
      assert.equal(await exists('workspace/it.db~'), false)

      assert.equal(await fs.readFile('workspace/it.db', 'utf8'), 'something')
    })

    it('If temp datafile stat and datafile doesnt, ensureDatafileIntegrity will use it (cannot happen except upon first use)', async () => {
      const p = new Persistence({ db: { inMemoryOnly: false, filename: 'workspace/it.db' } })

      if (await exists('workspace/it.db')) { await fs.unlink('workspace/it.db') }
      if (await exists('workspace/it.db~')) { await fs.unlink('workspace/it.db~~') }

      await fs.writeFile('workspace/it.db~', 'something', 'utf8')

      assert.equal(await exists('workspace/it.db'), false)
      assert.equal(await exists('workspace/it.db~'), true)

      await storage.ensureDatafileIntegrityAsync(p.filename)

      assert.equal(await exists('workspace/it.db'), true)
      assert.equal(await exists('workspace/it.db~'), false)

      assert.equal(await fs.readFile('workspace/it.db', 'utf8'), 'something')
    })

    // Technically it could also mean the write was successful but the rename wasn't, but there is in any case no guarantee that the data in the temp file is whole so we have to discard the whole file
    it('If both temp and current datafiles exist, ensureDatafileIntegrity will use the datafile, as it means that the write of the temp file failed', async () => {
      const theDb = new Datastore({ filename: 'workspace/it.db' })

      if (await exists('workspace/it.db')) { await fs.unlink('workspace/it.db') }
      if (await exists('workspace/it.db~')) { await fs.unlink('workspace/it.db~') }

      await fs.writeFile('workspace/it.db', '{"_id":"0","hello":"world"}', 'utf8')
      await fs.writeFile('workspace/it.db~', '{"_id":"0","hello":"other"}', 'utf8')

      assert.equal(await exists('workspace/it.db'), true)
      assert.equal(await exists('workspace/it.db~'), true)

      await storage.ensureDatafileIntegrityAsync(theDb.persistence.filename)

      assert.equal(await exists('workspace/it.db'), true)
      assert.equal(await exists('workspace/it.db~'), true)

      assert.equal(await fs.readFile('workspace/it.db', 'utf8'), '{"_id":"0","hello":"world"}')

      await theDb.loadDatabaseAsync()
      const docs = await theDb.findAsync({})
      assert.equal(docs.length, 1)
      assert.equal(docs[0].hello, 'world')
      assert.equal(await exists('workspace/it.db'), true)
      assert.equal(await exists('workspace/it.db~'), false)
    })

    it('persistCachedDatabase should update the contents of the datafile and leave a clean state', async () => {
      expectWarnings(d)
      await d.insertAsync({ hello: 'world' })
      const docs = await d.findAsync({})
      assert.equal(docs.length, 1)

      if (await exists(testDb)) { await fs.unlink(testDb) }
      if (await exists(testDb + '~')) { await fs.unlink(testDb + '~') }
      assert.equal(await exists(testDb), false)

      await fs.writeFile(testDb + '~', 'something', 'utf8')
      assert.equal(await exists(testDb + '~'), true)

      await d.persistence.persistCachedDatabaseAsync()
      const contents = withoutCheckLines(await fs.readFile(testDb, 'utf8'))
      assert.equal(await exists(testDb), true)
      assert.equal(await exists(testDb + '~'), false)
      if (!contents.match(/^{"hello":"world","_id":"[0-9a-zA-Z]{16}"}\n$/)) {
        throw new Error('Datafile contents not as expected')
      }
    })

    it('After a persistCachedDatabase, there should be no temp or old filename', async () => {
      expectWarnings(d)
      await d.insertAsync({ hello: 'world' })
      const docs = await d.findAsync({})
      assert.equal(docs.length, 1)

      if (await exists(testDb)) { await fs.unlink(testDb) }
      if (await exists(testDb + '~')) { await fs.unlink(testDb + '~') }
      assert.equal(await exists(testDb), false)
      assert.equal(await exists(testDb + '~'), false)

      await fs.writeFile(testDb + '~', 'bloup', 'utf8')
      assert.equal(await exists(testDb + '~'), true)

      await d.persistence.persistCachedDatabaseAsync()
      const contents = withoutCheckLines(await fs.readFile(testDb, 'utf8'))
      assert.equal(await exists(testDb), true)
      assert.equal(await exists(testDb + '~'), false)
      if (!contents.match(/^{"hello":"world","_id":"[0-9a-zA-Z]{16}"}\n$/)) {
        throw new Error('Datafile contents not as expected')
      }
    })

    it('persistCachedDatabase should update the contents of the datafile and leave a clean state even if there is a temp datafile', async () => {
      expectWarnings(d)
      await d.insertAsync({ hello: 'world' })
      const docs = await d.findAsync({})
      assert.equal(docs.length, 1)

      if (await exists(testDb)) { await fs.unlink(testDb) }
      await fs.writeFile(testDb + '~', 'blabla', 'utf8')
      assert.equal(await exists(testDb), false)
      assert.equal(await exists(testDb + '~'), true)

      await d.persistence.persistCachedDatabaseAsync()
      const contents = withoutCheckLines(await fs.readFile(testDb, 'utf8'))
      assert.equal(await exists(testDb), true)
      assert.equal(await exists(testDb + '~'), false)
      if (!contents.match(/^{"hello":"world","_id":"[0-9a-zA-Z]{16}"}\n$/)) {
        throw new Error('Datafile contents not as expected')
      }
    })

    it('persistCachedDatabase should update the contents of the datafile and leave a clean state even if there is a temp datafile', async () => {
      const dbFile = 'workspace/test2.db'

      if (await exists(dbFile)) { await fs.unlink(dbFile) }
      if (await exists(dbFile + '~')) { await fs.unlink(dbFile + '~') }

      const theDb = new Datastore({ filename: dbFile })

      await theDb.loadDatabaseAsync()
      const contents = await fs.readFile(dbFile, 'utf8')
      assert.equal(await exists(dbFile), true)
      assert.equal(await exists(dbFile + '~'), false)
      if (contents !== '') {
        throw new Error('Datafile contents not as expected')
      }
    })

    it('Persistence works as expected when everything goes fine', async () => {
      const dbFile = 'workspace/test2.db'

      await storage.ensureFileDoesntExistAsync(dbFile)
      await storage.ensureFileDoesntExistAsync(dbFile + '~')

      const theDb = new Datastore({ filename: dbFile })
      await theDb.loadDatabaseAsync()
      const docs = await theDb.findAsync({})
      assert.equal(docs.length, 0)

      const doc1 = await theDb.insertAsync({ a: 'hello' })
      const doc2 = await theDb.insertAsync({ a: 'world' })

      const docs2 = await theDb.findAsync({})
      assert.equal(docs2.length, 2)
      assert.equal(docs2.find(item => item._id === doc1._id).a, 'hello')
      assert.equal(docs2.find(item => item._id === doc2._id).a, 'world')

      await theDb.loadDatabaseAsync()

      const docs3 = await theDb.findAsync({})
      assert.equal(docs3.length, 2)
      assert.equal(docs3.find(item => item._id === doc1._id).a, 'hello')
      assert.equal(docs3.find(item => item._id === doc2._id).a, 'world')
      assert.equal(await exists(dbFile), true)
      assert.equal(await exists(dbFile + '~'), false)

      const theDb2 = new Datastore({ filename: dbFile })
      await theDb2.loadDatabaseAsync()
      // No change in second db
      const docs4 = await theDb2.findAsync({})
      assert.equal(docs4.length, 2)
      assert.equal(docs4.find(item => item._id === doc1._id).a, 'hello')
      assert.equal(docs4.find(item => item._id === doc2._id).a, 'world')

      assert.equal(await exists(dbFile), true)
      assert.equal(await exists(dbFile + '~'), false)
    })

    // The child process will load the database with the given datafile, but the fs.writeFile function
    // is rewritten to crash the process before it finished (after 5000 bytes), to ensure data was not lost
    it('If system crashes during a loadDatabase, the former version is not lost', async () => {
      const N = 500
      let toWrite = ''
      let i
      let docI

      // Ensuring the state is clean
      if (await exists('workspace/lac.db')) { await fs.unlink('workspace/lac.db') }
      if (await exists('workspace/lac.db~')) { await fs.unlink('workspace/lac.db~') }

      // Creating a db file with 150k records (a bit long to load)
      for (i = 0; i < N; i += 1) {
        toWrite += model.serialize({ _id: 'anid_' + i, hello: 'world' }) + '\n'
      }
      await fs.writeFile('workspace/lac.db', toWrite, 'utf8')

      const datafileLength = (await fs.readFile('workspace/lac.db', 'utf8')).length

      assert(datafileLength > 5000)

      // Loading it in a separate process that we will crash before finishing the loadDatabase
      const child = fork('test_lac/loadAndCrash.test', [], { stdio: 'inherit' })
      const [code] = await once(child, 'exit')
      assert.equal(code, 1) // See test_lac/loadAndCrash.test.js

      assert.equal(await exists('workspace/lac.db'), true)
      assert.equal(await exists('workspace/lac.db~'), true)
      assert.equal((await fs.readFile('workspace/lac.db', 'utf8')).length, datafileLength)
      assert.equal((await fs.readFile('workspace/lac.db~', 'utf8')).length, 5000)

      // Reload database without a crash, check that no data was lost and fs state is clean (no temp file)
      const db = new Datastore({ filename: 'workspace/lac.db' })
      await db.loadDatabaseAsync()
      assert.equal(await exists('workspace/lac.db'), true)
      assert.equal(await exists('workspace/lac.db~'), false)
      assert.equal(withoutCheckLines(await fs.readFile('workspace/lac.db', 'utf8')).length, datafileLength)

      const docs = await db.findAsync({})
      assert.equal(docs.length, N)
      for (i = 0; i < N; i += 1) {
        docI = docs.find(d => d._id === 'anid_' + i)
        assert.notEqual(docI, undefined)
        assert.deepEqual({ hello: 'world', _id: 'anid_' + i }, docI)
      }
    })

    // Not run on Windows as there is no clean way to set maximum file descriptors. Not an issue as the code itself is tested.
    it('Cannot cause EMFILE errors by opening too many file descriptors', async function () {
      this.timeout(10000)
      if (process.platform === 'win32' || process.platform === 'win64') { return }
      try {
        const { stdout, stderr } = await promisify(execFile)('test_lac/openFdsLaunch.sh')
        // The subprocess will not output anything to stdout unless part of the test fails
        if (stderr.length !== 0) {
          console.error('subprocess catch\n', stdout)
          throw new Error(stderr)
        }
      } catch (err) {
        if (Object.prototype.hasOwnProperty.call(err, 'stdout') || Object.prototype.hasOwnProperty.call(err, 'stderr')) {
          console.error('subprocess catch\n', err.stdout)
          throw new Error(err.stderr)
        } else throw err
      }
    })
  }) // ==== End of 'Prevent dataloss when persisting data' ====

  describe('ensureFileDoesntExist', function () {
    it('Doesnt do anything if file already doesnt exist', async () => {
      await storage.ensureFileDoesntExistAsync('workspace/nonexisting')
      assert.equal(await exists('workspace/nonexisting'), false)
    })

    it('Deletes file if it stat', async () => {
      await fs.writeFile('workspace/existing', 'hello world', 'utf8')
      assert.equal(await exists('workspace/existing'), true)

      await storage.ensureFileDoesntExistAsync('workspace/existing')
      assert.equal(await exists('workspace/existing'), false)
    })
  }) // ==== End of 'ensureFileDoesntExist' ====

  describe('dropDatabase', function () {
    it('deletes data in memory', async () => {
      const inMemoryDB = new Datastore({ inMemoryOnly: true })
      await inMemoryDB.insertAsync({ hello: 'world' })
      await inMemoryDB.dropDatabaseAsync()
      assert.equal(inMemoryDB.getAllData().length, 0)
    })

    it('deletes data in memory & on disk', async () => {
      await d.insertAsync({ hello: 'world' })
      await d.dropDatabaseAsync()
      assert.equal(d.getAllData().length, 0)
      assert.equal(await exists(testDb), false)
    })

    it('check that executor is drained before drop', async () => {
      for (let i = 0; i < 100; i++) {
        d.insertAsync({ hello: 'world' }) // no await
      }
      await d.dropDatabaseAsync() // it should await the end of the inserts
      assert.equal(d.getAllData().length, 0)
      assert.equal(await exists(testDb), false)
    })

    it('check that autocompaction is stopped', async () => {
      d.setAutocompactionInterval(5000)
      await d.insertAsync({ hello: 'world' })
      await d.dropDatabaseAsync()
      assert.equal(d._autocompactionIntervalId, null)
      assert.equal(d.getAllData().length, 0)
      assert.equal(await exists(testDb), false)
    })

    it('check that we can reload and insert afterwards', async () => {
      await d.insertAsync({ hello: 'world' })
      await d.dropDatabaseAsync()
      assert.equal(d.getAllData().length, 0)
      assert.equal(await exists(testDb), false)
      await d.loadDatabaseAsync()
      await d.insertAsync({ hello: 'world' })
      assert.equal(d.getAllData().length, 1)
      await d.compactDatafileAsync()
      assert.equal(await exists(testDb), true)
    })

    it('check that we can dropDatatabase if the file is already deleted', async () => {
      await ensureFileDoesntExistAsync(testDb)
      assert.equal(await exists(testDb), false)
      await d.dropDatabaseAsync()
      assert.equal(await exists(testDb), false)
    })

    it('Check that TTL indexes are reset', async () => {
      await d.ensureIndexAsync({ fieldName: 'expire', expireAfterSeconds: 10 })
      const date = new Date()
      await d.insertAsync({ hello: 'world', expire: new Date(date.getTime() - 1000 * 20) }) // expired by 10 seconds
      assert.equal((await d.findAsync({})).length, 0) // the TTL makes it so that the document is not returned
      await d.dropDatabaseAsync()
      assert.equal(d.getAllData().length, 0)
      assert.equal(await exists(testDb), false)
      await d.loadDatabaseAsync()
      await d.insertAsync({ hello: 'world', expire: new Date(date.getTime() - 1000 * 20) })
      assert.equal((await d.findAsync({})).length, 1) // the TTL index should have been removed
      await d.compactDatafileAsync()
      assert.equal(await exists(testDb), true)
    })

    it('Check that the buffer is reset', async () => {
      await d.dropDatabaseAsync()
      // these 3 will hang until load
      d.insertAsync({ hello: 'world' })
      d.insertAsync({ hello: 'world' })
      d.insertAsync({ hello: 'world' })

      assert.equal(d.getAllData().length, 0)

      await d.dropDatabaseAsync()
      d.insertAsync({ hi: 'world' })
      await d.loadDatabaseAsync() // will trigger the buffer execution

      assert.equal(d.getAllData().length, 1)
      assert.equal(d.getAllData()[0].hi, 'world')
    })
  }) // ==== End of 'dropDatabase' ====
})

const getMode = async path => {
  const { mode } = await fs.lstat(path)
  return mode & 0o777
}

const testPermissions = async (db, fileMode, dirMode, { isFileModeGiven = true } = {}) => {
  assert.equal(db.persistence.modes.fileMode, isFileModeGiven ? fileMode : undefined)
  assert.equal(db.persistence.modes.dirMode, dirMode)
  await db.loadDatabaseAsync()
  assert.equal(await getMode(db.filename), fileMode)
  assert.equal(await getMode(path.dirname(db.filename)), dirMode)
  await db.ensureIndex({ fieldName: 'foo' })
  assert.equal(await getMode(db.filename), fileMode)
  assert.equal(await getMode(path.dirname(db.filename)), dirMode)
  await db.insertAsync({ hello: 'world' })
  assert.equal(await getMode(db.filename), fileMode)
  assert.equal(await getMode(path.dirname(db.filename)), dirMode)
  await db.removeAsync({ hello: 'world' })
  assert.equal(await getMode(db.filename), fileMode)
  assert.equal(await getMode(path.dirname(db.filename)), dirMode)
  await db.updateAsync({ hello: 'world2' })
  assert.equal(await getMode(db.filename), fileMode)
  assert.equal(await getMode(path.dirname(db.filename)), dirMode)
  await db.removeIndex({ fieldName: 'foo' })
  assert.equal(await getMode(db.filename), fileMode)
  assert.equal(await getMode(path.dirname(db.filename)), dirMode)
  await db.compactDatafileAsync()
  assert.equal(await getMode(db.filename), fileMode)
  assert.equal(await getMode(path.dirname(db.filename)), dirMode)
}
describe('permissions', function () {
  const testDb = 'workspace/permissions/test.db'

  before('check OS', function () {
    if (process.platform === 'win32' || process.platform === 'win64') this.skip()
  })

  beforeEach('cleanup', async () => {
    try {
      await fs.chmod(path.dirname(testDb), 0o755)
      await fs.unlink(testDb)
      await fs.rmdir(path.dirname(testDb, { recursive: true }))
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
  })

  it('ensureDirectoryExists forwards mode argument', async () => {
    await Persistence.ensureParentDirectoryExistsAsync(testDb, 0o700)
    assert.equal(await getMode(path.dirname(testDb)), 0o700)
  })

  it('Setting nothing', async () => {
    const FILE_MODE = 0o644
    const DIR_MODE = 0o755
    const db = new Datastore({ filename: testDb })
    await testPermissions(db, FILE_MODE, DIR_MODE, { isFileModeGiven: false })
  })

  it('Setting only fileMode', async () => {
    const FILE_MODE = 0o600
    const DIR_MODE = 0o755
    const db = new Datastore({ filename: testDb, modes: { fileMode: FILE_MODE } })
    await testPermissions(db, FILE_MODE, DIR_MODE)
  })

  it('Setting only dirMode', async () => {
    const FILE_MODE = 0o644
    const DIR_MODE = 0o700
    const db = new Datastore({ filename: testDb, modes: { dirMode: DIR_MODE } })
    await testPermissions(db, FILE_MODE, DIR_MODE, { isFileModeGiven: false })
  })

  it('Setting fileMode & dirMode', async () => {
    const FILE_MODE = 0o600
    const DIR_MODE = 0o700
    const db = new Datastore({ filename: testDb, modes: { dirMode: DIR_MODE, fileMode: FILE_MODE } })
    await testPermissions(db, FILE_MODE, DIR_MODE)
  })

  describe('Rewriting the datafile', function () {
    let umask
    beforeEach(async () => {
      umask = process.umask(0o022)
      await fs.mkdir(path.dirname(testDb), { recursive: true })
      await fs.rm(testDb, { force: true })
      await fs.rm(testDb + '~', { force: true })
    })
    afterEach(async () => {
      process.umask(umask)
      await fs.rm(path.dirname(testDb), { recursive: true, force: true })
    })

    const writeDatafile = async (filename, mode, contents = '{"_id":"1"}\n') => {
      await fs.writeFile(filename, contents)
      await fs.chmod(filename, mode) // Not subject to the umask
    }

    const loadAndCompact = async options => {
      const db = new Datastore({ filename: testDb, ...options })
      await db.loadDatabaseAsync()
      assert.equal(db.getAllData().length, 1)
      const afterLoading = await getMode(testDb)
      await db.compactDatafileAsync()
      return [afterLoading, await getMode(testDb)]
    }

    it('Loading and compacting keep the permissions of an existing datafile', async () => {
      for (const mode of [0o600, 0o664]) {
        await writeDatafile(testDb, mode)
        assert.deepEqual(await loadAndCompact(), [mode, mode])
      }
    })

    it('An explicit fileMode still applies to an existing datafile, as does the umask', async () => {
      await writeDatafile(testDb, 0o664)
      assert.deepEqual(await loadAndCompact({ modes: { fileMode: 0o600 } }), [0o600, 0o600])
      assert.deepEqual(await loadAndCompact({ modes: { fileMode: 0o666 } }), [0o644, 0o644])
    })

    it('Without a fileMode, every way of creating the datafile gives it 0o644', async () => {
      process.umask(0)
      const db = new Datastore({ filename: testDb })
      await db.loadDatabaseAsync()
      assert.equal(await getMode(testDb), 0o644)

      expectWarnings(db)
      await fs.unlink(testDb)
      await db.insertAsync({ a: 1 }) // Appending
      assert.equal(await getMode(testDb), 0o644)

      await fs.unlink(testDb)
      await db.compactDatafileAsync() // Rewriting
      assert.equal(await getMode(testDb), 0o644)

      await fs.unlink(testDb)
      await storage.appendFileAsync(testDb, 'a', 'utf8')
      assert.equal(await getMode(testDb), 0o644)
    })

    it('If the group can not be kept, the new group only gets what others have', async () => {
      const { chown, stat } = fs
      try {
        fs.chown = async () => { throw new Error('EPERM') }
        fs.stat = async file => {
          const stats = await stat(file)
          if (file === testDb) stats.gid += 1 // As if the datafile belonged to another group
          return stats
        }
        for (const [mode, expected] of [[0o640, 0o600], [0o664, 0o644], [0o604, 0o644]]) {
          await writeDatafile(testDb, mode)
          await storage.crashSafeWriteFileLinesAsync(testDb, ['a'])
          assert.equal(await getMode(testDb), expected)
        }
      } finally {
        Object.assign(fs, { chown, stat })
      }
    })

    it('Loading and compacting work on file systems without Unix permissions', async () => {
      const { chmod, chown, stat } = fs
      try {
        await writeDatafile(testDb, 0o644)
        fs.chmod = fs.chown = async () => { throw new Error('EPERM') }
        // Every file shows the same permissions and owner there
        fs.stat = async file => Object.assign(await stat(file), { mode: 0o100777, uid: 0, gid: 0 })
        await loadAndCompact()
        await fs.unlink(testDb)
        const db = new Datastore({ filename: testDb })
        await db.loadDatabaseAsync()
        await db.compactDatafileAsync()
      } finally {
        Object.assign(fs, { chmod, chown, stat })
      }
    })

    it('A mode which is null counts as not given', async () => {
      process.umask(0)
      await fs.rm(path.dirname(testDb), { recursive: true })
      const db = new Datastore({ filename: testDb, modes: { fileMode: null, dirMode: null } })
      await db.loadDatabaseAsync()
      assert.equal(await getMode(testDb), 0o644)
      assert.equal(await getMode(path.dirname(testDb)), 0o755)
    })

    it('The modes object of the caller is not changed', () => {
      const modes = { dirMode: 0o700 }
      const db = new Datastore({ filename: testDb, modes })
      assert.deepEqual(modes, { dirMode: 0o700 })
      assert.equal(db.persistence.modes.dirMode, 0o700)
    })

    it('The temporary file never has wider permissions than the final one, even if one was left over', async () => {
      for (const fileMode of [undefined, 0o600]) {
        await writeDatafile(testDb, 0o600)
        await writeDatafile(testDb + '~', 0o666)
        let modeWhileWriting
        const lines = (async function * () {
          yield 'a'
          while (!await exists(testDb + '~')) await wait(1)
          modeWhileWriting = await getMode(testDb + '~')
          yield 'b'
        })()
        await storage.crashSafeWriteFileLinesAsync(testDb, lines, { fileMode, dirMode: 0o755 })
        assert.equal(modeWhileWriting, 0o600)
        assert.equal(await getMode(testDb), 0o600)
        assert.equal(await fs.readFile(testDb, 'utf8'), 'a\nb\n')
      }
    })

    it('Kept permissions keep the owner and the group', async function () {
      if (process.getuid() !== 0) this.skip() // Only root can give a file away
      await writeDatafile(testDb, 0o640)
      await fs.chown(testDb, 1234, 5678)
      assert.deepEqual(await loadAndCompact(), [0o640, 0o640])
      const { uid, gid } = await fs.stat(testDb)
      assert.deepEqual([uid, gid], [1234, 5678])
    })

    it('The copy of a damaged datafile has its permissions, but only those which a fileMode allows', async function () {
      // Only root can rewrite a datafile which its owner may not write to
      for (const mode of [0o600, 0o664, ...process.getuid() === 0 ? [0o440] : []]) {
        for (const fileMode of [undefined, 0o640]) {
          await writeDatafile(testDb, mode, '{"_id":"1"}\n{"_id":"2"')
          const db = new Datastore({ filename: testDb, modes: { fileMode } })
          db.on('warning', () => {})
          await db.loadDatabaseAsync()
          const [copy] = findCopies(testDb)
          assert.equal(await getMode(copy), fileMode === undefined ? mode : mode & fileMode)
          assert.equal(await getMode(testDb), fileMode ?? mode)
          removeCopies(testDb)
          await fs.unlink(testDb)
        }
      }
    })

    it('Until its copy is complete, only the owner can read it, and it gets the owner and the group of the original', async function () {
      if (process.getuid() !== 0) this.skip() // Only root can give a file away
      const copy = testDb + '-copy'
      const { chown } = fs
      await writeDatafile(testDb, 0o664)
      await fs.chown(testDb, 1234, 5678)
      let modeBefore
      try {
        fs.chown = async (...args) => {
          modeBefore = await getMode(copy + '~')
          return chown(...args)
        }
        await storage.copyFileAsync(testDb, copy)
      } finally {
        fs.chown = chown
      }
      assert.equal(modeBefore, 0o600)
      const { uid, gid } = await fs.stat(copy)
      assert.deepEqual([uid, gid, await getMode(copy)], [1234, 5678, 0o664])
    })

    it('The group is kept if the owner can not be, and a failure to keep either is ignored', async function () {
      if (process.getuid() !== 0) this.skip() // Only root can give a file away
      const { chown } = fs
      try {
        await writeDatafile(testDb, 0o660)
        await fs.chown(testDb, 1234, 5678)
        fs.chown = async (file, uid, gid) => {
          if (uid !== -1) throw new Error('EPERM')
          return chown(file, uid, gid)
        }
        assert.deepEqual(await loadAndCompact(), [0o660, 0o660])
        const { uid, gid } = await fs.stat(testDb)
        assert.deepEqual([uid, gid], [0, 5678])

        fs.chown = async () => { throw new Error('EPERM') }
        await writeDatafile(testDb, 0o660) // Not compact anymore, so that loading rewrites it, too
        assert.deepEqual(await loadAndCompact(), [0o600, 0o600])
      } finally {
        fs.chown = chown
      }
    })
  })
})
