'use strict'
// Real NeDB operations with one tree. NEDB_TREE=tree-of-bee node --expose-gc bench.js <NeDB folder> <documents>
// Every document has an automatic _id, a unique email (text) and an age (number, about 10 documents each), all indexed
const fs = require('fs'); const os = require('os'); const path = require('path')
const [, , folder, size] = process.argv
const Datastore = require(path.resolve(folder))
const n = +size
let seed = 1
const random = k => { seed = (seed * 48271) % 2147483647; return seed % k }
const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789'
const name = () => { let s = ''; for (let i = 0; i < 10; i++) s += LETTERS[random(36)]; return s }
const createDocs = (n, tag) => Array.from({ length: n }, (_, i) => ({ email: name() + tag + i + '@example.com', age: random(Math.ceil(n / 10)), name: name(), visits: i }))
const result = {}
const time = async (what, count, fn) => { global.gc(); const t = process.hrtime.bigint(); await fn(); result[what] = Number(process.hrtime.bigint() - t) / 1000 / count }
const addIndexes = async db => { await db.ensureIndexAsync({ fieldName: 'email', unique: true }); await db.ensureIndexAsync({ fieldName: 'age' }) }

async function main () {
  // Warm up
  { const db = new Datastore(); await addIndexes(db); const docs = await db.insertAsync(createDocs(2000, 'w')); for (const d of docs) { await db.findOneAsync({ _id: d._id }); await db.findAsync({ age: { $gte: d.age, $lt: d.age + 2 } }); await db.updateAsync({ _id: d._id }, { $inc: { age: 1 } }) } await db.removeAsync({}, { multi: true }) }

  const db = new Datastore(); await addIndexes(db)
  const docs = createDocs(n, 'a'); const inserted = []
  await time('insert one by one', n, async () => { for (const d of docs) inserted.push(await db.insertAsync(d)) })
  const other = new Datastore(); await addIndexes(other)
  await time('insert all in one call', n, () => other.insertAsync(docs))
  const ops = Math.min(n, 20000); const pick = () => inserted[random(n)]
  const some = Array.from({ length: ops }, pick)
  await time('findOne by _id', ops, async () => { for (const d of some) if ((await db.findOneAsync({ _id: d._id })).email !== d.email) throw new Error('wrong') })
  await time('findOne by email', ops, async () => { for (const d of some) if ((await db.findOneAsync({ email: d.email }))._id !== d._id) throw new Error('wrong') })
  let found = 0
  await time('find about 20 by age', ops, async () => { for (const d of some) found += (await db.findAsync({ age: { $gte: d.age, $lt: d.age + 2 } })).length })
  result.found = found
  await time('update age by _id', ops, async () => { for (const d of some) await db.updateAsync({ _id: d._id }, { $set: { age: random(Math.ceil(n / 10)) } }) })
  const gone = [...new Set(some)]
  await time('remove by _id', gone.length, async () => { for (const d of gone) if (await db.removeAsync({ _id: d._id }) !== 1) throw new Error('wrong') })

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nedb-bench-')); const filename = path.join(dir, 'a.db')
  try {
    const saved = new Datastore({ filename }); await saved.loadDatabaseAsync(); await addIndexes(saved); await saved.insertAsync(docs)
    const again = new Datastore({ filename })
    await time('open the database, per document', n, () => again.loadDatabaseAsync())
    if (await again.countAsync({}) !== n) throw new Error('wrong')
  } finally { fs.rmSync(dir, { recursive: true }) }
  console.log(JSON.stringify({ tree: process.env.NEDB_TREE, n, result }))
}
main().catch(e => { console.error(e); process.exit(1) })
