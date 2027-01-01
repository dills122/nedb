<img src="http://i.imgur.com/9O1xHFb.png" style="width: 25%; height: 25%; float: left;">

[![CI](https://github.com/dills122/nedb/actions/workflows/ci.action.yml/badge.svg?branch=master)](https://github.com/dills122/nedb/actions/workflows/ci.action.yml)
[![npm version](https://img.shields.io/npm/v/%40dills1220%2Fnedb)](https://www.npmjs.com/package/@dills1220/nedb)

## The JavaScript Database

This package is built on [nedb](https://github.com/louischatriot/nedb) by Louis
Chatriot and on [@seald-io/nedb](https://github.com/seald/nedb) by
[Seald](https://www.seald.io). Thank you to them, and to everyone who
contributed to these projects. This is an independent project, and neither of
them endorses it.

**NeDB is an embedded database for Node.js, Electron and browsers, written in
JavaScript only.** It keeps your documents in memory and, if you want, in a
file. You search them with a part of MongoDB's API. There is no server to run,
and no binary dependency.

## Installation

```
npm install @dills1220/nedb
```

```js
const Datastore = require('@dills1220/nedb')
```

In an ES module, use `import Datastore from '@dills1220/nedb'`.

TypeScript types are included. If you compile to CommonJS, switch on
`esModuleInterop`. With `"module": "nodenext"`, the types only work in files
which compile to CommonJS.

With Bower, `bower install dills122/nedb` gets you the files for browsers, in
`browser-version/out`.

### Runtime compatibility

- Version 3 needs Node.js 22.12.0 or newer. It is tested on Node.js 22.12, 24
  and 26.
- Version 1.9.2 is the last one for older versions of Node.js.
- Electron has to contain Node.js 22.12.0 or newer. We don't test it ourselves.
- The files for browsers need Chrome or Edge 85, Firefox 79, Safari 14, or
  newer. They are tested in Chromium.

Are you using version 2? See [Upgrading from 2.x](#upgrading-from-2x).

## Documentation

Every function that has to wait for something exists twice. The first one takes
a callback. The name of the second one ends in `Async`, and it returns a
promise:

```js
const db = new Datastore()

db.insert({ planet: 'Earth' }, (err, newDoc) => {
  if (err) console.error(err)
  else console.log(newDoc)
})

const newDoc = await db.insertAsync({ planet: 'Mars' })
```

They do the same. The examples below use the promises, and [`API.md`](./API.md)
describes all functions and options. NeDB runs your calls one at a time, in the
order you made them.

* [Creating/loading a database](#creatingloading-a-database)
* [Dropping a database](#dropping-a-database)
* [Persistence](#persistence)
  * [If a save fails](#if-a-save-fails)
  * [What can still be lost](#what-can-still-be-lost)
  * [Permissions of the datafile](#permissions-of-the-datafile)
  * [Serialization hooks](#serialization-hooks)
* [Warnings](#warnings)
* [Inserting documents](#inserting-documents)
* [Finding documents](#finding-documents)
  * [Basic querying](#basic-querying)
  * [Operators ($lt, $lte, $gt, $gte, $in, $nin, $ne, $exists, $regex)](#operators-lt-lte-gt-gte-in-nin-ne-exists-regex)
  * [Array fields](#array-fields)
  * [Logical operators $or, $and, $not, $where](#logical-operators-or-and-not-where)
  * [Sorting and paginating](#sorting-and-paginating)
  * [Projections](#projections)
* [Counting documents](#counting-documents)
* [Updating documents](#updating-documents)
* [Removing documents](#removing-documents)
* [Indexing](#indexing)
* [Browsers](#browsers)
  * [Using the same datastore in several tabs](#using-the-same-datastore-in-several-tabs)
  * [Bundling it yourself](#bundling-it-yourself)
* [React Native](#react-native)
* [Performance](#performance)
* [Upgrading from 2.x](#upgrading-from-2x)

### Creating/loading a database

A datastore is what MongoDB calls a collection. It can live in memory only, or
be saved in a file, the datafile.

```js
// In memory only. There is nothing to load
const db = new Datastore()
```

```js
// Saved in a file, which you load yourself
const db = new Datastore({ filename: 'path/to/datafile' })
await db.loadDatabaseAsync()
```

```js
// Saved in a file, and loaded right away
const db = new Datastore({
  filename: 'path/to/datafile',
  autoload: true,
  onload: err => {
    if (err) console.error('Loading failed', err)
  }
})
```

Loading creates the datafile, and its folder, if they don't exist. **Don't forget
to load:** until that has succeeded, all calls which search or change documents
wait.

- **Only open a datafile once at a time.** Every datastore has its own copy of the
  documents, so two datastores for one file, also in two programs, can delete what
  the other one saved. Only in browsers,
  [several tabs](#using-the-same-datastore-in-several-tabs) can share one.
- If loading fails, these calls keep waiting, and run after the next load which
  succeeds.
- With `autoload` and no `onload`, a failed load throws an uncaught exception.
  Catching `db.autoloadPromise` doesn't prevent that.
- You can load again at any time, to read a datafile which was changed by
  something else. If the file can't be read, is damaged, or violates a unique
  index, your datastore stays as it was. If only rewriting the file at the end
  fails, you get the error, and the datastore holds what was read.

If you need several collections, create one datastore for each of them:

```js
const db = {
  users: new Datastore({ filename: 'path/to/users.db', autoload: true }),
  robots: new Datastore({ filename: 'path/to/robots.db', autoload: true })
}
```

The options are:

* **filename**: path of the datafile. Without it, the datastore is in memory
  only. It can't end with a `~`, because NeDB uses `<datafile>~` while it
  rewrites the file.
* **inMemoryOnly** (default `false`): don't save anything, even if there is a
  `filename`.
* **autoload** (default `false`) and **onload**: see above.
* **timestampData** (default `false`): add the fields `createdAt` and
  `updatedAt` to all documents, and keep `updatedAt` up to date. If you insert a
  document which has these fields, it keeps its values.
* **corruptAlertThreshold** (default `0.1`): a number between 0 and 1. Loading
  fails if more than this part of the lines is damaged, or isn't from NeDB. With
  `0`, a single such line is enough. A last line which was only partly written
  doesn't count. See [What can still be lost](#what-can-still-be-lost).
* **compareStrings**: function which `sort` uses to compare two strings, for
  example `(a, b) => a.localeCompare(b)` for accented letters.
* **afterSerialization**, **beforeDeserialization** and
  **testSerializationHooks**: see [Serialization hooks](#serialization-hooks).
* **modes**: see [Permissions of the datafile](#permissions-of-the-datafile).

### Dropping a database

`dropDatabaseAsync` removes all documents and indexes, and the datafile. Calls
which were still waiting for the first load are forgotten.

```js
const fs = require('fs')

const db = new Datastore({ filename: 'path/to/datafile', autoload: true })
await db.insertAsync({ hello: 'world' })
await db.dropDatabaseAsync()
fs.existsSync('path/to/datafile') // false
```

It is best to create a new datastore after that. If you keep using the old one,
load it again first, even if it is in memory only. Indexes which you create or
remove after dropping count for that next load.

### Persistence

NeDB writes every change to the end of the datafile. To keep the file from
growing forever, it is compacted, which means rewritten with one line per
document. This happens every time you load the datastore. You can also do it
yourself:

```js
await db.compactDatafileAsync()

db.setAutocompactionInterval(60 * 60 * 1000) // Every hour. The minimum is 5 seconds
db.stopAutocompaction()
```

All other operations wait meanwhile, and most projects don't need more than the
compaction at loading. An interval keeps a Node.js program running until you stop
it. After every compaction, also the one at loading, the datastore emits the
event `compaction.done`.

A compaction writes a new file, has it flushed to the disk, and only then
replaces the datafile. If it is interrupted, the previous datafile is still
there.

#### If a save fails

If a change can't be written, for example because the disk is full, you get the
error, and the change is undone in memory. What was only partly written is cut off
from the datafile again. This is the same for `insert`, `update`, `remove`,
`ensureIndex` and `removeIndex`.

Searching still works then. That includes documents which have expired (see
`expireAfterSeconds` in [Indexing](#indexing)) and can't be removed from the
datafile: they are left out of the results, and a later search tries again to
remove them.

If your program stops in the middle of a save, the next load ignores a line which
was only partly written. If that save was for several documents, the ones whose
lines were complete are in the datastore, and the others aren't.

#### What can still be lost

- **Saves which the operating system hasn't written to the disk yet.** NeDB
  reports success as soon as the system has the data. That is enough if only your
  program crashes. But if the power fails, or the whole system crashes, the last
  saves can be gone. The system decides when it writes them. With the default
  settings of Linux, that is after about 30 seconds.
- **Damaged lines.** Up to the limit of `corruptAlertThreshold`, loading leaves
  them out without a warning, and removes them from the datafile.
- **Files which aren't datafiles.** NeDB refuses to load most of them, but some are
  emptied: any file with `corruptAlertThreshold: 1`, and a file with a single line
  and no line break at its end, if you use serialization hooks or if the line
  starts with `{` and isn't JSON.
- **What another program changes while your datastore is open.** NeDB doesn't
  notice it, and the next compaction replaces the file with what your datastore
  knows. If the other program has only written a part of a line, your next save is
  added to that line. NeDB reports success, but your save is lost with that line,
  or a small datafile can't be loaded anymore. So call `loadDatabaseAsync` after
  such a change, before you save anything.

#### Permissions of the datafile

When NeDB rewrites an existing datafile, it keeps the permissions of the file. It
also keeps the owner and the group, if it is allowed to. If it can't keep the
group, the new group only gets the permissions which everyone has.

A new datafile gets the permissions `0o644`, and a new folder `0o755`, less what
the umask of your program removes. You can choose others:

```js
const db = new Datastore({
  filename: 'path/to/datafile',
  modes: { fileMode: 0o600, dirMode: 0o700 }
})
```

Both are optional, and the umask applies to them, too. `fileMode` is used every
time the file is rewritten, which then belongs to the user who runs your program.
`dirMode` is only for folders which NeDB creates. On Windows, `modes` doesn't
work.

#### Serialization hooks

With these two functions, you can change every line before it is written to the
datafile, for example to encrypt it, and change it back when it is read:

```js
// Only to show how it works. Base64 doesn't protect anything
const db = new Datastore({
  filename: 'path/to/datafile',
  afterSerialization: line => Buffer.from(line).toString('base64'),
  beforeDeserialization: line => Buffer.from(line, 'base64').toString()
})
```

- You always need both, and each has to undo the other. They can return a
  promise.
- `afterSerialization` must not return a line break (`\n`). Such a save fails, and
  nothing is written.
- The first load tests them with random strings of 1 to 29 characters, before it
  touches the datafile. If you don't get the same string back, or if a hook fails,
  loading fails with an error. `testSerializationHooks: false` switches this test
  off.
- A datastore in memory only doesn't use them.

### Warnings

Some problems have no callback or promise to go to. The datastore emits them as
`warning` events:

```js
db.on('warning', ({ type, message, filename, operation, error, indexName }) => {
  console.warn(filename, type, message)
})
```

| `type` | What happened | Details |
|---|---|---|
| `unhandled-error` | A call failed, and you gave it no callback. Or an expired document couldn't be removed. | `operation`: the name of the function, or `expire`. `error`: the error |
| `index-dropped` | Loading left out an index which can't be used anymore. The message says why. Your documents are all there. | `indexName` |

If nobody listens, Node.js prints the message as a `NeDBWarning`, and browsers
print it with `console.warn`. A warning never stops your program.

`message` never contains values from your documents. `error` can, for example the
value which violates a unique index. Keep that in mind if you log it.

The functions ending in `Async` always give you the error through their promise.

### Inserting documents

A document is an object. Its fields can hold strings, numbers, booleans, dates,
`null`, arrays and other objects.

- Without an `_id`, the document gets one, with 16 letters and digits. An `_id`
  can't be changed later.
- Field names can't start with `$`, and can't contain a `.`.
- A field which is `undefined` isn't saved. MongoDB would make it `null`.
- `NaN`, `Infinity`, and dates which are invalid can't be saved as they are. They
  become `null` in the datafile, so they are `null` after loading. The same is
  true for `undefined` in an array.

```js
const doc = {
  hello: 'world',
  n: 5,
  today: new Date(),
  nedbIsAwesome: true,
  nothing: null,
  notToBeSaved: undefined,
  fruits: ['apple', 'orange', 'pear'],
  infos: { name: 'nedb' }
}

try {
  const newDoc = await db.insertAsync(doc)
  // newDoc is a copy of the document, with its _id
} catch (err) {
  // It wasn't inserted
}
```

You can also insert an array of documents. If one of them can't be inserted,
none of them is:

```js
await db.ensureIndexAsync({ fieldName: 'a', unique: true })

const newDocs = await db.insertAsync([{ a: 5 }, { a: 42 }])
// newDocs is an array with both documents and their _ids

try {
  await db.insertAsync([{ a: 1 }, { a: 2 }, { a: 1 }])
} catch (err) {
  // err.errorType is 'uniqueViolated', and nothing was inserted
}
```

### Finding documents

`findAsync` gives you all documents which match your query, and `findOneAsync`
only one of them. The result is a copy, so you can change it without changing the
datastore.

#### Basic querying

A query says which values the fields of a document should have. To look for a
field in a nested object or an array, use the dot notation. To look for a part of
a string, use a regular expression.

The following examples all use these documents:

```js
await db.insertAsync([
  { _id: 'id1', planet: 'Mars', system: 'solar', inhabited: false, satellites: ['Phobos', 'Deimos'] },
  { _id: 'id2', planet: 'Earth', system: 'solar', inhabited: true, humans: { genders: 2, eyes: true } },
  { _id: 'id3', planet: 'Jupiter', system: 'solar', inhabited: false },
  { _id: 'id4', planet: 'Omicron Persei 8', system: 'futurama', inhabited: true, humans: { genders: 7 } },
  { _id: 'id5', completeData: { planets: [{ name: 'Earth', number: 3 }, { name: 'Mars', number: 2 }, { name: 'Pluton', number: 9 }] } }
])
```

```js
// All planets in the solar system
await db.findAsync({ system: 'solar' })
// Mars, Earth and Jupiter. If nothing matches, you get an empty array

// All planets whose name contains 'ar'
await db.findAsync({ planet: /ar/ })
// Mars and Earth

// All inhabited planets in the solar system
await db.findAsync({ system: 'solar', inhabited: true })
// Earth

// A field in a nested object
await db.findAsync({ 'humans.genders': 2 })
// Earth

// A field of the objects in an array
await db.findAsync({ 'completeData.planets.name': 'Mars' })
// Document id5

await db.findAsync({ 'completeData.planets.name': 'Jupiter' })
// Nothing

// A field of one certain element of an array
await db.findAsync({ 'completeData.planets.0.name': 'Earth' })
// Document id5. With 'Mars', it would be nothing, since that is the second element

// A whole object. This isn't the same as the dot notation
await db.findAsync({ humans: { genders: 2 } })
// Nothing, because { genders: 2 } isn't equal to { genders: 2, eyes: true }

// All documents
await db.findAsync({})

// The same rules apply if you look for one document
await db.findOneAsync({ _id: 'id1' })
// Mars. If nothing matches, you get null
```

#### Operators ($lt, $lte, $gt, $gte, $in, $nin, $ne, $exists, $regex)

To compare values in another way, write `{ field: { $op: value } }`, where `$op`
is one of these:

* `$lt`, `$lte`: less than, less than or equal
* `$gt`, `$gte`: greater than, greater than or equal
* `$in`, `$nin`: one of these values, none of these values. `value` is an array
* `$ne`: not equal
* `$exists`: whether the document has the field. `value` is `true` or `false`
* `$regex`: matches this regular expression. You only need it together with
  another operator. MongoDB's `$options` doesn't exist, use the flags of the
  regular expression

```js
// $lt, $lte, $gt and $gte work on numbers, strings and dates
await db.findAsync({ 'humans.genders': { $gt: 5 } })
// Omicron Persei 8

// Strings are compared in the order of their characters
await db.findAsync({ planet: { $gt: 'Mercury' } })
// Omicron Persei 8

await db.findAsync({ planet: { $in: ['Earth', 'Jupiter'] } })
// Earth and Jupiter

await db.findAsync({ satellites: { $exists: true } })
// Mars

await db.findAsync({ planet: { $regex: /ar/, $nin: ['Jupiter', 'Earth'] } })
// Mars, because $nin leaves out Earth
```

#### Array fields

If a field holds an array, a query for an array has to match it exactly. Any other
query matches if at least one of the elements does. Two operators are only for
arrays:

* `$size`: the array has this length
* `$elemMatch`: at least one element matches this whole query

```js
// The whole array
await db.findAsync({ satellites: ['Phobos', 'Deimos'] })
// Mars

await db.findAsync({ satellites: ['Deimos', 'Phobos'] })
// Nothing

// One of the elements
await db.findAsync({ satellites: 'Phobos' })
// Mars. You get it with 'Deimos', too

// Also with operators
await db.findAsync({ satellites: { $lt: 'Amos' } })
// Nothing, since Phobos and Deimos both come after Amos

await db.findAsync({ satellites: { $in: ['Moon', 'Deimos'] } })
// Mars

await db.findAsync({ satellites: { $size: 2 } })
// Mars. $size only takes a number, not another operator

// One element which matches all conditions
await db.findAsync({ 'completeData.planets': { $elemMatch: { name: 'Earth', number: 3 } } })
// Document id5

await db.findAsync({ 'completeData.planets': { $elemMatch: { name: 'Earth', number: 5 } } })
// Nothing

// $elemMatch can contain operators
await db.findAsync({ 'completeData.planets': { $elemMatch: { name: 'Earth', number: { $gt: 2 } } } })
// Document id5
```

#### Logical operators $or, $and, $not, $where

* `$or` and `$and` take an array of queries: `{ $or: [query1, query2] }`
* `$not` takes a query: `{ $not: query }`
* `$where` takes a function. `this` is the document, and the function has to
  return `true` or `false`. An arrow function doesn't work, because it has no
  `this` of its own. Don't change the document in it

```js
await db.findAsync({ $or: [{ planet: 'Earth' }, { planet: 'Mars' }] })
// Earth and Mars

await db.findAsync({ $not: { planet: 'Earth' } })
// All documents except Earth

await db.findAsync({ $where: function () { return Object.keys(this).length > 4 } })
// Mars, Earth and Omicron Persei 8, which have more than 4 fields

// You can combine them with everything else
await db.findAsync({ $or: [{ planet: 'Earth' }, { planet: 'Mars' }], inhabited: true })
// Earth
```

#### Sorting and paginating

`findAsync`, `findOneAsync` and `countAsync` return a [`Cursor`](./API.md#Cursor).
It starts to search once you `await` it. Before that, you can add
[`sort`](./API.md#Cursor+sort), [`skip`](./API.md#Cursor+skip),
[`limit`](./API.md#Cursor+limit) and
[`projection`](./API.md#Cursor+projection). Without `sort`, you can't rely on
the order of the results.

```js
await db.findAsync({ system: 'solar' }).sort({ planet: 1 })
// Earth, Jupiter, Mars

// In reverse order
await db.findAsync({ system: 'solar' }).sort({ planet: -1 })
// Mars, Jupiter, Earth

// Leave out the first one, and take the next one
await db.findAsync({ system: 'solar' }).sort({ planet: 1 }).skip(1).limit(1)
// Jupiter

// First by one field, then by another
await db.findAsync({ system: 'solar' }).sort({ inhabited: 1, planet: -1 })
// Mars, Jupiter, Earth
```

With callbacks, leave out the callback of `find`, `findOne` or `count` to get the
cursor, and give it to `exec`:

```js
db.find({ system: 'solar' }).sort({ planet: 1 }).exec((err, docs) => {
  // docs are Earth, Jupiter and Mars
})
```

#### Projections

The second argument of `findAsync` and `findOneAsync` chooses the fields you get.
`{ a: 1, b: 1 }` gives you only the fields `a` and `b`, and `{ a: 0, b: 0 }` all
the others. You can't mix the two, except for `_id`, which you get unless you
leave it out.

```js
await db.findAsync({ planet: 'Mars' }, { planet: 1, system: 1 })
// [{ planet: 'Mars', system: 'solar', _id: 'id1' }]

await db.findAsync({ planet: 'Mars' }, { planet: 1, system: 1, _id: 0 })
// [{ planet: 'Mars', system: 'solar' }]

await db.findAsync({ planet: 'Mars' }, { planet: 0, system: 0, _id: 0 })
// [{ inhabited: false, satellites: ['Phobos', 'Deimos'] }]

// You can also set it on the cursor, and use the dot notation
await db.findOneAsync({ planet: 'Earth' }).projection({ planet: 1, 'humans.genders': 1 })
// { planet: 'Earth', humans: { genders: 2 }, _id: 'id2' }
```

### Counting documents

`countAsync` takes the same queries as `findAsync`:

```js
await db.countAsync({ system: 'solar' }) // 3
await db.countAsync({}) // 5
```

### Updating documents

[`db.updateAsync(query, update, options)`](./API.md#Datastore+updateAsync)
changes documents which match `query`. `update` is one of these:

* **a new document**, which replaces the one that was found. The `_id` stays the
  same.
* **modifiers**, which change certain fields: `$set`, `$unset`, `$inc`, `$min`,
  `$max`, and for arrays `$push`, `$pop`, `$addToSet`, `$pull`, `$each` and
  `$slice`. You can use the dot notation. A field which doesn't exist yet is
  created, but `$pop` and `$pull` fail if there is no array.

You can't use both at once. The options are:

* **multi** (default `false`): change all documents which match, not only one.
* **upsert** (default `false`): if nothing matches, insert a document. It is
  `update` if that has no modifiers. Otherwise, it is made from the values in
  `query`, changed by the modifiers.
* **returnUpdatedDocs** (default `false`): also return the changed documents.

The result is an object with these fields:

* **numAffected**: how many documents were updated or inserted.
* **upsert**: whether a document was inserted.
* **affectedDocuments**: the inserted document. Or, with `returnUpdatedDocs`, the
  updated document (`undefined` if nothing matched), or an array of them with
  `multi`. Otherwise `null`.

With `update`, the callback gets them as separate arguments: `(err, numAffected,
affectedDocuments, upsert)`.

Each of these examples starts from the planets above:

```js
// Replace a document
await db.updateAsync({ planet: 'Jupiter' }, { planet: 'Pluton' })
// { numAffected: 1, affectedDocuments: null, upsert: false }
// The document is { _id: 'id3', planet: 'Pluton' } now, without its other fields

// Change one field of several documents
await db.updateAsync({ system: 'solar' }, { $set: { system: 'solar system' } }, { multi: true })
// { numAffected: 3, affectedDocuments: null, upsert: false }

// Set fields of a nested object
await db.updateAsync({ planet: 'Mars' }, { $set: { 'data.satellites': 2, 'data.red': true } })
// Mars has the new field data: { satellites: 2, red: true }

// Replace a nested object. Without the dot notation, its other fields are gone
await db.updateAsync({ planet: 'Earth' }, { $set: { humans: { genders: 3 } } })
// humans is { genders: 3 } now, without eyes

// Remove a field
await db.updateAsync({ planet: 'Mars' }, { $unset: { satellites: true } })

// Only change a number if the new one is smaller. $max is the opposite
await db.updateAsync({ planet: 'Earth' }, { $min: { 'humans.genders': 1 } })

// Update a document, or insert it if it doesn't exist
await db.updateAsync({ planet: 'Pluton' }, { planet: 'Pluton', inhabited: false }, { upsert: true })
// Inserts { planet: 'Pluton', inhabited: false }

await db.updateAsync({ planet: 'Pluton' }, { $inc: { distance: 38 } }, { upsert: true })
// Inserts { planet: 'Pluton', distance: 38 }
```

Each of these examples starts from this document:

```js
await db.insertAsync({ _id: 'id6', fruits: ['apple', 'orange', 'pear'] })
```

```js
// $push adds an element at the end
await db.updateAsync({ _id: 'id6' }, { $push: { fruits: 'banana' } })
// ['apple', 'orange', 'pear', 'banana']

// $pop removes the last element with 1, and the first one with -1
await db.updateAsync({ _id: 'id6' }, { $pop: { fruits: 1 } })
// ['apple', 'orange']

// $addToSet adds an element if no equal one is there yet
await db.updateAsync({ _id: 'id6' }, { $addToSet: { fruits: 'apple' } })
// ['apple', 'orange', 'pear']

// $pull removes all elements which are equal to a value, or match a query
await db.updateAsync({ _id: 'id6' }, { $pull: { fruits: { $in: ['apple', 'pear'] } } })
// ['orange']

// $each adds several elements, with $push or $addToSet
await db.updateAsync({ _id: 'id6' }, { $push: { fruits: { $each: ['banana', 'orange'] } } })
// ['apple', 'orange', 'pear', 'banana', 'orange']

// $slice keeps only the first elements. With a negative number, it keeps the last ones
await db.updateAsync({ _id: 'id6' }, { $push: { fruits: { $each: ['banana'], $slice: 2 } } })
// ['apple', 'orange']
```

### Removing documents

[`db.removeAsync(query, options)`](./API.md#Datastore+removeAsync) removes one
document which matches, or all of them with `multi`. It returns how many it
removed.

```js
await db.removeAsync({ _id: 'id2' }) // 1
await db.removeAsync({ system: 'solar' }, { multi: true }) // 2, Mars and Jupiter
await db.removeAsync({}, { multi: true }) // 2, everything which was left
```

### Indexing

An index makes searching faster, and can make sure that a value only exists
once. There always is one on `_id`.

```js
// Find documents by their system faster
await db.ensureIndexAsync({ fieldName: 'system' })

// Each planet only once
await db.ensureIndexAsync({ fieldName: 'planet', unique: true, sparse: true })

try {
  await db.insertAsync({ planet: 'Earth' })
} catch (err) {
  // err.errorType is 'uniqueViolated'
  // err.key is 'Earth'
  // err.message is 'Can\'t insert key "Earth", it violates the unique constraint'
}

// An index over several fields
await db.ensureIndexAsync({ fieldName: ['system', 'inhabited'] })

// Remove indexes. Several fields can be in any order
await db.removeIndexAsync('system')
await db.removeIndexAsync(['inhabited', 'system'])
```

The options are:

* **fieldName** (required): the field. Use the dot notation for a field of a
  nested object, and an array for an index over several fields. The names can't
  contain a comma.
* **unique** (default `false`): refuse documents with a value which is already
  there. A missing field counts as a value, too, so only one document can be
  without it, unless the index is also `sparse`.
* **sparse** (default `false`): leave out documents which don't have the field.
* **expireAfterSeconds**: remove documents once the date in this field is more
  than this number of seconds ago.

Good to know:

- **Which searches are faster:** the ones for a string, number, boolean, date or
  `null` in the indexed field, and the ones with `$in`, `$lt`, `$lte`, `$gt` and
  `$gte`. Inside of `$or`, `$and` and `$not`, indexes aren't used.
- **Which index is used:** only one for each search. If the query has a value for
  several indexed fields, it is the one of the first field. Without such a field,
  it is an index over several fields, if the query has a value for each of them.
  `$in` comes after that, and then `$lt` and the others.
- **What to index:** fields which hold simple values, or arrays of them. An array
  is found by each of its elements, and with `unique`, no other document can have
  any of them. Don't use `unique` for fields which hold objects: the names of
  their fields don't count, so `{ a: 1 }` and `{ b: 1 }` are the same. Don't use it
  for fields which can hold `Infinity` either: it is saved as `null`, and next to
  another `null`, the datafile can't be loaded anymore.
- **Indexes are saved** in the datafile, and are there again after loading. You
  can still call `ensureIndexAsync` every time your program starts. If the
  datastore is loaded and has the index, nothing changes. To change its options,
  remove it and create it again.
- **You can create and remove indexes before loading.** Then nothing is written
  until you load, and loading saves the changes. If the datafile already has the
  index, the options of your call replace its options, and the ones which you leave
  out are off. If its documents violate a new unique index, loading fails. Only if
  the index is also sparse, and they share a date or an empty object, the index is
  left out instead, with the [warning](#warnings) `index-dropped`.

#### Documents which expire

```js
// Remove documents one hour after they were created
const db = new Datastore({ timestampData: true })
await db.ensureIndexAsync({ fieldName: 'createdAt', expireAfterSeconds: 3600 })

// Remove documents at the time which is in their field expirationDate
await db.ensureIndexAsync({ fieldName: 'expirationDate', expireAfterSeconds: 0 })
```

A search never returns a document which has expired. It removes the ones it comes
across, so an expired document can stay in the datafile until then. Documents
where the field is missing, or isn't a date, don't expire.

`expireAfterSeconds` only works for an index on a single field, and has no effect
on `_id`. You can add it to an index which exists, and it is still there after
loading.

### Browsers

The package contains two files for browsers, `nedb.js` and the smaller
`nedb.min.js`, in the folder `browser-version/out`. Load one of them, and use the
global `Nedb`:

```html
<script src="nedb.min.js"></script>
<script>
  const db = new Nedb({ filename: 'planets', autoload: true })

  db.insert({ planet: 'Earth' }, err => {
    db.find({}, (err, docs) => {
      console.log(docs)
    })
  })
</script>
```

Everything works as in Node.js, with these differences:

- With a `filename`, the documents are saved in the browser, under this name.
  [localforage](https://github.com/localForage/localForage) picks the place,
  which is IndexedDB in today's browsers.
- Every save writes all documents again, so saving takes longer the more you have.
- If the browser can't read or save, for example because the storage is full or
  blocked, you get the error, and the change is undone in memory.
- There are no permissions, so `modes` has no effect.

#### Using the same datastore in several tabs

Several tabs or windows of the same website can use the same `filename`. They
take turns when they load, save and drop, so one tab doesn't overwrite what
another one saved.

This needs the [Web Locks API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API).
Chrome 69, Edge 79, Firefox 96, Safari 15.4 and newer versions have it, but only
on pages from HTTPS, `localhost` or `file://`. All open tabs have to use version
2.1.0 or newer of this package. **Otherwise, changes can be lost without an
error.** Only use one datastore for each filename then, in one tab.

Each tab still works with its own copy of the documents:

- A tab only sees what the others saved after it has called `loadDatabaseAsync`
  again.
- If two tabs update the same document, the last one wins, for the whole document.
- **Don't use `compactDatafileAsync` or `setAutocompactionInterval`.** A
  compaction only writes what its own tab knows. So it deletes what the other tabs
  saved in the meantime, and it can bring back documents which another tab removed
  or dropped. Call `loadDatabaseAsync` instead. It compacts as well, and includes
  the changes of the other tabs.
- A unique index only looks at the documents of its own tab. If two tabs save the
  same value, loading fails from then on. Only use unique indexes if a single tab
  saves documents, or if the same value can't come from two tabs.
- A serialization hook must not wait until another datastore with the same
  `filename` has saved something. Both would wait forever.

#### Bundling it yourself

webpack, Vite and esbuild use the `browser` field of `package.json` to replace the
two files which need Node.js. You don't need any settings or polyfills for NeDB.

### React Native

Metro uses the `react-native` field of `package.json`. The documents are then
saved with
[@react-native-async-storage/async-storage](https://github.com/react-native-async-storage/async-storage),
which you have to install yourself. You don't need any polyfills.

Only use one datastore for each `filename` in your app. Two of them would
overwrite what the other one saved.

We only test this with a small replacement for AsyncStorage, not in a real app.

## Performance

NeDB is made for small datasets, and not for speed. But it is fast enough for
most of them. On a cloud machine with Node.js 22 and small documents, we measured:

* loading 100,000 documents: 0.7 seconds
* inserting one document: 0.15 milliseconds
* finding one of 10,000 documents by its `_id`: 0.003 milliseconds
* updating one of 10,000 documents by its `_id`: 0.15 milliseconds

All documents are kept in memory. 10,000 documents of 2 KB need about 20 MB, and
so do 100,000 documents of 90 bytes.

## Upgrading from 2.x

Version 3 has a new basis, which is @seald-io/nedb 4.1.2. The callbacks work as
before, and it opens the datafiles of all versions we published, except for some
with [damaged lines](#files).

These things have changed since version 2.1.0. The first ones are the most likely
to matter to you. If you use an older version, also see
[From 2.0.0 or older](#from-200-or-older).

#### Calls

- **A call which fails without a callback is reported.** Before, nobody heard of
  the error. Now there is a [warning](#warnings), which is printed if you don't
  listen to it.
- **The callback of `update` always gets four arguments** if it succeeds: `(null,
  numAffected, affectedDocuments, upsert)`. Where the last two were left out before,
  they are now `null` and `false`. This matters for code which counts arguments,
  such as `async.waterfall`. All other callbacks get the same arguments as before.
- **Deprecated:** `new Datastore('path/to/datafile')`, and the functions
  `compactDatafile`, `setAutocompactionInterval` and `stopAutocompaction` of
  `db.persistence`. They still work, but print a warning. Use `new Datastore({
  filename: 'path/to/datafile' })`, and call these functions on the datastore
  itself. `setAutocompactionInterval` now throws an error if you don't give it a
  number.
- **The option `nodeWebkitAppName` is gone.** It isn't even looked at, so your
  app would start with a new, empty datafile. Give the full path as `filename`:
  the file is in the folder `nedb-data` in the data folder of your app, which is
  `~/.config/<app>` on Linux, `~/Library/Application Support/<app>` on macOS and
  `%LOCALAPPDATA%\<app>` on Windows.
- Some error messages have other words. `errorType` is the same.

#### Indexes

- **The names of indexed fields can't contain a comma,** because a comma now
  separates the fields of an index over several fields. If your datafile has such
  an index, and a document has a field with this name, loading drops the index and
  reports it with the warning `index-dropped`. Your documents don't change, and
  searching still works, only slower.
- **`ensureIndex` and `removeIndex` don't write anything before you load.** They
  call back right away, and loading saves the changes.
- **A list given to `removeIndex`** now means an index over several fields, in any
  order. Before, `ensureIndex` and `removeIndex` took a list for the path to one
  field, so `['a', 'b']` was the same as `'a.b'`. An index which was created like
  that is loaded as `a.b`. But if version 2 has compacted the datafile since, it
  looks like an index over the two fields `a` and `b`, and is loaded as one.
- **A removed index can still refuse an insert** which you called right before
  `removeIndex`, without waiting for it.
- **`ensureIndex` and `removeIndex` never call back before they return.** Before,
  they did so in a datastore which is in memory only. With a datafile,
  `ensureIndex` did if the index existed or the call failed.

#### Documents

- **`NaN` and invalid dates count as equal to `null`** in sorting, in unique
  indexes and for `$addToSet`. They are saved as `null`, so this is what they were
  after loading anyway.
- **`remove` counts a document once** if its `_id` is an array. Before, it counted
  it once for each element.
- **`$size` needs a number.** `{ $size: '2' }` now finds nothing, without an error.

#### Files

- **Fewer damaged lines are accepted.** 1 of 9 lines, or 2 of 19, were within the
  limit of 10% before. Now they are above it, and loading fails. Lines of JSON
  which aren't from NeDB now count as damaged, too. To load such a datafile without
  these lines, set `corruptAlertThreshold` a little higher once, such as to `0.12`.
- **Serialization hooks are checked when you load.** Before, the constructor did
  that, and threw the error. Now `loadDatabase` gives you the error. Hooks can
  return promises, and a datastore in memory only doesn't check them. If a hook
  returns a line break, the save fails. Before, that document was lost.
- **The datafile keeps its permissions.** Before, loading and compacting made it
  readable for everyone, unless your umask prevented that. A new datafile now gets
  `0o644` and a new folder `0o755`, less the umask, where it was `0o666` and
  `0o777` before. See [Permissions of the datafile](#permissions-of-the-datafile).
- **If loading again fails, your datastore keeps its documents.** Before, it was
  empty after that. If only rewriting the datafile at the end fails, it holds what
  was read, and you get the error.

#### Code which goes deeper

- The files for browsers need [newer browsers](#runtime-compatibility), from 2020
  or later.
- `Datastore` is a class now. You can't call it without `new` anymore, also not
  as `Datastore.call(this)` in your own constructor. Use `class MyDatastore
  extends Datastore`.
- You can `await` a cursor now. So if an `async` function returns one, its caller
  gets the documents.
- Internal functions, such as `db.getCandidates`, have other names.

### From 2.0.0 or older

- **Documents can be deleted by the first search.** These versions lost
  `expireAfterSeconds` when they compacted the datafile, so documents stopped
  expiring. If your app gives this option to `ensureIndex` again, it works again,
  and the first search which comes across such documents deletes them. If you want
  to keep them, take the option out first.
- If a change can't be saved, it is now also [undone in memory](#if-a-save-fails).
- In browsers, you now get the errors of the storage, and
  [several tabs](#using-the-same-datastore-in-several-tabs) can share a datastore.

### Going back

Version 2.1.0 opens the datafiles of version 3. It only has problems with an index
over several fields, which it takes for an index on one field. If that index is
unique, it can't open the datafile, or it lets in documents which version 3 refuses
to load. So remove such indexes with `removeIndex` before you go back.

@seald-io/nedb 4.1.2 opens them as well, but deletes some documents without an
error: the ones whose `_id` is `0`, `''`, `false` or `null`. Without serialization
hooks, it also deletes the ones which contain the characters U+2028, U+2029 or
U+0085. If that is more than about 5% of all documents, it refuses to open the
datafile instead. It also forgets `expireAfterSeconds` when it loads.

## Contributing

If you find a bug, please
[open an issue](https://github.com/dills122/nedb/issues), best with a short script
which shows it.

Pull requests are welcome. Please open an issue first if it is a large one.

* One feature or fix for each pull request.
* Add tests, and run `npm run test:all`, `npm run lint` and `npm run test:typings`.
  The code style is [`standard`](https://standardjs.com/).
* If you change how something works, update this README and the JSDoc. Then run
  `npm run generateDocs:markdown`, which writes [`API.md`](./API.md).
* Don't include a new build of `browser-version/out`. It is made for each release.

## License

[MIT](LICENSE)
