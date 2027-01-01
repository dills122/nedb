'use strict'
// B+tree for numbers only. All keys sit in one typed array: node number b owns places b to b + CAP.
// Used as a part of trees/split.js, which sends every key type to a tree that suits it
const { scan, walk, CAP } = require('./plain')

class Node {
  constructor (base, leaf) {
    this.base = base
    this.n = 0
    this.leaf = leaf
    this.refs = new Array(leaf ? CAP : CAP + 1).fill(undefined)
    this.prev = null
    this.next = null
  }
}

class NumTree {
  constructor () { this.clear() }

  clear () {
    this.pool = new Float64Array(CAP * 8)
    this.used = 0
    this.free = []
    this.size = 0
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
    const pool = this.pool
    let x = this.root
    while (!x.leaf) x = x.refs[upper(pool, x.base, x.n, key)]
    const i = lower(pool, x.base, x.n, key)
    return i < x.n && pool[x.base + i] === key ? x.refs[i] : undefined
  }

  insert (key, value) {
    if (this.root.n === CAP) {
      const root = this._node(false)
      root.refs[0] = this.root
      this._split(root, 0, key, true)
      this.root = root
    }
    let x = this.root; let last = true
    while (!x.leaf) {
      let i = upper(this.pool, x.base, x.n, key)
      if (x.refs[i].n === CAP) {
        this._split(x, i, key, last && i === x.n)
        if (key >= this.pool[x.base + i]) i++
      }
      last = last && i === x.n
      x = x.refs[i]
    }
    const pool = this.pool; const b = x.base; const refs = x.refs
    const i = lower(pool, b, x.n, key)
    if (i < x.n && pool[b + i] === key) return false
    for (let j = x.n; j > i; j--) { pool[b + j] = pool[b + j - 1]; refs[j] = refs[j - 1] }
    pool[b + i] = key
    refs[i] = value
    x.n++
    this.size++
    return true
  }

  _split (p, i, key, last) {
    const l = p.refs[i]; const r = this._node(l.leaf)
    const pool = this.pool; const lb = l.base; const rb = r.base
    const edge = last && key > pool[lb + CAP - 1]
    let h, sep
    if (l.leaf) {
      h = edge ? CAP - 1 : CAP >> 1
      for (let j = h; j < CAP; j++) { pool[rb + j - h] = pool[lb + j]; r.refs[j - h] = l.refs[j]; l.refs[j] = undefined }
      r.n = CAP - h
      sep = pool[rb]
      r.next = l.next; r.prev = l
      if (r.next) r.next.prev = r
      l.next = r
    } else {
      h = edge ? CAP - 2 : CAP >> 1
      sep = pool[lb + h]
      for (let j = h + 1; j < CAP; j++) pool[rb + j - h - 1] = pool[lb + j]
      for (let j = h + 1; j <= CAP; j++) { r.refs[j - h - 1] = l.refs[j]; l.refs[j] = undefined }
      r.n = CAP - h - 1
    }
    l.n = h
    for (let j = p.n; j > i; j--) { pool[p.base + j] = pool[p.base + j - 1]; p.refs[j + 1] = p.refs[j] }
    pool[p.base + i] = sep
    p.refs[i + 1] = r
    p.n++
  }

  delete (key) {
    const pool = this.pool
    const path = []; const at = []
    let x = this.root
    while (!x.leaf) { const i = upper(pool, x.base, x.n, key); path.push(x); at.push(i); x = x.refs[i] }
    const i = lower(pool, x.base, x.n, key)
    if (i === x.n || pool[x.base + i] !== key) return false
    const n = --x.n
    for (let j = i; j < n; j++) { pool[x.base + j] = pool[x.base + j + 1]; x.refs[j] = x.refs[j + 1] }
    x.refs[n] = undefined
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
    for (let j = i > 0 ? i - 1 : 0; j < p.n - 1; j++) pool[p.base + j] = pool[p.base + j + 1]
    for (let j = i; j < p.n; j++) p.refs[j] = p.refs[j + 1]
    p.refs[p.n--] = undefined
    while (!this.root.leaf && this.root.n === 0) { this.free.push(this.root.base); this.root = this.root.refs[0] }
  }

  _seek (key, above) {
    const pool = this.pool
    let x = this.root
    while (!x.leaf) x = x.refs[upper(pool, x.base, x.n, key)]
    return { leaf: x, i: above ? upper(pool, x.base, x.n, key) : lower(pool, x.base, x.n, key) }
  }

  range (b, out) { return scan(this, b, out) }
  walk (fn) { walk(this, fn) }
}

function lower (pool, b, n, key) {
  let lo = b; let hi = b + n
  while (lo < hi) { const m = (lo + hi) >> 1; if (pool[m] < key) lo = m + 1; else hi = m }
  return lo - b
}
function upper (pool, b, n, key) {
  let lo = b; let hi = b + n
  while (lo < hi) { const m = (lo + hi) >> 1; if (key < pool[m]) hi = m; else lo = m + 1 }
  return lo - b
}

module.exports = { NumTree }
