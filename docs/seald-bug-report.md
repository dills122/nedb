# Problems we found in @seald-io/nedb 4.1.2

Version 3 of [`@dills1220/nedb`](https://github.com/dills122/nedb) is built on
your `@seald-io/nedb` 4.1.2. Thank you for that work. It gave us promises, types,
indexes over several fields and loading large files, all at once.

While we adapted it, we compared it with our previous version and tested what
happens when something goes wrong. This is what we found, in case it is useful to
you. Our own version 2.1.0 had some of these problems as well. We mark those with
"also in 2.1.0".

Every script below shows one problem. To run them, install
`@seald-io/nedb@4.1.2` in an empty folder, save the script there as a `.mjs` file,
and delete `test.db` before the next one. We ran them with Node.js 22 on Linux.
What "should be" printed is what our version 3.0.0 prints. All our changes are in
its `lib/` and `browser-version/lib/`, under the MIT license, and you are welcome
to take whatever helps.

## Documents are lost

### 1. An `_id` of `0`, `''` or `false` is gone after loading

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
await db.insertAsync([{ _id: 0 }, { _id: '' }, { _id: false }, { _id: 'a' }])
await db.loadDatabaseAsync()
console.log(await db.countAsync({}))
```

Prints `1`, should be `4`.

**Cause:** `treatRawData` and `treatRawStreamAsync` check `if (doc._id)`.
**Our solution:** check whether the line has an `_id` at all.

### 2. The `_id`s `1` and `'1'` are taken for the same

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
await db.insertAsync([{ _id: 1 }, { _id: '1' }])
console.log((await db.findAsync({ _id: { $in: [1, '1'] } })).length)
await db.loadDatabaseAsync()
console.log(await db.countAsync({}))
```

Prints `1 1`, should be `2 2`.

**Cause:** the documents are collected in an object, whose keys are always
strings, both while loading and for `$in`. **Our solution:** while loading, a
`Map` with keys which contain the type, and for `$in`, a `Set` of the documents.

### 3. Text with U+2028, U+2029 or U+0085 is gone after loading

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
for (let i = 0; i < 30; i++) await db.insertAsync({ _id: i + 1 })
await db.insertAsync({ _id: 'a', text: 'one\u2028two' })
await db.loadDatabaseAsync()
console.log(await db.countAsync({}))
```

Prints `30`, should be `31`. In a small datafile, loading fails instead, because
two damaged lines are more than 10%.

**Cause:** `byline` splits lines at these characters, and `JSON.stringify` doesn't
escape them. **Our solution:** split at `\n` only. We don't use `readline` of
Node.js, since it also splits at a single `\r`, which a serialization hook may
return.

### 4. A failed load empties the datastore, and the next compaction the datafile

Also in 2.1.0.

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
await db.insertAsync([{ _id: 1 }, { _id: 2 }])
fs.appendFileSync('test.db', 'not a document\n')
await db.loadDatabaseAsync().catch(() => {}) // Fails, since 33% are damaged
await db.compactDatafileAsync()
console.log(fs.readFileSync('test.db', 'utf8').includes('"_id":1'))
```

Prints `false`, should be `true`.

**Cause:** `loadDatabaseAsync` empties the indexes before it reads the file. The
same happens if the file can't be read, or violates a unique index. **Our
solution:** build the new indexes next to the old ones, and only swap them when
all of them are filled.

### 5. Calls from before and after loading overlap

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db' })
const inserts = Array.from({ length: 200 }, (_, i) => db.insertAsync({ _id: i + 1 }))
await db.loadDatabaseAsync()
await db.compactDatafileAsync()
await Promise.all(inserts)
console.log(fs.readFileSync('test.db', 'utf8').split('\n').filter(Boolean).length)
```

Prints fewer than 200, mostly between 190 and 199, should be `200`. All inserts
were confirmed.

**Cause:** in `processBuffer` of `lib/executor.js`, `this.queue.waterfall(() =>
this.buffer.guardian)` returns a function which is never called, so the queue
doesn't wait for the buffer. **Our solution:** a single queue. Calls which
need a loaded datastore keep their place in it until loading has succeeded.

### 6. `dropDatabase` leaves `test.db~`, and loading brings its documents back

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db' })
await db.loadDatabaseAsync()
fs.writeFileSync('test.db~', '{"_id":1}\n') // As a compaction leaves it if it fails at the end
await db.dropDatabaseAsync()
await db.loadDatabaseAsync()
console.log(await db.countAsync({}))
```

Prints `1`, should be `0`.

**Our solution:** delete both files, `test.db~` first.

### 7. A failed `ensureIndex` still removes expired documents

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.insertAsync([{ at: new Date(0) }, { at: new Date(0) }])
await db.ensureIndexAsync({ fieldName: 'at', unique: true, expireAfterSeconds: 60 }).catch(() => {})
console.log((await db.findAsync({})).length)
```

Prints `0`, should be `2`.

**Cause:** `ttlIndexes` is set before the index is built. **Our solution:** set it
once the index is built and saved.

### 8. Any error while looking for the datafile means that there is none

Also in 2.1.0.

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
fs.writeFileSync('test.db', '{"_id":1}\n')
fs.promises.access = async () => { throw Object.assign(new Error('I/O error'), { code: 'EIO' }) }
await new Datastore({ filename: 'test.db' }).loadDatabaseAsync().catch(() => {})
console.log(fs.statSync('test.db').size > 0)
```

Prints `false`, should be `true`.

**Cause:** `existsAsync` returns `false` for every error, and
`ensureDatafileIntegrityAsync` then writes an empty file. **Our solution:** only
`ENOENT` means that the file is missing. Loading fails with any other error.

### 9. The first document is gone if the file starts with a byte order mark

Some editors on Windows add one. Also in 2.1.0.

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const lines = Array.from({ length: 20 }, (_, i) => `{"_id":${i + 1}}\n`)
fs.writeFileSync('test.db', '\uFEFF' + lines.join(''))
const db = new Datastore({ filename: 'test.db' })
await db.loadDatabaseAsync()
console.log(await db.countAsync({}))
```

Prints `19`, should be `20`.

**Our solution:** ignore the mark.

### 10. Serialization hooks which don't fit together, or return a line break

You removed the check of the hooks in 4.1.0. Without it, a mistake in them is only
noticed when the documents can't be read anymore:

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({
  filename: 'test.db',
  corruptAlertThreshold: 1,
  afterSerialization: line => Buffer.from(line).toString('hex'),
  beforeDeserialization: line => Buffer.from(line, 'base64').toString()
})
try {
  await db.loadDatabaseAsync()
  await db.insertAsync({ _id: 1 })
  await db.loadDatabaseAsync()
  console.log(await db.countAsync({}))
} catch (err) {
  console.log('error')
}
```

Prints `0`, should be `error`.

**Our solution:** check them at the start of the first load, which also works for
hooks with promises. `testSerializationHooks: false` switches the check off.

A hook can also fit, but return a line break, as base64 with lines of 76
characters does. Also in 2.1.0.

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({
  filename: 'test.db',
  corruptAlertThreshold: 1,
  afterSerialization: line => line.replace(/,/g, ',\n'),
  beforeDeserialization: line => line.replace(/,\n/g, ',')
})
await db.loadDatabaseAsync()
try {
  await db.insertAsync({ a: 1, b: 2 })
  await db.loadDatabaseAsync()
  console.log(await db.countAsync({}))
} catch (err) {
  console.log('error')
}
```

Prints `0`, should be `error`.

**Our solution:** the save fails.

### 11. Two equal objects in an array hide another document

Also in 2.1.0. The document is still in the datafile, and is found again after
loading.

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.ensureIndexAsync({ fieldName: 'a' })
await db.insertAsync([{ _id: 1, a: [{ b: 1 }, { b: 1 }] }, { _id: 2, a: [{ b: 1 }] }])
await db.removeAsync({ _id: 1 })
console.log((await db.findAsync({ a: { $in: [{ b: 1 }] } })).length)
```

Prints `0`, should be `1`.

**Cause:** the index has one entry for both objects, and the document is taken out
of it twice. The second time, another document goes. **Our solution:** only take a
document out of an entry if it is in there.

### 12. A JSON file which isn't a datafile is emptied

For example if somebody gives the wrong path. Also in 2.1.0.

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
fs.writeFileSync('test.db', '{"name":"my-app","version":"1.0.0"}\n')
await new Datastore({ filename: 'test.db' }).loadDatabaseAsync().catch(() => {})
console.log(fs.statSync('test.db').size > 0)
```

Prints `false`, should be `true`.

**Cause:** the line can be read, so it doesn't count as damaged. But it has no
`_id`, so it is left out. **Our solution:** lines which have neither an `_id` nor a
key starting with `$$` count as damaged if there are no others. Next to others, they
can come from NeDB: `removeIndex()` without a name writes the line `{}`.

### 13. A document with the field `$$deleted` is gone after loading

Also in 2.1.0.

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
await db.insertAsync([{ _id: 'a' }, { _id: 'b' }])
await db.updateAsync({ _id: 'a' }, { $set: { $$deleted: true } }).catch(() => {})
await db.loadDatabaseAsync()
console.log(await db.countAsync({}))
```

Prints `1`, should be `2`. `insert` accepts such a document, too, and one with
`$$date: 5`, which becomes a date without an `_id`.

**Cause:** `checkKey` accepts the keys which NeDB uses in the datafile itself.
**Our solution:** documents which are inserted or updated can't have any key with
`$` at their top level.

## The datafile can't be opened

### 14. A half-written last line

This is what a crash during a save leaves behind.

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
fs.writeFileSync('test.db', '{"_id":1}\n{"_id":2}\n{"_id":')
const db = new Datastore({ filename: 'test.db' })
await db.loadDatabaseAsync().then(() => console.log('loaded'), () => console.log('error'))
```

Prints `error`, should be `loaded`. In a larger file, the line stays below the 10%
of `corruptAlertThreshold`.

**Our solution:** a last line which can't be read and has no `\n` at its end
doesn't count as damage.

### 15. `ensureIndex` before loading writes to a file nobody has checked

Also in 2.1.0.

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
fs.writeFileSync('test.db', '{"_id":1}\n{"_id":2}\n{"_id":')
const db = new Datastore({ filename: 'test.db' })
await db.ensureIndexAsync({ fieldName: 'a' })
console.log(fs.readFileSync('test.db', 'utf8').endsWith('{"_id":'))
```

Prints `false`, should be `true`. The new line is glued to the half-written one, so
the index is lost, and the file counts as damaged. `removeIndex` does the same.

**Our solution:** before loading, only change the memory. Loading saves these
changes.

### 16. `NaN` and `null` in a unique index

Also in 2.1.0.

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
await db.ensureIndexAsync({ fieldName: 'n', unique: true })
await db.insertAsync({ n: null })
await db.insertAsync({ n: NaN }).catch(() => {})
await new Datastore({ filename: 'test.db' }).loadDatabaseAsync()
  .then(() => console.log('loaded'), () => console.log('error'))
```

Prints `error`, should be `loaded`.

**Cause:** JSON turns `NaN` into `null`. In a sorted tree, `NaN` also counts as
equal to every number, so documents can go missing from an index. **Our
solution:** `NaN` and invalid dates count as equal to `null`, so the second insert
is refused. `Infinity` and `undefined` inside an array still have this problem in
our version.

### 17. A duplicate, and then `removeIndex`

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
await db.ensureIndexAsync({ fieldName: 'n', unique: true })
await db.insertAsync({ n: 1 })
await Promise.allSettled([db.insertAsync({ n: 1 }), db.removeIndexAsync('n')])
// As if the process had stopped before the last line was written
const lines = fs.readFileSync('test.db', 'utf8').split('\n')
fs.writeFileSync('test.db', lines.slice(0, -2).join('\n') + '\n')
await new Datastore({ filename: 'test.db' }).loadDatabaseAsync()
  .then(() => console.log('loaded'), () => console.log('error'))
```

Prints `error`, should be `loaded`.

**Cause:** the index is removed in memory before the insert runs, but after it in
the datafile. **Our solution:** a removed index keeps refusing documents until its
removal is saved.

### 18. Indexes from older versions of NeDB

Older versions accept a comma in the name of an indexed field, and a list for the
path to a field. Both end up in the datafile:

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const open = async (...lines) => {
  fs.writeFileSync('test.db', lines.map(line => JSON.stringify(line) + '\n').join(''))
  const db = new Datastore({ filename: 'test.db' })
  await db.loadDatabaseAsync().then(() => console.log('loaded'), () => console.log('error'))
}
await open({ _id: 1, 'a,b': 1 }, { _id: 2, 'a,b': 2 }, { $$indexCreated: { fieldName: 'a,b', unique: true, sparse: false } })
await open({ _id: 1, a: { b: 1 } }, { $$indexCreated: { fieldName: ['a', 'b'], unique: false, sparse: false } })
```

Prints `error error`, should be `loaded loaded`.

**Our solution:** if a document has a field with this exact name, including the
comma, the index is left out, and we report that with an event. A list is read as
the path `a.b`.

### 19. `ensureIndex` with other options than in the datafile

If it is called before loading has ended, for example after adding `unique` to a
program which uses `autoload`:

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
fs.writeFileSync('test.db', '{"_id":1,"n":1}\n{"$$indexCreated":{"fieldName":"n"}}\n')
const start = async () => {
  const db = new Datastore({ filename: 'test.db' })
  await Promise.all([db.loadDatabaseAsync(), db.ensureIndexAsync({ fieldName: 'n', unique: true })])
  return db
}
const db = await start()
await db.insertAsync({ _id: 2, n: 1 }).then(() => console.log('accepted'), () => console.log('refused'))
await start().then(() => console.log('loaded'), () => console.log('error'))
```

Prints `accepted error`, should be `refused loaded`.

**Cause:** loading replaces the index in memory with the one from the datafile,
which isn't unique. But the new options are saved after that. **Our solution:**
until the first load has ended, the options of the call win.

## A failed save isn't undone

### 20. Memory and datafile differ after a failed save

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'data/test.db', autoload: true })
await db.insertAsync({ _id: 1, n: 1 })
fs.rmSync('data', { recursive: true }) // From now on, every save fails
await db.insertAsync({ _id: 2 }).catch(() => {})
console.log(await db.countAsync({}))
await db.updateAsync({ _id: 1 }, { $set: { n: 2 } }).catch(() => {})
console.log(await db.countAsync({ n: 1 }))
await db.ensureIndexAsync({ fieldName: 'n' }).catch(() => {})
console.log('n' in db.indexes)
await db.removeAsync({ _id: 1 }).catch(() => {})
console.log(await db.countAsync({ _id: 1 }))
```

Prints `2 0 true 0`, should be `1 1 false 1`.

If such an insert is tried again, it fails, because the `_id` exists already. And
the next compaction saves changes which were reported as failed.

**Our solution:** if saving fails, undo the change in all indexes.

### 21. A failed save leaves a part of the line in the datafile

For example if the disk is full. The next save then continues on this line.

```js
import fs from 'fs'
const { appendFile } = fs.promises
let isFull = false
fs.promises.appendFile = async (file, data, options) => {
  if (!isFull) return appendFile(file, data, options)
  await appendFile(file, data.slice(0, 5), options)
  throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' })
}
const { default: Datastore } = await import('@seald-io/nedb')
const db = new Datastore({ filename: 'test.db', corruptAlertThreshold: 1, autoload: true })
await db.insertAsync({ _id: 1 })
isFull = true
await db.insertAsync({ _id: 2 }).catch(() => {})
isFull = false
await db.insertAsync({ _id: 3 }) // Confirmed
await db.loadDatabaseAsync()
console.log(await db.countAsync({ _id: 3 }))
```

Prints `0`, should be `1`.

**Our solution:** look at the size of the file before every save, and cut it back
if the save fails. This makes single inserts about 25% slower.

### 22. Errors while flushing become a `TypeError`

On some systems, a folder can't be opened for flushing. The comment in
`flushToStorageAsync` says that this is ignored, but every compaction fails:

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const { open } = fs.promises
fs.promises.open = async (path, ...args) => {
  if (fs.statSync(path).isDirectory()) throw Object.assign(new Error('is a directory'), { code: 'EISDIR' })
  return open(path, ...args)
}
const db = new Datastore({ filename: 'test.db' })
await db.loadDatabaseAsync().then(() => console.log('loaded'), err => console.log(err.name))
```

Prints `TypeError`, should be `loaded`.

**Cause:** in `finally`, `filehandle` is `undefined`, so closing it fails. Then
`errorOnFsync.code` is read although `errorOnFsync` is `undefined`, which also
hides a real error from closing. **Our solution:** only close a file which was
opened, and check the two errors separately.

### 23. An expired document which can't be deleted fails the search

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'data/test.db', autoload: true })
await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 60 })
await db.insertAsync([{ _id: 1, at: new Date(0) }, { _id: 2 }])
fs.rmSync('data', { recursive: true }) // From now on, every save fails
await db.findAsync({}).then(docs => console.log(docs.length), () => console.log('error'))
```

Prints `error`, should be `1`.

**Our solution:** leave expired documents out of the result, and report the failed
save with an event. The next search tries again.

## Crashes

### 24. A failed call without a callback

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.insertAsync({ _id: 1 })
db.insert({ _id: 1 })
setTimeout(() => console.log('still running'), 100)
```

Crashes, should print `still running`.

**Cause:** `callbackify` gets an empty function as callback, or the rejected
promise has no handler. Code written for the original NeDB often leaves out the
callback. **Our solution:** report it with an event, and as a warning of Node.js if
nobody listens.

### 25. An error while reading the datafile

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
fs.mkdirSync('test.db') // Can't be read as a file
const db = new Datastore({ filename: 'test.db' })
db.loadDatabase(err => console.log(err.code))
setTimeout(() => {}, 100)
```

Crashes, should print `EISDIR`.

**Cause:** nobody listens to the `error` event of the stream from
`readFileStream`. **Our solution:** loading fails with this error.

## Indexes and results

### 26. A `sparse` index leaves out dates and empty objects

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.ensureIndexAsync({ fieldName: 'at', sparse: true, unique: true })
await db.insertAsync({ at: new Date(0) })
console.log((await db.findAsync({ at: new Date(0) })).length)
await db.insertAsync({ at: new Date(0) }).then(() => console.log('accepted'), () => console.log('refused'))
```

Prints `0 accepted`, should be `1 refused`.

**Cause:** `Index.insert` looks whether `Object.values(key)` has a value, which is
only meant for an index over several fields. Dates have no such values. **Our
solution:** only do this for an index over several fields.

### 27. `expireAfterSeconds` is forgotten, or has no effect

It isn't written to the datafile, and a later `ensureIndex` doesn't bring it back,
because the index exists:

```js
import Datastore from '@seald-io/nedb'
const open = async () => {
  const db = new Datastore({ filename: 'test.db' })
  await db.loadDatabaseAsync()
  await db.ensureIndexAsync({ fieldName: 'at', expireAfterSeconds: 60 })
  return db
}
await open()
const db = await open()
await db.insertAsync({ at: new Date(0) })
console.log((await db.findAsync({})).length)
```

Prints `1`, should be `0`.

On a field of a nested object, it never has an effect, and neither on an index over
several fields:

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.ensureIndexAsync({ fieldName: 'a.at', expireAfterSeconds: 60 })
await db.insertAsync({ a: { at: new Date(0) } })
console.log((await db.findAsync({})).length)
await db.ensureIndexAsync({ fieldName: ['b', 'c'], expireAfterSeconds: 60 })
  .then(() => console.log('accepted'), () => console.log('refused'))
```

Prints `1 accepted`, should be `0 refused`.

**Our solution:** save the option with the index, let `ensureIndex` add it to an
index which exists, and refuse it for several fields.

### 28. Removing an index over several fields with a list

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore({ filename: 'test.db', autoload: true })
await db.ensureIndexAsync({ fieldName: ['a', 'b'] })
await db.removeIndexAsync(['b', 'a'])
console.log(Object.keys(db.indexes).length)
await db.removeIndexAsync(['a', 'b'])
await db.loadDatabaseAsync()
console.log(Object.keys(db.indexes).length)
```

Prints `2 2`, should be `1 1`. The list `['a', 'b']` only removes the index from
the memory, so it is back after loading.

**Our solution:** accept the same lists as `ensureIndex`, in any order.

### 29. A search for a range returns a document several times

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.ensureIndexAsync({ fieldName: 'n' })
await db.insertAsync({ n: [1, 2, 3] })
console.log((await db.findAsync({ n: { $gt: 0 } })).length)
```

Prints `3`, should be `1`.

**Our solution:** leave out duplicates in `Index.getBetweenBounds`.

### 30. `remove` counts a document several times if its `_id` is an array

Also in 2.1.0.

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.insertAsync({ _id: [1, 2, 3] })
console.log(await db.removeAsync({}, { multi: true }))
```

Prints `3`, should be `1`.

### 31. Dates and values of updates are shared with your code

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
const at = new Date(5)
const list = [1]
await db.insertAsync({ _id: 1, at })
await db.updateAsync({ _id: 1 }, { $set: { list } })
at.setTime(6)
list.push(2)
const doc = await db.findOneAsync({})
console.log(doc.at.getTime(), doc.list.length)
```

Prints `6 2`, should be `5 1`.

**Our solution:** `deepCopy` also copies dates, and modifiers copy their values.

### 32. A `remove` which fails has removed documents

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.insertAsync([{ _id: 1, n: 1 }, { _id: 2, n: 2 }])
const query = { $where: function () { if (this.n === 2) throw new Error('broken'); return true } }
await db.removeAsync(query, { multi: true }).catch(() => {})
console.log(await db.countAsync({}))
```

Prints `1`, should be `2`. With a datafile, the document is back after loading.

**Our solution:** find all documents first, and only then remove them.

### 33. `remove` fails in a datastore with more than about 125,000 documents

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.insertAsync(Array.from({ length: 200000 }, (_, i) => ({ _id: i + 1, n: i })))
await db.removeAsync({ n: 5 }).then(n => console.log(n), err => console.log(err.name))
```

Prints `RangeError`, should be `1`.

**Cause:** `validDocs.push(...docs)` in `_getCandidatesAsync` gives every document
to `push` as an argument, which is too much for the stack. **Our solution:** don't
copy the list there.

## Others

### 34. An extra argument for some callbacks

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
db.loadDatabase((...args) => console.log(args.length))
```

Prints `2`, should be `1`.

`ensureIndex` and `removeIndex` do the same. This breaks code which counts
arguments, such as `async.waterfall`. `onload` gets no argument at all, although
its type says `null`. **Our solution:** only pass `null`, always.

### 35. The datafile becomes readable for everyone

Also in 2.1.0.

```js
import fs from 'fs'
import Datastore from '@seald-io/nedb'
fs.writeFileSync('test.db', '{"_id":1}\n', { mode: 0o600 })
await new Datastore({ filename: 'test.db' }).loadDatabaseAsync()
console.log((fs.statSync('test.db').mode & 0o777).toString(8))
```

Prints `644`, should be `600`.

**Our solution:** without the option `modes`, a rewritten file keeps the
permissions of the previous one, and the owner and group if possible.

### 36. Waiting calls let nothing else run

```js
import Datastore from '@seald-io/nedb'
const db = new Datastore()
await db.insertAsync(Array.from({ length: 20000 }, (_, n) => ({ n })))
let hasRun = false
setTimeout(() => { hasRun = true }, 1)
await Promise.all(Array.from({ length: 200 }, (_, n) => db.findAsync({ n })))
console.log(hasRun)
```

Prints `false`, should be `true`. Until all searches have ended, a server answers
no requests, and a page doesn't react.

**Cause:** each operation starts in a microtask of the one before. **Our
solution:** every 10 ms, the queue lets other events through.

### 37. Types which don't fit

These lines are right, but don't compile with `strict`:

```ts
import Datastore from '@seald-io/nedb'
const db = new Datastore<{ name: string }>()
console.log((await db.find({})).length) // Typed as a single document
console.log((await db.findAsync({}))[0]._id) // The documents have no _id
db.update({}, { $set: { name: 'a' } }, (err, n) => console.log(n))
```

**Our solution:** our `index.d.ts`.

## Browsers and React Native

Serve these two pages from `localhost`, next to `browser-version/out/nedb.min.js`.
The result is in the console. The React Native storage has the same code.

### 38. Errors of the storage are only logged

```html
<script src="nedb.min.js"></script>
<script type="module">
  const db = new Nedb({ filename: 'test1' })
  await db.loadDatabaseAsync()
  IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError') }
  await db.insertAsync({ _id: 1 }).then(() => console.log('accepted'), () => console.log('error'))
</script>
```

Prints `accepted`, should be `error`.

An error while reading counts as an empty datastore, which the next compaction then
saves. **Our solution:** pass on the errors, so the call fails, and the change is
undone.

### 39. Two tabs overwrite what the other one saved

Two datastores in one page show the same as two tabs:

```html
<script src="nedb.min.js"></script>
<script type="module">
  const options = { filename: 'test2' }
  const tabs = [new Nedb(options), new Nedb(options)]
  for (const db of tabs) await db.loadDatabaseAsync()
  await Promise.all(tabs.map((db, i) => db.insertAsync({ _id: i + 1 })))
  const db = new Nedb(options)
  await db.loadDatabaseAsync()
  console.log(await db.countAsync({}))
</script>
```

Prints `1`, should be `2`.

**Cause:** saving reads everything, adds the new lines and writes it again. If two
tabs do that at the same time, the second one overwrites the first one. **Our
solution:** loading, saving and dropping wait for a lock of the Web Locks API, with
the name of the datastore. React Native has no such locks, so there we only
document that an app must not open the same datastore twice.
