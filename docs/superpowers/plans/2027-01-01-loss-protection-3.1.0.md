# NeDB 3.1.0: Loss Protection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A save is there completely or not at all, damage is reported and the original kept, and nothing another program saved is overwritten silently.

**Architecture:** Index changes first move into their own turn, which removes most of today's bookkeeping. Then every save and rewrite writes a line with checksums before its lines, and loading uses it to tell an unfinished save from damage. What the datafile holds is remembered as size, checksum and inode, and compared before each write.

**Tech Stack:** Node.js 22.12+, CommonJS, mocha 11, chai 6, sinon, standard, webpack 5 for the browser files. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-refork-and-loss-protection-design.md`, sections "Release 3.1.0", "Warnings" and "How we'll know it works".

## Global Constraints

- Version `3.1.0`. Callback API, CommonJS, Node `>=22.12.0` and the browser minimums stay as in 3.0.0. No new runtime dependency.
- The only new lines in a datafile are `{"$$batch":[...]}` and `{"$$block":[...]}`. 2.0.0, 2.1.0, 3.0.0 and seald 4.1.2 open complete files which contain them.
- Loading and saving are at most 15% slower than in 3.0.0 (commit `20165d1`), measured in turns on the same machine.
- A warning's `message` never contains document contents.
- Every function of `lib/storage.js` which `lib/persistence.js` uses also exists in `storage.browser.js` and `storage.react-native.js`, with the same parameters. Only `readFileStream` is missing there, as today.
- Each task updates the README sections, JSDoc and `index.d.ts` entries its change makes wrong, and adds a line to `CHANGELOG.md` under `## [3.1.0]`. The built browser files and `API.md` are only built in Task 7.
- Tests for states that can't happen anymore are deleted, and named in the report. All others keep what they check.
- Tests don't depend on how fast the machine is: no time limits under a second, and a fake clock where time matters.
- Never push to `master`. No pull request until Dylan asks.

## Review Focus

1. An app turns on encryption, or changes its key: the next load still rewrites the whole file, so nothing old stays readable. (Task 5)
2. Several browser tabs save in turns, as the README allows: no warnings, and nobody's changes are lost. (Task 6)
3. The disk is full while a damaged file is copied: the datastore opens, the file stays as it is, saves fail with an error, and work again once there is space. (Task 5)
4. An editor on Windows changed all line ends, or someone corrected one document by hand: everything loads, and the line ends alone aren't called damage. (Task 4)
5. `await ensureIndexAsync()` before `loadDatabaseAsync()`: it doesn't wait forever, and its options win over the ones in the file. (Task 1)

## Files

| File | Responsibility | Change |
|---|---|---|
| `lib/checks.js` | Check lines: making them, and comparing them with what was read. No access to files, hooks or the datastore | Create |
| `lib/persistence.js` | Loading, saving, rewriting, and what the datafile holds | Modify |
| `lib/datastore.js` | Index changes, and values as they will be saved | Modify |
| `lib/model.js` | `toSaved` | Modify |
| `lib/storage.js`, `browser-version/lib/storage.*.js` | Writing in pieces, copying, comparing | Modify |
| `lib/customUtils.js`, `browser-version/lib/customUtils.js` | `crc32`, built in for Node.js and in plain JavaScript elsewhere | Modify |
| `test/checks.test.js`, `test/random.test.js`, `integration/crash.integration.test.js` | New tests | Create |

---

### Task 1: Change indexes in their own turn

**Files:**
- Modify: `lib/datastore.js`, `lib/persistence.js`
- Create: `test/random.test.js`
- Test: `test/db.test.js`, `test/db.async.test.js`, `test/persistence.test.js`

**Interfaces:**
- Produces: after a successful load, `db.indexes` and `db.ttlIndexes` are what the datafile holds, except during the turn of an index change. Nothing but the running operation changes memory. Tasks 3, 5 and 6 rely on both.
- Produces: `Datastore._requestedIndexes: Set<string>`, the names of indexes which were created or removed before a load had read the file.
- Removes: `_savedIndexes`, `_unsavedIndexes`, `_laterIndexChanges`, `_persistIndexAsync`, `_persistIndexRemovalAsync`, `_revertToSavedIndex`, `_addIndexChange`, `Persistence._droppedIndexes`.

The rules:

| `ensureIndex` or `removeIndex` is called | What happens |
|---|---|
| after loading, or while `dropDatabase` waits | All of it in its own turn: change memory, save, and put back the previous index and expiry if saving fails |
| before a load has read the file | Memory changes at once, and the name goes into `_requestedIndexes`. The promise doesn't wait for a load. The load takes these from memory and all others from the file, and empties the set once it has succeeded |
| between reading and the end of the load | In its own turn, after the load |

- [ ] **Step 1: Write the failing tests** in `test/db.test.js`, with `storage.appendFileAsync` replaced where it says so

```js
it('An index change only takes effect in its own turn')
// insert [{ _id: 1, a: 1 }, { _id: 2, a: 1 }] and ensureIndex({ fieldName: 'a', unique: true }), without waiting between them
// → the insert succeeds, ensureIndex rejects with errorType 'uniqueViolated', d.indexes.a is undefined, no $$indexCreated in the file
it('If an index change can not be saved, the previous index is back')
// failing append, for: a new index, an expiry added to an existing one, a removal
// → each rejects with the error, and d.indexes.a and d.ttlIndexes.a are strictly equal to what they were
it('An index created while a load rewrites the datafile is saved after it')
// hold crashSafeWriteFileLinesAsync, call ensureIndex, let it go → a second datastore on the file has the index
```

- [ ] **Step 2: Run them.** `npx mocha --timeout 10000 test/db.test.js -g "index change|created while a load"`. Expected: the first two fail.
- [ ] **Step 3: Implement the table above.** An index which a load leaves out is reported with `index-dropped` when that load has ended.
- [ ] **Step 4: Go through the tests which fail now.** A trial with a single changed line had 31 of them. The ones that read `d.indexes` right after the call wait for it first. The ones about states between the call and its turn are deleted.
- [ ] **Step 5: Random programs.** Create `test/random.test.js`: 300 programs of inserts, updates, removals, index changes, loads, drops and compactions, half of them without waiting for the one before, and with writes that fail. After each program, a second datastore on the file has the same documents and indexes as the first, and every confirmed document is there. Seeds are fixed, and a failure names its seed. Tasks 5 and 6 add to it.
- [ ] **Step 6: `npm run test:all && npm run lint`, then commit.** `lib/datastore.js` has to be clearly shorter. If it isn't, report that instead of committing.

---

### Task 2: Keep in memory what the datafile will hold

**Files:**
- Modify: `lib/model.js`, `lib/datastore.js` (`_prepareDocumentForInsertion`, `_updateAsync`)
- Test: `test/model.test.js`, `test/db.test.js`

**Interfaces:**
- Produces: `model.toSaved(obj)` changes a copied document in place and returns it. Anywhere in it, `NaN`, `Infinity`, `-Infinity` and invalid dates become `null`, `undefined` in a list becomes `null`, and fields with `undefined` are removed.

- [ ] **Step 1: Write the failing tests**

```js
it('A unique index refuses what would be the same once saved')
// pairs: [Infinity, null], [-Infinity, Infinity], [[undefined], [null]], [[Infinity], [null]], [{ p: undefined }, {}]
// for insert and for update: the second one rejects with errorType 'uniqueViolated', and the file loads again
it('Documents are the same before and after loading')
// random nested documents with all special values, inserted, updated with $set, $push and $inc, and replaced
// → the returned document, findOne, and findOne in a second datastore are deepStrictEqual
it('A datastore which is only in memory keeps Infinity')
```

- [ ] **Step 2: Run them.** Expected: the first two fail.
- [ ] **Step 3: Implement `toSaved`,** and call it unless `inMemoryOnly`: after the copy of an insert and before its `_id` is chosen, and on the finished document of an update.
- [ ] **Step 4: README:** the two warnings about `Infinity` (in "What can still be lost" and "Indexing") go. "Inserting documents" says that these values are changed when they are inserted, and not only after loading.
- [ ] **Step 5: `npm run test:all && npm run lint`, then commit.**

---

### Task 3: Write check lines, and rewrite in pieces

**Files:**
- Create: `lib/checks.js`, `test/checks.test.js`
- Modify: `lib/persistence.js`, the three storage files, both `customUtils.js`
- Test: `test/customUtil.test.js`, `test/persistence.test.js`, `test/browserStorage.test.js`, `test/reactNativeStorage.test.js`, `integration/versions.integration.test.js`

**Interfaces:**
- Produces: `customUtils.crc32(text, start = 0) → number`, over the UTF-8 bytes of `text`. `start` continues an earlier one: `crc32('def', crc32('abc')) === crc32('abcdef')`.
- Produces in `lib/checks.js`: `getChecksum(line) → string` (8 hex digits, lower case) and `getCheckLine(kind, lines) → string`, where `kind` is `'$$batch'` or `'$$block'`, and `lines` are as written, after the hook.
- Changes: `storage.crashSafeWriteFileLinesAsync(filename, lines, modes)` also takes an async iterable, and adds `\n` after each item. An item can be several lines joined with `\n`.

- [ ] **Step 1: Write the failing tests**

```js
// checks.test.js
assert.equal(getCheckLine('$$batch', ['{"_id":"k1","name":"Ada"}']), `{"$$batch":["${zlib.crc32('{"_id":"k1","name":"Ada"}').toString(16).padStart(8, '0')}"]}`)
// customUtil.test.js, for the browser version: equal to zlib.crc32 for '', 'abc', 'é€😀', '\ud800x', 'x\udc00', and 1,000 random strings
// persistence.test.js
it('Every save starts with a check line')         // an insert of 2, a multi update, a remove and an ensureIndex: 4 $$batch lines, each followed by its lines
it('A rewrite has a check line for every 1,000 lines') // 2,500 documents and 1 index → $$block lines with 1000, 1000 and 501 checksums
it('Check lines go through the hooks')            // with a base64 hook, no line of the file contains '$$'
it('A rewrite does not hold the whole file in memory') // storage stub which takes one piece and waits: at most 2,000 documents were serialized
it('If the hook fails during a rewrite, the datafile stays')  // the hook throws at document 1,500: same bytes as before, no `~` file
```

- [ ] **Step 2: Run them.** Expected: all fail, except the last one.
- [ ] **Step 3: Implement.** The hook runs on the lines first, then the check line is made from the results and goes through the hook itself. In Node.js, `fsPromises.writeFile` takes an async iterable and waits for the disk.
- [ ] **Step 4: Older versions.** In `integration/versions.integration.test.js`, 2.1.0 and seald 4.1.2 open files with both kinds of check lines, with and without hooks. Loading itself doesn't change in this task, so the suite also shows that 3.0.0 opens them.
- [ ] **Step 5: A `compaction.done` listener that throws** is an uncaught exception, as for `onload`, and no longer makes the load or compaction fail. Test it for both.
- [ ] **Step 6: `npm run test:all && npm run lint`, then commit.**

---

### Task 4: Read check lines: all or nothing, and report damage

**Files:**
- Modify: `lib/checks.js`, `lib/persistence.js` (`_parseAsync`), `lib/warnings.js` if needed
- Create: `integration/crash.integration.test.js`
- Test: `test/checks.test.js`, `test/persistence.test.js`

**Interfaces:**
- Produces in `lib/checks.js`: `class CheckReader`
  - `constructor (apply)`: `apply(value)` is called in file order for each line that counts. The lines of a `$$batch` are held back until the next check line or `end()`.
  - `add (candidates, value, lineNumber, isUnfinished)`: `candidates` as from `getCandidates`, `value` is `null` if the line can't be read. A checksum matches if it is the one of any candidate.
  - `end () → { isSaveUnfinished: boolean, damaged: number, damagedLines: number[], isPlain: boolean }`: `damaged` is how many checksums found no line, plus unreadable lines without one. `damagedLines` has the first ten line numbers, for a missing line the one of its check line. `isPlain` is `true` if every line was listed by a `$$block` line.
- `_parseAsync` returns that as `report`, next to `data` and `indexes`. The merging of index lines at its end becomes a function of its own.

The rules are the table "Rules when loading" in the design. In addition:

- An unreadable last line without a line feed that belongs to no batch is an unfinished save, as in files of 3.0.0.
- A readable line whose checksum doesn't match is damage, also as the last one: someone may have edited it.
- `corruptAlertThreshold` counts unreadable lines against all lines except check lines. At `0`, any damage refuses the file. An unfinished save never does.

- [ ] **Step 1: Write the failing tests:** one per row of the design's table and per rule above, and these

```js
it('Cut at any byte, a file opens without a part of a save')
// a $$block of 3 documents, a $$batch of 1, a $$batch of 3. For every length: loading succeeds, the last save is there
// completely or not at all, and everything before it is there. corruptAlertThreshold: 1, since the file is so small
it('A changed byte is reported, or changes nothing')
// the same file, each byte replaced by 'x', '"' and NUL: loading never crashes, documents on other lines are all there, and
// either there is a `damaged` or `incomplete-save` warning, or the documents are the original ones
it('Changed line ends are not damage')   // the file with \r\n and a byte order mark: no warning
it('A document edited by hand is kept')  // one `damaged` warning with its line number, and the edited value
it('A line removed or moved by hand does not affect the others')
```

- [ ] **Step 2: Run them.** Expected: all fail except "Changed line ends are not damage".
- [ ] **Step 3: Implement,** with the warnings `incomplete-save` and `damaged` (details `count` and `lines`), at most one of each per load.
- [ ] **Step 4: Crash test** in `integration/crash.integration.test.js`: a child process inserts 20,000 documents with one call and is killed with SIGKILL when the file has reached a random size, 8 times. Afterwards there are 0 or 20,000, and all of them if the call was confirmed. It also runs on Windows in CI.
- [ ] **Step 5: `npm run test:all && npm run lint`, then commit.** Report the time to load 200,000 documents, next to 3.0.0.

---

### Task 5: Keep the original, and only rewrite if needed

**Files:**
- Modify: `lib/persistence.js`, the three storage files, `index.d.ts`, `README.md`
- Test: `test/persistence.test.js`, `test/browserStorage.test.js`, `test/reactNativeStorage.test.js`

**Interfaces:**
- Consumes: `report` from Task 4.
- Produces: `storage.copyFileAsync(from, to)`: fails if `to` exists. In Node.js, the copy keeps permissions and, if possible, the owner, and is flushed together with its folder.
- Produces: `Persistence._mustRewrite: boolean` and `Persistence._mustCopy: boolean`. While `_mustRewrite` is set, a save rewrites the datafile from memory, which already has the change, instead of appending. While `_mustCopy` is set, every rewrite first copies.

- [ ] **Step 1: Leave a compact file alone.** A load skips the rewrite, but still sends `compaction.done`, if all of this is true: `isPlain` and no damage, each document and index has one line, the file ends with `\n`, no line needed another candidate, the indexes in memory are the ones of the file, there are no hooks, and no explicit `fileMode`. Tests: the inode stays the same for such a file, and changes for each condition that isn't met. One test turns on a base64 hook for a plain file, and no plain text is left after the load.
- [ ] **Step 2: Copy before erasing.** If a save was unfinished or anything was damaged, the load copies the datafile to `<datafile>.damaged-2027-01-01T14-54-56-446Z` (the current time, `:` and `.` as `-`), then rewrites. If that name exists, add `-2` and so on. The warning is sent after that, with the name as `copy`. Tests: same bytes and permissions, also in both other storages, and no copy for a healthy file.
- [ ] **Step 3: If copying fails,** loading still succeeds, the datafile keeps its bytes, and the warning says so, with `copy: null`. Each save and compaction tries again, and returns the error if it fails, with the change undone. Test with a copy that fails twice, then works: the third save succeeds, and the copy has the original bytes.
- [ ] **Step 4: An unknown end.** If cutting back a failed append fails as well, storage sets `err.isEndUnknown = true`, and the next save rewrites. If that rewrite has replaced the file and only flushing the folder fails, the save counts as done, since appends aren't flushed either. Test: append and truncate fail, two saves later the file has all confirmed documents and no others. In `test/random.test.js`, both can fail now.
- [ ] **Step 5: README:** "If a save fails", "What can still be lost" and "Warnings". Copies are never deleted by NeDB, so say that.
- [ ] **Step 6: `npm run test:all && npm run lint`, then commit.**

---

### Task 6: Notice other programs

**Files:**
- Modify: `lib/persistence.js`, `lib/datastore.js` (`setAutocompactionInterval`), the three storage files, `index.d.ts`, `README.md`
- Test: `test/persistence.test.js`, `test/random.test.js`, `test/browserStorage.test.js`, `test/reactNativeStorage.test.js`, `browser-version/test/testMultipleTabs.js`

**Interfaces:**
- Produces: `storage.getStateAsync(filename) → { size, id } | null`. `null` if the file is missing or empty. `size` is in bytes in Node.js, otherwise the length of the text. `id` is the device and inode in Node.js, otherwise `null`.
- Produces: `Persistence._expected: { size, maxSize, id, crc }`, what the datafile holds as far as this datastore knows. Every load, save and rewrite updates it. `maxSize` is larger than `size` only after a failed append with an unknown end.
- Changes: `storage.appendFileAsync(filename, data, options)` takes `options.expected` and resolves to `{ size, id, isChanged, isGone }`. If the file was changed, it first writes a `\n` if the last line has none. In Node.js, if the file is gone, it writes nothing and leaves that to the caller.
- Changes: `storage.crashSafeWriteFileLinesAsync(filename, lines, modes, isOursAsync)` asks `isOursAsync()` before it starts and right before it replaces the file, and otherwise fails with `errorType: 'datafileChanged'`. Before replacing, it also checks that `<datafile>~` has the size it wrote, since another program can be using the same name.

**Is the file ours?** Another size: no. Same size and `id`: yes. Same size, but another `id` or none: compare `crc` with the contents. If that is equal, it is ours, and from then on `id` isn't compared anymore, because this file system doesn't keep it.

| The file isn't ours | Node.js | Browser and React Native |
|---|---|---|
| A save | Appended. One `changed-elsewhere` warning until the next load | Appended, no warning |
| A save, and the file is gone | Written again from memory, with the warning. The file is ours again | Only the save is written, with the warning |
| `compactDatafile` | Fails with `errorType: 'datafileChanged'` | The same |
| Automatic compaction | Skipped. The same single warning | Skipped, with one warning |
| The rewrite of a load | Read again. After the third time, succeeds without rewriting, and the file counts as changed (the spec says why) | Can't happen under the lock. Otherwise the same |

Once changed, the file counts as changed until a load succeeds, whatever our own saves do. The error says what the choices are: load again to continue with what is in the file, or move the file away to keep what is in memory.

- [ ] **Step 1: Write the failing tests:** one per cell of the table, and these

```js
it('A confirmed document of another datastore is not deleted by a compaction')
// a and b on one file, b inserts, a compacts → a gets datafileChanged, and the document is in the file
it('A copy of the same contents is not a change')   // replace the file by a copy: no warning, and compacting works
it('The warning does not come back with each save') // three saves after a change → one warning
it('After a load, everything works again')
it('Two datastores on one file lose nothing silently')
// in random.test.js: 300 programs of saves, compactions and loads in both, and a last save in each. A confirmed document which is missing
// from the file was either removed, or a datastore has warned or returned datafileChanged
```

- [ ] **Step 2: Run them.** Expected: all fail, except the copy of the same contents.
- [ ] **Step 3: Implement.** Compactions in a browser take the lock of the datafile now, as loads do.
- [ ] **Step 4: Browser pages.** `testMultipleTabs` also checks that a compaction in one tab is refused after the other has saved, that there is no warning, and that a dropped datastore stays gone when the other tab saves and compacts. Run it in Chromium.
- [ ] **Step 5: README:** "Creating/loading a database", "What can still be lost", "Warnings" and "Using the same datastore in several tabs". Say that this isn't a lock: a change which lands in the moment between the last check and the rewrite can still be lost.
- [ ] **Step 6: `npm run test:all && npm run lint`, then commit.**

---

### Task 7: Speed and release preparation

**Files:**
- Modify: `package.json`, `package-lock.json`, `CHANGELOG.md`, `README.md`, `AGENTS.md`, `API.md`, `browser-version/out/*`, `typings-tests.ts`

- [ ] **Step 1: Measure** 3.0.0 and this branch in turns, the best of at least 7 rounds: 3,000 single inserts, one insert of 100,000, compacting 100,000, and loading 200,000 documents from a compact file, from one with changes, and from a file of 3.0.0. If one is more than 15% slower, find out why and fix it, or report it with the numbers. Don't raise the limit.
- [ ] **Step 2: Read the whole README** once as a new user. "Going back" says what 2.1.0, 3.0.0 and seald 4.1.2 do with the new files, including that seald 4.1.2 refuses small files whose last save was cut short.
- [ ] **Step 3: AGENTS.md:** `lib/checks.js`, and check lines as part of the format.
- [ ] **Step 4: Version `3.1.0`,** then `npm run build:browser && npm run generateDocs:markdown && npm run test:browser`.
- [ ] **Step 5: Everything once more** on Node.js 22.12, 24 and 26: `npm run test:all`, `npm run lint`, `npm run test:typings`, `npm run coverage:check`, and the browser pages with both built files in Chromium. Commit.

---

## After the plan: steps that need Dylan

1. Merge the pull request with Seald's history, and publish 3.0.0 before this.
2. Ask for the pull request of 3.1.0. A normal squash is fine for it.
