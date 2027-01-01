/* eslint-env mocha */
const SortedTree = require('../lib/tree')
const { compareThings } = require('../lib/model')
const chai = require('chai')

const { assert } = chai

const createTree = (unique = false) => new SortedTree({ unique, compareKeys: compareThings })

const contentOf = tree => {
  const content = []
  tree.executeOnEveryNode(({ key, data }) => { content.push({ key, docs: data }) })
  return content
}

/**
 * Is it the very key which was stored, and not a later one which compares as equal? NaN and invalid dates are stored as
 * null, and instead of another Date, the tree gives an equal one
 */
const isStoredKey = (key, stored) => {
  if (compareThings(stored, null) === 0) return key === null
  if (stored instanceof Date) return key instanceof Date && key.getTime() === stored.getTime()
  return Object.is(key, stored)
}

/** What the tree should do, kept in a plain array sorted by key */
class SortedList {
  constructor (unique) {
    this.unique = unique
    this.entries = []
  }

  _position (key) {
    let low = 0
    let high = this.entries.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (compareThings(this.entries[middle].key, key) < 0) low = middle + 1
      else high = middle
    }
    const found = low < this.entries.length && compareThings(this.entries[low].key, key) === 0
    return { at: low, found }
  }

  insert (key, doc) {
    const { at, found } = this._position(key)
    if (!found) this.entries.splice(at, 0, { key, docs: [doc] })
    else if (this.unique) return false
    else this.entries[at].docs.push(doc)
    return true
  }

  delete (key, doc) {
    const { at, found } = this._position(key)
    if (!found) return
    const { docs } = this.entries[at]
    if (!docs.includes(doc)) return
    this.entries[at].docs = docs.filter(d => d !== doc)
    if (this.entries[at].docs.length === 0) this.entries.splice(at, 1)
  }

  search (key) {
    const { at, found } = this._position(key)
    return found ? this.entries[at].docs : []
  }

  betweenBounds (query) {
    const holds = {
      $gt: comparison => comparison > 0,
      $gte: comparison => comparison >= 0,
      $lt: comparison => comparison < 0,
      $lte: comparison => comparison <= 0
    }
    return this.entries
      .filter(({ key }) => Object.keys(query).every(op => holds[op](compareThings(key, query[op]))))
      .flatMap(({ docs }) => docs)
  }
}

describe('Tree', function () {
  for (const unique of [false, true]) {
    it(`Gives the same results as a sorted list, ${unique ? 'with' : 'without'} a unique constraint`, function () {
      let seed = 1
      const random = n => {
        seed = (seed * 48271) % 2147483647
        return seed % n
      }
      const createKey = () => [
        () => random(20000) - 10000,
        () => 'k' + random(20000).toString(36),
        () => new Date(random(20000)),
        () => ({ a: random(150), b: random(150) }),
        () => [random(150), random(150)],
        () => [null, undefined, true, false, NaN, new Date(NaN), '', 0, -0, [NaN], { a: NaN }, [], {}][random(13)]
      ][random(6)]()

      const tree = createTree(unique)
      const list = new SortedList(unique)
      const inserted = []
      let nextDoc = 0

      const insert = (key, doc) => {
        if (list.insert(key, doc)) {
          tree.insert(key, doc)
          inserted.push({ key, doc })
        } else assert.throws(() => tree.insert(key, doc), /unique constraint/)
      }
      const takeInserted = () => {
        const at = random(inserted.length)
        const taken = inserted[at]
        inserted[at] = inserted[inserted.length - 1]
        inserted.pop()
        return taken
      }
      const check = step => {
        assert.strictEqual(tree.getNumberOfKeys(), list.entries.length, `number of keys at step ${step}`)
        const content = contentOf(tree)
        assert.strictEqual(content.length, list.entries.length, `entries at step ${step}`)
        const wrong = content.findIndex(({ key, docs }, i) => {
          const { key: first, docs: expected } = list.entries[i]
          return !isStoredKey(key, first) ||
            docs.length !== expected.length || docs.some((doc, j) => doc !== expected[j])
        })
        assert.strictEqual(wrong, -1, `entry ${wrong} at step ${step}`)
      }

      while (list.entries.length < 2000) insert(createKey(), nextDoc++)

      for (let step = 0; step < 20000; step += 1) {
        // Phases which grow and shrink the tree, so that its nodes split and merge
        const inserts = Math.floor(step / 2500) % 2 === 0 ? 65 : 35
        const action = random(100)

        if (action < inserts) {
          // Sometimes a document which is in the tree already, maybe under the same key
          if (action < 5) {
            const { key, doc } = inserted[random(inserted.length)]
            insert(key, doc)
          } else insert(createKey(), nextDoc++)
        } else if (action < 90) {
          const { key, doc } = takeInserted()
          tree.delete(key, doc)
          list.delete(key, doc)
        } else {
          // A document which is not under this key
          const key = random(2) ? createKey() : inserted[random(inserted.length)].key
          tree.delete(key, -1)
          list.delete(key, -1)
        }

        assert.isAtLeast(list.entries.length, 1000)
        const key = random(2) ? createKey() : inserted[random(inserted.length)].key
        assert.sameOrderedMembers(tree.search(key), list.search(key), `search at step ${step}`)

        if (step % 500 === 0) {
          for (const lower of [[], ['$gt'], ['$gte'], ['$gt', '$gte']]) {
            for (const upper of [[], ['$lt'], ['$lte'], ['$lt', '$lte']]) {
              const query = {}
              for (const op of [...lower, ...upper]) query[op] = createKey()
              assert.sameOrderedMembers(tree.betweenBounds(query), list.betweenBounds(query), `bounds ${lower} ${upper} at step ${step}`)
            }
          }
          check(step)
        }
      }

      check('end')
    })
  }

  it('Refuses a second document under a unique key and keeps the first', function () {
    const tree = createTree(true)
    tree.insert({ a: 1 }, 'first')

    assert.throws(() => tree.insert({ a: 1 }, 'second'), 'Can\'t insert key {"a":1}, it violates the unique constraint')
    try {
      tree.insert({ a: 1 }, 'second')
    } catch (e) {
      assert.deepEqual(e.key, { a: 1 })
      assert.strictEqual(e.errorType, 'uniqueViolated')
    }

    assert.deepEqual(tree.search({ a: 1 }), ['first'])
    assert.strictEqual(tree.getNumberOfKeys(), 1)
  })

  it('An array returned by search doesn\'t change when a document is deleted', function () {
    const tree = createTree()
    tree.insert(1, 'first')
    tree.insert(1, 'second')
    const found = tree.search(1)

    tree.delete(1, 'first')

    assert.deepEqual(found, ['first', 'second'])
    assert.deepEqual(tree.search(1), ['second'])
  })

  it('Deletes all occurrences of a document under one key', function () {
    const tree = createTree()
    for (const doc of ['a', 'b', 'a']) tree.insert(1, doc)
    tree.insert(2, 'a')
    tree.insert(2, 'a')

    tree.delete(1, 'a')
    tree.delete(2, 'a')

    assert.deepEqual(contentOf(tree), [{ key: 1, docs: ['b'] }])
    assert.strictEqual(tree.getNumberOfKeys(), 1)
  })

  it('Deletes nothing if the document is not under the key, or without a document', function () {
    const tree = createTree()
    tree.insert(1, 'a')

    tree.delete(1, 'b')
    tree.delete(2, 'a')
    assert.deepEqual(tree.search(1), ['a'])

    tree.delete(1)
    tree.delete(1, undefined)
    assert.deepEqual(tree.search(1), ['a'])
  })

  it('Accepts undefined as key and as bound', function () {
    const tree = createTree()
    tree.insert(1, 'one')
    tree.insert(undefined, 'none')

    assert.deepEqual(tree.search(undefined), ['none'])
    assert.deepEqual(tree.betweenBounds({}), ['none', 'one'])
    assert.deepEqual(tree.betweenBounds({ $gt: undefined }), ['one'])
    assert.deepEqual(tree.betweenBounds({ $gte: undefined }), ['none', 'one'])
    assert.deepEqual(tree.betweenBounds({ $lt: undefined }), [])
    assert.deepEqual(tree.betweenBounds({ $lte: undefined }), ['none'])

    tree.delete(undefined, 'none')
    assert.deepEqual(contentOf(tree), [{ key: 1, docs: ['one'] }])
  })

  it('Holds NaN and null under one key, and deletes from it', function () {
    const tree = createTree()
    tree.insert(NaN, 'first')
    tree.insert(1, 'one')
    tree.insert(null, 'second')

    assert.deepEqual(tree.betweenBounds({ $gte: NaN }), ['first', 'second', 'one'])
    assert.deepEqual(tree.betweenBounds({ $gt: null }), ['one'])
    assert.deepEqual(contentOf(tree), [{ key: null, docs: ['first', 'second'] }, { key: 1, docs: ['one'] }])

    tree.delete(NaN, 'first')
    assert.deepEqual(tree.search(NaN), ['second'])
    tree.delete(NaN, 'second')
    assert.deepEqual(contentOf(tree), [{ key: 1, docs: ['one'] }])
  })

  it('Counts NaN and invalid dates as null, also inside of lists and objects', function () {
    const pairs = [[null, new Date(NaN)], [[null], [NaN]], [{ a: null }, { a: new Date(NaN) }]]

    for (const [first, second] of [...pairs, ...pairs.map(pair => pair.slice().reverse())]) {
      const tree = createTree(true)
      tree.insert(first, 'first')

      assert.throws(() => tree.insert(second, 'second'), /unique constraint/)
      assert.deepEqual(tree.search(second), ['first'])
      tree.delete(second, 'first')
      assert.strictEqual(tree.getNumberOfKeys(), 0)
    }
  })

  it('Calls nothing for the nodes of an empty tree', function () {
    const tree = createTree()

    assert.deepEqual(contentOf(tree), [])
    assert.deepEqual(tree.search(1), [])
    assert.deepEqual(tree.betweenBounds({ $gte: 1 }), [])
  })
})
