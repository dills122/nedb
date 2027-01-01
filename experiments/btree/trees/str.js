'use strict'
// B+tree for strings only, compared like `<` does. Two ideas from database research:
//  - heads: six characters of every key are kept as one number, next to each other in a typed array.
//    Most comparisons are then number against number. Only when those are equal are the strings compared.
//  - prefix skipping: all keys that can end up in a node share the start that the two separators around the node share.
//    The node's heads start after that, so long shared beginnings don't make all heads equal.
// Used as a part of trees/split.js
const { scan, walk, CAP } = require('./plain')
const WORTH = 3 // only skip more characters if it is at least this many: another skip means computing another head

// Never puts two keys in the wrong order. They can be equal for different keys, and then the strings decide.
// Characters from 255 up don't fit in a byte: they all count as 255, and whatever follows is left out
function head (s, at) {
  const n = s.length
  if (at + 6 <= n) {
    const a = s.charCodeAt(at); const b = s.charCodeAt(at + 1); const c = s.charCodeAt(at + 2)
    const d = s.charCodeAt(at + 3); const e = s.charCodeAt(at + 4); const f = s.charCodeAt(at + 5)
    if ((a | b | c | d | e | f) < 255) return (a << 16 | b << 8 | c) * 16777216 + (d << 16 | e << 8 | f)
  }
  let h = 0; let i = 0
  for (; i < 6; i++) {
    const c = at + i < n ? s.charCodeAt(at + i) : 0
    h = h * 256 + (c < 255 ? c : 255)
    if (c >= 255) { i++; break }
  }
  for (; i < 6; i++) h *= 256
  return h
}

function shared (a, b) {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++
  return i
}

class Node {
  constructor (base, leaf) {
    this.base = base
    this.n = 0
    this.skip = 0 // characters left out of the heads
    this.leaf = leaf
    this.keys = new Array(CAP).fill(undefined)
    this.refs = new Array(leaf ? CAP : CAP + 1).fill(undefined)
    this.prev = null
    this.next = null
  }
}

class StrTree {
  constructor () { this.clear() }

  clear () {
    this.pool = new Float64Array(CAP * 8)
    this.used = 0
    this.free = []
    this.size = 0
    this.prefix = '' // what all keys in the tree start with
    this.root = this._node(true)
  }

  _node (leaf) {
    if (this.free.length) return new Node(this.free.pop(), leaf)
    if (this.used === this.pool.length) { const old = this.pool; this.pool = new Float64Array(old.length * 2); this.pool.set(old) }
    const x = new Node(this.used, leaf)
    this.used += CAP
    return x
  }

  get (key) {
    // A key without the shared beginning takes a wrong turn here, but it isn't in the tree, so it isn't found either
    const pool = this.pool
    let x = this.root; let skip = x.skip; let h = head(key, skip)
    while (!x.leaf) {
      x = x.refs[upper(pool, x, key, h)]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    const i = lower(pool, x, key, h)
    return i < x.n && pool[x.base + i] === h && x.keys[i] === key ? x.refs[i] : undefined
  }

  insert (key, value) {
    if (this.size === 0) this.prefix = key
    else if (!key.startsWith(this.prefix)) this._shrink(shared(key, this.prefix))

    if (this.root.n === CAP) {
      const root = this._node(false)
      root.skip = this.prefix.length
      root.refs[0] = this.root
      this._split(root, 0, key, undefined, undefined)
      this.root = root
    }
    let x = this.root; let skip = x.skip; let h = head(key, skip)
    let low, high // the separators around x
    while (!x.leaf) {
      let i = upper(this.pool, x, key, h)
      if (x.refs[i].n === CAP) {
        this._split(x, i, key, i > 0 ? x.keys[i - 1] : low, i < x.n ? x.keys[i] : high)
        if (key >= x.keys[i]) i++
      }
      if (i > 0) low = x.keys[i - 1]
      if (i < x.n) high = x.keys[i]
      x = x.refs[i]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    const i = lower(this.pool, x, key, h)
    const pool = this.pool; const b = x.base; const keys = x.keys; const refs = x.refs
    if (i < x.n && pool[b + i] === h && keys[i] === key) return false
    for (let j = x.n; j > i; j--) { pool[b + j] = pool[b + j - 1]; keys[j] = keys[j - 1]; refs[j] = refs[j - 1] }
    pool[b + i] = h
    keys[i] = key
    refs[i] = value
    x.n++
    this.size++
    return true
  }

  _split (p, i, key, low, high) {
    const l = p.refs[i]; const r = this._node(l.leaf)
    const pool = this.pool; const lb = l.base; const rb = r.base
    const edge = high === undefined && key > l.keys[CAP - 1]
    let h, sep
    r.skip = l.skip
    if (l.leaf) {
      h = edge ? CAP - 1 : CAP >> 1
      for (let j = h; j < CAP; j++) {
        pool[rb + j - h] = pool[lb + j]; r.keys[j - h] = l.keys[j]; r.refs[j - h] = l.refs[j]
        l.keys[j] = l.refs[j] = undefined
      }
      r.n = CAP - h
      sep = r.keys[0]
      r.next = l.next; r.prev = l
      if (r.next) r.next.prev = r
      l.next = r
    } else {
      h = edge ? CAP - 2 : CAP >> 1
      sep = l.keys[h]
      for (let j = h + 1; j < CAP; j++) { pool[rb + j - h - 1] = pool[lb + j]; r.keys[j - h - 1] = l.keys[j] }
      for (let j = h + 1; j <= CAP; j++) { r.refs[j - h - 1] = l.refs[j]; l.refs[j] = undefined }
      for (let j = h; j < CAP; j++) l.keys[j] = undefined
      r.n = CAP - h - 1
    }
    l.n = h
    for (let j = p.n; j > i; j--) { pool[p.base + j] = pool[p.base + j - 1]; p.keys[j] = p.keys[j - 1]; p.refs[j + 1] = p.refs[j] }
    pool[p.base + i] = head(sep, p.skip)
    p.keys[i] = sep
    p.refs[i + 1] = r
    p.n++
    this._fit(l, low, sep)
    this._fit(r, sep, high)
  }

  // Chooses how many characters a node skips, given the separators around it
  _fit (x, low, high) {
    const max = low === undefined || high === undefined ? this.prefix.length : shared(low, high)
    if (x.skip <= max && max - x.skip < WORTH) return
    x.skip = max
    for (let j = 0; j < x.n; j++) this.pool[x.base + j] = head(x.keys[j], max)
  }

  // Same, down one edge of a part of the tree
  _fitEdge (x, low, high, right) {
    for (;;) {
      this._fit(x, low, high)
      if (x.leaf) return
      if (right) { if (x.n) low = x.keys[x.n - 1]; x = x.refs[x.n] } else { if (x.n) high = x.keys[0]; x = x.refs[0] }
    }
  }

  // Only the nodes at the two outer edges rely on the tree's own prefix
  _shrink (length) {
    this.prefix = this.prefix.slice(0, length)
    this._fitEdge(this.root, undefined, undefined, false)
    this._fitEdge(this.root, undefined, undefined, true)
  }

  delete (key) {
    const pool = this.pool
    const path = []; const at = []
    let x = this.root; let skip = x.skip; let h = head(key, skip)
    while (!x.leaf) {
      const i = upper(pool, x, key, h)
      path.push(x); at.push(i)
      x = x.refs[i]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    const i = lower(pool, x, key, h)
    if (i === x.n || x.keys[i] !== key) return false
    const n = --x.n
    for (let j = i; j < n; j++) { pool[x.base + j] = pool[x.base + j + 1]; x.keys[j] = x.keys[j + 1]; x.refs[j] = x.refs[j + 1] }
    x.keys[n] = x.refs[n] = undefined
    if (--this.size === 0) this.clear()
    else if (n === 0) this._drop(x, path, at)
    return true
  }

  _drop (x, path, at) {
    const pool = this.pool
    if (x.prev) x.prev.next = x.next
    if (x.next) x.next.prev = x.prev
    this.free.push(x.base)
    let d = path.length - 1
    while (path[d].n === 0) this.free.push(path[d--].base)
    const p = path[d]; const i = at[d]
    for (let j = i > 0 ? i - 1 : 0; j < p.n - 1; j++) { pool[p.base + j] = pool[p.base + j + 1]; p.keys[j] = p.keys[j + 1] }
    for (let j = i; j < p.n; j++) p.refs[j] = p.refs[j + 1]
    p.refs[p.n--] = undefined
    p.keys[p.n] = undefined
    // The neighbour now also covers the removed part, so it may have to skip less
    let low, high
    for (let j = 0; j < d; j++) { if (at[j] > 0) low = path[j].keys[at[j] - 1]; if (at[j] < path[j].n) high = path[j].keys[at[j]] }
    const s = i > 0 ? i - 1 : 0
    this._fitEdge(p.refs[s], s > 0 ? p.keys[s - 1] : low, s < p.n ? p.keys[s] : high, i > 0)
    while (!this.root.leaf && this.root.n === 0) { this.free.push(this.root.base); this.root = this.root.refs[0] }
  }

  _seek (key, above) {
    let x = this.root
    if (!key.startsWith(this.prefix)) { // before or after everything
      const before = key < this.prefix
      while (!x.leaf) x = x.refs[before ? 0 : x.n]
      return { leaf: x, i: before ? 0 : x.n }
    }
    const pool = this.pool
    let skip = x.skip; let h = head(key, skip)
    while (!x.leaf) {
      x = x.refs[upper(pool, x, key, h)]
      if (x.skip !== skip) { skip = x.skip; h = head(key, skip) }
    }
    return { leaf: x, i: above ? upper(pool, x, key, h) : lower(pool, x, key, h) }
  }

  range (b, out) { return scan(this, b, out) }
  walk (fn) { walk(this, fn) }
}

function lower (pool, x, key, h) {
  const b = x.base; const keys = x.keys
  let lo = 0; let hi = x.n
  while (lo < hi) { const m = (lo + hi) >> 1; const g = pool[b + m]; if (g < h || (g === h && keys[m] < key)) lo = m + 1; else hi = m }
  return lo
}
function upper (pool, x, key, h) {
  const b = x.base; const keys = x.keys
  let lo = 0; let hi = x.n
  while (lo < hi) { const m = (lo + hi) >> 1; const g = pool[b + m]; if (h < g || (h === g && key < keys[m])) hi = m; else lo = m + 1 }
  return lo
}

module.exports = { StrTree, head }
