# Repository Scope And Priorities

This repository builds `@dills1220/nedb`, a maintained NeDB-compatible embedded datastore.

Primary deliverables:

- an in-memory and file-backed datastore for Node.js
- persistence in browsers and React Native through their own storage adapters
- the documented MongoDB-like query, update, indexing, and cursor API

Core priorities:

- backward-compatible public behavior
- persistence and compaction correctness without data loss
- deterministic query and index behavior
- maintainable local and CI workflows

## Active Boundaries

- `lib/datastore.js`, `lib/cursor.js`, and `lib/model.js` own public datastore and query behavior.
- `lib/indexes.js` and `lib/tree.js` own the indexes, and `lib/warnings.js` the `warning` event.
- `lib/persistence.js`, `lib/storage.js`, `lib/lines.js`, and `lib/executor.js` own durable storage and serialized execution.
- `browser-version/lib/` owns the substitutions for browsers and React Native, and `browser-version/out/` the generated files.
- `test/` and `integration/` own regression and package-level verification.

## Safe Refactor Boundaries

Do not refactor these without explicit instruction:

- the public CommonJS package entry point and callback API
- the append-only on-disk data format and compaction semantics
- query, projection, update, and index compatibility behavior
- browser mapping paths registered in `package.json`

Safe default changes:

- dependency and CI maintenance with compatibility verification
- focused correctness fixes with regression tests
- test coverage and deterministic fixture improvements
- documentation corrections that match verified behavior
