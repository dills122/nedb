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
- The files for browsers need Chrome or Edge 80, Firefox 74, Safari 13.1, or
  newer. They are tested in Chromium.

Are you using version 2? See [Upgrading from 2.x](#upgrading-from-2x). The
[changelog](CHANGELOG.md) has the changes since 3.0.0.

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
  * [If the datafile is damaged](#if-the-datafile-is-damaged)
  * [If something else changes the datafile](#if-something-else-changes-the-datafile)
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
  * [Documents which expire](#documents-which-expire)
* [Browsers](#browsers)
  * [Using the same datastore in several tabs](#using-the-same-datastore-in-several-tabs)
  * [Bundling it yourself](#bundling-it-yourself)
* [React Native](#react-native)
* [Performance](#performance)
* [Upgrading from 2.x](#upgrading-from-2x)
  * [Going back](#going-back)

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

- **Only use one datastore for each `filename` at a time.** Every datastore has its
  own copy of the documents, so two of them, also in two programs, don't see what
  the other one saved. NeDB [notices that](#if-something-else-changes-the-datafile)
  and doesn't overwrite it, but this isn't a lock. Only in browsers,
  [several tabs](#using-the-same-datastore-in-several-tabs) can share one.
- If loading fails, these calls keep waiting, and run after the next load which
  succeeds.
- With `autoload` and no `onload`, a failed load throws an uncaught exception.
  Catching `db.autoloadPromise` doesn't prevent that.
- You can load again at any time, to read a datafile which was changed by
  something else. If the file can't be read, has too much damage, or violates a
  unique index, your datastore stays as it was.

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
  rewrites the file. If your program crashes or the disk fails right then, a file
  such as `<datafile>~k3Xd81Qz~` can be left, which you can delete. It contains your
  documents, and `dropDatabase` doesn't delete it.
* **inMemoryOnly** (default `false`): don't save anything, even if there is a
  `filename`.
* **autoload** (default `false`) and **onload**: see above.
* **timestampData** (default `false`): add the fields `createdAt` and
  `updatedAt` to all documents, and keep `updatedAt` up to date. If you insert a
  document which has these fields, it keeps its values.
* **corruptAlertThreshold** (default `0.1`): a number between 0 and 1. Loading
  fails if more than this part of the lines can't be read, not counting a last
  save which was cut short. With `0`, it also fails if lines were changed or are
  missing. See [If the datafile is damaged](#if-the-datafile-is-damaged).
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

[Copies of a damaged datafile](#if-the-datafile-is-damaged) stay there.

It is best to create a new datastore after that. If you keep using the old one,
load it again first, even if it is in memory only.

### Persistence

NeDB writes every change to the end of the datafile. To keep the file from
growing forever, it is compacted, which means rewritten with one line per
document. This happens when you load the datastore, unless the file is compact
already. You can also do it yourself:

```js
await db.compactDatafileAsync()

db.setAutocompactionInterval(60 * 60 * 1000) // Every hour. The minimum is 5 seconds
db.stopAutocompaction()
```

All other operations wait meanwhile, and most projects don't need more than the
compaction at loading. An interval keeps a Node.js program running until you stop
it. When a compaction or a load has ended and the datafile is compact, the
datastore emits the event `compaction.done`.

A compaction writes a new file, has it flushed to the disk, and only then
replaces the datafile. If it is interrupted, the previous datafile is still
there.

The datafile also contains checksums, so that loading can find damage. Each save
starts with a line such as `{"$$batch":["9a3f01c2","07be55d1"]}`, with one checksum
for each of its other lines. A compacted file has a line `{"$$block":[...]}` before
every 1,000 lines, or earlier if they are long.

You can still edit a datafile by hand while no program uses it. Loading keeps your
changes, but [warns](#warnings) you if lines were changed or removed. It is best to
do that right after a compaction: if the last lines of a save are missing, it looks
as if it was cut short, and all of it is left out.

#### If a save fails

If a change can't be written, for example because the disk is full, you get the
error, and the change is undone in memory. What was only partly written is cut off
from the datafile again.

If it can't be cut off either, the next save rewrites the whole datafile. If your
program ends before that, the save which has failed can be there again after
loading.

If another program has written to the file meanwhile, the part stays there, and
counts as [damage](#if-the-datafile-is-damaged). In a small file, that can be too much
for loading it. Then set `corruptAlertThreshold` to `1` once.

If your program stops in the middle of a save, the next load leaves out all of it,
with the [warning](#warnings) `incomplete-save`. So if you were saving several
documents at once, you never find only some of them. What was saved before stays.

#### If the datafile is damaged

Loading keeps every document it can read, also from a line which was changed. It
leaves out the lines it can't read, and emits the [warning](#warnings) `damaged`.
Check your documents then, and use a backup if some are missing or wrong.

With too much damage, loading fails with one of these errors, and the file stays as
it is:

- **`50% of the data file is corrupt`**: more lines can't be read than
  `corruptAlertThreshold` allows. Check that `filename` is the right file, and that
  your [hooks](#serialization-hooks) use the right key. Otherwise, use a backup, or
  set `corruptAlertThreshold` to `1` once, to load what can be read.
- **`The data file is damaged, and the given corruptAlertThreshold is 0`**: without
  this option, NeDB loads and repairs the file.
- **`The datafile is damaged, which can be the reason`**: a unique index refuses the
  documents, for example because a line is missing which had changed one of them. Use
  a backup, or correct the file by hand.

Before loading repairs a datafile which is damaged, or ends with an unfinished save,
it copies the file to a name such as `<datafile>.damaged-2027-01-01T14-54-56-446Z`,
with the time in UTC. The warning has this name as `copy`.

- **NeDB doesn't delete these copies.** Delete them when you don't need them
  anymore. They contain your documents, and are only encrypted if the datafile was.
  One whose name ends with `~` is incomplete, since your program was stopped
  meanwhile, so you can delete it.
- **If the file can't be copied and repaired**, for example because the disk is
  full, you can still search. But the datafile stays as it is, and `copy` is `null`.
  Every save tries again, without another warning, and fails until both work. If you
  move the datafile away, the next save writes a new one, with all documents which
  were loaded.
- **If the disk isn't the reason,** a document can be, for example because a field
  name was damaged into `.`. The error of each save says what is wrong. Once you
  remove this document, saves work again.
- In browsers and React Native, the copy is saved in the same place as the
  documents, under this name. To delete it there, call
  `await new Datastore({ filename: copy }).dropDatabaseAsync()`.

#### If something else changes the datafile

A datastore remembers how it left its datafile. If something else has changed the
file since, such as another program, or a second datastore with the same
`filename`, NeDB doesn't overwrite these changes:

- **Saves** are added to the end of the file. The first one emits the
  [warning](#warnings) `changed-elsewhere`.
- **`compactDatafileAsync`** fails, and the `errorType` of the error is
  `datafileChanged`. Automatic compactions are skipped, with the same warning. It is
  enough if another program only loads the file to read it, since that compacts it,
  too. So to compact, call `loadDatabaseAsync` in this case.
- If a save has to rewrite the datafile, since an earlier one
  [failed](#if-a-save-fails) or a [damaged file](#if-the-datafile-is-damaged)
  couldn't be repaired, it fails with this error, too, and nothing is changed.
- **Loading** reads the file again if it changes before the compaction at the end.
  After the third time, it succeeds without compacting or repairing the file, which
  counts as changed then. It emits the same warning.

This goes on until you choose what you want to keep:

- To continue with what is in the file, call `loadDatabaseAsync`. It has both your
  saves and the other changes. If both have saved the same document, the last one
  counts.
- To keep what is in memory, move the file away. The next save writes all of it to a
  new file.

If the datafile is missing or empty, the next save or compaction also writes
everything from memory again, with the warning. From then on, everything is as
always.

If something replaces the file by one with the same contents, for example by putting
back a backup, this isn't a change.

In browsers and React Native, some of this is different, since there
[other tabs](#using-the-same-datastore-in-several-tabs) may save, too. That gives no
warning. And if the datastore is gone, only the next save is written, with the
warning, since another tab can have dropped it.

#### What can still be lost

- **Saves which the operating system hasn't written to the disk yet.** NeDB
  reports success as soon as the system has the data. That is enough if only your
  program crashes. But if the power fails, or the whole system crashes, the last
  saves can be gone. With its default settings, Linux writes them after about 30
  seconds.
- **Damaged lines,** see [above](#if-the-datafile-is-damaged). In lines of an older
  version, which have no checksums until they are loaded once, NeDB only notices
  damage which makes them unreadable.
- **Lines of JSON which aren't from NeDB.** If a file has such lines, and at least
  one with an `_id`, loading removes them without a copy or a warning. So make sure
  that `filename` is a datafile.
- **What another program changes at the same moment.** NeDB looks for
  [other changes](#if-something-else-changes-the-datafile) right before it replaces
  the datafile, but this isn't a lock. What another program saves after that look, or
  while NeDB cuts off a save which has failed, can be lost.
- **Changes which keep the size of the datafile.** If an editor replaces one digit by
  another, and writes to the same file instead of a new one, NeDB doesn't notice it,
  and the next compaction overwrites it. So call `loadDatabaseAsync` after such a
  change, before you save anything.
- **Backups which are hard links.** Saves change the datafile itself, so a hard link
  to it changes, too. Make a copy instead.

#### Permissions of the datafile

Without `modes`, a new datafile gets the permissions `0o644`, and a new folder
`0o755`, less what the umask of your program removes. An existing datafile keeps
its permissions, and its owner and group if NeDB is allowed to keep them. You can
choose other permissions:

```js
const db = new Datastore({
  filename: 'path/to/datafile',
  modes: { fileMode: 0o600, dirMode: 0o700 }
})
```

Both are optional, and the umask applies to them, too. `fileMode` is used every
time the file is rewritten, which every load does then. `dirMode` is only used for
folders which NeDB creates. On Windows, `modes` doesn't work.

The [copy of a damaged datafile](#if-the-datafile-is-damaged) gets the permissions of
the datafile, but with a `fileMode` only those which that allows, too.

Your program also has to be allowed to create files in the folder of the datafile.
Otherwise loading fails with `EACCES` once there is something to compact, even if an
earlier start has worked.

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
- They get every line of the datafile, also those with indexes and
  [checksums](#persistence).
- `afterSerialization` must not return a line break (`\n`), or the save fails.
- With them, every load rewrites the datafile. So if you begin to encrypt it, and
  `beforeDeserialization` can read your old lines, too, nothing in it stays
  unencrypted after the next load, unless that emits the [warning](#warnings)
  `changed-elsewhere`.
- The first load tests them with random strings, before it touches the datafile.
  If the same string doesn't come back, loading fails with
  `beforeDeserialization is not the reverse of afterSerialization`.
  `testSerializationHooks: false` switches this test off.

### Warnings

Some problems have no callback or promise to go to. The datastore emits them as
`warning` events:

```js
db.on('warning', ({ type, message, filename, ...details }) => {
  console.warn(filename, type, message)
})
```

| `type` | What happened | Details |
|---|---|---|
| `unhandled-error` | A call failed, and you gave it no callback, so its error comes here. Or an expired document couldn't be removed. | `operation`: the name of the function, or `expire`. `error`: the error |
| `index-dropped` | Loading left out an index which can't be used anymore. The message says why. Your documents are all there. | `indexName` |
| `incomplete-save` | The end of the datafile is incomplete, for example after a crash or a power cut. If the last save wasn't written completely, loading left out all of it, or only its last line if an older version wrote it. Check which of your last changes are there before you make them again. | `copy`: the name of [the datafile as it was before](#if-the-datafile-is-damaged), or `null` if it couldn't be copied and repaired |
| `damaged` | Lines of the datafile were changed, can't be read or are missing. See [If the datafile is damaged](#if-the-datafile-is-damaged). | `count`: how many lines. `lines`: the first ten line numbers, as they were before loading. A missing line has the one of the line with its checksum. Lines which you have added can be among them. `copy`: as above |
| `changed-elsewhere` | [Something else has changed the datafile](#if-something-else-changes-the-datafile) while your datastore was open. This comes once until you load it again. Or the datafile was missing or empty. The message says which. | |

If nobody listens, Node.js prints `[type] NeDBWarning: message`. Browsers and React
Native print it without the type. A warning never stops your program.

`message` never contains values from your documents. `error` can, for example the
value which violates a unique index. Keep that in mind if you log it.

### Inserting documents

A document is an object, and anything else is refused. Its fields can hold strings,
numbers, booleans, dates, `null`, arrays and other objects.

- Without an `_id`, the document gets one, with 16 letters and digits. An `_id`
  can't be changed later, and can't be an empty array.
- Field names can't start with `$`, and can't contain a `.`. A field called
  `__proto__` is left out.
- Some values can't be saved in a datafile, so they are changed when you insert a
  document or update it. You get the changed document back, and it stays the same
  after loading:
  - A field which is `undefined` is left out. MongoDB would make it `null`.
  - `NaN`, `Infinity`, `-Infinity`, invalid dates, and `undefined` in an array become
    `null`. So a search for `Infinity` finds nothing, and an upsert with `Infinity` in
    its query inserts a new document each time.

  A datastore which is in memory only keeps these values.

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

  A path can go through objects and arrays, as in `a.b` and `list.0`. If it goes
  through anything else, such as a date or `null`, you get an error, and no document
  is changed. The same happens if the name in an array isn't a position, or is one
  more than 1,500,000 beyond its end. Only `$unset` does nothing then.

  If you want to use `$min` or `$max` on a field, leave it out at first: the first one
  creates it. Don't start with `Infinity`, which [becomes `null`](#inserting-documents).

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
- **Which index is used:** only one for each search. If your query has values for
  several fields with their own index, it is the one of the first such field in
  your query. An index over several fields is only used if there is no such field.
- **What to index:** fields which hold simple values, or arrays of them. An array
  is found by each of its elements, and with `unique`, no other document can have
  any of them.
- **Don't use `unique`** for fields which hold objects. The names of their fields
  don't count, so `{ a: 1 }` and `{ b: 1 }` are the same.
- **Indexes are saved** in the datafile, and are there again after loading. You
  can still call `ensureIndexAsync` every time your program starts. If the
  datastore is loaded and has the index, nothing changes. To change its options,
  remove it and create it again.
- **After loading, indexes change in the order of your calls,** also if you don't
  wait for them. So a new `unique` index never refuses an insert which you called
  before it. But if the documents violate the index, creating it fails.
- **You can create and remove indexes before loading.** They change right away, but
  inserts wait for the load. So a new `unique` index can refuse an insert which you
  called before it, also with `autoload`. Loading then saves the changes. If the
  datafile already has the index, your options replace all of its options. If the
  documents violate a new unique index, loading fails, and the datafile stays as it
  is. Only a `sparse` one can be left out instead, with a [warning](#warnings).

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

In a web worker, load it with `importScripts`. The files also work with
`require()` and with AMD, which then give you `Nedb` instead of a global.

Everything works as in Node.js, with these differences:

- With a `filename`, the documents are saved in the browser, under this name.
  [localforage](https://github.com/localForage/localForage) picks the place,
  which is IndexedDB in today's browsers.
- Every save writes all documents again, so saving takes longer the more you have.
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
- **To compact, call `loadDatabaseAsync`.** It includes the changes of the other tabs.
  `compactDatafileAsync` only writes what its own tab knows, so it fails with the
  `errorType` `datafileChanged` once another tab has saved something, or has loaded
  the datastore, since that compacts it, too. Automatic compactions are skipped then,
  with one [warning](#warnings) `changed-elsewhere`.
- If a tab drops the datastore, the others don't bring it back. What they save after
  that is the only thing in it, and the first of these saves emits this warning. Load
  again in these tabs, or close them.
- **Only use unique indexes if two tabs can't save the same value.** Each tab only
  checks its own copy, so both saves would succeed, and loading fails from then on.

#### Bundling it yourself

webpack, Vite, esbuild and Browserify use the `browser` field of `package.json` to
replace the two files which need Node.js. You don't need any settings or polyfills
for NeDB. webpack has to be version 5 or newer.

### React Native

Metro uses the `react-native` field of `package.json`. The documents are then
saved with
[@react-native-async-storage/async-storage](https://github.com/react-native-async-storage/async-storage),
which you have to install yourself. You don't need any polyfills.

We only test this with a small replacement for AsyncStorage, not in a real app.

## Performance

NeDB is made for small datasets, and not for speed. But it is fast enough for
most of them. On a cloud machine with Node.js 22 and small documents, we measured:

* loading 100,000 documents: 0.3 seconds
* inserting one document: 0.15 milliseconds
* finding one of 10,000 documents by its `_id`: 0.003 milliseconds
* updating one of 10,000 documents by its `_id`: 0.15 milliseconds

All documents are kept in memory. 10,000 documents of 2 KB need about 25 MB, and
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
  itself. `setAutocompactionInterval` now throws an error if you leave out the
  interval.
- **The option `nodeWebkitAppName` is gone.** It isn't even looked at, so your
  app would start with a new, empty datafile. Give the full path as `filename`:
  the file is in the folder `nedb-data` in the data folder of your app, which is
  `~/.config/<app>` on Linux, `~/Library/Application Support/<app>` on macOS and
  `%LOCALAPPDATA%\<app>` on Windows.
- **Bluebird's `promisifyAll` throws an error** for a datastore, since functions
  ending in `Async` exist now. Remove it, and use these. `updateAsync` gives you an
  object instead of a number.
- Some error messages have other words. `errorType` is the same.

#### Indexes

- **The names of indexed fields can't contain a comma.** Loading drops the index
  of such a field, with the [warning](#warnings) `index-dropped`. Your documents
  don't change, and searching still works, only slower.
- **A list of fields** now means an index over several fields. Before,
  `['a', 'b']` was the path `'a.b'`, so write that in `ensureIndex` and
  `removeIndex` if you used a list.
- **`ensureIndex` and `removeIndex` don't write anything before you load.** Loading
  saves the changes.
- **They never call back before they return.** Before, they sometimes did.
- **After loading, they take effect in the order of your calls.** Before, they
  changed the index right away.

#### Documents

- **Values which can't be saved are changed right away,** such as `Infinity` to
  `null`, and not only when you load the datafile again. See
  [Inserting documents](#inserting-documents).
- **What can't be saved at all is refused,** such as a document which is a string, or
  `$set: { 'createdAt.by': 'me' }` if `createdAt` is a date. Before, most of these
  calls succeeded, but what they changed was lost.
- **`NaN` and invalid dates count as equal to `null`** in sorting, in unique
  indexes and for `$addToSet`, also in a datastore which is in memory only.
- **`remove` counts a document once** if its `_id` is an array. Before, it counted
  it once for each element.
- **`$size` needs a number.** `{ $size: '2' }` now finds nothing, without an error.

#### Files

- **Fewer damaged lines are accepted.** 1 of 9 lines was within the limit of 10%
  before. Now it is above it, and loading fails. To load such a datafile without
  the damaged lines, set `corruptAlertThreshold` a little higher once, such as to
  `0.12`.
- **Serialization hooks are checked when you load.** So `loadDatabase` gives you
  the error. Before, the constructor threw it.
- **The datafile keeps its permissions.** Before, loading and compacting made it
  readable for everyone, unless your umask prevented that. The ones of a new
  datafile are stricter than before, see
  [Permissions of the datafile](#permissions-of-the-datafile).
- **If loading again fails, your datastore keeps its documents.** Before, it was
  empty after that.

#### Code which goes deeper

- The files for browsers need [newer browsers](#runtime-compatibility), from 2020
  or later.
- If you bundle NeDB with webpack, you need version 5 or newer.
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

First load each datafile once more with version 3.1.0. If its last save was cut short,
that leaves it out. Older versions would keep a part of it.

Versions 2.1.0 and 3.0.0 open the datafiles of version 3.1.0. They ignore the lines
with [checksums](#persistence), and leave them out when they rewrite the file. But
before you go back to 2.1.0, remove your indexes over several fields with
`removeIndex`. It would take each of them for an index on one field, and if that is
unique, loading can fail.

@seald-io/nedb 4.1.2 opens them as well, but refuses a file with fewer than 10 lines
if its last save was cut short. And it deletes some documents when it loads, without
an error:

- **Certain `_id`s, however many there are:** it deletes the documents whose `_id`
  is `0`, `''`, `false` or `null`. If several `_id`s are the same as text, such as
  `1` and `'1'`, it only keeps one of them.
- **Certain characters, without serialization hooks:** it deletes documents which
  contain U+2028, U+2029 or U+0085, or refuses the file if it is small.

It also forgets `expireAfterSeconds`.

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
