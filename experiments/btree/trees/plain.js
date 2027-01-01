'use strict'
// Plain JavaScript B+tree. Every node holds ordinary arrays.
// As long as all keys are numbers, or all are strings, it compares with `<`, which the engine does fast.
// The first key of another type switches it to the full comparison. The order is the same, so nothing moves.
const CAP = +process.env.CAP || 32
const EMPTY = 0; const NUMBERS = 1; const STRINGS = 2; const ANY = 3

class Node {
  constructor (leaf) {
    this.n = 0 // number of keys
    this.leaf = leaf
    this.keys = new Array(CAP).fill(undefined)
    this.refs = new Array(leaf ? CAP : CAP + 1).fill(undefined) // values in a leaf, children elsewhere
    this.prev = null
    this.next = null
  }
}

class PlainTree {
  constructor ({ compare, customStrings = false }) {
    this.compare = compare
    this.customStrings = customStrings
    this.clear()
  }

  clear () {
    this.root = new Node(true)
    this.size = 0
    this.kind = EMPTY
  }

  // Can `<` be used for this key against everything in the tree?
  _simple (key) {
    const t = typeof key
    return (t === 'string' && this.kind === STRINGS) || (t === 'number' && this.kind === NUMBERS && key === key) // eslint-disable-line no-self-compare
  }

  // Position of the first key that is not below `key`
  _lower (x, key, simple) {
    const keys = x.keys
    let lo = 0; let hi = x.n
    if (simple) {
      while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m] < key) lo = m + 1; else hi = m }
    } else {
      const compare = this.compare
      while (lo < hi) { const m = (lo + hi) >> 1; if (compare(keys[m], key) < 0) lo = m + 1; else hi = m }
    }
    return lo
  }

  // Position of the first key above `key`
  _upper (x, key, simple) {
    const keys = x.keys
    let lo = 0; let hi = x.n
    if (simple) {
      while (lo < hi) { const m = (lo + hi) >> 1; if (key < keys[m]) hi = m; else lo = m + 1 }
    } else {
      const compare = this.compare
      while (lo < hi) { const m = (lo + hi) >> 1; if (compare(key, keys[m]) < 0) hi = m; else lo = m + 1 }
    }
    return lo
  }

  get (key) {
    const simple = this._simple(key)
    let x = this.root
    while (!x.leaf) x = x.refs[this._upper(x, key, simple)]
    const i = this._lower(x, key, simple)
    if (i === x.n) return undefined
    return (simple ? x.keys[i] === key : this.compare(x.keys[i], key) === 0) ? x.refs[i] : undefined
  }

  insert (key, value) {
    const t = typeof key
    const kind = t === 'string' && !this.customStrings ? STRINGS : t === 'number' && key === key ? NUMBERS : ANY // eslint-disable-line no-self-compare
    if (kind !== this.kind) this.kind = this.kind === EMPTY ? kind : ANY
    const simple = this.kind !== ANY

    if (this.root.n === CAP) {
      const root = new Node(false)
      root.refs[0] = this.root
      this._split(root, 0, key, simple, true)
      this.root = root
    }
    let x = this.root
    let last = true // are we at the right edge of the tree?
    while (!x.leaf) {
      let i = this._upper(x, key, simple)
      if (x.refs[i].n === CAP) {
        this._split(x, i, key, simple, last && i === x.n)
        if (simple ? key >= x.keys[i] : this.compare(key, x.keys[i]) >= 0) i++
      }
      last = last && i === x.n
      x = x.refs[i]
    }
    const i = this._lower(x, key, simple)
    const keys = x.keys; const refs = x.refs
    if (i < x.n && (simple ? keys[i] === key : this.compare(keys[i], key) === 0)) return false
    for (let j = x.n; j > i; j--) { keys[j] = keys[j - 1]; refs[j] = refs[j - 1] }
    keys[i] = key
    refs[i] = value
    x.n++
    this.size++
    return true
  }

  _split (p, i, key, simple, last) {
    const l = p.refs[i]; const r = new Node(l.leaf)
    const end = l.keys[CAP - 1]
    // Keys arriving in order always land at the right edge. Splitting there unevenly keeps nodes full
    const edge = last && (simple ? key > end : this.compare(key, end) > 0)
    let h, sep
    if (l.leaf) {
      h = edge ? CAP - 1 : CAP >> 1
      for (let j = h; j < CAP; j++) { r.keys[j - h] = l.keys[j]; r.refs[j - h] = l.refs[j]; l.keys[j] = l.refs[j] = undefined }
      r.n = CAP - h
      sep = r.keys[0]
      r.next = l.next; r.prev = l
      if (r.next) r.next.prev = r
      l.next = r
    } else {
      h = edge ? CAP - 2 : CAP >> 1
      sep = l.keys[h]
      for (let j = h + 1; j < CAP; j++) r.keys[j - h - 1] = l.keys[j]
      for (let j = h + 1; j <= CAP; j++) { r.refs[j - h - 1] = l.refs[j]; l.refs[j] = undefined }
      for (let j = h; j < CAP; j++) l.keys[j] = undefined
      r.n = CAP - h - 1
    }
    l.n = h
    for (let j = p.n; j > i; j--) { p.keys[j] = p.keys[j - 1]; p.refs[j + 1] = p.refs[j] }
    p.keys[i] = sep
    p.refs[i + 1] = r
    p.n++
  }

  // A leaf is only removed once it is empty, as PostgreSQL does. Nodes are never merged
  delete (key) {
    const simple = this._simple(key)
    const path = []; const at = []
    let x = this.root
    while (!x.leaf) { const i = this._upper(x, key, simple); path.push(x); at.push(i); x = x.refs[i] }
    const i = this._lower(x, key, simple)
    if (i === x.n || !(simple ? x.keys[i] === key : this.compare(x.keys[i], key) === 0)) return false
    const n = --x.n
    for (let j = i; j < n; j++) { x.keys[j] = x.keys[j + 1]; x.refs[j] = x.refs[j + 1] }
    x.keys[n] = x.refs[n] = undefined
    if (--this.size === 0) this.clear()
    else if (n === 0) this._drop(x, path, at)
    return true
  }

  _drop (x, path, at) {
    if (x.prev) x.prev.next = x.next
    if (x.next) x.next.prev = x.prev
    let d = path.length - 1
    while (path[d].n === 0) d-- // its only child is gone, so this one goes too
    const p = path[d]; const i = at[d]
    for (let j = i > 0 ? i - 1 : 0; j < p.n - 1; j++) p.keys[j] = p.keys[j + 1]
    for (let j = i; j < p.n; j++) p.refs[j] = p.refs[j + 1]
    p.refs[p.n] = undefined
    p.keys[--p.n] = undefined
    while (!this.root.leaf && this.root.n === 0) this.root = this.root.refs[0]
  }

  _seek (key, above) {
    const simple = this._simple(key)
    let x = this.root
    while (!x.leaf) x = x.refs[this._upper(x, key, simple)]
    return { leaf: x, i: above ? this._upper(x, key, simple) : this._lower(x, key, simple) }
  }

  // Adds the values between the bounds to `out`
  range (b, out) { return scan(this, b, out) }
  walk (fn) { walk(this, fn) }

  // Sorted keys, no doubles
  build (keys, values) {
    this.clear()
    const first = keys[0]; const last = keys[keys.length - 1]
    const t = typeof first
    // Sorted by type first, so if both ends have the same type everything in between does too
    this.kind = t !== typeof last ? ANY : t === 'string' && !this.customStrings ? STRINGS : t === 'number' ? NUMBERS : ANY
    this.size = keys.length
    let level = []; let seps = []
    let before = null
    for (let at = 0; at < keys.length; at += CAP) {
      const x = new Node(true)
      x.n = Math.min(CAP, keys.length - at)
      for (let j = 0; j < x.n; j++) { x.keys[j] = keys[at + j]; x.refs[j] = values[at + j] }
      if (before) { before.next = x; x.prev = before }
      before = x
      level.push(x); seps.push(x.keys[0])
    }
    while (level.length > 1) {
      const up = []; const upSeps = []
      for (let at = 0; at < level.length; at += CAP + 1) {
        const x = new Node(false)
        const c = Math.min(CAP + 1, level.length - at)
        x.n = c - 1
        for (let j = 0; j < c; j++) { x.refs[j] = level[at + j]; if (j) x.keys[j - 1] = seps[at + j] }
        up.push(x); upSeps.push(seps[at])
      }
      level = up; seps = upSeps
    }
    this.root = level[0]
  }
}

// Shared by the JavaScript trees: find both ends first, then copy everything in between without comparing
function scan (tree, b, out) {
  let x, i, endLeaf, end
  if ('$gt' in b || '$gte' in b) ({ leaf: x, i } = '$gt' in b ? tree._seek(b.$gt, true) : tree._seek(b.$gte, false))
  else { x = tree.root; while (!x.leaf) x = x.refs[0]; i = 0 }
  if ('$lt' in b || '$lte' in b) ({ leaf: endLeaf, i: end } = '$lte' in b ? tree._seek(b.$lte, true) : tree._seek(b.$lt, false))
  else { endLeaf = tree.root; while (!endLeaf.leaf) endLeaf = endLeaf.refs[endLeaf.n]; end = endLeaf.n }
  if (empty(tree, b)) return out
  for (;;) {
    const refs = x.refs
    const stop = x === endLeaf ? end : x.n
    for (; i < stop; i++) out.push(refs[i])
    if (x === endLeaf || x.next === null) return out
    x = x.next; i = 0
  }
}

// A range that ends before it starts would walk past its own end
function empty (tree, b) {
  const hasLow = '$gt' in b || '$gte' in b; const hasHigh = '$lt' in b || '$lte' in b
  if (!hasLow || !hasHigh) return false
  const low = '$gt' in b ? b.$gt : b.$gte; const high = '$lte' in b ? b.$lte : b.$lt
  return tree.compare ? tree.compare(low, high) > 0 : low > high
}

function walk (tree, fn) {
  let x = tree.root
  while (!x.leaf) x = x.refs[0]
  for (; x; x = x.next) for (let i = 0; i < x.n; i++) fn(x.refs[i])
}

module.exports = { PlainTree, scan, walk, CAP }
