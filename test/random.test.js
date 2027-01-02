/* eslint-env mocha */
const { assert } = require('chai')
const fs = require('fs')
const Datastore = require('../lib/datastore')
const storage = require('../lib/storage')
const { createRandom, findCopies, removeCopies, wait, withoutCheckLines } = require('./utils.test.js')

const testDb = 'workspace/random.db'
const copyDb = 'workspace/random-copy.db'
// A new one each time, since storage marks the error if the datafile was replaced before it, or can't be cut back after it
const diskError = () => Object.assign(new Error('EIO: i/o error'), { code: 'EIO' })

describe('Random programs', function () {
  const { appendFile, open, rename, truncate } = fs.promises
  const { createReadStream } = fs
  const { appendFileAsync, copyFileAsync, crashSafeWriteFileLinesAsync, getStateAsync, readFileStream, unlinkAsync } = storage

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
    Object.assign(fs.promises, { appendFile, open, rename, truncate })
    fs.createReadStream = createReadStream
    Object.assign(storage, { appendFileAsync, copyFileAsync, crashSafeWriteFileLinesAsync, getStateAsync, readFileStream, unlinkAsync })
    removeFiles()
  })

  // Each access to the datafile can fail. And other calls can come meanwhile: making them from here, and not after some time,
  // makes a program run the same way each time
  const useDisk = (fails, callOthers, problems) => {
    const disk = { hadUnknownEnd: false }
    let failsToFlush = false
    const openStreams = new Set()
    fs.createReadStream = (...args) => {
      const stream = createReadStream(...args)
      openStreams.add(stream)
      return stream.once('close', () => openStreams.delete(stream))
    }
    Object.assign(fs.promises, {
      appendFile: async (filename, data, options) => {
        if (!fails('append')) return appendFile(filename, data, options)
        await appendFile(filename, data.slice(0, data.length / 2), options)
        throw diskError()
      },
      truncate: async (...args) => {
        if (!fails('truncate')) return truncate(...args)
        disk.hadUnknownEnd = true
        throw diskError()
      },
      rename: async (...args) => {
        if (openStreams.size > 0) problems.push(new Error('Windows could not replace the file, since one is still open'))
        if (fails('replace')) throw diskError()
        await rename(...args)
        failsToFlush = fails('flush') // The datafile is already replaced then, or the copy has its name. Or the look at a new file fails
      },
      open: async (filename, ...args) => {
        if (failsToFlush) {
          failsToFlush = false
          throw diskError()
        }
        const file = await open(filename, ...args)
        if (filename.includes('.damaged-') && fails('copy')) {
          file.writeFile = async () => {
            await file.write('{"_id')
            throw diskError()
          }
        } else if (filename === `${testDb}~` && args[0] === 'wx') {
          const write = file.write.bind(file)
          file.write = async bytes => {
            if (!fails('rewrite')) return write(bytes)
            await write(bytes.subarray(0, bytes.length / 2))
            throw diskError()
          }
        }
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
        if (fails('read')) throw diskError()
        return readFileStream(...args)
      },
      unlinkAsync: async (...args) => {
        callOthers()
        if (fails('delete')) throw diskError()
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

  const runProgramAsync = async (seed, waits, reached) => {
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
    const fails = place => {
      const isFailing = canFail && !isReplacing && random(6) === 0
      if (isFailing) reached.add(place)
      return isFailing
    }
    const disk = useDisk(fails, () => {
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
      const reached = new Set()
      for (let seed = 1; seed <= 150; seed += 1) {
        removeFiles()
        try {
          await runProgramAsync(seed, waits, reached)
        } catch (err) {
          err.message = `Seed ${seed}: ${err.message}`
          throw err
        }
      }
      // Otherwise a change of the storage could go unnoticed here. Only few programs copy or delete the datafile
      assert.includeMembers([...reached], ['append', 'truncate', 'rewrite', 'replace', 'flush', 'read'])
    })
  }

  const runTwoAsync = async seed => {
    const random = createRandom(seed)
    const oneOf = values => values[random(values.length)]
    const read = () => fs.readFileSync(testDb, 'utf8')

    // The last confirmed save of each document, whichever datastore it comes from. What a failed one has left can be there, or not
    const docs = new Map()
    const unsure = new Set()
    const confirm = (ids, db) => {
      for (const id of ids) {
        unsure.delete(id)
        const doc = db.getAllData().find(({ _id }) => _id === id)
        if (doc) docs.set(id, doc)
        else docs.delete(id)
      }
    }

    // For both, what the datafile should hold, whether it once held something else since the last load or rewrite, and how many warnings
    // that gives. If the other one puts back what was there, nothing has changed
    const sides = []
    for (let i = 0; i < 2; i += 1) {
      const db = new Datastore({ filename: testDb, corruptAlertThreshold: 1 })
      const side = { db, name: 'ab'[i], isChanged: false, hasSeenChange: false, isKept: false, isWarned: false, expectedWarnings: 0, warnings: 0 }
      db.on('warning', ({ type }) => { if (type === 'changed-elsewhere') side.warnings += 1 })
      await db.loadDatabaseAsync()
      sides.push(side)
    }
    for (const side of sides) side.expected = side.confirmed = read()

    const hasFailures = random(3) === 0
    let nbDocs = 0
    let nbOthers = 0
    let running = null // The one whose files are being accessed. The other one can have its turn then
    const idsWith = (db, b) => db.getAllData().filter(doc => doc.b === b).map(({ _id }) => _id)
    const saves = {
      insert: db => {
        const newDocs = Array.from({ length: 1 + random(2) }, (_, i) => ({ _id: `${nbDocs + i + 1}`, b: random(4) }))
        nbDocs += newDocs.length
        return [newDocs.map(({ _id }) => _id), () => db.insertAsync(newDocs)]
      },
      update: db => {
        const b = random(4)
        return [idsWith(db, b), () => db.updateAsync({ b }, { $inc: { b: 1, n: 1 } }, { multi: true })]
      },
      remove: db => {
        const b = random(4)
        return [idsWith(db, b), () => db.removeAsync({ b }, { multi: true })]
      }
    }
    const otherOf = side => sides.find(other => other !== side)
    const isCompactAsync = async contents => {
      const previous = running
      running = null
      fs.writeFileSync(copyDb, contents)
      const db = new Datastore({ filename: copyDb, corruptAlertThreshold: 1 })
      db.on('warning', () => {})
      await db.loadDatabaseAsync()
      running = previous
      return fs.readFileSync(copyDb, 'utf8') === contents
    }
    const runAsync = async (side, operation) => {
      const { db } = side
      const previous = running
      running = side
      const isSave = operation in saves
      const [ids, run] = isSave ? saves[operation](db) : [[], () => operation === 'load' ? db.loadDatabaseAsync() : db.compactDatafileAsync()]
      side.found = read()
      side.isDisturbed = false
      const { _mustRewrite } = db.persistence
      const wasChanged = side.isChanged || side.isKept
      const err = await run().then(() => null, err => err)
      running = previous
      if (isSave && ids.length === 0) return assert.isNull(err) // There was nothing to save

      // Another load can also have removed what a failed save has left
      const isDifferent = ![side.expected, side.confirmed].includes(side.found)
      // All documents can have been removed. Then an empty file is left, which can't be told from one which something has emptied
      const isGone = side.found === '' && (side.expected !== '' || wasChanged || _mustRewrite)
      if (err?.code !== 'EIO') side.isChanged = side.isChanged || isDifferent // Otherwise the next save looks again
      const hadContents = side.confirmed !== '' // Without what a failed save has left
      if (!err || (err.code === 'EIO' && !isDifferent)) side.expected = read()
      if (!err) side.confirmed = side.expected
      if (!err && isGone && operation !== 'load') {
        docs.clear()
        unsure.clear()
        confirm(db.getAllData().map(({ _id }) => _id), db)
        if (hadContents || wasChanged) side.expectedWarnings += 1
        Object.assign(side, { isChanged: false, hasSeenChange: false, isKept: false, isWarned: false })
        return
      }
      if (err) {
        // Both use the same temporary file, so a rewrite is also refused if the other one has written the same meanwhile. And what a
        // failed save has seen counts until the next load, also if the other one has removed it again
        const canBeRefused = side.isChanged || side.isDisturbed || side.hasSeenChange
        assert.isTrue(err.code === 'EIO' || (err.errorType === 'datafileChanged' && canBeRefused), `${operation}: ${err.stack}`)
        assert.notEqual(operation, 'load')
        if (err.code !== 'EIO') return
        for (const id of ids) unsure.add(id)
        side.hasSeenChange = side.hasSeenChange || isDifferent
        // If the rest of the failed save is still there, the datastore remembers what it has seen before that save
        side.isKept = side.isKept || (!side.isCut && ![side.expected, side.confirmed].includes(side.foundBefore))
        return
      }
      confirm(ids, db)
      if (operation === 'compact') assert.isTrue(!side.isChanged || side.found === '', 'The compaction should have been refused')
      if (!isSave) {
        // After the third time, a load succeeds without a rewrite. What the other one has changed then still counts
        const isChanged = operation === 'load' && !side.isReplaced && side.hasRead !== side.expected
        if (isChanged) side.expected = side.confirmed = side.hasRead
        // It warns then, unless there was nothing to rewrite
        const isWarned = operation === 'load' && !side.isReplaced && !await isCompactAsync(side.hasRead)
        if (isWarned) side.expectedWarnings += 1
        Object.assign(side, { isChanged, hasSeenChange: isChanged, isKept: false, isWarned })
      } else if (side.isChanged && !side.isWarned) {
        side.isWarned = true
        side.expectedWarnings += 1
      }
    }
    const operations = ['insert', 'insert', 'insert', 'update', 'remove', 'load', 'compact']

    // All of these come before the last look at the datafile. What is saved between that and the rename can still be lost
    const callOtherAsync = async () => {
      const side = running
      if (!side || side.isInner || nbOthers === 0 || random(3) > 0) return
      nbOthers -= 1
      const other = otherOf(side)
      const contents = read()
      other.isInner = true
      await runAsync(other, oneOf(operations))
      other.isInner = false
      side.isDisturbed = true
      if (read() !== contents) side.found = read() // Otherwise it can have a part of a save which is just failing
    }
    Object.assign(storage, {
      readFileStream: (...args) => {
        if (running) Object.assign(running, { hasRead: read(), isReplaced: false })
        return readFileStream(...args)
      },
      appendFileAsync: async (...args) => {
        await callOtherAsync()
        return appendFileAsync(...args)
      },
      getStateAsync: async filename => {
        const state = await getStateAsync(filename)
        if (state) await callOtherAsync() // An empty file isn't looked at again
        return state
      },
      crashSafeWriteFileLinesAsync: async (filename, lines, ...args) => {
        const pieces = async function * () {
          await callOtherAsync()
          yield * lines
          await callOtherAsync()
        }
        const side = running
        const state = await crashSafeWriteFileLinesAsync(filename, pieces(), ...args)
        if (side) side.isReplaced = true
        return state
      }
    })
    Object.assign(fs.promises, {
      appendFile: async (filename, data, options) => {
        if (!hasFailures || random(6) > 0) return appendFile(filename, data, options)
        Object.assign(running, { foundBefore: running.found, isCut: false })
        await appendFile(filename, data.subarray(0, oneOf([0, data.length / 2, data.length])), options)
        await callOtherAsync()
        throw diskError()
      },
      truncate: async (...args) => {
        if (random(2) === 0) throw diskError()
        await truncate(...args)
        running.isCut = true
      }
    })

    for (let i = 5 + random(25); i > 0; i -= 1) {
      nbOthers = random(5)
      await runAsync(oneOf(sides), oneOf(operations))
    }
    Object.assign(fs.promises, { appendFile, truncate })
    nbOthers = 0
    for (const side of sides) {
      await runAsync(side, 'insert')
      // Only after a failed save, if the other one has changed the datafile since
      if (!docs.has(`${nbDocs}`)) {
        assert.isTrue(hasFailures)
        await runAsync(side, 'load')
        await runAsync(side, 'insert')
      }
      assert.isTrue(docs.has(`${nbDocs}`))
    }

    await wait(5) // Warnings are sent from a timer
    for (const { name, warnings, expectedWarnings } of sides) assert.equal(warnings, expectedWarnings, `warnings of ${name}`)
    const sure = docs => docs.filter(({ _id }) => !unsure.has(_id)).sort(byId)
    fs.copyFileSync(testDb, copyDb)
    const last = new Datastore({ filename: copyDb, corruptAlertThreshold: 1 })
    last.on('warning', ({ message }) => { if (!hasFailures) throw new Error(message) })
    await last.loadDatabaseAsync()
    assert.deepEqual(sure(last.getAllData()), sure([...docs.values()]))
  }

  it('Two datastores on one file lose nothing silently', async function () {
    this.timeout(60000)
    for (let seed = 1; seed <= 300; seed += 1) {
      removeFiles()
      try {
        await runTwoAsync(seed)
      } catch (err) {
        err.message = `Seed ${seed}: ${err.message}`
        throw err
      } finally {
        Object.assign(fs.promises, { appendFile, truncate })
        Object.assign(storage, { appendFileAsync, crashSafeWriteFileLinesAsync, getStateAsync })
      }
    }
  })
})
