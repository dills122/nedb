/**
 * The sorted tree behind each index, which maps a key to the array of documents with that key
 * @module tree
 * @private
 */
const BTree = require('sorted-btree').default

// sorted-btree can't delete the key NaN, because it checks with !== that the key it deletes is still the same. So NaN is
// stored as this instead
const STORED_NAN = Symbol('NaN')
const toStored = key => Number.isNaN(key) ? STORED_NAN : key
const fromStored = key => key === STORED_NAN ? NaN : key

/**
 * @private
 */
class SortedTree {
  /**
   * @param {object} options
   * @param {boolean} [options.unique = false] Refuse a second document under the same key
   * @param {function(*, *): number} options.compareKeys Order of the keys, returning -1, 0 or 1
   */
  constructor ({ unique = false, compareKeys }) {
    this.unique = unique
    this._compare = (a, b) => compareKeys(fromStored(a), fromStored(b))
    this._tree = new BTree(undefined, this._compare)
  }

  /**
   * @param {*} key
   * @param {document} doc
   * @throws {Error} if the tree is unique and holds a document under this key. The tree is unchanged then.
   */
  insert (key, doc) {
    const stored = toStored(key)
    const docs = this._tree.get(stored)

    if (docs === undefined) this._tree.set(stored, [doc])
    else if (this.unique) {
      const err = new Error(`Can't insert key ${JSON.stringify(key)}, it violates the unique constraint`)
      err.key = key
      err.errorType = 'uniqueViolated'
      throw err
    } else docs.push(doc)
  }

  /**
   * @param {*} key
   * @param {document} [doc] Document of which all occurrences under the key are deleted. Without it, the whole entry is.
   */
  delete (key, doc) {
    const stored = toStored(key)

    if (doc !== undefined) {
      const docs = this._tree.get(stored)
      if (docs === undefined || !docs.includes(doc)) return

      const rest = docs.filter(d => d !== doc)
      // A new array, so that one which search returned earlier doesn't change. Not with `set`, which would also replace the
      // stored key by this one: equal, but another object than the one the tree holds in its inner nodes
      if (rest.length > 0) {
        this._tree.editRange(stored, stored, true, () => ({ value: rest }))
        return
      }
    }

    this._tree.delete(stored)
  }

  /**
   * @param {*} key
   * @return {document[]} The stored array itself, so that adding to it changes the tree, or an empty array
   */
  search (key) {
    return this._tree.get(toStored(key)) || []
  }

  /**
   * Get the documents with a key between bounds. A bound which is `undefined` is a bound too.
   * @param {object} query If both lower or both upper bounds are given, the tighter one counts
   * @param {*} [query.$gt]
   * @param {*} [query.$gte]
   * @param {*} [query.$lt]
   * @param {*} [query.$lte]
   * @return {document[]} Documents in the order of their keys
   */
  betweenBounds (query) {
    const lower = this._tighterBound(query, '$gt', '$gte', 1)
    const upper = this._tighterBound(query, '$lt', '$lte', -1)
    const res = []

    // Without a lowest key, or with undefined, which is the smallest one, this starts at the beginning
    for (const [key, docs] of this._tree.entries(lower?.key)) {
      if (lower && !lower.inclusive && this._compare(key, lower.key) === 0) continue
      if (upper) {
        const comparison = this._compare(key, upper.key)
        if (comparison > 0 || (comparison === 0 && !upper.inclusive)) break
      }
      for (const doc of docs) res.push(doc)
    }

    return res
  }

  /**
   * @param {object} query
   * @param {string} exclusive Name of the bound which excludes its key
   * @param {string} inclusive Name of the bound which includes it
   * @param {number} direction 1 for lower bounds, where the greater key is tighter, -1 for upper bounds
   * @return {?{key: *, inclusive: boolean}} The key as stored in the tree, or null without such a bound
   * @private
   */
  _tighterBound (query, exclusive, inclusive, direction) {
    const has = name => Object.prototype.hasOwnProperty.call(query, name)

    if (has(inclusive) && (!has(exclusive) || direction * this._compare(toStored(query[inclusive]), toStored(query[exclusive])) > 0)) {
      return { key: toStored(query[inclusive]), inclusive: true }
    }
    return has(exclusive) ? { key: toStored(query[exclusive]), inclusive: false } : null
  }

  /**
   * @param {function({key: *, data: document[]})} fn Called for every key, in order
   */
  executeOnEveryNode (fn) {
    this._tree.forEachPair((key, data) => { fn({ key: fromStored(key), data }) })
  }

  /**
   * @return {number}
   */
  getNumberOfKeys () {
    return this._tree.size
  }
}

module.exports = SortedTree
