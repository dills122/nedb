'use strict'
// "Write C in JavaScript": the same trees as num.js and str.js, but the whole tree sits in one ArrayBuffer.
// There are no node objects. A node is a number, and its parts are found by calculating.
//  - one block of memory is read as decimals (keys) and as whole numbers (everything else) at the same time
//  - a node's keys and references lie side by side, and the garbage collector has nothing in there to look at
//  - 31 keys per node, and unused places hold Infinity, so searching always takes the same 5 steps, written out
//
// One node, 400 bytes:  31 keys | n, skip | 32 references | next, previous
const F = 50; const I = 100 // size of a node, in decimals and in whole numbers
const CAP = 31
const N = 62; const SKIP = 63; const REF = 64; const NEXT = 96; const PREV = 97
const { head } = require('./str')
const WORTH = 3

// How many keys are below `key` (or not above it, for upTo)? Two ways to write the same thing
const jump = {
  below (K, p, key) {
    const f = p
    if (K[p + 15] < key) p += 16
    if (K[p + 7] < key) p += 8
    if (K[p + 3] < key) p += 4
    if (K[p + 1] < key) p += 2
    if (K[p] < key) p += 1
    return p - f
  },
  upTo (K, p, key) {
    const f = p
    if (K[p + 15] <= key) p += 16
    if (K[p + 7] <= key) p += 8
    if (K[p + 3] <= key) p += 4
    if (K[p + 1] <= key) p += 2
    if (K[p] <= key) p += 1
    return p - f
  }
}
// Calculates with the outcome of the comparison instead of jumping on it, so there is nothing to guess wrong
const calc = {
  below (K, p, key) {
    const f = p
    p += +(K[p + 15] < key) << 4
    p += +(K[p + 7] < key) << 3
    p += +(K[p + 3] < key) << 2
    p += +(K[p + 1] < key) << 1
    p += +(K[p] < key)
    return p - f
  },
  upTo (K, p, key) {
    const f = p
    p += +(K[p + 15] <= key) << 4
    p += +(K[p + 7] <= key) << 3
    p += +(K[p + 3] <= key) << 2
    p += +(K[p + 1] <= key) << 1
    p += +(K[p] <= key)
    return p - f
  }
}
const { below, upTo } = process.env.FLAT_SEARCH === 'calc' ? calc : jump

class Flat {
  constructor () { this.clear() }

  clear () {
    this.used = 0
    this._room(8)
    this.freeNodes = []
    this.values = [] // by number; the leaves hold the numbers
    this.freeIds = []
    this.size = 0
    this.height = 0 // steps from the root to a leaf
    this.root = this._node()
  }

  _room (nodes) {
    const buffer = new ArrayBuffer(nodes * F * 8)
    const K = new Float64Array(buffer)
    if (this.K && this.used) K.set(this.K)
    this.K = K
    this.R = new Int32Array(buffer)
  }

  _node () {
    let x
    if (this.freeNodes.length) x = this.freeNodes.pop()
    else { if ((this.used + 1) * F > this.K.length) this._room(this.used * 2); x = this.used++ }
    this.K.fill(Infinity, x * F, x * F + CAP)
    const r = x * I
    this.R[r + N] = 0; this.R[r + SKIP] = 0; this.R[r + NEXT] = -1; this.R[r + PREV] = -1
    return x
  }

  _id (value) {
    if (this.freeIds.length) { const id = this.freeIds.pop(); this.values[id] = value; return id }
    this.values.push(value)
    return this.values.length - 1
  }

  // Moves the keys from position h on to a new node, and hangs that in the parent after child i.
  // Above the leaves, key h itself belongs to neither: the caller puts it in the parent
  _cut (p, i, leaf, h) {
    const l = this.R[p * I + REF + i]; const r = this._node()
    const K = this.K; const R = this.R
    const from = leaf ? h : h + 1
    const lf = l * F; const rf = r * F; const li = l * I + REF; const ri = r * I + REF
    for (let j = from; j < CAP; j++) { K[rf + j - from] = K[lf + j]; R[ri + j - from] = R[li + j] }
    if (!leaf) R[ri + CAP - from] = R[li + CAP]
    K.fill(Infinity, lf + h, lf + CAP)
    R[l * I + N] = h; R[r * I + N] = CAP - from; R[r * I + SKIP] = R[l * I + SKIP]
    if (leaf) {
      const next = R[l * I + NEXT]
      R[r * I + NEXT] = next; R[r * I + PREV] = l; R[l * I + NEXT] = r
      if (next >= 0) R[next * I + PREV] = r
    }
    const n = R[p * I + N]; const pf = p * F; const pi = p * I + REF
    for (let j = n; j > i; j--) { K[pf + j] = K[pf + j - 1]; R[pi + j + 1] = R[pi + j] }
    R[pi + i + 1] = r
    R[p * I + N] = n + 1
    return r
  }

  _put (x, i, k, value) {
    const id = this._id(value)
    const K = this.K; const R = this.R; const f = x * F; const r = x * I + REF; const n = R[x * I + N]
    for (let j = n; j > i; j--) { K[f + j] = K[f + j - 1]; R[r + j] = R[r + j - 1] }
    K[f + i] = k; R[r + i] = id
    R[x * I + N] = n + 1
    this.size++
    return id
  }

  // Removes entry i of a leaf. Gives true if that leaf is now empty and has to go
  _take (x, i) {
    const K = this.K; const R = this.R; const f = x * F; const r = x * I + REF
    const id = R[r + i]; const n = --R[x * I + N]
    this.values[id] = undefined
    this.freeIds.push(id)
    for (let j = i; j < n; j++) { K[f + j] = K[f + j + 1]; R[r + j] = R[r + j + 1] }
    K[f + n] = Infinity
    if (--this.size === 0) { this.clear(); return false }
    return n === 0
  }

  // Takes an empty leaf out of the tree. Gives the depth of the node that lost a child
  _drop (x, path, at) {
    const K = this.K; const R = this.R
    const next = R[x * I + NEXT]; const prev = R[x * I + PREV]
    if (prev >= 0) R[prev * I + NEXT] = next
    if (next >= 0) R[next * I + PREV] = prev
    this.freeNodes.push(x)
    let d = path.length - 1
    while (R[path[d] * I + N] === 0) this.freeNodes.push(path[d--])
    const p = path[d]; const i = at[d]; const f = p * F; const r = p * I + REF; const n = R[p * I + N]
    for (let j = i > 0 ? i - 1 : 0; j < n - 1; j++) K[f + j] = K[f + j + 1]
    for (let j = i; j < n; j++) R[r + j] = R[r + j + 1]
    K[f + n - 1] = Infinity
    R[p * I + N] = n - 1
    return d
  }

  _lower () { while (this.height > 0 && this.R[this.root * I + N] === 0) { this.freeNodes.push(this.root); this.root = this.R[this.root * I + REF]; this.height-- } }

  _edge (right) {
    const R = this.R
    let x = this.root
    for (let d = this.height; d > 0; d--) x = R[x * I + REF + (right ? R[x * I + N] : 0)]
    return x
  }

  range (b, out) {
    const low = '$gt' in b ? b.$gt : b.$gte; const high = '$lte' in b ? b.$lte : b.$lt
    if (low !== undefined && high !== undefined && low > high) return out
    let x, i, last, end
    if (low !== undefined) { x = this._seek(low, '$gt' in b); i = this.found } else { x = this._edge(false); i = 0 }
    if (high !== undefined) { last = this._seek(high, '$lte' in b); end = this.found } else { last = this._edge(true); end = this.R[last * I + N] }
    const R = this.R; const values = this.values
    for (;;) {
      const r = x * I; const stop = x === last ? end : R[r + N]
      for (; i < stop; i++) out.push(values[R[r + REF + i]])
      if (x === last) return out
      x = R[r + NEXT]; i = 0
      if (x < 0) return out
    }
  }

  walk (fn) {
    const R = this.R; const values = this.values
    for (let x = this._edge(false); x >= 0; x = R[x * I + NEXT]) for (let r = x * I + REF, end = r + R[x * I + N]; r < end; r++) fn(values[R[r]])
  }
}

class FlatNum extends Flat {
  get (key) {
    const K = this.K; const R = this.R
    let x = this.root
    for (let d = this.height; d > 0; d--) { let i = upTo(K, x * F, key); if (key === Infinity) i = R[x * I + N]; x = R[x * I + REF + i] }
    const i = below(K, x * F, key)
    return i < R[x * I + N] && K[x * F + i] === key ? this.values[R[x * I + REF + i]] : undefined
  }

  _child (x, key) { const i = upTo(this.K, x * F, key); return key === Infinity ? this.R[x * I + N] : i } // Infinity also counts the unused places

  _split (p, i, key, leaf, last) {
    const end = this.K[this.R[p * I + REF + i] * F + CAP - 1]
    const edge = last && key > end
    const h = leaf ? (edge ? CAP - 1 : 16) : (edge ? CAP - 2 : 15)
    const sep = this.K[this.R[p * I + REF + i] * F + h]
    this._cut(p, i, leaf, h)
    this.K[p * F + i] = sep
  }

  insert (key, value) {
    if (this.R[this.root * I + N] === CAP) {
      const root = this._node()
      this.R[root * I + REF] = this.root
      this._split(root, 0, key, this.height === 0, true)
      this.root = root; this.height++
    }
    let x = this.root; let last = true
    for (let d = this.height; d > 0; d--) {
      let i = this._child(x, key)
      if (this.R[this.R[x * I + REF + i] * I + N] === CAP) {
        this._split(x, i, key, d === 1, last && i === this.R[x * I + N])
        if (key >= this.K[x * F + i]) i++
      }
      last = last && i === this.R[x * I + N]
      x = this.R[x * I + REF + i]
    }
    const i = below(this.K, x * F, key)
    if (i < this.R[x * I + N] && this.K[x * F + i] === key) return false
    this._put(x, i, key, value)
    return true
  }

  delete (key) {
    const path = []; const at = []
    let x = this.root
    for (let d = this.height; d > 0; d--) { const i = this._child(x, key); path.push(x); at.push(i); x = this.R[x * I + REF + i] }
    const i = below(this.K, x * F, key)
    if (i >= this.R[x * I + N] || this.K[x * F + i] !== key) return false
    if (this._take(x, i)) { this._drop(x, path, at); this._lower() }
    return true
  }

  _seek (key, above) {
    let x = this.root
    for (let d = this.height; d > 0; d--) x = this.R[x * I + REF + this._child(x, key)]
    this.found = above ? this._child(x, key) : below(this.K, x * F, key)
    return x
  }
}

// Strings need two things that can't be in the block of memory: the keys by number, and the separators of each node above the leaves
class FlatStr extends Flat {
  clear () {
    this.keys = []
    this.seps = []
    this.prefix = ''
    super.clear()
  }

  get (key) {
    const K = this.K; const R = this.R
    let x = this.root; let skip = R[x * I + SKIP]; let h = head(key, skip)
    for (let d = this.height; d > 0; d--) {
      let i = upTo(K, x * F, h)
      if (i > 0 && K[x * F + i - 1] === h) i = this._tieAbove(x, i, key, h)
      x = R[x * I + REF + i]
      const s = R[x * I + SKIP]
      if (s !== skip) { skip = s; h = head(key, s) }
    }
    const n = R[x * I + N]
    let i = below(K, x * F, h)
    if (i >= n || K[x * F + i] !== h) return undefined
    let id = R[x * I + REF + i]
    if (this.keys[id] === key) return this.values[id]
    i = this._tieBelow(x, i, key, h)
    if (i >= n) return undefined
    id = R[x * I + REF + i]
    return this.keys[id] === key ? this.values[id] : undefined
  }

  // Above the leaves: i is after the last equal head. Compare the separators themselves to find the right place
  _tieAbove (x, i, key, h) {
    const seps = this.seps[x]
    let lo = below(this.K, x * F, h); let hi = i
    while (lo < hi) { const m = (lo + hi) >> 1; if (key < seps[m]) hi = m; else lo = m + 1 }
    return lo
  }

  // In a leaf: i is the first equal head
  _tieBelow (x, i, key, h, above) {
    const R = this.R; const keys = this.keys; const r = x * I + REF
    let lo = i; let hi = upTo(this.K, x * F, h)
    while (lo < hi) { const m = (lo + hi) >> 1; const k = keys[R[r + m]]; if (k < key || (above && k === key)) lo = m + 1; else hi = m }
    return lo
  }

  _child (x, key, h) { const i = upTo(this.K, x * F, h); return i > 0 && this.K[x * F + i - 1] === h ? this._tieAbove(x, i, key, h) : i }
  _place (x, key, h, above) { const i = below(this.K, x * F, h); return i < this.R[x * I + N] && this.K[x * F + i] === h ? this._tieBelow(x, i, key, h, above) : i }

  insert (key, value) {
    if (this.size === 0) this.prefix = key
    else if (!key.startsWith(this.prefix)) this._shrink(shared(key, this.prefix))
    if (this.R[this.root * I + N] === CAP) {
      const root = this._node()
      this.seps[root] = []
      this.R[root * I + SKIP] = this.prefix.length
      this.R[root * I + REF] = this.root
      this._split(root, 0, key, this.height === 0, undefined, undefined)
      this.root = root; this.height++
    }
    let x = this.root; let skip = this.R[x * I + SKIP]; let h = head(key, skip)
    let low, high
    for (let d = this.height; d > 0; d--) {
      const seps = this.seps[x]
      let i = this._child(x, key, h)
      if (this.R[this.R[x * I + REF + i] * I + N] === CAP) {
        this._split(x, i, key, d === 1, i > 0 ? seps[i - 1] : low, i < seps.length ? seps[i] : high)
        if (key >= seps[i]) i++
      }
      if (i > 0) low = seps[i - 1]
      if (i < seps.length) high = seps[i]
      x = this.R[x * I + REF + i]
      const s = this.R[x * I + SKIP]
      if (s !== skip) { skip = s; h = head(key, s) }
    }
    const i = this._place(x, key, h, false)
    if (i < this.R[x * I + N] && this.K[x * F + i] === h && this.keys[this.R[x * I + REF + i]] === key) return false
    this.keys[this._put(x, i, h, value)] = key
    return true
  }

  _split (p, i, key, leaf, low, high) {
    const l = this.R[p * I + REF + i]
    let h, sep
    if (leaf) {
      h = high === undefined && key > this.keys[this.R[l * I + REF + CAP - 1]] ? CAP - 1 : 16
      sep = this.keys[this.R[l * I + REF + h]]
    } else {
      h = high === undefined && key > this.seps[l][CAP - 1] ? CAP - 2 : 15
      sep = this.seps[l][h]
    }
    const r = this._cut(p, i, leaf, h)
    if (leaf) this.seps[r] = undefined
    else { this.seps[r] = this.seps[l].slice(h + 1); this.seps[l].length = h }
    this.seps[p].splice(i, 0, sep)
    this.K[p * F + i] = head(sep, this.R[p * I + SKIP])
    this._fit(l, leaf, low, sep)
    this._fit(r, leaf, sep, high)
  }

  _fit (x, leaf, low, high) {
    const max = low === undefined || high === undefined ? this.prefix.length : shared(low, high)
    const R = this.R; const skip = R[x * I + SKIP]
    if (skip <= max && max - skip < WORTH) return
    R[x * I + SKIP] = max
    for (let j = 0, n = R[x * I + N]; j < n; j++) this.K[x * F + j] = head(leaf ? this.keys[R[x * I + REF + j]] : this.seps[x][j], max)
  }

  _fitEdge (x, height, low, high, right) {
    for (let d = height; ; d--) {
      this._fit(x, d === 0, low, high)
      if (d === 0) return
      const seps = this.seps[x]; const n = seps.length
      if (right) { if (n) low = seps[n - 1]; x = this.R[x * I + REF + n] } else { if (n) high = seps[0]; x = this.R[x * I + REF] }
    }
  }

  _shrink (length) {
    this.prefix = this.prefix.slice(0, length)
    this._fitEdge(this.root, this.height, undefined, undefined, false)
    this._fitEdge(this.root, this.height, undefined, undefined, true)
  }

  delete (key) {
    const path = []; const at = []
    let x = this.root; let h = head(key, this.R[x * I + SKIP])
    for (let d = this.height; d > 0; d--) { const i = this._child(x, key, h); path.push(x); at.push(i); x = this.R[x * I + REF + i]; h = head(key, this.R[x * I + SKIP]) }
    const i = this._place(x, key, h, false)
    if (i >= this.R[x * I + N]) return false
    const id = this.R[x * I + REF + i]
    if (this.keys[id] !== key) return false
    this.keys[id] = undefined
    if (!this._take(x, i)) return true
    const d = this._drop(x, path, at)
    const p = path[d]; const seps = this.seps[p]; const s = at[d] > 0 ? at[d] - 1 : 0
    seps.splice(s, 1)
    let low, high
    for (let j = 0; j < d; j++) { const q = this.seps[path[j]]; if (at[j] > 0) low = q[at[j] - 1]; if (at[j] < q.length) high = q[at[j]] }
    this._fitEdge(this.R[p * I + REF + s], this.height - d - 1, s > 0 ? seps[s - 1] : low, s < seps.length ? seps[s] : high, at[d] > 0)
    this._lower()
    return true
  }

  _seek (key, above) {
    if (!key.startsWith(this.prefix)) { // before or after everything
      const x = this._edge(key > this.prefix)
      this.found = key > this.prefix ? this.R[x * I + N] : 0
      return x
    }
    let x = this.root; let h = head(key, this.R[x * I + SKIP])
    for (let d = this.height; d > 0; d--) { x = this.R[x * I + REF + this._child(x, key, h)]; h = head(key, this.R[x * I + SKIP]) }
    this.found = this._place(x, key, h, above)
    return x
  }
}

function shared (a, b) {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a.charCodeAt(i) === b.charCodeAt(i)) i++
  return i
}

module.exports = { FlatNum, FlatStr }
