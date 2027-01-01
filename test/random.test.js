/* eslint-env mocha */
const { assert } = require('chai')
const fs = require('fs')
const Datastore = require('../lib/datastore')
const storage = require('../lib/storage')
const { createRandom, findCopies, removeCopies, withoutCheckLines } = require('./utils.test.js')

const testDb = 'workspace/random.db'
const copyDb = 'workspace/random-copy.db'
// A new one each time, since storage marks the error if the datafile was replaced before it, or can't be cut back after it
const diskError = () => Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })

describe('Random programs', function () {
  const { appendFile, open, rename, truncate, writeFile } = fs.promises
  const { appendFileAsync, copyFileAsync, crashSafeWriteFileLinesAsync, readFileStream, unlinkAsync } = storage

  const removeFiles = () => {
    for (const filename of [testDb, copyDb]) {
      fs.rmSync(filename, { force: true })
      removeCopies(filename)
    }
  }

  beforeEach(function () {
    fs.mkdirSync('workspace', { recursive: true })
    removeFiles()
  })

  afterEach(function () {
    Object.assign(fs.promises, { appendFile, open, rename, truncate, writeFile })
    Object.assign(storage, { appendFileAsync, copyFileAsync, crashSafeWriteFileLinesAsync, readFileStream, unlinkAsync })
    removeFiles()
  })

  // Each access to the datafile can fail. And other calls can come meanwhile: making them from here, and not after some time,
  // makes a program run the same way each time
  const useDisk = (fails, callOthers, problems) => {
    const disk = { hadUnknownEnd: false }
    let failsToFlush = false
    Object.assign(fs.promises, {
      appendFile: async (filename, data, options) => {
        if (!fails()) return appendFile(filename, data, options)
        await appendFile(filename, data.slice(0, data.length / 2), options)
        throw diskError()
      },
      truncate: async (...args) => {
        if (!fails()) return truncate(...args)
        disk.hadUnknownEnd = true
        throw diskError()
      },
      writeFile: async (filename, pieces, options) => {
        if (!fails()) return writeFile(filename, pieces, options)
        const { value = '' } = await pieces.next()
        await writeFile(filename, value.slice(0, value.length / 2), options)
        throw diskError()
      },
      rename: async (...args) => {
        if (fails()) throw diskError()
        await rename(...args)
        failsToFlush = fails() // The datafile is already replaced then
      },
      open: async (filename, ...args) => {
        if (failsToFlush) {
          failsToFlush = false
          throw diskError()
        }
        const file = await open(filename, ...args)
        if (!filename.includes('.damaged-')) return file
        if (fails()) {
          file.writeFile = async () => {
            await file.write('{"_id')
            throw diskError()
          }
        } else failsToFlush = fails() // The next one is the folder of the copy
        return file
      }
    })
    Object.assign(storage, {
      appendFileAsync: (...args) => { callOthers(); return appendFileAsync(...args) },
      copyFileAsync: async (from, to) => {
        callOthers()
        const contents = fs.readFileSync(from)
        const others = findCopies(from)
        const err = await copyFileAsync(from, to).then(() => null, err => err)
        try {
          assert.deepEqual(findCopies(from), err ? others : [...others, to].sort())
          if (!err) assert.isTrue(fs.readFileSync(to).equals(contents), 'The copy differs')
        } catch (problem) {
          problems.push(problem) // Otherwise, it would only look like a copy which has failed
        }
        if (err) throw err
      },
      crashSafeWriteFileLinesAsync: (...args) => { callOthers(); return crashSafeWriteFileLinesAsync(...args) },
      readFileStream: (...args) => {
        callOthers()
        if (fails()) throw diskError()
        return readFileStream(...args)
      },
      unlinkAsync: async (...args) => {
        callOthers()
        if (fails()) throw diskError()
        return unlinkAsync(...args)
      }
    })
    return disk
  }

  const byId = (a, b) => a._id < b._id ? -1 : 1
  const stateOf = db => ({
    docs: db.getAllData().sort(byId),
    indexes: Object.keys(db.indexes).sort().map(name => [db._getIndexOptions(name), db.indexes[name].getAll().map(doc => doc._id).sort()])
  })

  const loadCopyAsync = async (onWarning = ({ message }) => { throw new Error(message) }) => {
    fs.copyFileSync(testDb, copyDb)
    const db = new Datastore({ filename: copyDb, corruptAlertThreshold: 0 })
    db.on('warning', onWarning)
    await db.loadDatabaseAsync()
    return db
  }

  const runProgramAsync = async (seed, waits) => {
    const random = createRandom(seed)
    const oneOf = values => values[random(values.length)]
    const d = new Datastore({ filename: testDb })
    const problems = []
    // A save which could only be written in part, and not be cut off again, is there until the next one
    const onWarning = ({ type, message }) => {
      if (type !== 'incomplete-save' || !disk.hadUnknownEnd) problems.push(new Error(message))
    }
    d.on('warning', onWarning)

    // What was confirmed. Changes of documents end in the order in which they run
    const docs = new Map()
    const indexes = new Map() // For each name, its last change, and whether the index has to exist since then
    let nbCalls = 0

    const indexNames = ['a', 'b', 'a,b', 'at']
    const changeIndex = async (name, exists, change) => {
      const call = nbCalls
      await change(name.split(','))
      // Before loading, a later call can end before this one does, but it still counts as later
      if (!(indexes.get(name)?.call > call)) indexes.set(name, { call, exists })
    }
    const operations = {
      insert: async () => {
        const newDocs = Array.from({ length: 1 + random(3) }, (_, i) => ({
          _id: `${nbCalls}-${i}`, b: random(6), ...oneOf([{}, { a: random(5) }, { a: [5, 6] }, { a: [6, 7] }]), ...oneOf([{}, { at: new Date(4e12) }])
        }))
        for (const doc of await d.insertAsync(newDocs)) docs.set(doc._id, doc)
      },
      update: async () => {
        const change = oneOf([{ $inc: { b: 1 } }, { $set: { a: random(5) } }])
        const { affectedDocuments } = await d.updateAsync({ b: random(6) }, change, { multi: true, returnUpdatedDocs: true })
        for (const doc of affectedDocuments) docs.set(doc._id, doc)
      },
      remove: async () => {
        const b = random(6)
        const nbRemoved = await d.removeAsync({ b }, { multi: true })
        const removed = [...docs.values()].filter(doc => doc.b === b)
        for (const { _id } of removed) docs.delete(_id)
        assert.equal(nbRemoved, removed.length)
      },
      ensureIndex: () => changeIndex(oneOf(indexNames), true, fieldName => d.ensureIndexAsync({
        fieldName, unique: random(2) === 0 && !fieldName.includes('at'), sparse: random(2) === 0, expireAfterSeconds: fieldName.includes('at') ? oneOf([undefined, 1, 2]) : undefined
      })),
      removeIndex: () => changeIndex(oneOf(indexNames), false, fields => d.removeIndexAsync(fields)),
      load: () => d.loadDatabaseAsync(),
      compact: () => d.compactDatafileAsync(),
      drop: async () => {
        const call = nbCalls
        const err = await d.dropDatabaseAsync().then(() => null, err => err)
        for (const [name, change] of indexes) {
          if (change.call > call) continue // It was called while the files were being deleted
          // If that failed, the datafile still has what was saved, but not what was only asked for
          if (err) indexes.delete(name)
          else change.exists = false
        }
        if (err) throw err
        docs.clear()
      }
    }
    const { insert, update, remove, ensureIndex, removeIndex, load, compact, drop } = operations
    const frequent = [insert, insert, insert, insert, update, update, remove, ensureIndex, ensureIndex, ensureIndex, removeIndex, removeIndex, load, load, compact]
    const program = Array.from({ length: 5 + random(25) }, () => random(40) === 0 ? drop : oneOf(frequent))
    if (random(4) > 0) program.unshift(load)

    const unanswered = new Map() // For each call, whether it waits for a load
    const call = operation => {
      nbCalls += 1
      const number = nbCalls
      const isReady = d.executor.ready
      if (operation === drop) {
        // It forgets the calls which wait for a load
        for (const [other, waitsForLoad] of unanswered) {
          if (isReady) unanswered.set(other, false)
          else if (waitsForLoad) unanswered.delete(other)
        }
      }
      unanswered.set(number, !isReady && [insert, update, remove, compact].includes(operation))
      operation().catch(err => {
        if (err.code !== 'EIO' && err.errorType !== 'uniqueViolated') problems.push(err)
      }).finally(() => unanswered.delete(number))
    }
    // All that can run before this has ended then. What waits for a load can't
    const waitAsync = () => d.executor.pushAsync(async () => {}, true)

    let canFail = random(3) > 0
    let isReplacing = false
    const disk = useDisk(() => canFail && !isReplacing && random(6) === 0, () => {
      if (waits || isReplacing) return
      while (program.length > 0 && random(3) === 0) call(program.shift())
    }, problems)

    // Something else puts an older copy of the datafile back. Loading it again keeps the expiries, and the indexes which it doesn't
    // have
    let older = null
    const replaceDatafileAsync = async () => {
      const contents = fs.readFileSync(testDb)
      if (!older) {
        older = { contents, docs: new Map(docs) }
        return
      }
      const before = stateOf(d)
      fs.writeFileSync(testDb, older.contents)
      const expected = new Map([...before.indexes, ...stateOf(await loadCopyAsync(onWarning)).indexes].map(([options]) => [options.fieldName, options]))
      for (const [fieldName, expireAfterSeconds] of Object.entries(d.ttlIndexes)) Object.assign(expected.get(fieldName), { expireAfterSeconds })
      const err = await d.loadDatabaseAsync().then(() => null, err => err)
      if (err) {
        assert.equal(err.errorType, 'uniqueViolated')
        assert.deepEqual(stateOf(d), before)
        fs.writeFileSync(testDb, contents)
        return
      }
      assert.sameDeepMembers(stateOf(d).indexes.map(([options]) => options), [...expected.values()])
      docs.clear()
      for (const [id, doc] of older.docs) docs.set(id, doc)
      for (const name of indexNames) indexes.set(name, { call: nbCalls, exists: expected.has(name) })
    }

    while (program.length > 0) {
      for (let i = waits ? 1 : 1 + random(8); i > 0 && program.length > 0; i -= 1) call(program.shift())
      await waitAsync()
      if (random(8) === 0) {
        isReplacing = true
        await waitAsync() // No calls come from now on, but some can still be waiting
        if (d.persistence.isLoaded) await replaceDatafileAsync()
        isReplacing = false
      }
    }
    await waitAsync()

    canFail = false
    if (!d.persistence.isLoaded) {
      const err = await d.loadDatabaseAsync().then(() => null, err => err)
      if (err) {
        // Documents which couldn't be dropped don't fit to an index which was created after that
        assert.equal(err.errorType, 'uniqueViolated')
        for (const name of indexNames) call(() => changeIndex(name, false, fields => d.removeIndexAsync(fields)))
        await d.loadDatabaseAsync()
      }
      await waitAsync()
    }

    await new Promise(resolve => setImmediate(resolve)) // The last callers still have to hear of their result
    assert.deepEqual([...unanswered.keys()], [], 'calls without an answer')
    if (d.persistence._mustRewrite) {
      // Nothing which was confirmed is missing in the datafile, but it can have other indexes. The next save makes up for that
      assert.deepEqual(stateOf(await loadCopyAsync(onWarning)).docs, [...docs.values()].sort(byId))
      docs.set('last', await d.insertAsync({ _id: 'last', a: 100, b: 100 })) // No unique index has these values
    }
    if (problems.length > 0) throw problems[0]
    withoutCheckLines(fs.readFileSync(testDb, 'utf8'), undefined, { allListed: true })
    const second = await loadCopyAsync()
    assert.deepEqual(stateOf(second), stateOf(d))
    assert.deepEqual(stateOf(second).docs, [...docs.values()].sort(byId))
    for (const [name, { exists }] of indexes) assert.equal(name in second.indexes, exists, `index ${name}`)
  }

  for (const waits of [true, false]) {
    it(`The datafile holds what was confirmed, ${waits ? 'waiting for each call' : 'without waiting'}`, async function () {
      this.timeout(60000)
      for (let seed = 1; seed <= 150; seed += 1) {
        removeFiles()
        try {
          await runProgramAsync(seed, waits)
        } catch (err) {
          err.message = `Seed ${seed}: ${err.message}`
          throw err
        }
      }
    })
  }
})
