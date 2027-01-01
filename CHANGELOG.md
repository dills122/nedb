# Changelog

## [3.1.0]

### Changed

- `ensureIndex` and `removeIndex` take effect in the order of your calls, like all other operations. Before, they changed the
  index right away, so a new unique index could refuse an insert which you had called before it. Before loading, they still
  don't wait.
- If loading again can't rewrite the datafile, the warning `index-dropped` comes when that load has ended, and not with the
  next rewrite.
- With a datafile, inserting and updating change the values which can't be saved. Before, they only changed with the next load.
  `NaN`, `Infinity`, invalid dates, and `undefined` in an array become `null`, and fields which are `undefined` are left out.
  So the document you get back from `insert({ a: Infinity })` has `a: null`. A search for `Infinity` finds nothing, and an upsert
  with `Infinity` in its query inserts a new document each time. If you use `$min` or `$max` on a field, leave it out at first,
  and don't start with `Infinity`. Datastores which are in memory only keep these values.
- What can't be saved is refused with an error, and nothing is changed, also in a datastore which is in memory only. Before, most
  of these calls succeeded, but the change was gone after loading, or the datafile couldn't be loaded anymore:
  - Documents which aren't objects, such as `insert('text')` or `insert([[doc]])`, and updates with a date or an array.
  - An `_id` which is an empty array.
  - Modifiers with a path through something which isn't an object or an array, such as `$set: { 'createdAt.by': 'me' }` or a path
    through `null`.
  - Modifiers with a name in an array which isn't a position, such as `list.-1` or `list.length`, or with a position more than
    1,500,000 beyond its end, or one which would make it longer than 100,000,000.
- With `multi: true`, one document for which the path of a modifier doesn't work now stops the change for all of them, with that
  error. Before, such a document was skipped silently and the others were changed.
- The datafile contains checksums. Each save starts with a line such as `{"$$batch":["9a3f01c2"]}`, with one checksum for each of
  its other lines. When the datafile is rewritten, there is a line `{"$$block":[...]}` before every 1,000 lines, or earlier if they
  are long. This takes 25 bytes for saving one document, and about 11 bytes per document in a rewritten file. Serialization hooks
  get these lines, too. Older versions ignore them.
- A save is loaded completely or not at all. If a crash or a power cut has cut the last one short, all of it is left out, with the
  new warning `incomplete-save`. Before, some of the documents which you had saved with one call could be there, and others not. This
  can still happen for a save which an older version has written.
- Damage in the datafile is reported with the new warning `damaged`, with the number of lines and the first ten line numbers. Before,
  lines which couldn't be read vanished without a word. Lines which were changed but can still be read are kept as before, and lines
  which are missing are noticed, too. If the datafile is damaged and a unique index refuses its documents, the error says both.
- With `corruptAlertThreshold: 0`, loading also fails if lines were changed or are missing. Otherwise, only lines which can't be read
  count, as before.
- Before loading repairs a datafile which is damaged or ends with an unfinished save, it copies the file to a name such as
  `<datafile>.damaged-2027-01-01T14-54-56-446Z`. The warnings have this name as `copy`. NeDB doesn't delete these copies, also not with
  `dropDatabase`. If the file can't be copied and repaired, for example because the disk is full, loading succeeds, but the file stays
  as it is, and every save fails until both work. Before, loading removed damaged lines without keeping them.
- Loading doesn't rewrite the datafile if it is compact already. `compaction.done` is still emitted then. With serialization hooks or a
  `fileMode`, loading always rewrites it, as before. If your backups are hard links to the datafile, copy it instead now, since your next
  saves change the same file.

- NeDB notices if something else changes the datafile, such as another program, or a second datastore with the same `filename`. Before,
  the next compaction or load of one program deleted what the other one had saved, without a word. See the new section
  [If something else changes the datafile](README.md#if-something-else-changes-the-datafile):
  - A save is still added to the file, with the new warning `changed-elsewhere`, once until you load again. `compactDatafile` fails with
    the `errorType` `datafileChanged`, and automatic compactions are skipped, with the same warning.
  - If the datafile was deleted or emptied while your program was running, the next save writes all documents from memory again, with
    this warning. Before, the file only had what was saved after that.
  - In browsers, `compactDatafile` also fails once another tab has changed something. Before, it deleted that. Saves of other tabs are
    normal there and give no warning.
  - A load which finds that the file has changed before it could rewrite it reads it again. Two programs which load the same file at
    the same time could cut it before, or fail with `ENOENT`.

### Fixed

- If a save fails and what was written of it can't be cut off again, the next save rewrites the datafile. Before, the save which had
  failed could be there after loading, together with later ones.
- If loading again leaves out an index, but can't rewrite the datafile, the next save rewrites it. Before, that save was added to the
  file which still had the index, and then it couldn't be loaded anymore.
- Removing an index which 2.1.0 or older has written with a list, such as `['a', 'b']` for `a.b`, lasts, also if loading again
  couldn't rewrite the datafile. Before, the index came back with the next load.
- An index on a field such as `constructor` or `toString` works. Before, `ensureIndex` did nothing for it, so `unique` wasn't
  enforced. So if your data already has duplicates there, `ensureIndex` with `unique` fails now. An index on `__proto__`, which no
  document has, is refused with an error.
- `removeIndex('_id')` is refused with an error. Before, every insert or load after it failed.
- A unique index refuses documents which are the same once they are saved, such as `Infinity` next to `null`, or
  `{ a: undefined }` next to `{}`. Before, it accepted both, and the datafile couldn't be loaded anymore. If these were `_id`s,
  only one of the documents was left after loading.
- `$addToSet` doesn't add values such as `Infinity` or `{ a: undefined }` again after loading.
- An array of a class of its own, such as `class List extends Array`, is saved as an array, also if the class has a function
  `toJSON`. Before, memory and the datafile could hold different values.
- A list with holes, such as `new Array(2)`, can be in an indexed field, also if an update leaves the holes there, as
  `$set: { 'list.5': 1 }` on a short list does.
- `$unset` and projections which omit fields do nothing if their path goes through `null`. Before, they failed.
- A projection leaves out paths through `__proto__`, which no document has. Through an array, such as `{ 'list.__proto__': 1 }`,
  it failed.
- An error which a listener of `compaction.done` throws is an uncaught exception, as for callbacks. Before, loading or compacting
  failed with it, although the datafile was already rewritten.

### Security

- Updates and projections can't change the prototype of all objects anymore (known as CVE-2021-23395 for `nedb`). Before,
  `$set: { '__proto__.x': 1 }` gave every object in your program a field `x`, and a projection could remove functions such as
  `toString` from them. If your app passes on modifiers or projections from outside, please update. Modifiers with a path through
  `__proto__` are refused now, and a field called `__proto__` is left out of documents.

### Improved

- The sorted tree of the indexes is now [tree-of-bee](https://github.com/Shrimpworks/tree-of-bee), and no longer sorted-btree.
  With 100,000 documents, inserting, updating and removing take less than half the time, and `findOne` about a third less.
  Searching for ranges takes as long as before. `nedb.min.js` is about 5 KB larger when compressed with gzip.
- Loading and compacting write the datafile in pieces, so they need less memory. Compacting a datafile of 200 MB needed
  about 35 MB, instead of 300 MB. In browsers and React Native, the whole file still has to be in memory.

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
