# Changelog

## [3.0.0] - unreleased

Based on @seald-io/nedb 4.1.2 (84b6fc9). Their history is in CHANGELOG-seald.md.

### Fixed

- Loading and compacting keep the permissions of an existing datafile, and its owner and group if possible, unless
  `modes.fileMode` is given. Before, every datafile became readable by everyone (`0o644`). If the group can't be kept,
  the new one only gets the permissions which everyone has.
- `modes.fileMode` and `modes.dirMode` can be given one without the other in TypeScript.
- An error while flushing or closing a file is reported with its cause, and a folder which can't be flushed is ignored,
  instead of failing with a `TypeError`.
- Documents don't come back after `dropDatabase` because of a `<datafile>~` left by a failed or stopped rewrite: it is
  removed too, and a failed rewrite removes it.
- A datafile which can't be looked for, e.g. because of an I/O error or a network drive which is gone for a moment, is no
  longer taken for missing: before, loading could put an empty file or an old `<datafile>~` in its place, and
  `dropDatabase` reported success although the file was still there. Loading and `dropDatabase` fail now.
- In browsers and React Native, storage errors reach the caller, and the failed change is undone in memory. Before, they
  were only printed: a failed save looked like a success, and a datastore which couldn't be read opened empty, which
  then replaced the saved data.
- Several browser tabs can load, change and drop the same datastore at the same time without losing each other's changes,
  if the browser has the Web Locks API. They take turns with tabs which still run 2.1.0.
