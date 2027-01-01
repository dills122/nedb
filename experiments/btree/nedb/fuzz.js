'use strict'
// Gives two copies of NeDB, with different trees, the same random work, and compares every answer, error and datafile.
// node fuzz.js <NeDB folder> <other NeDB folder> <first seed> <seeds> [steps]
const fs = require('fs'); const os = require('os'); const path = require('path'); const assert = require('assert')
const [, , a, b, first = 1, seeds = 10, steps = 1500] = process.argv
const stores = [a, b].map(f => require(path.resolve(f)))

let seed
let doing = '' // to tell where it stopped, if an operation never answers
let finished = false
let stopped = 0
process.on('exit', () => { if (!finished) { console.log('NEVER ANSWERED: ' + doing); process.exitCode = 2 } })
const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n }
const of = list => list[rnd(list.length)]
const small = () => of([rnd(40), -rnd(40), rnd(40) / 7, 0, -0, NaN, Infinity, -Infinity, 1e300])
const text = () => of(['', 'a', 'b', 'ab', 'customers/eu/' + rnd(30), 'customers/us/' + rnd(30), 'é' + rnd(5), '\u0100' + rnd(3), '\ud83d\ude00', 'x'.repeat(rnd(40)), String(rnd(40))])
const value = (depth = 0) => of([small, small, text, text, () => null, () => undefined, () => rnd(2) === 1, () => new Date(rnd(30)), () => new Date(NaN),
  ...(depth < 2 ? [() => Array.from({ length: rnd(4) }, () => value(depth + 1)), () => ({ p: value(depth + 1) }), () => ({ p: value(depth + 1), q: value(depth + 1) })] : [])])()
const plain = v => JSON.stringify(v, (k, x) => x === undefined ? '§undefined' : typeof x === 'number' && !Number.isFinite(x) ? '§' + x : x)

async function run (s) {
  seed = s
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nedb-fuzz-')); const log = []
  const files = [0, 1].map(i => path.join(dir, i + '.db'))
  const open = () => stores.map((Store, i) => new Store({ filename: files[i] }))
  let dbs = open()
  const both = async (what, fn) => {
    log.push(what)
    const out = []
    for (const db of dbs) { doing = `seed ${s}, step ${log.length}, database ${dbs.indexOf(db)}: ${what}`; try { out.push(plain(await fn(db))) } catch (e) { out.push('ERROR ' + e.errorType + ' ' + e.message) } }
    assert.strictEqual(out[1], out[0], `seed ${s}, step ${log.length}: ${what}`)
    return out[0]
  }
  try {
    await both('load', db => db.loadDatabaseAsync())
    let id = 0
    for (let step = 0; step < steps; step++) {
      const x = rnd(100); const field = of(['u', 'v', 'w', 'v,w'])
      if (x < 4) {
        const o = { fieldName: field.split(','), unique: rnd(2) === 1, sparse: rnd(2) === 1 }
        await both('ensureIndex ' + plain(o), db => db.ensureIndexAsync(o))
      } else if (x < 5) await both('removeIndex ' + field, db => db.removeIndexAsync(field.split(',')))
      else if (x < 40) {
        const docs = Array.from({ length: rnd(5) ? 1 : rnd(6) + 1 }, () => ({ _id: 'd' + (rnd(30) ? id++ : rnd(id + 1)), u: value(), v: value(), w: value() }))
        await both('insert ' + plain(docs), db => db.insertAsync(docs))
      } else if (x < 50) {
        const q = rnd(2) ? { _id: 'd' + rnd(id + 1) } : { v: value() }; const u = rnd(2) ? { $set: { [of(['u', 'v', 'w'])]: value() } } : { u: value(), v: value() }
        const multi = '$set' in u && rnd(2) === 1
        await both('update ' + plain([q, u, multi]), db => db.updateAsync(q, u, { multi }))
      } else if (x < 60) {
        const q = rnd(3) ? { _id: 'd' + rnd(id + 1) } : { [of(['u', 'v', 'w'])]: value() }; const multi = rnd(2) === 1
        await both('remove ' + plain(q), db => db.removeAsync(q, { multi }))
      } else if (x < 62) {
        await both('compact', db => db.compactDatafileAsync())
        assert.strictEqual(fs.readFileSync(files[1], 'utf8'), fs.readFileSync(files[0], 'utf8'), `seed ${s}, step ${log.length}: files`)
        dbs = open()
        // NeDB can refuse to open a file with values that only became equal when saved, like Infinity and null. Then it is over for both
        if ((await both('open again', db => db.loadDatabaseAsync())).startsWith('ERROR')) { stopped++; return log.length }
      } else {
        const f = of(['u', 'v', 'w'])
        const q = of([() => ({ [f]: value() }), () => ({ [f]: { $in: [value(), value()] } }), () => ({ [f]: { [of(['$lt', '$lte'])]: value(), [of(['$gt', '$gte'])]: value() } }), () => ({ [f]: { [of(['$lt', '$lte', '$gt', '$gte'])]: value() } }), () => ({})])()
        await both('find ' + plain(q), db => db.findAsync(q))
      }
    }
    await both('all', db => db.getAllData())
    return log.length
  } finally { fs.rmSync(dir, { recursive: true }) }
}

(async () => {
  let bad = 0; let done = 0
  for (let s = +first; s < +first + +seeds; s++) { try { done += await run(s) } catch (e) { bad++; if (bad < 6) console.log(e.message.slice(0, 700)) } }
  finished = true
  console.log(bad ? `${bad} of ${seeds} seeds differ` : `No difference in ${done} operations (${stopped} of ${seeds} rounds ended early, because neither could open its file again)`)
  process.exit(bad ? 1 : 0)
})()
