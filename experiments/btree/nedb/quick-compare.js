'use strict'
// sorted-btree as it is in NeDB, but text and numbers are compared directly. Only other types need the full comparison
const SortedTree = require('./tree-original.js')

module.exports = class extends SortedTree {
  constructor ({ unique, compareKeys }) {
    super({
      unique,
      compareKeys: (a, b) => {
        const t = typeof a
        // NaN isn't equal to itself, and has to go the long way
        if (t === typeof b && (t === 'string' || (t === 'number' && a === a && b === b))) return a < b ? -1 : a > b ? 1 : 0 // eslint-disable-line no-self-compare
        return compareKeys(a, b)
      }
    })
  }
}
