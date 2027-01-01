/* eslint-env mocha */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { assert } = require('chai')

const Current = require('../index')
const Ours = require('nedb-2.1.0')
const Seald = require('nedb-seald')

const base64 = {
  afterSerialization: line => Buffer.from(line).toString('base64'),
  beforeDeserialization: line => Buffer.from(line, 'base64').toString('utf8')
}

const ttl = 1e9 // Far enough that nothing expires unless a test wants it

const indexes = [
  { fieldName: 'email', unique: true },
  { fieldName: 'profile.nick', unique: true, sparse: true },
  { fieldName: 'seenAt', expireAfterSeconds: ttl }
]

// Only callbacks, since 2.1.0 has nothing else
const call = (db, method, ...args) => new Promise((resolve, reject) => {
  db[method](...args, (err, result) => err ? reject(err) : resolve(result))
})

const open = async (Datastore, filename, hooks) => {
  const db = new Datastore({ filename, ...hooks })
  await call(db, 'loadDatabase')
  return db
}

const byId = docs => [...docs].sort((a, b) => String(a._id).localeCompare(String(b._id)))
const allDocs = async db => byId(await call(db, 'find', {}))

const readLines = (filename, hooks) => fs.readFileSync(filename, 'utf8')
  .split('\n')
  .filter(line => line !== '')
  .map(line => JSON.parse(hooks ? hooks.beforeDeserialization(line) : line))

const isCheckLine = line => Boolean(line.$$batch || line.$$block)
const checkLineKinds = (filename, hooks) => [...new Set(readLines(filename, hooks).filter(isCheckLine).flatMap(Object.keys))]

// Loading rewrites the datafile, so right after it this is what the datastore knows about its indexes
const savedIndexes = (filename, hooks) => readLines(filename, hooks)
  .map(line => line.$$indexCreated)
  .filter(Boolean)
  .map(({ fieldName, unique, sparse, expireAfterSeconds }) =>
    ({ fieldName, unique: Boolean(unique), sparse: Boolean(sparse), expireAfterSeconds }))
  .sort((a, b) => a.fieldName.localeCompare(b.fieldName))

const expectedIndexes = ({ expiry }) => indexes.map(({ fieldName, unique = false, sparse = false, expireAfterSeconds }) =>
  ({ fieldName, unique, sparse, expireAfterSeconds: expiry ? expireAfterSeconds : undefined }))

// `readable` leaves out what the reader can't even read in its own datafiles
const documents = readable => {
  const docs = Array.from({ length: 20 }, (_, i) => ({
    _id: `doc${String(i).padStart(2, '0')}`,
    email: `user${i}@example.com`,
    seenAt: new Date(Date.now() - i * 1000),
    nested: { when: new Date(Date.UTC(2020, 0, i + 1)), deeper: { list: [i, 'two', { three: 3 }] } },
    tags: ['a', `t${i}`]
  }))
  for (const i of [2, 3, 4]) docs[i].profile = { nick: `nick${i}` }

  Object.assign(docs[5], { 'with space': 1, 'quote"and\\backslash': 2, 'ünïcode 🎉': 3, 'line\nbreak': 4, '': 5, a$b: 6, constructor: 7 })
  Object.assign(docs[6], { text: 'one\ntwo\r\nthree\rfour\tfive', empty: '', nothing: null, trailing: 'return\r', mark: '\uFEFFstart' })
  Object.assign(docs[7], { arrays: [[1, [2, [3, []]]], [], [null, '', [new Date(0)]]], none: {} })
  Object.assign(docs[8], { numbers: [-1, -1.5, 0, Number.MIN_SAFE_INTEGER, Number.MAX_VALUE, -Number.MAX_VALUE, Number.MIN_VALUE] })
  Object.assign(docs[9], { dates: [new Date(-1), new Date(0), new Date(-2208988800000)] })
  if (readable.unicodeLineBreaks) Object.assign(docs[10], { text: 'a\u2028b\u2029c\x85d', 'key\u2028': '\u2028' })
  if (readable.falsyIds) {
    docs[11]._id = 0
    docs[12]._id = ''
    docs[16]._id = false
    docs[17]._id = null
  }
  return docs
}

// 20 documents, some changed and one removed, and the indexes. Returns what the datafile holds then
const write = async (Datastore, filename, hooks, readable, compaction = 'never compacted') => {
  const db = await open(Datastore, filename, hooks)
  for (const options of indexes) await call(db, 'ensureIndex', options)
  await call(db, 'ensureIndex', { fieldName: 'removed' })
  await call(db, 'removeIndex', 'removed')
  for (const doc of documents(readable)) await call(db, 'insert', doc)
  if (compaction === 'compacted halfway') await call(db, 'compactDatafile')
  await call(db, 'update', { _id: 'doc01' }, { $set: { 'nested.when': new Date(-1000), extra: 'changed' }, $push: { tags: 'new' } }, {})
  await call(db, 'update', { _id: 'doc04' }, { $unset: { profile: true } }, {})
  await call(db, 'remove', { _id: 'doc19' }, {})
  const docs = await allDocs(db)
  assert.lengthOf(docs, 19)
  if (compaction === 'compacted at the end') {
    await call(db, 'compactDatafile')
    assert.lengthOf(readLines(filename, hooks).filter(line => !isCheckLine(line)), docs.length + indexes.length)
  }
  return docs
}

const assertRefused = async promise => {
  const error = await promise.then(() => null, err => err)
  assert.equal(error?.errorType, 'uniqueViolated')
}

const assertIndexesWork = async (db, { expiry }) => {
  await assertRefused(call(db, 'insert', { email: 'user0@example.com' }))
  await assertRefused(call(db, 'insert', { email: 'other@example.com', profile: { nick: 'nick2' } }))
  await call(db, 'insert', { email: 'first-without-nick@example.com' })
  await call(db, 'insert', { email: 'second-without-nick@example.com' })
  if (expiry) {
    await call(db, 'insert', { _id: 'expired', email: 'expired@example.com', seenAt: new Date(Date.now() - (ttl + 60) * 1000) })
    assert.isNull(await call(db, 'findOne', { _id: 'expired' }))
  }
}

const versions = [
  { name: '2.1.0', Old: Ours, keepsExpiry: true, reads: () => ({ unicodeLineBreaks: true, falsyIds: true }) },
  // 4.1.2 takes \u2028, \u2029 and \x85 for line breaks, unless hooks hide them, and skips documents with a falsy _id: 0, '',
  // false and null. It also forgets the expiry of an index when it loads
  { name: '@seald-io/nedb 4.1.2', Old: Seald, keepsExpiry: false, reads: hooks => ({ unicodeLineBreaks: Boolean(hooks), falsyIds: false }) }
]

describe('Integration - Moving between versions', function () {
  let directory
  let filename

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nedb-versions-'))
    filename = path.join(directory, 'data.db')
  })

  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }))

  for (const { name, Old, keepsExpiry, reads } of versions) {
    for (const [withHooks, hooks] of [['', undefined], [' with base64 hooks', base64]]) {
      it(`Opens a datafile written by ${name}${withHooks}`, async () => {
        const written = await write(Old, filename, hooks, { unicodeLineBreaks: true, falsyIds: true })

        const db = await open(Current, filename, hooks)
        assert.deepEqual(await allDocs(db), written)
        // The other version's expiry is not compared, it doesn't keep it
        const saved = savedIndexes(filename, hooks)
        if (!keepsExpiry) for (const options of saved) options.expireAfterSeconds = undefined
        assert.deepEqual(saved, expectedIndexes({ expiry: keepsExpiry }))
        await assertIndexesWork(db, { expiry: keepsExpiry })
      })

      for (const [compaction, kinds] of [['never compacted', ['$$batch']], ['compacted halfway', ['$$block', '$$batch']], ['compacted at the end', ['$$block']]]) {
        it(`${name} opens a datafile written by this version${withHooks}, ${compaction}`, async () => {
          const written = await write(Current, filename, hooks, reads(hooks), compaction)
          assert.deepEqual(checkLineKinds(filename, hooks), kinds)

          const db = await open(Old, filename, hooks)
          assert.deepEqual(await allDocs(db), written)
          assert.deepEqual(checkLineKinds(filename, hooks), []) // It doesn't know them, and leaves them out when it rewrites the file
          assert.deepEqual(savedIndexes(filename, hooks), expectedIndexes({ expiry: keepsExpiry }))
          await assertIndexesWork(db, { expiry: keepsExpiry })
        })
      }
    }
  }

  it('Keeps everything when a datafile goes back and forth between 2.1.0 and this version', async () => {
    let expected = await write(Ours, filename, undefined, { unicodeLineBreaks: true, falsyIds: true })

    for (const [step, Datastore] of [Current, Ours, Current].entries()) {
      const db = await open(Datastore, filename)
      assert.deepEqual(await allDocs(db), expected)
      assert.deepEqual(savedIndexes(filename), expectedIndexes({ expiry: true }))

      await call(db, 'insert', { _id: `step${step}`, email: `step${step}@example.com`, at: new Date(-step - 1) })
      await call(db, 'update', { _id: 'doc02' }, { $push: { tags: `step${step}` } }, {})
      await call(db, 'update', { _id: 0 }, { $set: { step } }, {})
      await call(db, 'remove', { _id: `doc${13 + step}` }, {})
      expected = await allDocs(db)
    }

    const db = await open(Current, filename)
    assert.deepEqual(await allDocs(db), expected)
    assert.lengthOf(expected, 19) // 19, and three times one more and one less
    assert.deepEqual(expected.find(({ _id }) => _id === 'doc02').tags, ['a', 't2', 'step0', 'step1', 'step2'])
    assert.deepEqual(savedIndexes(filename), expectedIndexes({ expiry: true }))
    await assertIndexesWork(db, { expiry: true })
  })
})
