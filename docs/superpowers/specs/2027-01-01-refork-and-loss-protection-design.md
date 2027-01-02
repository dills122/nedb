# Re-fork from seald and strengthen loss protection

Status: approved by Dylan on 2027-01-01, except how often saves are pushed to disk by default, which stays open (see [Still open](#still-open-the-default-for-flush)). 3.0.0 is built and merged. Dylan approved three changes to 3.1.0 on the same day, after it was tried against the finished 3.0.0: [files are only rewritten if needed](#when-loading-rewrites-the-file), [a datastore deleted in a browser stays deleted](#noticing-other-programs), and [memory holds what the file will hold](#memory-holds-what-the-file-will-hold). 3.1.0 and 3.2.0 aren't built.

## What and why

Rebase this package on [@seald-io/nedb](https://github.com/seald/nedb) 4.1.2 (about 151,000 downloads a week), which already did the modernization we were about to do. Carry over our own data fixes, then make loss protection the thing this fork is known for.

The aim in one sentence: **NeDB never loses or damages data without saying so.**

Why not stay on our code: our fixes since 2.0.0 are about 250 changed lines in `lib/`. Their modernization is about 3,200. Moving ours is the smaller job, and our tests tell us when it is done.

The work is three releases, each useful by itself:

| Release | What it brings |
|---|---|
| 3.0.0 | Their code, our fixes, credit, and the problems found in their code fixed |
| 3.1.0 | Loss protection in the datafile: whole batches or nothing, damage noticed, no silent overwrites |
| 3.2.0 | Faster saving, and a choice of how hard saves are pushed to disk |

## Three decisions

| Decision | Outcome | Why, and the alternative |
|---|---|---|
| Add check lines to the datafile (3.1.0)? | **Agreed** | AGENTS.md requires your explicit agreement. 2.0.0, 2.1.0 and seald 4.1.2 all opened test files containing them, with and without encryption hooks. Without them, a cut-short batch can't be told apart from a complete one. |
| How often are saves pushed to disk by default (3.2.0)? | **Open** | Every second was proposed. Dylan wants it looked into further, during or after the other work, and to be free to change direction. Until then the default stays as it is today. |
| How does their history get into `master`? | **Agreed: a real merge commit** | It keeps every seald author on their own lines. `master` only accepts squash merges and signed commits, and their 271 commits include unsigned ones, so **Dylan has to relax both rules for this one merge, then restore them**. 3.0.0 went in as a squash, so a second pull request brings the history back. |

## Goals

- Keep the callback API, CommonJS, the package name `@dills1220/nedb` and Node 22.12 or later.
- Open every datafile written by our 1.x and 2.x versions and by seald's.
- `master` is never less safe than 2.1.0: their code and our fixes arrive in the same pull request.

## Not goals

- Several programs writing to the same file as a supported feature. We notice it; we don't coordinate it.
- Transactions across several calls. One call (an array insert, a multi update) is the unit.
- Surviving a broken disk. Backups remain the app's job.
- Choosing indexes better, and a new browser store. Both are good next projects and get their own design.

What would make this a failure: a datafile that opened before and no longer does, or protection so noisy that people turn it off.

## Approaches considered

**Where to start from**
1. **Re-fork from seald, carry our fixes over (picked).** Smallest job, and gives promises, types and streamed loading at once.
2. Stay, and copy their features in. Redoes about 3,200 lines of finished work.
3. Send our fixes to seald and stop maintaining a fork. Reaches the most users, but their last commit was in July 2025, and we couldn't decide on the guarantees below. Reporting the bugs to them is still worth doing.

**How to recognize an unfinished batch**
1. **A check line before each batch (picked).** It announces what follows, so missing lines are noticed. Lines without one, from older versions, stay valid.
2. A marker after each batch, as SQLite and Redis do. Here, a batch without its marker would look exactly like lines from an older version.
3. A new file format. Cleanest, but older versions couldn't open it.

**How to handle two programs using one file**
1. **Notice that the file changed, and refuse to overwrite it (picked).** No new function to call, and nothing that works today stops working.
2. A lock file, as [proper-lockfile](https://github.com/moxystudio/node-proper-lockfile) does (53 million downloads a week). Stronger, but NeDB has no "close", so opening a file twice in one program, which works today, would start failing. It can be added later as an option.

---

## Release 3.0.0: the re-fork

### Base

- seald's `master` at `84b6fc9bc5f6aa2ab99a451186730dbb9a3baf1f`; its `lib/` is identical to the published 4.1.2.
- Merge it so that both histories are parents, take their files, then put ours back: workflows, `AGENTS.md`, package name, examples, integration test.
- CI check names must stay the same (`Test v22.12.0`, `Test v24`, `Test v26`, `Coverage`), because `master` requires them. Add a Windows job, since replacing files behaves differently there.
- Drop their workflows, and the React Native, Jest and Karma development tools: `npm audit` reports 72 problems in their development dependencies. Keep the React Native storage file and test it with a small stand-in.
- Use their browser build (webpack). Keep the built files committed in `browser-version/out` under the same names, and the global name `Nedb`, so script tags and Bower keep working.
- Our 2.1.0 tests come along. Tests calling renamed internals are adapted; what they check is not weakened.

### Credit

Everything involved is MIT licensed, which requires keeping the notices. We do more than that:

- `LICENSE` keeps the notices of Louis Chatriot and Seald, and adds Dylan Steele for our changes. `package.json` says `MIT`.
- The README opens with where the code comes from, linking to [louischatriot/nedb](https://github.com/louischatriot/nedb) and seald/nedb, and says this fork is independent and not endorsed by either.
- `package.json` lists Louis Chatriot, Timothée Rebours, Eliot Akira and Loïc Hermann as contributors, by name only.
- Their changelog is kept as `CHANGELOG-seald.md`. Ours starts at 3.0.0 and names the exact version we started from. They also have a 3.0.0, so one shared file would be confusing.
- Notices inside individual files stay, such as the origin of the React Native storage.
- Draft a bug report to seald for the problems below. Dylan decides whether to send it.

### Our fixes to keep

I checked every 2.1.0 change against their code. All of these are missing there and are worth keeping:

| Fix | Note for the port |
|---|---|
| Failed insert, update, remove, `ensureIndex` or `removeIndex` is undone in memory | |
| Failed append leaves the file as it was | Both the size check and the cutting back |
| Dates and update values are copied, not shared | Includes comparing date `_id`s by value |
| `expireAfterSeconds` survives reloads, works on nested fields, and can be restored by `ensureIndex` | On an index over several fields, seald accepts it and never expires anything. Refuse that combination in `ensureIndex` with a clear error; files that already have one open, and still expire nothing |
| `_id`s of `0`, `false` and `''` are kept; `1` and `'1'` stay separate | In both of their loading paths, and in `$in` searches |
| Range search on an indexed array returns a document once | |
| A `remove` whose query throws removes nothing | |
| An expired document that can't be deleted doesn't fail the search | |
| Browser: storage errors are reported, and tabs take turns (Web Locks) | Also report errors in the React Native storage |

Not carried over:
- Our second queue for file access. Their single queue already covers `ensureIndex` and `removeIndex`.
- Our async and lodash code.

### Problems in their code to fix

| Problem | Fix |
|---|---|
| Documents containing U+2028, U+2029 or U+0085 are lost on reload | Split the file on `\n` only, replacing `byline`. Node's `readline` also splits on a lone `\r`, which a hook may output, so don't use it. |
| A half-written last line makes a small file refuse to open | An unreadable last line without a final `\n` doesn't count as damage |
| `ensureIndex` and `removeIndex` called before loading write to a file nobody has checked yet. After a crash, that line is glued to the half-written one, and a small file then refuses to open in both forks | Before loading, change memory only, remember removals, and call back right away. Loading then applies and saves them. |
| A `sparse` index leaves out dates and empty objects, so searches miss documents that exist, and `unique` isn't enforced for them | Leave out only documents without the field, as in 2.x |
| A failed call without a callback crashes the process | Report it as a warning (see [Warnings](#warnings)). Promise versions still reject. `autoload` without `onload` still throws, as documented. |
| Mismatched encryption hooks are accepted, and everything saved is unreadable | Bring our check back. Their hooks may be async, so run it at the start of loading, before the file is read or written. Keep `testSerializationHooks: false` to skip it. |
| On systems where a folder can't be opened for flushing, which is meant to be ignored, every rewrite fails with a `TypeError`. An error while closing the file is replaced by the same `TypeError` | Fix the error handling in `flushToStorageAsync` |
| A failed `ensureIndex` leaves its expiry active, so documents get deleted although the call reported an error | Set the expiry only once the index is built, as in ours |
| An index from 2.x on a field whose name contains a comma is read as an index over several fields. If unique, the file can't be opened | If a document has a field with that exact name, open without the index and warn with `index-dropped` |
| The callbacks of `loadDatabase`, `ensureIndex` and `removeIndex` get an extra `undefined`, which breaks helpers that count arguments, such as `async.waterfall` | Pass only `null`, as in 2.x |
| An error while reading the datafile crashes the process, even if `loadDatabase` has a callback | Report it like any other loading error |
| An index over several fields that is removed by giving its fields as a list comes back after a reload, and isn't removed at all if they are in another order | Accept the same forms as `ensureIndex` |
| Calls made before the datafile is loaded run at the same time as calls made after it. Of 200 confirmed inserts followed by a compaction, 193 were in the file | Run operations one at a time, in the order they were called |
| Inserting a duplicate and then removing the unique index, without waiting in between, leaves a file that can't be opened if the process stops between the two writes | A removed index keeps refusing documents until its removal is saved |

These problems exist in both forks:

| Problem | Fix |
|---|---|
| If `loadDatabase` fails on a datastore that is already open, memory is emptied, and the next compaction erases the datafile. Tested with one failed read: 20 good documents became 0 | If the file can't be read, is damaged or violates a unique index, memory stays as it was. If only rewriting it at the end fails, memory keeps what was read, which is also what the file holds. |
| A datafile only its owner can read (mode 600) becomes readable by everyone (644) after loading | Rewriting keeps the file's current permissions, unless `modes` is given |
| The first document is lost, without an error, if an editor saved the file with a byte order mark, as some Windows editors do | Ignore the mark |
| Removing a document can hide another one from an index until the next load, if its indexed array holds two equal objects, such as `[{b: 1}, {b: 1}]` | Only take a document out of an index entry it is in |
| A document is lost, without an error, if the encryption hook returns a line break | The save fails with an error instead |
| `NaN` counts as equal to every number in an index, so a document can go missing from it. And since `NaN` is saved as `null`, a unique index can accept both, and the file can't be opened afterwards | `NaN` and invalid dates count as equal to `null` |

Left for later: `Infinity`, and `undefined` inside an array, are also saved as `null`, with the same effect on unique indexes.

### The search tree

Every index keeps its documents in a sorted tree from a separate library. Dylan asked for an up-to-date one. Measured with NeDB's own comparison function and 100,000 documents, on a shared machine, so only large differences count:

| Library | Last release | Insert | Look up | Long ranges | Memory |
|---|---|---|---|---|---|
| `@yetzt/binary-search-tree` (our 2.1.0) | 2021 | 232 ms | 188 ms | 56 ms | 14.5 MB |
| `@seald-io/binary-search-tree` (the re-fork) | 2023 | 212 ms | 160 ms | 62 ms | 14.5 MB |
| `@sailshq/binary-search-tree` | 2026 | 227 ms | 167 ms | 67 ms | 14.6 MB |
| `functional-red-black-tree` | 2014 | 205 ms | 87 ms | 13 ms | 12.2 MB |
| `@js-sdsl/ordered-map` | 2023 | 130 ms | 110 ms | 32 ms | 12.2 MB |
| **`sorted-btree`** | 2026 | 138 ms | 97 ms | 14 ms | 8.7 MB |

- **Choice:** `sorted-btree`. It's fast, uses the least memory, is actively maintained, has no dependencies and is MIT licensed.
- The three `binary-search-tree` packages are forks of the same library by Louis Chatriot. Sails' fork also brings `underscore` back.
- **Same answers:** 5 million random operations gave the same results as today's tree, with up to 1,800 different keys of all types, on versions 2.1.0 and 2.2.1.
- **Effect in NeDB is modest,** because most time goes elsewhere: loading took 1.08 s instead of 1.15 s, and the heap was 58 MB instead of 72 MB.
- It sits behind a small file of our own, `lib/tree.js`, so it can be replaced again without touching the indexes.

### What changes for people upgrading from 2.x

To list in the README and changelog:
- The `nodeWebkitAppName` option is gone. It was already deprecated.
- Indexed field names can't contain a comma. Existing indexes on such fields are dropped with a warning; the documents are not affected.
- `ensureIndex` and `removeIndex` called before loading call back before anything is written. Loading writes them.
- Mismatched encryption hooks are reported when loading, no longer by the constructor.
- A successful `update` always passes four arguments to its callback: `null` for missing results and `false` for `upsert`, where 2.x left them out. This matters for helpers that count arguments, such as `async.waterfall`. All other callbacks get the same arguments as in 2.x.
- Passing a filename string to the constructor, and `persistence.compactDatafile` and its relatives, still work but print a deprecation warning.
- Some error messages are worded differently; `errorType` is unchanged.
- **Going back:** 2.x can't open a file with a unique index on several fields (tested).

---

## What NeDB will promise

| Promise | 2.1.0 | seald 4.1.2 | Kept from |
|---|---|---|---|
| A failed save is reported and undone | Yes | No | 3.0.0 |
| A crash never stops the file from opening | Yes | No, small files | 3.0.0 |
| No error is silent, and none crashes the app by itself | Partly | No | 3.0.0 |
| One call is saved completely or not at all | No | No | 3.1.0 |
| Damage is noticed, and the original is kept | No | No | 3.1.0 |
| Another program's changes aren't overwritten silently | No | No | 3.1.0 |
| You choose how much a power cut can lose | No | No | 3.2.0 |

The second and fourth rows come from tests. Seald's version refused to open a file with five good documents and one half-written line. Killing the process during one insert of 60,000 documents left between 7,991 and 55,838 of them in the file with 2.1.0, and between 9,988 and 31,916 with seald's.

---

## Release 3.1.0: loss protection

### First step: simplify how indexes are changed

`ensureIndex` and `removeIndex` do all their work in their own turn, as they already do after `dropDatabase`. Then most of `_savedIndexes`, `_unsavedIndexes`, `_laterIndexChanges`, `waitingDrops` and `_droppedIndexes` can go. After that, the part of `_parseAsync` which merges index lines gets a function of its own.

### Memory holds what the file will hold

JSON saves `NaN`, `Infinity` and invalid dates as `null`, `undefined` in a list as `null`, and leaves out a field with `undefined`. Until the next load, memory holds the original value. So a unique index accepts `Infinity` next to `null`, or `{ p: undefined }` next to `{}`, and refuses both on the next load: the file can't be opened anymore. 2.1.0 and seald 4.1.2 have the same problem.

From 3.1.0, an insert or update changes these values the way saving does, before they reach the indexes. Datastores that are only in memory keep them, since nothing is saved.

### Check lines

Each save writes one extra line before its documents, listing a checksum for each line that follows:

```
{"$$batch":["9a3f01c2","07be55d1"]}
{"_id":"k1","name":"Ada"}
{"_id":"k2","name":"Grace"}
```

- The checksum is CRC-32 of the line as written, after the encryption hook, as 8 hex digits. Node has it built in (`zlib.crc32`); the browser needs a small version of its own.
- The check line goes through the hook too. Otherwise older versions using hooks couldn't read it.
- A full rewrite uses `$$block` instead of `$$batch`, with up to 1,000 documents each. A rewrite replaces the file in one step, so it can't be cut short and needs no all-or-nothing rule.
- Index changes are saved the same way.
- Apps can't create these lines by accident, because field names starting with `$` are refused.
- Cost: 25 bytes for a single save and about 11 bytes per document after compaction. Checking 100,000 lines took 27 ms.

### Rules when loading

Checksums are matched against the lines of their own batch or block, whatever their order, so one line removed by hand doesn't make all the following ones look damaged.

| What is found | What happens |
|---|---|
| Lines without a check line | Accepted as today: an older version wrote them, or someone added them by hand |
| The file ends in an **unfinished save** (defined below) | None of that save is applied. Warning `incomplete-save`. |
| A readable line whose checksum doesn't match | The value is **kept**, with warning `damaged`. People edit these files by hand, and dropping their edit would be a loss. |
| An unreadable line, or missing lines, anywhere else | Everything readable is kept. Warning `damaged`. |
| An unreadable check line | Its documents are treated as lines without one. Warning `damaged`. |

An unfinished save is the last `$$batch` in the file, when its first lines are intact and in order, and everything after them is missing, cut off mid-line, or zero bytes (which a power cut can leave). A half-written check line at the very end counts too. Anything else wrong in that batch is damage, so one bad byte never discards the documents around it.

`corruptAlertThreshold` keeps its meaning and counts unreadable lines only. An unfinished last save never counts. At `0`, a checksum mismatch also refuses to open.

### When loading rewrites the file

Today every load does, even if nothing changes. From 3.1.0, a load leaves the file alone if a rewrite would write the same again: only `$$block` lines and intact lines they list, one per document and index, and no index to add or remove. Loading 200,000 documents took 807 ms that way, instead of 923 ms today. It also means that a second program which only opens such a file doesn't look like a change to the first.

Two kinds of apps rely on the rewrite, so for them every load still does it:

- **With serialization hooks.** An app which turns on encryption, or changes its key, expects the file to be written anew.
- **With an explicit `fileMode`.** The rewrite is what applies it to an existing file.

`compaction.done` is sent in both cases, since the file is compact.

### Never erase the evidence

Today, loading drops unreadable lines and immediately rewrites the file without them. From 3.1.0, if anything was `damaged` or an unfinished save was left out:

1. Copy the original to `<datafile>.damaged-<date and time>`, with the same permissions, and flush it. With an explicit `fileMode`, the copy only gets the permissions which both have, so that `0o600` also covers it. Until it is complete, its name ends with `~`.
2. Only then rewrite the datafile.
3. If one of both fails, the datastore opens and can be searched, but the datafile stays untouched, and a copy made in step 1 is removed again. Each save first tries steps 1 and 2 again, and returns an error if they fail.

An unfinished save gets a copy as well, because someone deleting the last lines by hand looks exactly the same. In the browser, the copy is another entry in the same storage.

### Noticing other programs

After each load and write, remember the size of the datafile, and its identity (inode) where the system provides a reliable one. We already check the size before each save.

- **Before a save:** if the file isn't as we left it, still append, since that erases nothing, and warn once with `changed-elsewhere`. Start with a `\n` if the file doesn't end with one.
- **Before a compaction:** if it isn't as we left it, don't rewrite. The callback gets an error with `errorType: 'datafileChanged'`. Automatic compaction warns instead.
- **Until when:** the file counts as changed until `loadDatabase` succeeds. Our own later saves must not reset this. Until then the file keeps growing, which is the price of not erasing anything.
- **If the file is gone or empty, in Node:** nobody's changes can be overwritten, and memory holds the only full copy. Warn, and rewrite the file from memory at the next save. Today, the file would contain only the new save.
- **If it is gone in a browser or React Native:** it stays gone. There, only `dropDatabase` or clearing the storage removes it, for example at logout, and another open tab must not bring it back. It counts as changed: the next save is written, with a warning, and compactions are refused. Today, the next compaction brings everything back. An empty item isn't gone: it is what a compaction leaves once another tab has removed all documents.
- **Several browser tabs** on one datastore are supported, and take turns with Web Locks. What another tab has added is normal there, so a save doesn't warn about it. Only compactions are refused, which the README so far asks people to avoid by themselves. This also happens once another tab has only loaded the datastore, since its load compacts the datafile. That is safe, and the README and the messages say it.
- **Same size, but another inode:** some file systems and sync programs do that without changing anything. So compare a checksum of the contents before calling it a change. Browsers have no inode, so they do this before each compaction.
- **Several rewrites at once:** all programs write to `<datafile>~`. So a rewrite only writes a file which it has created itself. It then renames the file to a name of its own, such as `<datafile>~k3Xd81Qz~`, with at most 80 characters of the datafile's name, looks at it and at the datafile, and only then replaces the datafile. Otherwise an unfinished file of another program could become the datafile. A crash in between leaves this file. The README says that it can be deleted, and that it contains documents.
- **On Windows,** a file can't be replaced while something has it open, as virus scanners do for a moment. So a rename is tried again for about a second, and the datafile is checked again before each try.
- **While loading:** check again just before rewriting. If the file changed, read it again. After the third time, the load succeeds without rewriting it. It has read a complete state, as if the other save had come right after it, and the file counts as changed, with the warning `changed-elsewhere`. If it had to be rewritten, because of damage or an index, saves fail until the next load. At first, such a load failed with `datafileChanged`. But then a large file couldn't be opened at all while another program saved all the time, and moving the file away didn't help, since nothing was in memory.

The error must explain the choice: `loadDatabase` continues with what is in the file, and moving the file away makes the next save write what is in memory.

This isn't a lock. A change landing between the last check and the rewrite can still be lost, and the README must say so. In the browser the check runs inside the Web Lock, which closes that gap where Web Locks are available.

### When the file is in an unknown state

If cutting back a failed append fails as well, the file's end is unknown. NeDB has all data in memory, so the next save first rewrites the whole file. Until a rewrite succeeds, saves return errors.

The check for other programs still applies to this rewrite. Our own partial write doesn't count as a change: the file is ours if its size is between what it was before the append and what it would have been after.

### Compacting large files

Write the rewrite in pieces and wait for the disk to keep up. Their version hands every line to Node at once, so the whole file sits in memory. Pieces of 1,000 lines are also faster: 21 ms instead of 59 ms for 200,000 lines.

---

## Release 3.2.0: saving

### Group waiting saves

When several inserts, updates or removes are waiting in the queue, write them in one append. Separate saves took about 108 µs each with seald's code, against 11 µs each as one array.

- Each call keeps its own check line, so each is still all-or-nothing.
- Callbacks run in the same order as today, after the write.
- A `find`, `count`, index change or compaction ends the group and waits for it. A search therefore never returns something that isn't saved, as today.
- If the write fails, every call in the group gets the error, and they are undone in reverse order.
- Limit the group size so that one write can't grow without bound.

### Choose how hard to push

New option `flush`, modelled on Redis's [`appendfsync`](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/):

| Value | What a power cut can lose | Measured per save, one at a time |
|---|---|---|
| `'os'` (today, and the default for now) | Whatever the system hasn't written yet, about 30 seconds according to our README | 88 µs |
| `'everySecond'` | About the last second | 88 µs |
| `'always'` | Nothing that was confirmed | 187 µs |

These come from a bare test on a cloud machine. I expect `'always'` to be much slower on ordinary disks, which is why grouping comes in the same release. A crash of the program alone, without a power cut, loses nothing confirmed with any of the three.

- The timer must not keep the program running, and does nothing when there is nothing new.
- If a flush fails, don't simply try again: the system may have dropped the data and report success the second time, as [PostgreSQL found out](https://wiki.postgresql.org/wiki/Fsync_Errors). Rewrite the whole file from memory, as for an unknown state.
- With `'always'`, a failed flush is a failed save: undone and reported. With `'everySecond'` the save was already confirmed, so warn with `flush-failed`.
- The option has no effect in the browser and React Native.

### Still open: the default for `flush`

Nothing in 3.0.0 or 3.1.0 depends on this, so it can be settled while they are built. What to find out before 3.2.0:
- **Cost on real machines:** a laptop SSD, a hard disk, a Raspberry Pi with an SD card, and Windows. My only numbers come from a cloud machine.
- **Side effects:** a background flush can hold up saves made at the same moment, wakes a sleeping laptop disk, and wears SD cards.
- **What others do:** Redis flushes every second by default, and SQLite flushes each transaction. Check what embedded stores similar to this one chose, and why.
- **Whether the three levels are the right ones**, or whether an explicit "flush now" call would serve people better.

The result goes into this document as a recommendation, and Dylan decides. Every second, today's behavior and a different design are all possible outcomes.

---

## Warnings

One way to hear about everything that has no callback to go to:

```js
db.on('warning', function (w) {
  // w.type, w.message, w.filename, and details such as line numbers
})
```

- If nobody listens, Node prints it with `process.emitWarning` and the browser with `console.warn`. It never stops the program.
- At most one `damaged` warning per load, with the number of lines and the first ten line numbers.
- Never include document contents, since logs often end up elsewhere.
- Types: `unhandled-error` (a failed call without a callback) and `index-dropped` (3.0.0); `incomplete-save`, `damaged`, `changed-elsewhere` (3.1.0); `flush-failed` (3.2.0).

## How we'll know it works

- **3.0.0:** our tests and theirs pass on Node 22.12, 24 and 26. Each row in the fix tables has a test that fails on seald's code. Browser data and datafiles move from 2.1.0 to 3.0.0 and back.
- **3.1.0, cutting:** take a small datafile and cut it at every possible byte. It always opens, never with part of a batch, and what was left out is in the copy.
- **3.1.0, damage:** change each byte in turn. It never crashes, every change is either reported or harmless, and no other document is lost.
- **3.1.0, crash:** kill the process at random moments while it saves, on Linux and Windows. No partial batch, ever.
- **3.1.0, two programs:** two datastores on one file save, compact and load in random order. Nothing confirmed by either disappears without an error or a warning.
- **3.1.0, older versions:** 2.0.0, 2.1.0 and seald 4.1.2 open the new files.
- **3.2.0:** make each write and flush in a sequence fail in turn. Memory and the reloaded file always agree.
- **Speed:** loading and saving are at most 15% slower than in 3.0.0, measured by our benchmarks.

A real power cut can't be tested in CI. The README should say what was tested and how.

## Left to the builder

- Group size limit, file names of new modules, and how tests are organized.
- Whether to keep `standard` as the code style check. If so, it joins CI.
- Updating `AGENTS.md` for the new layout, commands and check lines.

## Afterwards

In this order, each with its own design: choosing indexes better, then a browser store that adds one entry per save. Keeping the file open between saves is also worth measuring once grouping is in.
