'use strict'
// Measures one tree with one kind of key and one size, in its own process. Prints nanoseconds per operation as JSON.
// node --expose-gc bench/one.js <tree> <num|id|path|mixed> <size>      PURE=1: warm up with this kind of key only
const { make, compareThings } = require('../trees')
const { data, shuffle, copy } = require('./data')
const [,, name, kind, size] = process.argv
const n = +size

function check (ok, what) { if (!ok) throw new Error(name + ' ' + kind + ' ' + n + ': wrong answer in ' + what) }

function prepare (kind, n, seed) {
  const { keys, others, r } = data(kind, n, seed)
  const docs = keys.map(k => ({ _id: k })); const otherDocs = others.map(k => ({ _id: k }))
  const order = shuffle(keys.map((_, i) => i), r)
  const sorted = docs.slice().sort((a, b) => compareThings(a._id, b._id))
  const ranges = (count, length) => Array.from({ length: n > length ? count : 0 }, () => { const i = Math.floor(r() * (n - length)); return { b: { $gte: sorted[i]._id, $lt: sorted[i + length]._id }, first: sorted[i], length } })
  // Like an app: 80% look up, 10% insert, 5% delete, 5% read 20 in order
  const mix = []
  let added = 0; let gone = 0
  for (let i = 0; i < Math.min(n, 100000); i++) {
    const x = r()
    if (x < 0.8) mix.push(0, order[Math.floor(r() * n)])
    else if (x < 0.9 && added < n) mix.push(1, added++)
    else if (x < 0.95) mix.push(2, order[gone++])
    else mix.push(3, Math.floor(r() * Math.max(1, n - 20)))
  }
  return { kind, n, keys, docs, others, otherDocs, order, sorted, mix, short: ranges(Math.min(n, 20000), 10), long: ranges(300, 1000) }
}

const now = () => Number(process.hrtime.bigint())
const phases = ['insert', 'get', 'miss', 'range10', 'range1000', 'walk', 'mix', 'delete', 'insertSorted']

function round (name, d, times) {
  const { n, keys, docs, others, otherDocs, order, sorted, mix } = d
  const time = (phase, ops, fn) => { const t = now(); fn(); const ns = now() - t; const e = times[phase] || (times[phase] = [0, 0]); e[0] += ns; e[1] += ops }
  const wanted = order.map(i => copy(keys[i])); const absent = others.map(copy); const sortedKeys = sorted.map(x => x._id)
  global.gc()

  let t = make(name)
  time('insert', n, () => { for (let i = 0; i < n; i++) t.insert(keys[i], docs[i]) })
  let ok = 0
  time('get', n, () => { for (let i = 0; i < n; i++) if (t.get(wanted[i]) === docs[order[i]]) ok++ })
  check(ok === n, 'get')
  ok = 0
  time('miss', n, () => { for (let i = 0; i < n; i++) if (t.get(absent[i]) === undefined) ok++ })
  check(ok === n, 'miss')
  if (t.range) for (const [phase, list] of [['range10', d.short], ['range1000', d.long]]) {
    if (!list.length) continue
    t.range(list[0].b, []) // `lazy` sorts here, which counts in `mix` instead
    ok = 0
    time(phase, list.length, () => { for (const q of list) { const out = t.range(q.b, []); if (out.length === q.length && out[0] === q.first) ok++ } })
    check(ok === list.length, phase)
  }
  let at = 0; ok = 0
  if (t.walk) {
    time('walk', n, () => { t.walk(v => { if (v === sorted[at++]) ok++ }) })
    check(ok === n && at === n, 'walk')
  }
  ok = 0
  time('delete', n >> 1, () => { for (let i = 0; i < n >> 1; i++) if (t.delete(wanted[i])) ok++ })
  check(ok === n >> 1, 'delete')
  for (let i = 0; i < n; i += 97) check(t.get(keys[order[i]]) === (i < n >> 1 ? undefined : docs[order[i]]), 'get after delete')
  if (t.destroy) t.destroy()
  t = null
  global.gc()

  t = make(name)
  time('insertSorted', n, () => { for (let i = 0; i < n; i++) t.insert(sortedKeys[i], sorted[i]) })
  let sum = 0
  if (t.range) time('mix', mix.length / 2, () => {
    for (let i = 0; i < mix.length; i += 2) {
      const x = mix[i + 1]
      switch (mix[i]) {
        case 0: if (t.get(keys[x]) !== undefined) sum++; break
        case 1: t.insert(others[x], otherDocs[x]); break
        case 2: t.delete(keys[x]); break
        default: { const b = { $gte: sortedKeys[x] }; if (x + 20 < n) b.$lt = sortedKeys[x + 20]; sum += t.range(b, []).length }
      }
    }
  })
  if (t.destroy) t.destroy()
  return sum
}

const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1]
const result = { tree: name, kind, n, ns: {} }

// Warm up. In NeDB one process has indexes on all kinds of fields, so the engine gets to see all kinds of keys
for (let i = 0; i < 3; i++) for (const k of process.env.PURE || name === 'sorted<' || name === 'map' ? [kind] : ['num', 'id', 'path', 'mixed']) round(name, prepare(k, 3000, i + 5), {})

const d = prepare(kind, n, 1)
const rounds = +process.env.ROUNDS || (n >= 1e6 ? 3 : 5)
const repeat = Math.max(1, Math.floor(50000 / n))
const all = []
let sums = new Set()
for (let i = 0; i < rounds; i++) { const times = {}; for (let j = 0; j < repeat; j++) sums.add(round(name, d, times)); all.push(times) }
check(sums.size === 1, 'mix')
result.sum = [...sums][0]
sums = null
for (const p of phases) if (all[0][p]) { const v = all.map(t => t[p][0] / t[p][1]); result.ns[p] = median(v); (result.spread = result.spread || {})[p] = (Math.max(...v) - Math.min(...v)) / median(v) }

// Memory of the tree alone: the documents and their keys exist already
const used = () => { global.gc(); global.gc(); const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers }
const before = used()
const trees = []
for (let j = 0; j < repeat; j++) { const t = make(name); for (let i = 0; i < n; i++) t.insert(d.keys[i], d.docs[i]); trees.push(t) }
const extra = trees.reduce((s, t) => s + (t.extraBytes ? t.extraBytes() : 0), 0)
result.bytes = (used() - before + extra) / (n * repeat)
result.bytesCheck = trees.length
console.log(JSON.stringify(result))
