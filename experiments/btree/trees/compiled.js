'use strict'
// JavaScript side of the C trees. The tree stores a number per key, this side keeps the document that belongs to it
const fs = require('fs'); const path = require('path')
const dir = path.join(__dirname, '..', 'native', 'out')
const modules = {}
const wasm = name => modules[name] || (modules[name] = new WebAssembly.Module(fs.readFileSync(path.join(dir, name + '.wasm'))))

class Ids {
  constructor () { this.values = []; this.free = [] }
  get size () { return this.values.length - this.free.length }
  _add (value) { // the number for the next document
    if (this.free.length) { const id = this.free[this.free.length - 1]; this.values[id] = value; return id }
    this.values.push(value)
    return this.values.length - 1
  }

  _keep (ok) { // called after _add: was the key new?
    if (this.free.length) { const id = this.free[this.free.length - 1]; if (ok) this.free.pop(); else this.values[id] = undefined } else if (!ok) this.values.pop()
    return ok
  }

  _remove (id) { if (id < 0) return false; this.values[id] = undefined; this.free.push(id); return true }

  _has (b) {
    const low = '$gt' in b ? b.$gt : b.$gte; const high = '$lte' in b ? b.$lte : b.$lt
    return low === undefined || high === undefined || low <= high
  }
}

class WasmTree extends Ids {
  constructor (name) {
    super()
    this.x = new WebAssembly.Instance(wasm(name), {}).exports
    this.x.init()
    this.out = this.x.out() >>> 2
    this._view()
  }

  _view () { this.u32 = new Uint32Array(this.x.memory.buffer) }
  extraBytes () { return this.x.memory.buffer.byteLength }

  _copy (fn) {
    const values = this.values; const at = this.out
    for (;;) {
      const n = this.x.fill()
      const u32 = this.u32
      for (let i = 0; i < n; i++) fn(values[u32[at + i]])
      if (n < 1024) return
    }
  }

  range (b, out) {
    if (!this._has(b)) return out
    if (this.u32.length === 0) this._view()
    this.x.all()
    this._ends(b)
    const values = this.values; const at = this.out
    for (;;) {
      const n = this.x.fill()
      const u32 = this.u32
      for (let i = 0; i < n; i++) out.push(values[u32[at + i]])
      if (n < 1024) return out
    }
  }

  walk (fn) { if (this.u32.length === 0) this._view(); this.x.all(); this._copy(fn) }
}

class WasmNum extends WasmTree {
  get (key) { const id = this.x.get(key); return id < 0 ? undefined : this.values[id] }
  insert (key, value) { return this._keep(this.x.insert(key, this._add(value)) === 1) }
  delete (key) { return this._remove(this.x.delete(key)) }
  _ends (b) {
    if ('$gt' in b) this.x.from(b.$gt, 1); else if ('$gte' in b) this.x.from(b.$gte, 0)
    if ('$lte' in b) this.x.to(b.$lte, 1); else if ('$lt' in b) this.x.to(b.$lt, 0)
  }
}

class WasmStr extends WasmTree {
  constructor (name) { super(name); this.room = 0; this.key = 0; this._room(64) }
  _view () { super._view(); this.u8 = new Uint8Array(this.x.memory.buffer) }
  _room (bytes) { this.key = this.x.room(bytes); this.room = bytes; this._view() }

  // Puts the string in WebAssembly's memory, gives the number of bytes
  _put (s) {
    const n = s.length
    if (n * 3 > this.room) this._room(n * 3)
    else if (this.u8.length === 0) this._view() // the memory grew, and the old view is empty
    const u8 = this.u8; const at = this.key
    let j = at
    for (let i = 0; i < n; i++) {
      const c = s.charCodeAt(i)
      if (c < 255) u8[j++] = c
      else { u8[j++] = 255; u8[j++] = c >> 8; u8[j++] = c & 255 }
    }
    return j - at
  }

  get (key) { const id = this.x.get(this._put(key)); return id < 0 ? undefined : this.values[id] }
  insert (key, value) { return this._keep(this.x.insert(this._put(key), this._add(value)) === 1) }
  delete (key) { return this._remove(this.x.delete(this._put(key))) }
  _ends (b) {
    if ('$gt' in b) this.x.from(this._put(b.$gt), 1); else if ('$gte' in b) this.x.from(this._put(b.$gte), 0)
    if ('$lte' in b) this.x.to(this._put(b.$lte), 1); else if ('$lt' in b) this.x.to(this._put(b.$lt), 0)
  }
}

class NativeTree extends Ids {
  constructor (name) { super(); this.x = require(path.join(dir, name + '.node')); this.id = this.x.create() }
  extraBytes () { return this.x.bytes(this.id) }
  destroy () { this.x.destroy(this.id) }
  get (key) { const id = this.x.get(this.id, key); return id < 0 ? undefined : this.values[id] }
  insert (key, value) { return this._keep(this.x.insert(this.id, key, this._add(value)) === 1) }
  delete (key) { return this._remove(this.x.delete(this.id, key)) }
  _copy (out, fn) {
    const values = this.values; const ids = this.x.out
    for (;;) {
      const n = this.x.fill(this.id)
      if (out) for (let i = 0; i < n; i++) out.push(values[ids[i]])
      else for (let i = 0; i < n; i++) fn(values[ids[i]])
      if (n < 1024) return out
    }
  }

  range (b, out) {
    if (!this._has(b)) return out
    const x = this.x; const t = this.id
    x.all(t)
    if ('$gt' in b) x.from(t, b.$gt, 1); else if ('$gte' in b) x.from(t, b.$gte, 0)
    if ('$lte' in b) x.to(t, b.$lte, 1); else if ('$lt' in b) x.to(t, b.$lt, 0)
    return this._copy(out)
  }

  walk (fn) { this.x.all(this.id); this._copy(null, fn) }
}

module.exports = { WasmNum, WasmStr, NativeTree }
