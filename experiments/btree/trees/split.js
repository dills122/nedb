'use strict'
// NeDB sorts by type first: undefined, null, number, string, boolean, date, array, object.
// So one sorted tree can just as well be a row of trees, each made for its own type of key.
// This turns trees that only know numbers or strings into a complete one
const { PlainTree } = require('./plain')
const SLOTS = 6

function slotOf (k) {
  if (typeof k === 'string') return 2
  if (typeof k === 'number') return k === k ? 1 : 0 // eslint-disable-line no-self-compare
  if (k === undefined || k === null) return 0
  if (typeof k === 'boolean') return 3
  if (Object.prototype.toString.call(k) === '[object Date]') return isNaN(k.getTime()) ? 5 : 4
  return 5
}

class SplitTree {
  constructor ({ compare, customStrings = false, numbers, strings }) {
    this.options = { compare, customStrings }
    this.numbers = numbers
    this.strings = customStrings ? null : strings
    this.slots = new Array(SLOTS).fill(null)
  }

  get size () { return this.slots.reduce((n, t) => n + (t ? t.size : 0), 0) }

  _make (slot) {
    const t = (slot === 1 || slot === 4) ? this.numbers() : slot === 2 && this.strings ? this.strings() : new PlainTree(this.options)
    this.slots[slot] = t
    return t
  }

  get (key) {
    const s = slotOf(key); const t = this.slots[s]
    return t === null ? undefined : t.get(s === 4 ? key.getTime() : key)
  }

  insert (key, value) {
    const s = slotOf(key)
    return (this.slots[s] || this._make(s)).insert(s === 4 ? key.getTime() : key, value)
  }

  delete (key) {
    const s = slotOf(key); const t = this.slots[s]
    return t === null ? false : t.delete(s === 4 ? key.getTime() : key)
  }

  range (b, out) {
    const lowName = '$gt' in b ? '$gt' : '$gte' in b ? '$gte' : null
    const highName = '$lte' in b ? '$lte' : '$lt' in b ? '$lt' : null
    const from = lowName ? slotOf(b[lowName]) : 0
    const to = highName ? slotOf(b[highName]) : SLOTS - 1
    for (let s = from; s <= to; s++) {
      const t = this.slots[s]
      if (t === null) continue
      const c = {}
      if (lowName && s === from) c[lowName] = s === 4 ? b[lowName].getTime() : b[lowName]
      if (highName && s === to) c[highName] = s === 4 ? b[highName].getTime() : b[highName]
      t.range(c, out)
    }
    return out
  }

  walk (fn) { for (const t of this.slots) if (t) t.walk(fn) }
  extraBytes () { return this.slots.reduce((n, t) => n + (t && t.extraBytes ? t.extraBytes() : 0), 0) }
  destroy () { for (const t of this.slots) if (t && t.destroy) t.destroy() }
}

module.exports = { SplitTree }
