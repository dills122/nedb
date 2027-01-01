'use strict'
// Where does the time of a WebAssembly lookup go, and what does sending many keys at once save?
// node --expose-gc bench/crossing.js
const { WasmStr, WasmNum } = require('../trees/compiled')
const { data, shuffle, copy } = require('./data')
const n = 100000
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1]
const time = (what, fn) => { const ts = []; for (let i = 0; i < 9; i++) { global.gc(); const t = process.hrtime.bigint(); fn(); ts.push(Number(process.hrtime.bigint() - t) / n) } console.log(what.padEnd(64), median(ts.slice(2)).toFixed(0).padStart(5) + ' ns per key') }

for (const kind of ['id', 'num']) {
  const { keys, r } = data(kind, n)
  const values = keys.map(k => ({ _id: k }))
  const wanted = shuffle(keys.map(copy), r)
  const Tree = kind === 'id' ? WasmStr : WasmNum
  const t = new Tree(kind === 'id' ? 'str' : 'num')
  keys.forEach((k, i) => t.insert(k, values[i]))
  const x = t.x
  let sink = 0
  // Fills the buffer with up to 1024 keys, gives how many
  const fill = (tree, list, from) => {
    const to = Math.min(list.length, from + 1024)
    if (tree.u32.length === 0) tree._view()
    if (kind === 'num') { const f = new Float64Array(tree.x.memory.buffer, tree.x.in(), 1024); for (let i = from; i < to; i++) f[i - from] = list[i]; return to - from }
    if (tree.room < 65536) tree._room(65536)
    if (tree.u8.length === 0) tree._view()
    const u8 = tree.u8; let at = tree.key
    for (let i = from; i < to; i++) {
      const s = list[i]; const len = s.length
      u8[at] = len; u8[at + 1] = len >> 8; u8[at + 2] = 0; u8[at + 3] = 0; at += 4
      for (let j = 0; j < len; j++) u8[at++] = s.charCodeAt(j) // these keys only have small characters
    }
    return to - from
  }
  console.log('\n' + kind + ', ' + n + ' keys in random order')
  time('an empty call', () => { for (let i = 0; i < n; i++) sink += x.nothing(i) })
  if (kind === 'id') {
    time('copy the string', () => { for (let i = 0; i < n; i++) sink += t._put(wanted[i]) })
    time('copy the string and read it on the other side', () => { for (let i = 0; i < n; i++) sink += x.readKey(t._put(wanted[i])) })
    time('copy the string and find it', () => { for (let i = 0; i < n; i++) sink += x.get(t._put(wanted[i])) })
  } else time('find it', () => { for (let i = 0; i < n; i++) sink += x.get(wanted[i]) })
  time('  ... and fetch the document', () => { for (let i = 0; i < n; i++) if (t.get(wanted[i]) === undefined) throw new Error('missing') })
  time('  ... the same, 1,024 keys per call', () => {
    for (let i = 0; i < n; i += 1024) {
      const c = fill(t, wanted, i); x.getMany(c)
      const u = t.u32; for (let j = 0; j < c; j++) if (t.values[u[t.out + j]] === undefined) throw new Error('missing')
    }
  })
  time('insert one by one', () => { const t = new Tree(kind === 'id' ? 'str' : 'num'); for (let i = 0; i < n; i++) t.insert(keys[i], values[i]) })
  const many = list => {
    const t = new Tree(kind === 'id' ? 'str' : 'num')
    for (let i = 0; i < n; i += 1024) {
      const c = fill(t, list, i); t.x.insertMany(c, i)
      if (t.u32.length === 0) t._view()
      const u = t.u32; for (let j = 0; j < c; j++) { if (u[t.out + j] !== 1) throw new Error('twice'); t.values.push(values[i + j]) }
    }
    return t
  }
  time('insert, 1,024 keys per call', () => { many(keys) })
  const by = (a, b) => a < b ? -1 : a > b ? 1 : 0
  time('only sort the keys, comparing with <', () => { keys.slice().sort(by) })
  if (kind === 'id') time('only sort the keys, without a comparison function', () => { keys.slice().sort() })
  else time('only sort the keys, in a Float64Array', () => { Float64Array.from(keys).sort() })
  const sorted = keys.slice().sort(by)
  time('insert sorted keys, 1,024 per call', () => { many(sorted) })
  if (!Number.isFinite(sink)) console.log(sink)
}
