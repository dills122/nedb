/* eslint-env mocha */
/**
 * Tests for the browser version of lib/storage.js, run in Node.js
 * The real localforage is used, on top of an in-memory driver which can be told to fail
 * See browser-version/test/testMultipleTabs.html for the same thing with real tabs
 */
const { assert } = require('chai')
const sinon = require('sinon')
const { crc32 } = require('zlib')
const Datastore = require('../lib/datastore')
const usedStorage = require('../lib/storage') // Gets the functions of the other one during these tests
const { assertRejects, replaceStorage, wait, withoutCheckLines } = require('./utils.test.js')

const localforagePath = require.resolve('localforage')
const browserStoragePath = require.resolve('../browser-version/lib/storage.browser.js')

// What the browser keeps, shared by all tabs
// * fail[method] is the reason given when the next call to method is rejected
// * duringRead is called once the next read got its value, which then takes some time to reach the reader
const createDriver = name => {
  const driver = { _driver: name, _support: true, stored: {}, fail: {}, duringRead: null, options: null }
  driver._initStorage = async options => { driver.options = options }

  const operation = (method, fn = () => {}) => {
    driver[method] = (key, value) => new Promise((resolve, reject) => {
      setImmediate(() => {
        if (Object.hasOwn(driver.fail, method)) {
          const reason = driver.fail[method]
          delete driver.fail[method]
          return reject(reason)
        }
        const result = fn(key, value)
        if (method !== 'getItem' || !driver.duringRead) return resolve(result)

        const hook = driver.duringRead
        driver.duringRead = null
        hook()
        setTimeout(() => resolve(result), 50)
      })
    })
  }

  operation('getItem', key => Object.hasOwn(driver.stored, key) ? driver.stored[key] : null)
  operation('setItem', (key, value) => {
    driver.stored[key] = value
    return value
  })
  operation('removeItem', key => { delete driver.stored[key] })
  for (const method of ['clear', 'iterate', 'key', 'keys', 'length']) operation(method)

  return driver
}

// Exclusive locks only, that's all we use. Node.js has the real ones from v24 on
const createLocks = () => {
  const tails = {}
  const locks = { names: [], refuse: null }

  locks.request = (name, fn) => {
    if (locks.refuse) return Promise.reject(locks.refuse)
    locks.names.push(name)
    const result = (tails[name] || Promise.resolve()).then(() => fn({ name, mode: 'exclusive' }))
    tails[name] = result.then(() => {}, () => {})
    return result
  }

  return locks
}

const rows = contents => withoutCheckLines(contents, undefined, { allListed: true }).split('\n').filter(line => line.length > 0).map(line => JSON.parse(line))

describe('Browser storage', function () {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const failure = new Error('QuotaExceededError')
  const isFailure = err => err === failure
  let driverCount = 0
  let storage, store, driver, locks, restoreStorage

  const setNavigator = value => {
    Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true })
  }

  // As if the page was just opened
  const requireBrowserStorage = () => {
    delete require.cache[localforagePath]
    delete require.cache[browserStoragePath]
    const localforage = require('localforage')
    const { createInstance } = localforage
    localforage.createInstance = options => {
      store = createInstance.call(localforage, options)
      return store
    }
    return require(browserStoragePath)
  }

  const openAsync = async (options = {}) => {
    const db = new Datastore({ filename: 'd', ...options })
    await db.loadDatabaseAsync()
    return db
  }

  const ids = db => db.getAllData().map(({ _id }) => _id).sort()

  beforeEach(async function () {
    locks = createLocks()
    setNavigator({ locks })

    storage = requireBrowserStorage()
    restoreStorage = replaceStorage(storage)

    driverCount += 1
    driver = createDriver(`nedbTestDriver${driverCount}`)
    // localforage first has to find out that none of its own drivers work in Node.js, or it would discard ours
    await store.ready().catch(() => {})
    await store.defineDriver(driver)
    await store.setDriver(driver._driver)
  })

  afterEach(function () {
    restoreStorage()
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
    else delete globalThis.navigator
  })

  after(function () {
    delete require.cache[localforagePath]
    delete require.cache[browserStoragePath]
  })

  describe('Errors', function () {
    it('appendFileAsync reports a failed write', async function () {
      driver.fail.setItem = failure
      await assertRejects(storage.appendFileAsync('d', 'new\n', 'utf8'), isFailure)
    })

    it('appendFileAsync reports a failed read and leaves the stored data alone', async function () {
      driver.stored.d = 'old\n'
      driver.fail.getItem = failure
      await assertRejects(storage.appendFileAsync('d', 'new\n', 'utf8'), isFailure)
      assert.equal(driver.stored.d, 'old\n')
    })

    it('writeFileAsync and crashSafeWriteFileLinesAsync report a failed write', async function () {
      driver.fail.setItem = failure
      await assertRejects(storage.writeFileAsync('d', 'new\n'), isFailure)
      driver.fail.setItem = failure
      await assertRejects(storage.crashSafeWriteFileLinesAsync('d', ['new']), isFailure)
    })

    it('readFileAsync and existsAsync report a failed read', async function () {
      driver.fail.getItem = failure
      await assertRejects(storage.readFileAsync('d', 'utf8'), isFailure)
      driver.fail.getItem = failure
      await assertRejects(storage.existsAsync('d'), isFailure)
    })

    it('unlinkAsync reports a failed removal', async function () {
      driver.fail.removeItem = failure
      await assertRejects(storage.unlinkAsync('d'), isFailure)
    })

    for (const method of ['getItem', 'setItem']) {
      it(`renameAsync reports a failed ${method} and leaves the stored data alone`, async function () {
        driver.stored = { from: 'a\n', to: 'b\n' }
        driver.fail[method] = failure
        await assertRejects(storage.renameAsync('from', 'to'), isFailure)
        assert.deepEqual(driver.stored, { from: 'a\n', to: 'b\n' })
      })
    }

    it('renameAsync reports a failed removal, whether or not there was something to rename', async function () {
      driver.stored.from = 'a\n'
      driver.fail.removeItem = failure
      await assertRejects(storage.renameAsync('from', 'to'), isFailure)
      driver.fail.removeItem = failure
      await assertRejects(storage.renameAsync('missing', 'to'), isFailure)
    })

    it('Reports an error even if the browser gives no reason for the failure', async function () {
      const message = "The browser's storage failed without giving a reason"
      for (const [method, run] of [
        ['setItem', () => storage.writeFileAsync('d', 'new\n')],
        ['setItem', () => storage.appendFileAsync('d', 'new\n')],
        ['getItem', () => storage.readFileAsync('d')],
        ['getItem', () => storage.existsAsync('d')],
        ['getItem', () => storage.copyFileAsync('d', 'e')],
        ['setItem', () => storage.copyFileAsync('d', 'e')],
        ['removeItem', () => storage.unlinkAsync('d')]
      ]) {
        driver.fail[method] = null
        await assertRejects(run(), message)
      }
    })

    it('Reports an error if no storage is available at all', async function () {
      // No driver set, and none of the default ones work in Node.js
      await assertRejects(requireBrowserStorage().readFileAsync('d', 'utf8'), Error)
    })

    it('Reaches the callback of a datastore operation', function (done) {
      const db = new Datastore({ filename: 'd', autoload: true })
      db.insert({ _id: '1' }, err => {
        assert.isNull(err)
        driver.fail.setItem = failure
        db.insert({ _id: '2' }, err => {
          assert.strictEqual(err, failure)
          assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }])
          done()
        })
      })
    })

    it('A datastore whose data cannot be read is reported, not replaced by an empty one', async function () {
      driver.stored.d = '{"_id":"1"}\n'
      driver.fail.getItem = failure
      await assertRejects(openAsync(), isFailure)
      assert.equal(driver.stored.d, '{"_id":"1"}\n')
    })

    it('A failed insert, update, remove or ensureIndex is undone in memory', async function () {
      const db = await openAsync()
      await db.insertAsync({ _id: '1', a: 1 })
      const saved = driver.stored.d

      for (const run of [
        () => db.insertAsync({ _id: '2', a: 2 }),
        () => db.updateAsync({ _id: '1' }, { $set: { a: 3 } }),
        () => db.removeAsync({ _id: '1' }),
        () => db.ensureIndexAsync({ fieldName: 'a' })
      ]) {
        driver.fail.setItem = failure
        await assertRejects(run(), isFailure)
        assert.deepEqual(db.getAllData(), [{ _id: '1', a: 1 }])
        assert.sameMembers(Object.keys(db.indexes), ['_id'])
        assert.equal(driver.stored.d, saved)
      }
    })

    it('Loading again changes nothing if reading fails', async function () {
      const db = await openAsync()
      await db.ensureIndexAsync({ fieldName: 'a' })
      await db.insertAsync({ _id: '1', a: 1 })
      const saved = driver.stored.d

      driver.fail.getItem = failure
      await assertRejects(db.loadDatabaseAsync(), isFailure)
      assert.deepEqual(db.getAllData(), [{ _id: '1', a: 1 }])
      assert.sameMembers(Object.keys(db.indexes), ['_id', 'a'])
      assert.equal(driver.stored.d, saved)

      await db.insertAsync({ _id: '2', a: 2 })
      assert.deepEqual(ids(await openAsync()), ['1', '2'])
    })

    it('Loading keeps what was read if only rewriting it fails', async function () {
      const tab1 = await openAsync()
      const tab2 = await openAsync()
      await tab2.insertAsync({ _id: '1' })

      driver.fail.setItem = failure
      await assertRejects(tab1.loadDatabaseAsync(), isFailure)
      assert.deepEqual(ids(tab1), ['1'])
      assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }])

      await tab1.insertAsync({ _id: '2' })
      assert.deepEqual(ids(await openAsync()), ['1', '2'])
    })

    it('dropDatabase reports data which cannot be looked up or removed', async function () {
      for (const method of ['getItem', 'removeItem']) {
        const db = await openAsync()
        await db.insertAsync({ _id: method })
        driver.fail[method] = failure
        await assertRejects(db.dropDatabaseAsync(), isFailure)
        assert.include(driver.stored.d, method)

        await db.dropDatabaseAsync()
        assert.deepEqual(driver.stored, {})
      }
    })
  })

  describe('Basic behavior', function () {
    it('Creates, appends to, reads, renames and removes data stored as one string per datastore', async function () {
      await storage.appendFileAsync('d', 'a\n', 'utf8')
      await storage.appendFileAsync('d', 'b\n')
      assert.deepEqual(driver.stored, { d: 'a\nb\n' })
      await storage.renameAsync('d', 'e')
      assert.deepEqual(driver.stored, { e: 'a\nb\n' })
      assert.equal(await storage.readFileAsync('e', 'utf8'), 'a\nb\n')
      assert.isTrue(await storage.existsAsync('e'))
      await storage.renameAsync('missing', 'e')
      assert.deepEqual(driver.stored, {})
      assert.strictEqual(await storage.readFileAsync('e', 'utf8'), '')
      assert.isFalse(await storage.existsAsync('e'))
      await storage.writeFileAsync('f', 'c\n')
      await storage.crashSafeWriteFileLinesAsync('g', ['d', 'e'])
      await storage.crashSafeWriteFileLinesAsync('h', [])
      assert.deepEqual(driver.stored, { f: 'c\n', g: 'd\ne\n', h: '' })
      await storage.unlinkAsync('f')
      assert.deepEqual(driver.stored, { g: 'd\ne\n', h: '' })
    })

    it('A rewrite joins all pieces into one value, and changes nothing if one of them is missing', async function () {
      const pieces = async function * (fails) {
        yield 'a\nb'
        if (fails) throw failure
        yield 'c'
      }
      await storage.crashSafeWriteFileLinesAsync('d', pieces(false))
      assert.deepEqual(driver.stored, { d: 'a\nb\nc\n' })
      await assertRejects(storage.crashSafeWriteFileLinesAsync('d', pieces(true)), isFailure)
      assert.deepEqual(driver.stored, { d: 'a\nb\nc\n' })
      await storage.crashSafeWriteFileLinesAsync('d', (async function * () {})())
      assert.deepEqual(driver.stored, { d: '' })
    })

    it('Copies data, but never over something which is there', async function () {
      driver.stored = { d: 'a\n', e: 'b\n', empty: '' }
      await storage.copyFileAsync('d', 'f')
      for (const to of ['e', 'empty']) await assertRejects(storage.copyFileAsync('d', to), `${to} exists already`)
      assert.deepEqual(driver.stored, { d: 'a\n', e: 'b\n', empty: '', f: 'a\n' })
    })

    it('Damaged data are copied before they are repaired, and a warning has the name of the copy', async function () {
      const damaged = '{"$$block":["00000000"]}\n{"_id":"1","é":1}\n'
      driver.stored.d = damaged
      const db = new Datastore({ filename: 'd' })
      const warned = new Promise(resolve => db.on('warning', resolve))
      await db.loadDatabaseAsync()
      const { type, copy } = await warned
      assert.equal(type, 'damaged')
      assert.match(copy, /^d\.damaged-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/)
      assert.deepEqual(Object.keys(driver.stored).sort(), ['d', copy])
      assert.equal(driver.stored[copy], damaged)
      assert.deepEqual(rows(driver.stored.d), [{ _id: '1', é: 1 }])

      // Dropping the datastore doesn't remove the copy
      await db.dropDatabaseAsync()
      assert.deepEqual(driver.stored, { [copy]: damaged })

      await new Datastore({ filename: copy }).dropDatabaseAsync() // As the README says, without loading it
      assert.deepEqual(driver.stored, {})
    })

    it('If damaged data can be copied, but not repaired after that, the copy is removed', async function () {
      const damaged = '{"$$block":["00000000"]}\n{"_id":"1"}\n'
      await storage.writeFileAsync('d', damaged) // The first operation of the store sets its functions again
      const { setItem } = store
      store.setItem = async (key, value) => {
        if (key === 'd') throw failure
        return setItem.call(store, key, value)
      }
      const db = new Datastore({ filename: 'd' })
      const warned = new Promise(resolve => db.on('warning', resolve))
      await db.loadDatabaseAsync()
      assert.isNull((await warned).copy)
      await assertRejects(db.insertAsync({ _id: '2' }), isFailure)
      assert.deepEqual(driver.stored, { d: damaged })

      store.setItem = setItem
      await db.insertAsync({ _id: '2' })
      assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '2' }])
      const { d, ...copies } = driver.stored
      assert.deepEqual(Object.values(copies), [damaged])
    })

    it('Data which are compact already are not written again by loading', async function () {
      const db = await openAsync()
      await db.insertAsync({ _id: '1' })
      await db.loadDatabaseAsync()
      const { setItem } = store
      store.setItem = () => assert.fail('should not write')
      try {
        assert.deepEqual(ids(await openAsync()), ['1'])
      } finally {
        store.setItem = setItem
      }
    })

    it('Saves and rewrites have check lines, and are written at once', async function () {
      const db = await openAsync()
      await db.insertAsync(Array.from({ length: 1500 }, (_, i) => ({ _id: `é${i}` })))
      const sizes = () => driver.stored.d.split('\n').filter(line => line.startsWith('{"$$')).map(line => Object.entries(JSON.parse(line)).map(([kind, list]) => [kind, list.length]))
      assert.deepEqual(sizes(), [[['$$batch', 1500]]])
      assert.lengthOf(rows(driver.stored.d), 1500)

      const values = []
      const { setItem } = store
      store.setItem = (key, value) => { values.push(value); return setItem.call(store, key, value) }
      await db.compactDatafileAsync()
      assert.deepEqual(values, [driver.stored.d])
      assert.deepEqual(sizes(), [[['$$block', 1000]], [['$$block', 500]]])
      assert.lengthOf(rows(driver.stored.d), 1500)
      assert.lengthOf((await openAsync()).getAllData(), 1500)
    })

    it('Uses the same names as 2.1.0, or its data would not be found', async function () {
      await storage.writeFileAsync('d', '')
      assert.include(driver.options, { name: 'NeDB', storeName: 'nedbdata' })
      assert.deepEqual(Object.keys(driver.stored), ['d'])
    })

    it('Does not change the lines and options it is given', async function () {
      const lines = Object.freeze(['a', 'b'])
      const options = Object.freeze({ encoding: 'utf8', mode: undefined })
      const modes = Object.freeze({ fileMode: undefined, dirMode: 0o755 })
      await storage.crashSafeWriteFileLinesAsync('d', lines, modes)
      await storage.appendFileAsync('d', 'c\n', options)
      assert.equal(driver.stored.d, 'a\nb\nc\n')
    })

    it('Still works without the Web Locks API', async function () {
      for (const navigator of [{}, undefined]) {
        setNavigator(navigator)
        driver.stored.d = '{"_id":"1"}\n'
        const db = await openAsync()
        await db.insertAsync({ _id: '2' })
        assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '2' }])
        await db.dropDatabaseAsync()
        assert.deepEqual(driver.stored, {})
      }
    })
  })

  describe('Several tabs using the same datastore', function () {
    it('Appends made at the same time are all kept', async function () {
      const tabs = [new Datastore({ filename: 'd', autoload: true }), new Datastore({ filename: 'd', autoload: true })]

      await Promise.all(tabs.map(async (db, tab) => {
        for (let n = 0; n < 20; n += 1) await db.insertAsync({ tab, n })
      }))
      assert.equal(rows(driver.stored.d).length, 40)
    })

    it('Opening the datastore keeps what another tab appends in the meantime', async function () {
      const tab1 = await openAsync()
      await tab1.insertAsync({ _id: '1' })

      // The other tab inserts just after this one read the data, and before it writes them back compacted
      let insertion
      driver.duringRead = () => { insertion = tab1.insertAsync({ _id: '2' }) }
      await openAsync()
      await insertion
      assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '2' }])
    })

    it('Dropping the datastore is not undone by what another tab appends in the meantime', async function () {
      const tab1 = await openAsync()
      await tab1.insertAsync({ _id: '1' })
      const tab2 = await openAsync()

      // The datastore is dropped just after the other tab read the data, and before it writes them back with its own line
      let drop
      driver.duringRead = () => { drop = tab2.dropDatabaseAsync() }
      await tab1.insertAsync({ _id: '2' })
      await drop
      assert.deepEqual(driver.stored, {})
    })

    it('After a load which could not rewrite the datastore, a save keeps what another tab has saved since', async function () {
      const tab1 = await openAsync()
      const tab2 = await openAsync()
      await tab1.ensureIndexAsync({ fieldName: 'a' }) // Saves fewer options than a rewrite
      await tab2.insertAsync({ _id: '1' })
      driver.fail.setItem = failure
      await assertRejects(tab1.loadDatabaseAsync(), isFailure)
      await tab2.insertAsync({ _id: '2' })
      await tab1.insertAsync({ _id: '3' })
      assert.deepEqual(ids(await openAsync()), ['1', '2', '3'])
    })

    it('A save which has to rewrite the datastore keeps what another tab appends while it runs', async function () {
      const damaged = '{"$$block":["00000000"]}\n{"_id":"1"}\n'
      // It compares the datafile, looks whether it, the copy and the temporary file of one are there, and once more for the copy, reads the
      // datafile, and compares it again
      for (const nbReads of [1, 2, 3, 4, 5, 6, 7]) {
        driver.stored = { d: damaged }
        const db = new Datastore({ filename: 'd' })
        db.on('warning', () => {})
        driver.fail.setItem = failure
        await db.loadDatabaseAsync() // The copy has failed
        assert.deepEqual(driver.stored, { d: damaged })

        let otherTab
        const appendDuringRead = n => () => {
          if (n > 1) driver.duringRead = appendDuringRead(n - 1)
          else otherTab = storage.appendFileAsync('d', '{"_id":"other"}\n')
        }
        driver.duringRead = appendDuringRead(nbReads)
        await db.insertAsync({ _id: '2' })
        assert.isDefined(otherTab)
        await otherTab
        assert.equal(withoutCheckLines(driver.stored.d), '{"_id":"1"}\n{"_id":"2"}\n{"_id":"other"}\n')
        const { d, ...copies } = driver.stored
        assert.deepEqual(Object.values(copies), [damaged])
      }
    })

    it('A compaction waits for the save of another tab, and is refused then', async function () {
      const tab1 = await openAsync()
      const tab2 = await openAsync()

      let compaction
      driver.duringRead = () => { compaction = tab1.compactDatafileAsync().catch(err => err) }
      await tab2.insertAsync({ _id: '2' })
      assert.equal((await compaction).errorType, 'datafileChanged')
      assert.deepEqual((await openAsync()).getAllData(), [{ _id: '2' }])
    })

    describe('What another tab has changed', function () {
      let clock, tab1, tab2

      const openWithWarningsAsync = async () => {
        const db = new Datastore({ filename: 'd' })
        db.warnings = []
        db.on('warning', warning => db.warnings.push(warning))
        await db.loadDatabaseAsync()
        return db
      }
      const typesOf = async db => {
        await wait(5) // Warnings are sent from a timer
        return db.warnings.map(({ type }) => type)
      }
      const assertRefusedAsync = async promise => assert.equal((await promise.then(() => null, err => err))?.errorType, 'datafileChanged')

      beforeEach(async function () {
        tab1 = await openWithWarningsAsync()
        await tab1.insertAsync([{ _id: 'é€😀' }, { _id: 'old' }])
        tab2 = await openWithWarningsAsync()
      })

      afterEach(function () {
        clock?.restore()
        clock = null
      })

      it('Saves of both are added, without a warning, but the other one is not compacted away', async function () {
        for (const _id of ['1', '2']) {
          await tab1.insertAsync({ _id })
          await tab2.insertAsync({ _id: _id + 'b' })
        }
        const contents = driver.stored.d
        for (const tab of [tab1, tab2]) await assertRefusedAsync(tab.compactDatafileAsync())
        assert.equal(driver.stored.d, contents)
        for (const tab of [tab1, tab2]) assert.deepEqual(await typesOf(tab), [])

        await tab1.loadDatabaseAsync()
        assert.deepEqual(ids(tab1), ['1', '1b', '2', '2b', 'old', 'é€😀'])
        await tab1.compactDatafileAsync()
        await assertRefusedAsync(tab2.compactDatafileAsync())
        assert.deepEqual(ids(await openAsync()), ['1', '1b', '2', '2b', 'old', 'é€😀'])
      })

      it('Changes which do not change the size are noticed by a compaction', async function () {
        driver.stored.d = driver.stored.d.replaceAll('old', 'new')
        await assertRefusedAsync(tab2.compactDatafileAsync())
        assert.include(driver.stored.d, 'new')
      })

      it('After a tab has dropped the datastore, the others only add what they save, with one warning, and do not bring it back', async function () {
        await tab1.insertAsync({ _id: '1' }) // So that it has changed for tab2 before
        await tab2.insertAsync({ _id: '2' })
        await tab1.dropDatabaseAsync()
        await assertRefusedAsync(tab2.compactDatafileAsync())
        assert.deepEqual(driver.stored, {})
        assert.deepEqual(await typesOf(tab2), [])

        for (const _id of ['3', '4']) await tab2.insertAsync({ _id })
        assert.deepEqual(rows(driver.stored.d), [{ _id: '3' }, { _id: '4' }])
        assert.deepEqual(await typesOf(tab2), ['changed-elsewhere'])
        assert.include(tab2.warnings[0].message, 'was missing')
        await assertRefusedAsync(tab2.compactDatafileAsync())

        await tab2.loadDatabaseAsync()
        assert.deepEqual(ids(tab2), ['3', '4'])
        await tab2.insertAsync({ _id: '5' })
        await tab2.compactDatafileAsync()
        assert.deepEqual(await typesOf(tab2), ['changed-elsewhere'])
      })

      it('If a tab has removed the last document and compacted the datastore, this is no drop', async function () {
        await tab1.removeAsync({}, { multi: true })
        await tab1.loadDatabaseAsync()
        assert.equal(driver.stored.d, '')
        await tab2.insertAsync({ _id: '2' })
        assert.deepEqual(rows(driver.stored.d), [{ _id: '2' }])
        assert.deepEqual(await typesOf(tab2), [])
        await assertRefusedAsync(tab2.compactDatafileAsync()) // It still has the removed documents
      })

      it('Automatic compactions are skipped, with one warning', async function () {
        clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
        tab2.setAutocompactionInterval(5000)
        await tab1.insertAsync({ _id: '1' })
        const contents = driver.stored.d
        for (let i = 0; i < 3; i += 1) {
          clock.tick(5000)
          await tab2.executor.pushAsync(async () => {})
        }
        tab2.stopAutocompaction()
        assert.equal(driver.stored.d, contents)
        assert.deepEqual(await typesOf(tab2), ['changed-elsewhere'])
      })

      it('A save which has to rewrite the datastore fails until it is loaded again', async function () {
        const damaged = '{"$$block":["00000000"]}\n{"_id":"1"}\n'
        driver.stored.d = damaged
        driver.fail.setItem = failure
        await tab1.loadDatabaseAsync() // The copy has failed
        await tab2.loadDatabaseAsync() // Repairs it
        await tab2.insertAsync({ _id: '2' })
        const stored = { ...driver.stored }
        assert.lengthOf(Object.keys(stored), 2)
        await assertRefusedAsync(tab1.insertAsync({ _id: '3' }))
        assert.deepEqual(driver.stored, stored)
        assert.deepEqual(ids(tab1), ['1'])

        await tab1.loadDatabaseAsync()
        await tab1.insertAsync({ _id: '3' })
        assert.deepEqual(ids(await openAsync()), ['1', '2', '3'])
      })

      it('Without the Web Locks API, a load reads again, at most 3 times', async function () {
        setNavigator({})
        for (const nbChanges of [2, 3]) {
          driver.stored.d = '{"_id":"old"}\n{"_id":"old"}\n'
          let count = 0
          const { crashSafeWriteFileLinesAsync } = usedStorage
          usedStorage.crashSafeWriteFileLinesAsync = (...args) => {
            count += 1
            if (count <= nbChanges) driver.stored.d += `{"_id":"other${count}"}\n`
            return crashSafeWriteFileLinesAsync(...args)
          }
          const db = await openWithWarningsAsync()
          usedStorage.crashSafeWriteFileLinesAsync = crashSafeWriteFileLinesAsync
          assert.equal(count, 3)
          assert.lengthOf(ids(db), 3)
          assert.deepEqual(await typesOf(db), nbChanges === 3 ? ['changed-elsewhere'] : [])
          await db.insertAsync({ _id: 'saved' })
          if (nbChanges === 3) await assertRefusedAsync(db.compactDatafileAsync())
          assert.lengthOf(ids(await openAsync()), 2 + nbChanges)
        }
      })

      it('The storage compares sizes in characters, and starts a new line if the last one has no end', async function () {
        const size = 'é€😀\n'.length
        driver.stored.d = 'é€😀\n'
        assert.deepEqual(await storage.getStateAsync('d'), { size, id: null })
        const expected = { size, id: null, crc: crc32('é€😀\n') }
        const result = await storage.appendFileAsync('d', 'ä\n', { expected })
        assert.deepEqual(result, { size: size + 2, id: null, crc: crc32('é€😀\nä\n'), isChanged: false, isGone: false })
        assert.isTrue(await storage.isUnchangedAsync('d', result))
        assert.isFalse(await storage.isUnchangedAsync('d', expected))

        driver.stored.d = 'unfinished'
        for (const data of ['a\n', '\na\n']) {
          driver.stored.d = 'unfinished'
          const { isChanged, isGone } = await storage.appendFileAsync('d', data, { expected })
          assert.deepEqual([isChanged, isGone, driver.stored.d], [true, false, 'unfinished\na\n'])
        }
        driver.stored.d = ''
        assert.isNull(await storage.getStateAsync('d'))
        assert.isNull(await storage.getStateAsync('missing'))
      })
    })

    it('A tab which failed to append or to load does not block the others', async function () {
      const tab1 = await openAsync()
      const tab2 = await openAsync()
      await tab1.insertAsync({ _id: '1' })

      driver.fail.setItem = new Error('Failed append')
      await assertRejects(tab1.insertAsync({ _id: '2' }), 'Failed append')
      driver.fail.getItem = new Error('Failed load')
      await assertRejects(openAsync(), 'Failed load')
      await tab2.insertAsync({ _id: '3' })
      assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '3' }])
    })

    it('A serialization hook which throws during a load does not block the others', async function () {
      let broken = false
      const tab1 = await openAsync()
      const tab2 = new Datastore({
        filename: 'd',
        testSerializationHooks: false, // That check would fail before the load takes the lock
        afterSerialization: s => {
          if (broken) throw new Error('Broken hook')
          return s
        },
        beforeDeserialization: s => s
      })

      await tab1.insertAsync({ _id: '1' })
      broken = true
      await assertRejects(tab2.loadDatabaseAsync(), 'Broken hook')
      assert.deepEqual(locks.names, ['nedb:d', 'nedb:d', 'nedb:d'])
      await tab1.insertAsync({ _id: '2' })
      assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '2' }])
    })

    // ensureIndex and removeIndex can be called while a load runs. They must not wait for each other forever
    it('Indexes can be created and removed while the datastore is being loaded', async function () {
      const tab1 = await openAsync()
      await tab1.ensureIndexAsync({ fieldName: 'a', unique: true })
      await tab1.insertAsync({ _id: '1', a: 1 })

      const tab2 = new Datastore({ filename: 'd' })
      let creation
      driver.duringRead = () => { creation = tab2.ensureIndexAsync({ fieldName: 'b' }) }
      await Promise.all([
        tab2.loadDatabaseAsync(),
        tab2.ensureIndexAsync({ fieldName: 'c' }),
        tab2.removeIndexAsync('unknown')
      ])
      await creation
      await tab1.insertAsync({ _id: '2', a: 2 })

      const reopened = await openAsync()
      assert.sameMembers(Object.keys(reopened.indexes), ['_id', 'a', 'b', 'c'])
      assert.deepEqual(ids(reopened), ['1', '2'])
    })

    it('A compaction.done listener can save to the same datastore, also during a load', async function () {
      const tab1 = await openAsync()
      const tab2 = new Datastore({ filename: 'd' })
      const insertions = []
      tab2.once('compaction.done', () => {
        insertions.push(tab1.insertAsync({ _id: '1' }), tab2.insertAsync({ _id: '2' }))
      })

      await tab2.loadDatabaseAsync()
      await Promise.all(insertions)
      assert.deepEqual(ids(await openAsync()), ['1', '2'])
    })

    it('Uses one lock per datastore', async function () {
      await storage.appendFileAsync('d', 'a\n', 'utf8')
      await storage.appendFileAsync('e', 'a\n', 'utf8')
      assert.deepEqual(locks.names, ['nedb:d', 'nedb:e'])
    })

    it('withLockAsync gives the result of the task', async function () {
      assert.equal(await storage.withLockAsync('d', async () => 1), 1)
      assert.deepEqual(locks.names, ['nedb:d'])
    })

    it('Reports an error and writes nothing if the browser refuses the lock', async function () {
      const db = await openAsync()
      await db.insertAsync({ _id: '1' })
      const saved = { ...driver.stored }
      locks.refuse = new Error('SecurityError')

      for (const run of [
        () => storage.appendFileAsync('d', 'a\n', 'utf8'),
        () => db.insertAsync({ _id: '2' }),
        () => db.loadDatabaseAsync(),
        () => openAsync()
      ]) {
        await assertRejects(run(), 'SecurityError')
        assert.deepEqual(driver.stored, saved)
        assert.deepEqual(ids(db), ['1'])
      }
      await assertRejects(db.dropDatabaseAsync(), 'SecurityError')
      assert.deepEqual(driver.stored, saved)
    })
  })
})
