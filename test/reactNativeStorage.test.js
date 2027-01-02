/* eslint-env mocha */
/**
 * Tests for the React Native version of lib/storage.js, run in Node.js with a stand-in for AsyncStorage, which isn't
 * installed
 */
const Module = require('module')
const { assert } = require('chai')
const Datastore = require('../lib/datastore')
const usedStorage = require('../lib/storage') // Gets the functions of the other one during these tests
const { assertRejects, replaceStorage, wait, withoutCheckLines } = require('./utils.test.js')

const nodeFunctions = Object.keys(usedStorage)
const asyncStorageName = '@react-native-async-storage/async-storage'
const reactNativeStoragePath = require.resolve('../browser-version/lib/storage.react-native.js')

describe('React Native storage', function () {
  const resolveFilename = Module._resolveFilename
  const failure = new Error('database or disk is full')
  const isFailure = err => err === failure
  const rows = () => withoutCheckLines(stored.get('d'), undefined, { allListed: true }).split('\n').filter(line => line.length > 0).map(line => JSON.parse(line))
  let storage, stored, fail, restoreStorage

  // fail[method] is the reason given when the next call to method is rejected
  const operation = (method, fn) => async (key, value) => {
    await null
    if (!Object.hasOwn(fail, method)) return fn(key, value)
    const reason = fail[method]
    delete fail[method]
    throw reason
  }

  const openAsync = async () => {
    const db = new Datastore({ filename: 'd' })
    await db.loadDatabaseAsync()
    return db
  }

  before(function () {
    Module._resolveFilename = (request, ...args) => request === asyncStorageName ? request : resolveFilename(request, ...args)
    require.cache[asyncStorageName] = {
      id: asyncStorageName,
      loaded: true,
      exports: {
        default: {
          getItem: operation('getItem', key => stored.has(key) ? stored.get(key) : null),
          setItem: operation('setItem', (key, value) => { stored.set(key, value) }),
          removeItem: operation('removeItem', key => { stored.delete(key) })
        }
      }
    }
    storage = require(reactNativeStoragePath)
  })

  after(function () {
    Module._resolveFilename = resolveFilename
    delete require.cache[asyncStorageName]
    delete require.cache[reactNativeStoragePath]
  })

  beforeEach(function () {
    stored = new Map()
    fail = {}
    restoreStorage = replaceStorage(storage)
  })

  afterEach(function () {
    restoreStorage()
  })

  it('Inserts, updates, removes and loads again', async function () {
    const db = await openAsync()
    await db.ensureIndexAsync({ fieldName: 'a' })
    await db.insertAsync([{ _id: '1', a: 1 }, { _id: '2', a: 2 }, { _id: '3', a: 3 }])
    await db.updateAsync({ _id: '1' }, { $set: { a: 4 } })
    await db.removeAsync({ _id: '2' })

    const reopened = await openAsync()
    assert.sameDeepMembers(reopened.getAllData(), [{ _id: '1', a: 4 }, { _id: '3', a: 3 }])
    assert.sameMembers(Object.keys(reopened.indexes), ['_id', 'a'])
    assert.equal(rows().length, 3) // The load has compacted it

    await reopened.dropDatabaseAsync()
    assert.equal(stored.size, 0)
  })

  it('Reports every failure, with an error even if there is no reason', async function () {
    stored.set('d', 'a\n')
    for (const [method, run] of [
      ['getItem', () => storage.existsAsync('d')],
      ['getItem', () => storage.readFileAsync('d')],
      ['getItem', () => storage.appendFileAsync('d', 'b\n')],
      ['setItem', () => storage.appendFileAsync('d', 'b\n')],
      ['setItem', () => storage.writeFileAsync('d', 'b\n')],
      ['setItem', () => storage.crashSafeWriteFileLinesAsync('d', ['b'])],
      ['removeItem', () => storage.unlinkAsync('d')],
      ['getItem', () => storage.renameAsync('d', 'e')],
      ['setItem', () => storage.renameAsync('d', 'e')],
      ['removeItem', () => storage.renameAsync('missing', 'd')],
      ['getItem', () => storage.copyFileAsync('d', 'e')],
      ['setItem', () => storage.copyFileAsync('d', 'e')]
    ]) {
      fail[method] = failure
      await assertRejects(run(), isFailure)
      fail[method] = undefined
      await assertRejects(run(), 'AsyncStorage failed without giving a reason')
      assert.deepEqual([...stored], [['d', 'a\n']])
    }
  })

  it('A failed insert, update or remove is undone in memory', async function () {
    const db = await openAsync()
    await db.insertAsync({ _id: '1', a: 1 })

    for (const run of [
      () => db.insertAsync({ _id: '2' }),
      () => db.updateAsync({ _id: '1' }, { $set: { a: 2 } }),
      () => db.removeAsync({ _id: '1' })
    ]) {
      fail.setItem = failure
      await assertRejects(run(), isFailure)
      assert.deepEqual(db.getAllData(), [{ _id: '1', a: 1 }])
      assert.deepEqual(rows(), [{ _id: '1', a: 1 }])
    }
  })

  it('A failed load is reported, and replaces neither the saved data nor the ones in memory', async function () {
    const db = await openAsync()
    await db.insertAsync({ _id: '1' })

    for (const method of ['getItem', 'setItem']) {
      fail[method] = failure
      await assertRejects(db.loadDatabaseAsync(), isFailure)
      assert.deepEqual(db.getAllData(), [{ _id: '1' }])
      assert.deepEqual(rows(), [{ _id: '1' }])
    }
  })

  it('Copies data, but never over something which is there', async function () {
    stored = new Map([['d', 'a\n'], ['e', 'b\n'], ['empty', '']])
    await storage.copyFileAsync('d', 'f')
    for (const to of ['e', 'empty']) await assertRejects(storage.copyFileAsync('d', to), `${to} exists already`)
    assert.deepEqual([...stored], [['d', 'a\n'], ['e', 'b\n'], ['empty', ''], ['f', 'a\n']])
  })

  it('Damaged data are copied before they are repaired, and a warning has the name of the copy', async function () {
    const damaged = '{"$$block":["00000000"]}\n{"_id":"1","é":1}\n'
    stored.set('d', damaged)
    const db = new Datastore({ filename: 'd' })
    const warned = new Promise(resolve => db.on('warning', resolve))
    await db.loadDatabaseAsync()
    const { type, copy } = await warned
    assert.equal(type, 'damaged')
    assert.match(copy, /^d\.damaged-[\dTZ-]+$/)
    assert.deepEqual([...stored.keys()].sort(), ['d', copy])
    assert.equal(stored.get(copy), damaged)

    await new Datastore({ filename: copy }).dropDatabaseAsync() // As the README says, without loading it
    assert.deepEqual([...stored.keys()], ['d'])
    assert.deepEqual(rows(), [{ _id: '1', é: 1 }])
  })

  it('dropDatabase reports data which cannot be looked up or removed', async function () {
    for (const method of ['getItem', 'removeItem']) {
      const db = await openAsync()
      await db.insertAsync({ _id: method })
      fail[method] = failure
      await assertRejects(db.dropDatabaseAsync(), isFailure)
      assert.deepEqual(rows(), [{ _id: method }])

      await db.dropDatabaseAsync()
      assert.equal(stored.size, 0)
    }
  })

  it('What another datastore saves is kept, and dropping the data is not undone', async function () {
    const assertRefusedAsync = async promise => assert.equal((await promise.then(() => null, err => err))?.errorType, 'datafileChanged')
    const db = await openAsync()
    const warnings = []
    db.on('warning', ({ type }) => warnings.push(type))
    await db.insertAsync({ _id: 'é€😀' })
    const other = await openAsync()
    await other.insertAsync({ _id: '1' })
    await assertRefusedAsync(db.compactDatafileAsync())
    await db.insertAsync({ _id: '2' })
    assert.deepEqual(rows(), [{ _id: 'é€😀' }, { _id: '1' }, { _id: '2' }])
    await wait(5)
    assert.deepEqual(warnings, [])

    // Without any document, the item is empty, but not gone
    await other.loadDatabaseAsync()
    await other.removeAsync({}, { multi: true })
    await other.compactDatafileAsync()
    assert.equal(stored.get('d'), '')
    await db.insertAsync({ _id: '2b' })
    assert.deepEqual(rows(), [{ _id: '2b' }])
    await wait(5)
    assert.deepEqual(warnings, [])

    await other.dropDatabaseAsync()
    await assertRefusedAsync(db.compactDatafileAsync())
    assert.equal(stored.size, 0)
    for (const _id of ['3', '4']) await db.insertAsync({ _id })
    assert.deepEqual(rows(), [{ _id: '3' }, { _id: '4' }])
    await wait(5)
    assert.deepEqual(warnings, ['changed-elsewhere'])

    await db.loadDatabaseAsync()
    await db.insertAsync({ _id: '5' })
    await db.compactDatafileAsync()
    assert.deepEqual(rows(), [{ _id: '3' }, { _id: '4' }, { _id: '5' }])
  })

  it('A load reads the data again if they change before it rewrites them, at most 3 times', async function () {
    for (const nbChanges of [2, 3]) {
      stored.set('d', '{"_id":"old"}\n{"_id":"old"}\n')
      let count = 0
      const { crashSafeWriteFileLinesAsync } = usedStorage
      usedStorage.crashSafeWriteFileLinesAsync = (...args) => {
        count += 1
        if (count <= nbChanges) stored.set('d', `${stored.get('d')}{"_id":"other${count}"}\n`)
        return crashSafeWriteFileLinesAsync(...args)
      }
      const db = new Datastore({ filename: 'd' })
      const warnings = []
      db.on('warning', ({ type }) => warnings.push(type))
      await db.loadDatabaseAsync()
      usedStorage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
      await wait(5)
      assert.deepEqual(warnings, nbChanges === 3 ? ['changed-elsewhere'] : [])
      assert.equal(count, 3)
      assert.lengthOf(db.getAllData(), 3)
      assert.equal((await db.compactDatafileAsync().catch(err => err))?.errorType, nbChanges === 3 ? 'datafileChanged' : undefined)
      assert.lengthOf((await openAsync()).getAllData(), 1 + nbChanges)
    }
  })

  it('Has the same functions as the one of Node.js, except for what only that one needs', function () {
    const onlyInNode = ['ensureFileDoesntExistAsync', 'flushToStorageAsync', 'readFileStream', 'writeFileLinesAsync']
    assert.sameMembers([...Object.keys(storage), ...onlyInNode], nodeFunctions)
  })

  it('Has only functions which return promises', function () {
    assert.deepEqual(Object.keys(storage).filter(name => !name.endsWith('Async')), [])
  })

  it('withLockAsync only runs the task, and gives its result', async function () {
    assert.equal(await storage.withLockAsync('d', async () => 1), 1)
    await assertRejects(storage.withLockAsync('d', async () => { throw failure }), isFailure)
  })

  it('A rewrite joins all pieces into one value, and changes nothing if one of them is missing', async function () {
    const pieces = async function * (fails) {
      yield 'a\nb'
      if (fails) throw failure
      yield 'c'
    }
    await storage.crashSafeWriteFileLinesAsync('d', pieces(false))
    await assertRejects(storage.crashSafeWriteFileLinesAsync('d', pieces(true)), isFailure)
    assert.deepEqual([...stored], [['d', 'a\nb\nc\n']])
    await storage.crashSafeWriteFileLinesAsync('d', (async function * () {})())
    assert.deepEqual([...stored], [['d', '']])
  })

  it('Does not change the lines and options it is given', async function () {
    await storage.crashSafeWriteFileLinesAsync('d', Object.freeze(['a', 'b']), Object.freeze({ dirMode: 0o755 }))
    await storage.appendFileAsync('d', 'c\n', Object.freeze({ encoding: 'utf8' }))
    assert.equal(stored.get('d'), 'a\nb\nc\n')
  })
})
