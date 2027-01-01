'use strict'
// No tree at all: a Map for exact lookups, and a sorted array that is only brought up to date when order is needed.
// Shows what order costs, and what happens if you put it off. For numbers or strings only, part of trees/split.js
class LazyList {
  constructor () { this.map = new Map(); this.sorted = []; this.fresh = []; this.dead = 0 }
  get size () { return this.map.size }
  get (key) { const e = this.map.get(key); return e === undefined ? undefined : e.value }

  insert (key, value) {
    if (this.map.has(key)) return false
    const e = { key, value, dead: false }
    this.map.set(key, e)
    this.fresh.push(e)
    return true
  }

  delete (key) {
    const e = this.map.get(key)
    if (e === undefined) return false
    e.dead = true
    this.dead++
    return this.map.delete(key)
  }

  _tidy () {
    if (!this.fresh.length && this.dead * 4 < this.sorted.length) return
    const a = this.sorted; const b = this.fresh.sort((x, y) => x.key < y.key ? -1 : x.key > y.key ? 1 : 0)
    const out = []
    let i = 0; let j = 0
    while (i < a.length || j < b.length) {
      const e = j === b.length || (i < a.length && a[i].key < b[j].key) ? a[i++] : b[j++]
      if (!e.dead) out.push(e)
    }
    this.sorted = out; this.fresh = []; this.dead = 0
  }

  _find (key, above) {
    const a = this.sorted
    let lo = 0; let hi = a.length
    while (lo < hi) { const m = (lo + hi) >> 1; const k = a[m].key; if (k < key || (above && k === key)) lo = m + 1; else hi = m }
    return lo
  }

  range (b, out) {
    this._tidy()
    const a = this.sorted
    let i = '$gt' in b ? this._find(b.$gt, true) : '$gte' in b ? this._find(b.$gte, false) : 0
    const end = '$lte' in b ? this._find(b.$lte, true) : '$lt' in b ? this._find(b.$lt, false) : a.length
    for (; i < end; i++) if (!a[i].dead) out.push(a[i].value)
    return out
  }

  walk (fn) { this._tidy(); for (const e of this.sorted) if (!e.dead) fn(e.value) }
}

// A tree with a Map next to it: the Map answers exact lookups, the tree everything about order
class WithMap {
  constructor (tree) { this.tree = tree; this.map = new Map() }
  get size () { return this.map.size }
  get (key) { return this.map.get(key) }
  insert (key, value) {
    const before = this.map.size
    if (this.map.has(key)) return false
    this.map.set(key, value)
    this.tree.insert(key, value)
    return this.map.size > before
  }

  delete (key) { return this.map.delete(key) && this.tree.delete(key) }
  range (b, out) { return this.tree.range(b, out) }
  walk (fn) { this.tree.walk(fn) }
}
module.exports = { LazyList, WithMap }
