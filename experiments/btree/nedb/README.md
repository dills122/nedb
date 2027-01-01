# Tree of Bee inside NeDB

What does a faster tree gain in real NeDB operations? [Tree of Bee](https://github.com/Shrimpworks/tree-of-bee) came out of these experiments. Nothing in the package uses it: this only measures.

## Short answer

With 100,000 documents and three indexes, inserting takes about half the time it takes with `sorted-btree`, updating and removing less than half, and finding one document about a third less. Ranges hardly change, because there NeDB mostly copies and checks the documents.


**10,000 documents** (microseconds per operation)

| | AVL | sorted-btree | the same, quick compare | tree-of-bee |
|---|---:|---:|---:|---:|
| insert one by one | 14.7 | 13.7 | 13.4 | 8.8 |
| insert all in one call | 9.5 | 8.5 | 8.3 | 5.7 |
| findOne by _id | 4.8 | 3.8 | 3.9 | 2.8 |
| findOne by email | 4.0 | 3.3 | 3.3 | 2.8 |
| find about 20 by age | 17.6 | 16.1 | 16.4 | 15.5 |
| update age by _id | 19.1 | 17.2 | 17.3 | 9.4 |
| remove by _id | 13.0 | 10.2 | 10.0 | 5.8 |
| open the database, per document | 11.8 | 10.3 | 10.5 | 8.8 |

**100,000 documents** (microseconds per operation)

| | AVL | sorted-btree | the same, quick compare | tree-of-bee |
|---|---:|---:|---:|---:|
| insert one by one | 20.3 | 17.7 | 17.3 | 9.4 |
| insert all in one call | 14.0 | 12.5 | 12.0 | 6.2 |
| findOne by _id | 7.2 | 6.1 | 5.8 | 3.7 |
| findOne by email | 6.2 | 5.4 | 5.0 | 3.7 |
| find about 20 by age | 28.7 | 25.8 | 25.0 | 24.4 |
| update age by _id | 28.4 | 26.8 | 25.8 | 11.6 |
| remove by _id | 18.7 | 17.7 | 17.0 | 8.0 |
| open the database, per document | 11.7 | 10.0 | 9.8 | 7.7 |

Medians of 5 rounds, Node 22.24, one cloud machine. In memory, except opening the database. Every document has an automatic `_id`, a unique email and an age that about 10 documents share, all three indexed.

- **Why it is more than the tree alone suggested:** in a real database the keys are spread through memory, between the documents. Every comparison with `sorted-btree` fetches one. Tree of Bee keeps the start of each key inside the tree, and rarely needs the key itself.
- **A quicker comparison isn't enough.** `sorted-btree` with text and numbers compared directly gains about 5%.

## Is it correct?

**NeDB's tests**, on the 3.0.0 branch at d9e49c2: all pass but one, which runs with and without a unique index. It wants the very same `Date` object back as a key, and Tree of Bee gives an equal one. NeDB doesn't use those keys.

**Random work on two databases**, `fuzz.js`: one with `sorted-btree`, one with Tree of Bee. Every answer, every error and the saved files were the same in about 360,000 operations, with values like `NaN`, invalid dates and nested lists. That includes runs in which Tree of Bee changes to its version for big trees after 20 keys. Without `compareObjects` it does find differences, so it notices them.

It needs Tree of Bee 0.2.0. NeDB counts NaN inside lists and objects as null, and `compareObjects` is there to let it.

**It also found a bug in NeDB itself**, with either tree: a unique index accepts both `Infinity` and `null`, and then the file can't be opened again, because both are saved as null. The same goes for `[undefined]` with `[null]`, and `{ p: undefined }` with `{}`. That is why some rounds end early.

## Run it

In a copy of NeDB 3.0.0, with `tree-of-bee` and `@seald-io/binary-search-tree` installed: rename `lib/tree.js` to `lib/tree-original.js`, put `tree-of-bee.js` and `quick-compare.js` in `lib/`, and `switch.js` there as `lib/tree.js`. Then:

```bash
NEDB_TREE=tree-of-bee npm test
NEDB_TREE=tree-of-bee node --expose-gc bench.js <that folder> 100000 >> results.jsonl
node table.js results.jsonl
node fuzz.js <NeDB folder> <NeDB folder with another tree> 1 60 1500
```
