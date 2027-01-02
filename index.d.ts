// Type definitions for @dills1220/nedb 3.0.0
// Project: https://github.com/dills122/nedb, built on https://github.com/seald/nedb and https://github.com/louischatriot/nedb
// Definitions by: Timothée Rebours <https://gihub.com/tex0l>
//                 Mehdi Kouhen <https://github.com/arantes555>
//                 Stefan Steinhart <https://github.com/reppners>
//                 Anthony Nichols <https://github.com/anthonynichols>
//                 Alejandro Fernandez Haro <https://github.com/afharo>
//                 Pierre de la Martinière <https://github.com/martpie>
// TypeScript Version: 4.9

/// <reference types="node" />

import { EventEmitter } from "events";

export default Nedb;

export type Document<Schema> = Schema & {
  _id: string;
};

declare class Nedb<Schema = Record<string, any>> extends EventEmitter {
  constructor(pathOrOptions?: string | Nedb.DataStoreOptions);

  persistence: Nedb.Persistence;

  autoloadPromise: Promise<void> | null;

  loadDatabase(callback?: (err: Nedb.DatastoreError | null) => void): void;

  loadDatabaseAsync(): Promise<void>;

  dropDatabase(callback?: (err: Nedb.DatastoreError | null) => void): void;

  dropDatabaseAsync(): Promise<void>;

  compactDatafile(callback?: (err: Nedb.DatastoreError | null) => void): void;

  compactDatafileAsync(): Promise<void>;

  setAutocompactionInterval(interval: number): void;

  stopAutocompaction(): void;

  getAllData<T extends Schema>(): Document<T>[];

  ensureIndex(
    options: Nedb.EnsureIndexOptions,
    callback?: (err: Nedb.DatastoreError | null) => void
  ): void;

  ensureIndexAsync(options: Nedb.EnsureIndexOptions): Promise<void>;

  removeIndex(fieldName: string | string[], callback?: (err: Nedb.DatastoreError | null) => void): void;

  removeIndexAsync(fieldName: string | string[]): Promise<void>;

  insert<T extends Schema[]>(
    newDocs: Nedb.NotAny<T>,
    callback?: (err: Nedb.DatastoreError | null, documents: Document<T[number]>[]) => void
  ): void;
  insert<T extends Schema>(
    newDoc: T,
    callback?: (err: Nedb.DatastoreError | null, document: Document<T>) => void
  ): void;
  insert<T extends Schema>(
    newDocs: T[],
    callback?: (err: Nedb.DatastoreError | null, documents: Document<T>[]) => void
  ): void;

  insertAsync<T extends Schema[]>(newDocs: Nedb.NotAny<T>): Promise<Document<T[number]>[]>;
  insertAsync<T extends Schema>(newDoc: T): Promise<Document<T>>;
  insertAsync<T extends Schema>(newDocs: T[]): Promise<Document<T>[]>;

  count(query: any, callback: (err: Nedb.DatastoreError | null, n: number) => void): void;
  count(query?: any): Nedb.QueryCursor<number>;

  countAsync(query?: any): Nedb.QueryCursor<number>;

  find<T extends Schema>(
    query: any,
    callback: (err: Nedb.DatastoreError | null, documents: Document<T>[]) => void
  ): void;
  find<T extends Schema>(
    query: any,
    projection: any,
    callback: (err: Nedb.DatastoreError | null, documents: Document<T>[]) => void
  ): void;
  find<T extends Schema>(
    query: any,
    projection?: any
  ): Nedb.QueryCursor<Document<T>[]>;
  /** For a callback which can be `undefined` */
  find<T extends Schema>(
    query: any,
    projection: any,
    callback?: (err: Nedb.DatastoreError | null, documents: Document<T>[]) => void
  ): void;

  findAsync<T extends Schema>(
    query: any,
    projection?: any
  ): Nedb.QueryCursor<Document<T>[]>;

  /** If no document matches, the callback gets `null` */
  findOne<T extends Schema>(
    query: any,
    projection: any,
    callback: (err: Nedb.DatastoreError | null, document: Document<T>) => void
  ): void;
  /** If no document matches, the callback gets `null` */
  findOne<T extends Schema>(
    query: any,
    callback: (err: Nedb.DatastoreError | null, document: Document<T>) => void
  ): void;
  findOne<T extends Schema>(
    query: any,
    projection?: any
  ): Nedb.QueryCursor<Document<T> | null>;

  /** If no document matches, the result is `null` */
  findOneAsync<T extends Schema>(
    query: any,
    projection?: any
  ): Nedb.QueryCursor<Document<T>>;

  update(
    query: any,
    updateQuery: any,
    callback: (
      err: Nedb.DatastoreError | null,
      numberOfUpdated: number,
      affectedDocuments: null,
      upsert: boolean
    ) => void
  ): void;
  update<T extends Schema, O extends Nedb.UpdateOptions>(
    query: any,
    updateQuery: any,
    options?: O,
    callback?: (
      err: Nedb.DatastoreError | null,
      numberOfUpdated: number,
      affectedDocuments: Nedb.AffectedDocuments<T, O>,
      upsert: boolean
    ) => void
  ): void;

  updateAsync<T extends Schema, O extends Nedb.UpdateOptions>(
    query: any,
    updateQuery: any,
    options?: O
  ): Promise<{
    numAffected: number;
    affectedDocuments: Nedb.AffectedDocuments<T, O>;
    upsert: boolean;
  }>;

  remove(
    query: any,
    options: Nedb.RemoveOptions,
    callback?: (err: Nedb.DatastoreError | null, n: number) => void
  ): void;
  remove(query: any, callback?: (err: Nedb.DatastoreError | null, n: number) => void): void;

  removeAsync(query: any, options?: Nedb.RemoveOptions): Promise<number>;

  addListener(event: "compaction.done", listener: () => void): this;
  addListener(event: "warning", listener: (warning: Nedb.Warning) => void): this;
  on(event: "compaction.done", listener: () => void): this;
  on(event: "warning", listener: (warning: Nedb.Warning) => void): this;
  once(event: "compaction.done", listener: () => void): this;
  once(event: "warning", listener: (warning: Nedb.Warning) => void): this;
  prependListener(event: "compaction.done", listener: () => void): this;
  prependListener(event: "warning", listener: (warning: Nedb.Warning) => void): this;
  prependOnceListener(event: "compaction.done", listener: () => void): this;
  prependOnceListener(event: "warning", listener: (warning: Nedb.Warning) => void): this;
  removeListener(event: "compaction.done", listener: () => void): this;
  removeListener(event: "warning", listener: (warning: Nedb.Warning) => void): this;
  off(event: "compaction.done", listener: () => void): this;
  off(event: "warning", listener: (warning: Nedb.Warning) => void): this;
  listeners(event: "compaction.done"): Array<() => void>;
  listeners(event: "warning"): Array<(warning: Nedb.Warning) => void>;
  rawListeners(event: "compaction.done"): Array<() => void>;
  rawListeners(event: "warning"): Array<(warning: Nedb.Warning) => void>;
  listenerCount(type: "compaction.done" | "warning"): number;
}

declare namespace Nedb {
  /** What callbacks get if a call fails. Errors of the file system are passed on as they are */
  interface DatastoreError extends Error {
    /** `uniqueViolated`, or `datafileChanged` if something else has changed the datafile, so that it can't be rewritten */
    errorType?: string;
    /** The value which violates a unique index */
    key?: any;
  }

  /** A problem that has no callback or promise to go to */
  interface Warning {
    type: "unhandled-error" | "index-dropped" | "incomplete-save" | "damaged" | "changed-elsewhere";
    message: string;
    filename: string | null;
    /** The method which failed */
    operation?: string;
    error?: Error & { errorType?: string; code?: string };
    /** The index which was dropped */
    indexName?: string;
    /** How many lines of the datafile were changed, unreadable or missing */
    count?: number;
    /** The first ten line numbers, as they were before loading */
    lines?: number[];
    /** The copy of the datafile as it was before loading, `null` if it couldn't be copied and repaired */
    copy?: string | null;
  }

  /** A cursor without a callback. `await` and `exec` both give the result */
  interface ResultCursor<Result> extends Promise<Result> {
    sort(query: any): this;
    skip(n: number): this;
    limit(n: number): this;
    projection(query: any): this;
    exec(callback?: (err: DatastoreError | null, result: Result) => void): void;
    execAsync(): Promise<Result>;
  }

  /**
   * Lets you assign all cursors to a `Cursor<T>`, which was the type of all of them. With `this: never`, nothing of it can be
   * called, and it doesn't count for `await`
   */
  interface AssignableToCursor {
    exec(this: never, callback: (err: DatastoreError | null, result: any) => void): void;
    execAsync(this: never): Promise<any>;
    then(this: never, onFulfilled?: ((value: any) => any) | null, onRejected?: ((reason: any) => any) | null): Promise<any>;
    catch(this: never, onRejected?: ((reason: any) => any) | null): Promise<any>;
    finally(this: never, onFinally?: (() => void) | null): Promise<any>;
  }

  /** What the functions return without a callback */
  type QueryCursor<Result> = AssignableToCursor & ResultCursor<Result>;

  /** For code which names the type of a cursor. `QueryCursor` is exact about the result of `await` and `exec` */
  interface Cursor<T> extends Promise<Document<T>> {
    sort(query: any): Cursor<T>;
    skip(n: number): Cursor<T>;
    limit(n: number): Cursor<T>;
    projection(query: any): Cursor<T>;
    exec(callback?: (err: DatastoreError | null, documents: Document<T>[]) => void): void;
    execAsync(): Promise<Document<T>>;
  }

  /** For code which names the type of the cursor which `count` returns */
  interface CursorCount {
    exec(callback: (err: DatastoreError | null, count: number) => void): void;
  }

  /** Doesn't accept `any`, so that it isn't taken for a list of documents */
  type NotAny<T> = 0 extends 1 & T ? never : T;

  /**
   * With `returnUpdatedDocs`, the document which was updated. If nothing matched, it is `undefined`, although the type says
   * `null`. With `multi` too, a list. With `upsert`, it is always the document, and not a list, if one was inserted
   */
  type AffectedDocuments<T, O extends UpdateOptions> =
    O["returnUpdatedDocs"] extends true ? O["multi"] extends true ? Document<T>[] | null : Document<T> | null
      : O["upsert"] extends true ? Document<T> | null
      : null;

  interface DataStoreOptions {
    filename?: string;
    timestampData?: boolean;
    inMemoryOnly?: boolean;
    autoload?: boolean;
    onload?(error: DatastoreError | null): any;
    beforeDeserialization?(line: string): string|Promise<string>;
    afterSerialization?(line: string): string|Promise<string>;
    testSerializationHooks?: boolean;
    corruptAlertThreshold?: number;
    compareStrings?(a: string, b: string): number;
    modes?: { fileMode?: number; dirMode?: number };
  }

  interface UpdateOptions {
    multi?: boolean;
    upsert?: boolean;
    returnUpdatedDocs?: boolean;
  }

  interface RemoveOptions {
    multi?: boolean;
  }

  interface EnsureIndexOptions {
    fieldName: string | string[];
    unique?: boolean;
    sparse?: boolean;
    expireAfterSeconds?: number;
  }

  interface Persistence {
    /** @deprecated */
    compactDatafile(callback?: (err: DatastoreError | null) => void): void;
    /** @deprecated */
    setAutocompactionInterval(interval: number): void;
    /** @deprecated */
    stopAutocompaction(): void;
  }
}
