'use strict'
// Runs the same random work on every tree and on a plain sorted array, and compares every answer.
// Small nodes are checked too (CAP=4), because they split and empty all the time
const assert = require('assert')
const { trees, variants, make, compareThings } = require('./trees')

let seed = 1
const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n }
const text = (alphabet, max) => { let s = ''; for (let n = rnd(max + 1); n > 0; n--) s += alphabet[rnd(alphabet.length)]; return s }
const number = () => [rnd(500), -rnd(500), rnd(1000) / 7, 0, -0, Infinity, -Infinity, 1e300, 5e-324][rnd(3) ? rnd(3) : rnd(9)]
const shared = () => ['', 'customers/', 'customers/eu-west/', 'customers/eu-west/00001/orders/'][rnd(4)] + text('ab01', 8)
const odd = () => text(['a', 'b', '\0', '\u00fe', '\u00ff', '\u0100', '\u01ff', '\ud83d', '\ude00', '\uffff'], 9)
const kinds = {
  numbers: number,
  'short strings': () => text('abc', 5),
  'shared beginnings': shared,
  'one shared beginning': () => 'customers/eu-west/' + text('ab01', 8),
  'odd characters': odd,
  'long strings': () => 'x'.repeat(rnd(3) * 700) + text('ab', 9),
  mixed: () => [() => undefined, () => null, number, shared, odd, () => rnd(2) === 1, () => new Date(rnd(300)), () => [rnd(9), text('ab', 2)], () => ({ a: rnd(20) })][rnd(9)]()
}

function run (name, kind, options, steps) {
  const key = kinds[kind]
  const compare = options ? (a, b) => compareThings(a, b, options.compareStrings) : (a, b) => compareThings(a, b)
  const tree = make(name, options)
  const model = [] // sorted [key, value]
  const find = k => { let lo = 0; let hi = model.length; while (lo < hi) { const m = (lo + hi) >> 1; if (compare(model[m][0], k) < 0) lo = m + 1; else hi = m } return lo }
  const has = (i, k) => i < model.length && compare(model[i][0], k) === 0
  for (let step = 0; step < steps; step++) {
    // Grow, then shrink, a few times over
    const growing = Math.floor(step / (steps / 6)) % 2 === 0
    const k = key(); const i = find(k); const what = rnd(20)
    if (what < 9 ? growing || what < 3 : false) {
      const value = { step }
      assert.strictEqual(tree.insert(k, value), !has(i, k), 'insert')
      if (!has(i, k)) model.splice(i, 0, [k, value])
    } else if (what < 9 || (!growing && what < 14)) {
      const d = model.length && rnd(2) ? model[rnd(model.length)][0] : k
      const j = find(d); const there = has(j, d)
      assert.strictEqual(tree.delete(d), there, 'delete')
      if (there) model.splice(j, 1)
    } else if (what < 17) {
      assert.strictEqual(tree.get(k), has(i, k) ? model[i][1] : undefined, 'get')
    } else {
      const low = ['$gt', '$gte', null][rnd(3)]; const high = ['$lt', '$lte', null][rnd(3)]
      const b = {}
      if (low) b[low] = key()
      if (high || !low) b[high || '$lt'] = key()
      const expected = model.filter(([m]) => (!('$gt' in b) || compare(m, b.$gt) > 0) && (!('$gte' in b) || compare(m, b.$gte) >= 0) &&
        (!('$lt' in b) || compare(m, b.$lt) < 0) && (!('$lte' in b) || compare(m, b.$lte) <= 0)).map(e => e[1])
      const got = tree.range(b, [])
      assert.ok(got.length === expected.length && got.every((v, n) => v === expected[n]), 'range ' + JSON.stringify(b) + ' gave ' + got.length + ', expected ' + expected.length)
    }
    if (step % 500 === 0) {
      const all = []
      tree.walk(v => all.push(v))
      assert.ok(all.length === model.length && all.every((v, n) => v === model[n][1]), 'walk')
    }
  }
  if (tree.destroy) tree.destroy()
}

const names = process.argv[2] ? process.argv.slice(2) : [...Object.keys(trees), ...Object.keys(variants)]
let bad = 0
for (const name of names) {
  for (const kind of Object.keys(kinds)) {
    if (name === 'sorted<' && kind === 'mixed') continue
    for (const options of kind === 'numbers' || name === 'sorted<' ? [undefined] : [undefined, { compareStrings: (a, b) => { a = a.toLowerCase(); b = b.toLowerCase(); return a < b ? 1 : a > b ? -1 : 0 } }]) {
      try { for (seed = 1; seed < 4; seed++) { const s = seed; run(name, kind, options, 12000); seed = s } } catch (e) { bad++; console.log('FAILED', name, '/', kind, options ? '/ own comparison' : '', '-', e.message.slice(0, 200), (e.stack.split('\n').find(l => /trees\//.test(l)) || '').trim()) }
    }
  }
}
console.log(bad ? bad + ' failed' : 'All trees gave the right answers: ' + names.join(', ') + ' (JavaScript node size ' + (process.env.CAP || 32) + ')')
process.exit(bad ? 1 : 0)
