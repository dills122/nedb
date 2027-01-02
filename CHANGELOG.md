# Changelog

## [3.1.0]

This version protects your documents better: against saves which were cut short, damaged datafiles, and other programs which use the
same file. It also fixes a known [security problem](#security), CVE-2021-23395.

### Changed

Please read these before you update.

Values and calls:

- With a datafile, inserting and updating change the values which can't be saved. `NaN`, `Infinity`, invalid dates, and `undefined`
  in an array become `null`, and fields which are `undefined` are left out. Before, that only happened with the next load. So a
  search for `Infinity` finds nothing, and an upsert with `Infinity` in its query inserts a new document each time. If you use
  `$min` or `$max` on a field, leave it out at first, and don't start with `Infinity`. Datastores which are in memory only keep
  these values.
- What can't be saved at all is refused with an error, also in a datastore which is in memory only. Before, most of these calls
  succeeded, but what they changed was lost, or the datafile couldn't be loaded anymore:
  - Documents which aren't objects, such as `insert([[doc]])`, and updates with a date or an array.
  - An `_id` which is an empty array.
  - Modifiers with a path through anything else than objects and arrays, such as `$set: { 'createdAt.by': 'me' }`. With
    `multi: true`, one such document stops the change for all of them.
  - Modifiers with a name in an array which isn't a position, such as `list.length`, or with a position more than 1,500,000 beyond
    its end, or one which would make it longer than 100,000,000.
- `ensureIndex` and `removeIndex` take effect in the order of your calls, like all other operations. Before, they changed the
  index right away, so a new unique index could refuse an insert which you had called before it. Before loading, they still
  don't wait.
- `db.indexes` and `db.ttlIndexes` inherit nothing anymore, so `db.indexes.hasOwnProperty('a')` fails. Use
  `Object.hasOwn(db.indexes, 'a')`.

Datafiles:

- The datafile contains lines with checksums, `{"$$batch":[...]}` before each save and `{"$$block":[...]}` in a compacted file.
  Serialization hooks get them, too. If another program of yours reads the file, it has to skip them. Older versions of NeDB do.
  They take 25 bytes for a save of one document, and about 11 bytes per document in a compacted file.
- If a datafile is damaged or ends with an unfinished save, loading keeps a copy of it, such as
  `<datafile>.damaged-2027-01-01T14-54-56-446Z`. NeDB doesn't delete these copies, also not with `dropDatabase`, so do that yourself.
- If a damaged datafile can't be copied and repaired, for example because the disk is full, loading succeeds, but every save fails
  until both work.
- With `corruptAlertThreshold: 0`, loading also fails if lines were changed or are missing. Otherwise, only lines which can't be read
  count, as before.
- Loading doesn't rewrite the datafile if it is compact already, unless there are serialization hooks or a `fileMode`.
  `compaction.done` is still emitted. If your backups are hard links to the datafile, copy it instead now, since your next saves
  change the same file.

Several programs, or browser tabs, with the same datafile:

- If something else has changed the datafile, `compactDatafile` fails with the `errorType` `datafileChanged`, until you call
  `loadDatabase`. Automatic compactions are skipped then. It is enough if another program, or another browser tab, has only loaded
  the file, since that compacts it. So if one program writes and another one reads, call `loadDatabase` to compact the file. See
  [If something else changes the datafile](README.md#if-something-else-changes-the-datafile).
- If the datafile is deleted or emptied while your program is running, the next save writes all documents from memory again. Before,
  the file only had what was saved after that. To remove everything, use `dropDatabase`.

### Improved

- A save is loaded completely or not at all. If a crash or a power cut has cut the last one short, all of it is left out, with the
  new warning `incomplete-save`. Before, you could find some of the documents which you had saved with one call, and others not.
- Damage in the datafile is reported with the new warning `damaged`, also if lines were changed or are missing. Before, lines which
  couldn't be read vanished without a word. If a unique index refuses the documents of a damaged file, the error says so.
- Changes of other programs aren't overwritten anymore, with a few exceptions, see
  [What can still be lost](README.md#what-can-still-be-lost). Before, the next compaction of one program deleted what another one
  had saved, without a word. Now there is the new warning `changed-elsewhere`, and saves are still added to the file.
- Loading a compact datafile takes a quarter to a half less time. But if the file has to be rewritten, loading takes 16 to 28%
  longer with documents of 20 KB or more, and about 13% longer after many single saves. In browsers, such a load takes about 50%
  longer, and compacting 50,000 documents took 125 ms instead of 50 ms.
- Compacting needs far less memory: for a datafile of 200 MB less than 30 MB, and not 300 MB. In browsers and React Native, the whole
  file still has to be in memory.
- Inserting, updating or removing 100,000 documents with one call takes a fifth to a half less time, since the sorted tree of the
  indexes is now [tree-of-bee](https://github.com/Shrimpworks/tree-of-bee), and no longer sorted-btree.
- `nedb.min.js` has 37 KB when compressed with gzip, instead of 27 KB.

### Fixed

- If a save failed and what was written of it couldn't be cut off again, it could be there after loading. Now the next save
  rewrites the datafile.
- If loading again couldn't rewrite the datafile, an index which was left out or removed could come back with the next load, and then
  the file couldn't be loaded anymore.
- If two programs loaded the same datafile at the same time, loading could fail with `ENOENT`, or cut the file short.
- A unique index accepted values which are the same once they are saved, such as `Infinity` next to `null`, or `{ a: undefined }`
  next to `{}`. Then the datafile couldn't be loaded anymore. With such `_id`s, only one of the documents was left after loading.
- `ensureIndex` did nothing for a field such as `constructor` or `toString`, so `unique` wasn't enforced. If your documents already
  have duplicates there, `ensureIndex` fails now.
- After `removeIndex('_id')`, every insert or load failed. Now it is refused with an error.
- `$addToSet` added values such as `Infinity` or `{ a: undefined }` again after loading.
- An array of a class of its own, such as `class List extends Array`, could be something else after loading, if the class has a
  function `toJSON`. Now it is saved as an array.
- Lists with holes, such as `new Array(2)`, were refused in an indexed field, also if an update had left the holes, as
  `$set: { 'list.5': 1 }` does in a short list.
- `$unset`, and projections which omit fields, failed if their path goes through `null`. Now they do nothing.
- In TypeScript, the errors which callbacks get have the optional fields `errorType` and `key`.
- If a listener of `compaction.done` threw an error, loading or compacting failed, although the datafile was already rewritten. Now
  it is an uncaught exception, as for callbacks.

### Security

- Updates and projections can't change the prototype of all objects anymore. This problem is known as CVE-2021-23395 for the package
  `nedb`, which has no fixed version. Before, `$set: { '__proto__.x': 1 }` or `$set: { 'constructor.prototype.x': 1 }` gave every
  object in your program a field `x`, and a projection could remove functions such as `toString` from them. If your app passes on
  modifiers or projections from outside, please update. Modifiers and indexes with a path through `__proto__` are refused now, and
  projections leave it out.

## [3.0.0]

This version is built on [@seald-io/nedb](https://github.com/seald/nedb) 4.1.2 (84b6fc9). Their history is in
[CHANGELOG-seald.md](CHANGELOG-seald.md). The callbacks work as in 2.1.0, and it opens the datafiles of all older versions,
except for some with damaged lines (see "Files").

### Changed

Please read these before you upgrade. The README has more about most of them, in "Upgrading from 2.x".

Calls:

- A call which fails without a callback is reported with a `warning` event, or printed if nobody listens. Before, the error
  was lost.
- After a successful `update`, the callback always gets four arguments, with `null` and `false` for what doesn't apply.
  Before, these were left out.
- `new Datastore('path/to/datafile')`, and `compactDatafile`, `setAutocompactionInterval` and `stopAutocompaction` of
  `db.persistence` are deprecated. They still work, but print a warning, once. Use `{ filename: 'path/to/datafile' }`, and the
  functions of the datastore itself.
- `setAutocompactionInterval` throws an error if you leave out the interval. Before, that meant 5 seconds.
- The option `nodeWebkitAppName` is gone. Give the full path as `filename`, or your app starts with an empty datafile.
- `Promise.promisifyAll(db)` of Bluebird throws an error, since functions ending in `Async` exist now. Use these instead.
- Some error messages have other words. `errorType` is the same.

Indexes:

- The names of indexed fields can't contain a comma. Loading leaves out an existing index on such a field, and reports it
  with the warning `index-dropped`. The documents stay as they are.
- `ensureIndex` and `removeIndex` don't write anything before the datastore is loaded. Loading saves the changes.
- A list of fields given to `ensureIndex` or `removeIndex` means an index over several fields. Before, such a list was the
  path to one field. An index which 2.x created with a list is loaded as an index on that path. Once 2.x has compacted the
  datafile, it is loaded as an index over several fields.
- An insert called right before `removeIndex`, without waiting for it, can still be refused by that index.
- `ensureIndex` and `removeIndex` never call back before they return. Before, they did in a datastore which is in memory only,
  and with a datafile, `ensureIndex` did if the index existed or the call failed.

Documents:

- `NaN` and invalid dates count as equal to `null` in sorting, unique indexes and `$addToSet`, because they are saved as
  `null`.
- Documents with `$$deleted`, `$$date`, `$$indexCreated` or `$$indexRemoved` at their top level are refused, like any other
  name with `$`. Before, one with `$$deleted: true` or a number in `$$date` was gone after loading.
- `remove` counts a document once if its `_id` is an array. Before, it counted it once for each element.
- `{ $size: '2' }` finds nothing. The length has to be a number.

Files:

- The limit of `corruptAlertThreshold` is counted in another way. 1 damaged line of 9, or 2 of 19, were accepted before, and
  are refused now. Lines of JSON count as damaged, too, if none of them is from NeDB.
- Serialization hooks are checked by the first load, which fails if they don't fit together. Before, the constructor threw
  the error. They aren't checked anymore if the datastore is in memory only.
- A new datafile gets the permissions `0o644`, and a new folder `0o755`, less the umask. Before, it was `0o666` and `0o777`.

Code which goes deeper:

- The files for browsers need Chrome or Edge 80, Firefox 74, Safari 13.1, or newer.
- webpack 4 can't read the code. Use webpack 5 or newer.
- `Datastore` is a class, so `Datastore.call(this)` doesn't work anymore. Use `class MyDatastore extends Datastore`.
- Cursors can be awaited. So if an `async` function returns one, its caller gets the documents.
- Internal functions, such as `db.getCandidates`, have other names.

### Added

- Promises: every function which takes a callback has a second version ending in `Async`, such as `insertAsync`. You can
  also `await` a cursor.
- TypeScript types.
- Indexes over several fields: `ensureIndex({ fieldName: ['a', 'b'] })`.
- `dropDatabase` removes all documents and indexes, and the datafile.
- `compactDatafile`, which takes a callback, `setAutocompactionInterval` and `stopAutocompaction` are functions of the
  datastore now.
- The event `warning` for problems which have no callback to go to.
- Serialization hooks can return a promise, for example to use `crypto.subtle`. In browsers, it must not wait for another
  datastore with the same `filename`. `testSerializationHooks: false` switches off their check.
- The option `modes` sets the permissions of the datafile and its folder.
- Datafiles larger than 512 MB can be loaded.
- `autoloadPromise`, to wait for a datastore with `autoload`.
- Storage for React Native, with AsyncStorage. It is only tested with a small replacement for it.

### Fixed

Documents which were lost or hidden:

- If loading again failed, the datastore was empty, and the next compaction also emptied the datafile. Now it keeps its
  documents.
- If looking for the datafile failed, for example because of an I/O error, loading replaced it with an empty one. Now loading
  fails.
- Loading emptied a file which isn't a datafile, if it has a single line, or lines of JSON. Now loading fails in most cases, and
  the file stays as it is. Some are still emptied: any file with `corruptAlertThreshold: 1`, lines of JSON next to one with
  an `_id`, and a file with a single line and no line break at its end, if there are serialization hooks, or if it starts
  with `{` or a NUL byte and isn't JSON.
- The first document was lost if the datafile starts with a byte order mark, as some editors on Windows add it.
- A document was lost if `afterSerialization` returned a line break. Now the save fails.
- After a document was removed or updated, a search using an index could miss another one, if the first one had two equal
  objects in the indexed array.
- `NaN` in an indexed field could hide other documents.

Datafiles which couldn't be opened:

- After `ensureIndex` or `removeIndex` before loading, if the last line was only partly written.
- After `NaN` and `null` were saved in a field with a unique index.

Others:

- Loading and compacting made the datafile readable for everyone. Now it keeps its permissions, and its owner and group if
  possible.

### Improved

- Loading and searching by `_id` are faster, and the documents need less memory. Single inserts take about 5% longer.
- `nedb.min.js` has 27 KB when compressed with gzip, instead of 66 KB.
- Bundlers and React Native don't need any polyfills: `events` is installed with the package, and `util` and `process` aren't
  needed anymore.
- The sorted tree of the indexes is now [sorted-btree](https://github.com/qwertie/btree-typescript), which is maintained.

### If you come from @seald-io/nedb

Against their version 4.1.2, these have changed:

- Of "Changed" above, these apply to you, too: an index on a field with a comma, index changes before loading, an insert
  right before `removeIndex`, `NaN` and invalid dates, names with `$`, an `_id` which is an array, lines of JSON which aren't
  from NeDB, newer browsers, and webpack 5.
- The TypeScript types are corrected, mainly of cursors and lists of documents. So TypeScript can now find mistakes in your
  code which it didn't see before.
- Callbacks are also called without `process.nextTick`, which React Native and many bundlers don't have. Their version
  needs it there, and calls nothing without it.
- A deprecated call warns the first time only, not every time.
- Changes which can't be saved are undone in memory and in the datafile. In browsers and React Native, storage errors reach
  the caller.
- Several browser tabs can use the same datastore. They take turns when they load, save and drop, if the browser has the Web
  Locks API. But don't use `compactDatafile` or `setAutocompactionInterval` then: a compaction deletes what the other tabs have
  saved since the last load. If two tabs update the same document, the last one wins.
- Documents whose `_id` is `0`, `''`, `false` or `null`, or which contain U+2028, U+2029 or U+0085, are no longer lost, and
  the `_id`s `1` and `'1'` are different.
- `expireAfterSeconds` is saved with the index, works for fields of nested objects, and can be added to an existing index. It
  is refused for an index over several fields, where it never had an effect.
- A sparse index contains dates and empty objects. If documents violate a unique one in the datafile because of that,
  loading leaves it out and reports it with the warning `index-dropped`.
- All operations run in the order they were called, also the ones from before loading. Many waiting calls let other events
  through in between.
- `remove` works in datastores with more than about 125,000 documents.
- The options of an `ensureIndex` called before loading has ended replace the ones in the datafile. Before, `unique` had no
  effect if the datafile had the index without it, but was saved, so the next start could fail.
- A duplicate and a `removeIndex` called right after it can't leave a datafile which can't be opened, if the process stops in
  between.
- If a query has values for several indexed fields, the index of the first one is used, and not of the last one.
- A failed call without a callback, or an error while reading the datafile, no longer stops the process.
- A failed `autoload` without `onload` is an uncaught exception, and no longer an unhandled rejection. If loading worked,
  `onload` gets `null`, and no longer nothing.
- A half-written last line doesn't count as damage, so small datafiles can be opened after a crash.
- Serialization hooks are checked again, now when loading, and can still return promises.
- `dropDatabase` also removes `<datafile>~`, which could bring the documents back.
- `removeIndex` takes a list of fields, in any order.
- The callbacks of `loadDatabase`, `ensureIndex` and `removeIndex` don't get an extra `undefined` anymore, and a failed
  `update` only passes on the error.
- Most of what is under "Fixed" above also applies to their version.
- The files for browsers can also be loaded in web workers, with `require()` and with AMD.
- Node.js 22.12.0 or newer is needed.
