'use strict'
// lib/tree.js of NeDB, with tree-of-bee inside instead of sorted-btree. Each key has a list of documents
const { TreeOfBee } = require('tree-of-bee')

const isDate = v => Object.prototype.toString.call(v) === '[object Date]'
// NeDB treats NaN and invalid dates as null, because that is what they are once saved
const toStored = key => Number.isNaN(key) || (typeof key === 'object' && key !== null && isDate(key) && Number.isNaN(key.getTime())) ? null : key

class SortedTree {
  constructor ({ unique = false, compareKeys }) {
    this.unique = unique
    this._compare = compareKeys
    // Lists and objects follow NeDB's own order, in which NaN inside them is null too
    this._tree = new TreeOfBee(null, { compareObjects: compareKeys })
  }

  insert (key, doc) {
    const stored = toStored(key)
    const docs = this._tree.get(stored)
    if (docs === undefined) this._tree.insert(stored, [doc])
    else if (this.unique) {
      const err = new Error(`Can't insert key ${JSON.stringify(key)}, it violates the unique constraint`)
      err.key = key
      err.errorType = 'uniqueViolated'
      throw err
    } else docs.push(doc)
  }

  delete (key, doc) {
    const stored = toStored(key)
    const docs = this._tree.get(stored)
    if (docs === undefined || !docs.includes(doc)) return
    const rest = docs.filter(d => d !== doc)
    if (rest.length > 0) this._tree.set(stored, rest)
    else this._tree.delete(stored)
  }

  search (key) { return this._tree.get(toStored(key)) || [] }

  betweenBounds (query) {
    const lower = this._tighterBound(query, '$gt', '$gte', 1)
    const upper = this._tighterBound(query, '$lt', '$lte', -1)
    const range = {}
    // For tree-of-bee an undefined bound is no bound. For NeDB it is the lowest key there is
    if (upper) {
      if (upper.key === undefined) return upper.inclusive && !(lower && (!lower.inclusive || lower.key !== undefined)) ? this.search(undefined).slice() : []
      range[upper.inclusive ? 'lte' : 'lt'] = upper.key
    }
    if (lower) {
      if (lower.key !== undefined) range[lower.inclusive ? 'gte' : 'gt'] = lower.key
      else if (!lower.inclusive) range.gte = null
    }
    const res = []
    for (const [, docs] of this._tree.range(range)) for (const doc of docs) res.push(doc)
    return res
  }

  // If both are given, the tighter one counts
  _tighterBound (query, exclusive, inclusive, direction) {
    const has = name => Object.prototype.hasOwnProperty.call(query, name)
    if (has(inclusive) && (!has(exclusive) || direction * this._compare(toStored(query[inclusive]), toStored(query[exclusive])) > 0)) {
      return { key: toStored(query[inclusive]), inclusive: true }
    }
    return has(exclusive) ? { key: toStored(query[exclusive]), inclusive: false } : null
  }

  executeOnEveryNode (fn) { this._tree.forEach((data, key) => { fn({ key, data }) }) }
  getNumberOfKeys () { return this._tree.size }
}

module.exports = SortedTree
