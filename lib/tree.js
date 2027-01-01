/**
 * The sorted tree behind each index, which maps a key to the array of documents with that key
 * @module tree
 * @private
 */
const { TreeOfBee } = require('tree-of-bee')

/**
 * @private
 */
class SortedTree {
  /**
   * @param {object} options
   * @param {boolean} [options.unique = false] Refuse a second document under the same key
   * @param {function(*, *): number} options.compareKeys Order of the keys, returning -1, 0 or 1. It has to be that of NeDB,
   * which tree-of-bee has built in: it is only asked about lists, objects, bounds, and which keys are equal to null
   */
  constructor ({ unique = false, compareKeys }) {
    this.unique = unique
    this._compare = compareKeys
    // Without compareObjects, NaN and null would differ inside of lists and objects, and a unique index would accept both
    this._tree = new TreeOfBee(null, { compareObjects: this._compare })
  }

  /**
   * NaN and invalid dates are equal to null in NeDB's order, but not in that of tree-of-bee, so they are stored as null
   * @param {*} key
   * @return {*} The key as stored in the tree
   * @private
   */
  _toStored (key) {
    return this._compare(key, null) === 0 ? null : key
  }

  /**
   * @param {*} key
   * @param {document} doc
   * @throws {Error} if the tree is unique and holds a document under this key. The tree is unchanged then.
   */
  insert (key, doc) {
    const stored = this._toStored(key)
    const docs = this._tree.get(stored)

    if (docs === undefined) this._tree.insert(stored, [doc])
    else if (this.unique) {
      const err = new Error(`Can't insert key ${JSON.stringify(key)}, it violates the unique constraint`)
      err.key = key
      err.errorType = 'uniqueViolated'
      throw err
    } else docs.push(doc)
  }

  /**
   * Delete a document from the entry of a key, and the entry with it if nothing is left. Nothing happens if the document
   * is not under this key.
   * @param {*} key
   * @param {document} doc All its occurrences are deleted
   */
  delete (key, doc) {
    const stored = this._toStored(key)
    const docs = this._tree.get(stored)
    if (docs === undefined || !docs.includes(doc)) return

    const rest = docs.filter(d => d !== doc)
    // A new array, so that one which search returned earlier doesn't change
    if (rest.length > 0) this._tree.set(stored, rest)
    else this._tree.delete(stored)
  }

  /**
   * @param {*} key
   * @return {document[]} The stored array itself, so that adding to it changes the tree, or an empty array
   */
  search (key) {
    return this._tree.get(this._toStored(key)) || []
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
    const range = {}

    // Undefined is the lowest key, but for the range it means that there is no bound
    if (upper && upper.key === undefined) {
      const isIncluded = upper.inclusive && (!lower || (lower.inclusive && lower.key === undefined))
      return isIncluded ? this.search(undefined).slice() : []
    }
    if (upper) range[upper.inclusive ? 'lte' : 'lt'] = upper.key
    if (lower && lower.key !== undefined) range[lower.inclusive ? 'gte' : 'gt'] = lower.key
    else if (lower && !lower.inclusive) range.gte = null // The lowest key above undefined

    const res = []
    for (const [, docs] of this._tree.range(range)) {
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

    if (has(inclusive) && (!has(exclusive) || direction * this._compare(this._toStored(query[inclusive]), this._toStored(query[exclusive])) > 0)) {
      return { key: this._toStored(query[inclusive]), inclusive: true }
    }
    return has(exclusive) ? { key: this._toStored(query[exclusive]), inclusive: false } : null
  }

  /**
   * @param {function({key: *, data: document[]})} fn Called for every key, in order. Instead of a Date, it gets an equal one
   */
  executeOnEveryNode (fn) {
    this._tree.forEach((data, key) => { fn({ key, data }) })
  }

  /**
   * @return {number}
   */
  getNumberOfKeys () {
    return this._tree.size
  }
}

module.exports = SortedTree
