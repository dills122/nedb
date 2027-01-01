/* eslint-env mocha */
const { once } = require('events')
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const Datastore = require('../lib/datastore')
const warn = require('../lib/warnings')

const chai = require('chai')
const { assert } = chai

const testDb = path.resolve('workspace/warnings.db')

const removeTestDb = () => {
  for (const file of [testDb, testDb + '~']) fs.rmSync(file, { recursive: true, force: true })
}

// Every later read, write or delete of the datafile fails once a directory takes its place
const breakDatafile = () => {
  removeTestDb()
  fs.mkdirSync(testDb, { recursive: true })
}

const writeCorruptDatafile = () => {
  removeTestDb()
  fs.mkdirSync(path.dirname(testDb), { recursive: true })
  fs.writeFileSync(testDb, 'not a document\n')
}

const runInChild = script => spawnSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 8000 })

// Long enough for a warning, which is sent from a timer, to arrive
const settle = () => new Promise(resolve => setTimeout(resolve, 20))

const callbackArgs = (target, method, ...args) => new Promise(resolve => {
  target[method](...args, (...results) => resolve(results))
})

describe('Warnings', function () {
  beforeEach(removeTestDb)
  afterEach(removeTestDb)

  it('A failed call without a callback emits a warning', async () => {
    const db = new Datastore()
    const warned = once(db, 'warning')
    db.insert({ _id: 'secret' })
    db.insert({ _id: 'secret' })
    const [w] = await warned
    assert.equal(w.type, 'unhandled-error')
    assert.equal(w.operation, 'insert')
    assert.equal(w.error.errorType, 'uniqueViolated')
    assert.isNull(w.filename)
    assert.notInclude(w.message, 'secret')
  })

  it('A listener added after the problem was reported still hears it', async () => {
    const db = new Datastore()
    warn(db, 'some-type', 'Some message', { line: 3 })
    const [w] = await once(db, 'warning')
    assert.deepEqual(w, { type: 'some-type', message: 'Some message', filename: null, line: 3 })
  })

  it('Falls back to console.warn where there is no process', async () => {
    const source = fs.readFileSync(require.resolve('../lib/warnings'), 'utf8')

    for (const globals of [{}, { process: {} }]) {
      const printed = []
      const context = { ...globals, module: {}, setTimeout, console: { warn: line => printed.push(line) } }
      vm.runInNewContext(source, context)
      context.module.exports({ listenerCount: () => 0 }, 'some-type', 'Some message')
      await settle()
      assert.deepEqual(printed, ['NeDBWarning: Some message'])
    }
  })

  it('None of the callback methods crash the process without a callback', () => {
    writeCorruptDatafile()
    const brokenDb = testDb + '.broken'
    const child = runInChild(`
      const fs = require('fs')
      const Datastore = require(${JSON.stringify(require.resolve('../lib/datastore'))})
      const broken = ${JSON.stringify(brokenDb)}
      const main = async () => {
        new Datastore({ filename: ${JSON.stringify(testDb)} }).loadDatabase()

        const db = new Datastore()
        await db.insertAsync({ _id: 'secret' })
        db.insert({ _id: 'secret' })
        db.insert({ _id: 'secret' }, null)
        db.update({}, { $unknown: 1 })
        db.remove({ $or: 'secret' })
        db.ensureIndex({})
        db.find({ $or: 'secret' }).exec()

        const persistent = new Datastore({ filename: broken })
        await persistent.loadDatabaseAsync()
        await persistent.ensureIndexAsync({ fieldName: 'a' })
        fs.rmSync(broken)
        fs.mkdirSync(broken)
        persistent.removeIndex('a')
        persistent.compactDatafile()
        persistent.dropDatabase()
      }
      main()
    `)
    for (const file of [brokenDb, brokenDb + '~']) fs.rmSync(file, { recursive: true, force: true })

    assert.equal(child.status, 0, child.stderr)
    for (const operation of ['loadDatabase', 'insert', 'update', 'remove', 'ensureIndex', 'exec', 'removeIndex', 'compactDatafile', 'dropDatabase']) {
      assert.include(child.stderr, `NeDBWarning: ${operation} failed (`)
    }
    assert.equal(child.stderr.match(/NeDBWarning: insert failed/g).length, 2)
    assert.notInclude(child.stderr, 'secret')
  })

  it('null in place of the options or the callback means none', async () => {
    const db = new Datastore()
    let warnings = 0
    db.on('warning', () => { warnings += 1 })
    await db.insertAsync({ _id: 'a', n: 1 })

    db.update({}, { $set: { n: 2 } }, null)
    assert.equal((await db.findOneAsync({})).n, 2)
    db.remove({}, null)
    assert.equal(await db.countAsync({}), 0)

    await settle()
    assert.equal(warnings, 0)
  })

  it('Promise versions still reject', async () => {
    let warnings = 0
    const db = new Datastore()
    db.on('warning', () => { warnings += 1 })
    await db.insertAsync({ _id: 'a' })
    assert.equal((await db.insertAsync({ _id: 'a' }).catch(e => e)).errorType, 'uniqueViolated')
    assert.instanceOf(await db.find({ $or: 'a' }).then(() => null, e => e), Error)

    writeCorruptDatafile()
    const autoloaded = new Datastore({ filename: testDb, autoload: true, onload: () => {} })
    autoloaded.on('warning', () => { warnings += 1 })
    assert.instanceOf(await autoloaded.autoloadPromise.then(() => null, e => e), Error)

    await settle()
    assert.equal(warnings, 0)
  })

  it('autoload without onload still throws on failure', () => {
    writeCorruptDatafile()
    const child = runInChild(`
      const Datastore = require(${JSON.stringify(require.resolve('../lib/datastore'))})
      new Datastore({ filename: ${JSON.stringify(testDb)}, autoload: true })
    `)
    assert.isNumber(child.status)
    assert.notEqual(child.status, 0)
    assert.include(child.stderr, 'data file is corrupt')
  })

  it('Callbacks get the same number of arguments as in 2.1.0', async () => {
    const db = new Datastore({ filename: testDb })

    assert.deepEqual(await callbackArgs(db, 'loadDatabase'), [null])
    assert.lengthOf(await callbackArgs(db, 'insert', { _id: 'a' }), 2)
    assert.deepEqual(await callbackArgs(db, 'ensureIndex', { fieldName: 'f' }), [null])
    assert.deepEqual(await callbackArgs(db, 'ensureIndex', { fieldName: 'f' }), [null])
    assert.deepEqual(await callbackArgs(db, 'removeIndex', 'f'), [null])
    assert.lengthOf(await callbackArgs(db, 'find', {}), 2)
    assert.lengthOf(await callbackArgs(db, 'findOne', {}), 2)
    assert.lengthOf(await callbackArgs(db, 'count', {}), 2)
    assert.lengthOf(await callbackArgs(db.find({}), 'exec'), 2)
    assert.deepEqual(await callbackArgs(db, 'update', {}, { $set: { b: 1 } }, {}), [null, 1, null, false])
    assert.deepEqual(await callbackArgs(db, 'update', { _id: 'none' }, { $set: { b: 1 } }), [null, 0, null, false])
    assert.deepEqual(await callbackArgs(db, 'remove', { _id: 'none' }, {}), [null, 0])
    assert.deepEqual(await callbackArgs(db, 'compactDatafile'), [null])
    assert.deepEqual(await callbackArgs(db, 'dropDatabase'), [null])

    const assertOnlyError = async (target, method, ...args) => {
      const results = await callbackArgs(target, method, ...args)
      assert.lengthOf(results, 1, method)
      assert.instanceOf(results[0], Error, method)
    }
    await db.loadDatabaseAsync()
    await db.insertAsync({ _id: 'a' })
    await db.ensureIndexAsync({ fieldName: 'f' })
    const badQuery = { $or: 'a' }
    await assertOnlyError(db, 'insert', { _id: 'a' })
    await assertOnlyError(db, 'ensureIndex', {})
    await assertOnlyError(db, 'find', badQuery)
    await assertOnlyError(db, 'findOne', badQuery)
    await assertOnlyError(db, 'count', badQuery)
    await assertOnlyError(db.find(badQuery), 'exec')
    await assertOnlyError(db, 'update', {}, { $unknown: 1 }, {})
    await assertOnlyError(db, 'remove', badQuery, {})

    breakDatafile()
    await assertOnlyError(db, 'removeIndex', 'f')
    await assertOnlyError(db, 'compactDatafile')
    await assertOnlyError(db, 'dropDatabase')
    writeCorruptDatafile()
    await assertOnlyError(new Datastore({ filename: testDb }), 'loadDatabase')
  })

  it('A callback that throws does not stop the next operations', () => {
    const child = runInChild(`
      const Datastore = require(${JSON.stringify(require.resolve('../lib/datastore'))})
      const seen = []
      process.on('uncaughtException', (err, origin) => { seen.push(origin + ' ' + err.message) })
      process.on('warning', w => { seen.push('warning ' + w.message) })
      const db = new Datastore({ filename: ${JSON.stringify(testDb)} })
      const fail = name => () => { throw new Error(name) }
      db.loadDatabase(fail('loadDatabase'))
      db.insert({ a: 1 }, fail('insert'))
      db.update({}, { a: 2 }, {}, fail('update'))
      db.insert({ a: 3 }, () => { seen.push('inserted') })
      process.on('exit', () => console.log(JSON.stringify(seen)))
    `)
    assert.equal(child.status, 0, child.stderr)
    assert.deepEqual(JSON.parse(child.stdout), [...['loadDatabase', 'insert', 'update'].map(name => `uncaughtException ${name}`), 'inserted'])
  })

  it('A warning listener that throws does not stop the next operations', () => {
    const child = runInChild(`
      const Datastore = require(${JSON.stringify(require.resolve('../lib/datastore'))})
      const seen = []
      process.on('exit', () => console.log(JSON.stringify(seen)))
      process.on('uncaughtException', (err, origin) => {
        seen.push(origin + ' ' + err.message)
        db.insert({ _id: 'b' }, err => { seen.push(err) })
      })
      const db = new Datastore()
      db.on('warning', () => { throw new Error('listener') })
      db.insert({ _id: 'a' })
      db.insert({ _id: 'a' })
    `)
    assert.equal(child.status, 0, child.stderr)
    assert.deepEqual(JSON.parse(child.stdout), ['uncaughtException listener', null])
  })
})
