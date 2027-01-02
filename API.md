## Classes

<dl>
<dt><a href="#Cursor">Cursor</a> ⇐ <code>Promise</code></dt>
<dd><p>Manage access to data, be it to find, update or remove it.</p>
<p>It extends <code>Promise</code> so that its methods (which return <code>this</code>) are chainable &amp; awaitable.</p></dd>
<dt><a href="#Datastore">Datastore</a> ⇐ <code><a href="http://nodejs.org/api/events.html">EventEmitter</a></code></dt>
<dd><p>The <code>Datastore</code> class is the main class of NeDB.</p></dd>
<dt><a href="#Persistence">Persistence</a></dt>
<dd><p>Under the hood, NeDB's persistence uses an append-only format, meaning that all
updates and deletes actually result in lines added at the end of the datafile,
for performance reasons. The database is automatically compacted (i.e. put back
in the one-line-per-document format) every time you load each database within
your application, unless it already is.</p>
<p>Each save starts with a line that has a checksum for each of its other lines. A rewritten datafile has such a line before every
1,000 lines, or earlier if the lines are long. Loading compares them.</p>
<p>Persistence handles the compaction exposed in the Datastore [compactDatafileAsync](#Datastore+compactDatafileAsync),
[setAutocompactionInterval](#Datastore+setAutocompactionInterval).</p>
<p>Since version 3.0.0, using [persistence](#Datastore+persistence) methods manually is deprecated.</p>
<p>No other operation can happen during a compaction. Most projects don't need more
than the one at loading.</p>
<p>Loading leaves out the last save if it was cut short, and lines which can't be
read, as long as they aren't more than the option <code>corruptAlertThreshold</code> allows.
The compaction after it copies the datafile first, and then removes both from it.
Lines which were changed but can still be read are kept. All of this is reported
with a <code>warning</code> event.</p>
<p>If something else has changed the datafile, such as another program, a compaction
is refused, since it would delete these changes. Saves are still added to the file.</p>
<p>Compaction forces the OS to physically flush the data to disk, while appends to
the datafile don't: the OS decides when it writes these. So a crash of the whole
system, or a power failure, can lose the last changes, but not the ones which
were there at the last compaction. A crash of only your program doesn't lose
saves which were reported as successful.</p></dd>
</dl>

## Typedefs

<dl>
<dt><a href="#NoParamCallback">NoParamCallback</a> : <code>function</code></dt>
<dd><p>Callback with no parameter</p></dd>
<dt><a href="#compareStrings">compareStrings</a> ⇒ <code>number</code></dt>
<dd><p>String comparison function.</p>
<pre class="prettyprint source"><code>  if (a &lt; b) return -1
  if (a > b) return 1
  return 0
</code></pre></dd>
<dt><a href="#MultipleDocumentsCallback">MultipleDocumentsCallback</a> : <code>function</code></dt>
<dd><p>Callback that returns an Array of documents.</p></dd>
<dt><a href="#SingleDocumentCallback">SingleDocumentCallback</a> : <code>function</code></dt>
<dd><p>Callback that returns a single document.</p></dd>
<dt><a href="#AsyncFunction">AsyncFunction</a> ⇒ <code>Promise.&lt;*&gt;</code></dt>
<dd><p>Generic async function.</p></dd>
<dt><a href="#GenericCallback">GenericCallback</a> : <code>function</code></dt>
<dd><p>Callback with generic parameters.</p></dd>
<dt><a href="#document">document</a> : <code>object</code></dt>
<dd><p>Generic document in NeDB.
It consists of an Object with anything you want inside.</p></dd>
<dt><a href="#query">query</a> : <code>Object.&lt;string, *&gt;</code></dt>
<dd><p>Nedb query.</p>
<p>Each key of a query references a field name, which can use the dot-notation to reference subfields inside nested
documents, arrays, arrays of subdocuments and to match a specific element of an array.</p>
<p>Each value of a query can be one of the following:</p>
<ul>
<li><code>string</code>: matches all documents which have this string as value for the referenced field name</li>
<li><code>number</code>: matches all documents which have this number as value for the referenced field name</li>
<li><code>Regexp</code>: matches all documents which have a value that matches the given <code>Regexp</code> for the referenced field name</li>
<li><code>object</code>: matches all documents which have this object as deep-value for the referenced field name</li>
<li>Comparison operators: the syntax is <code>{ field: { $op: value } }</code> where <code>$op</code> is any comparison operator:
<ul>
<li><code>$lt</code>, <code>$lte</code>: less than, less than or equal</li>
<li><code>$gt</code>, <code>$gte</code>: greater than, greater than or equal</li>
<li><code>$in</code>: member of. <code>value</code> must be an array of values</li>
<li><code>$ne</code>, <code>$nin</code>: not equal, not a member of</li>
<li><code>$exists</code>: checks whether the document posses the property <code>field</code>. <code>value</code> should be true or false</li>
<li><code>$regex</code>: checks whether a string is matched by the regular expression. Contrary to MongoDB, the use of
<code>$options</code> with <code>$regex</code> is not supported, because it doesn't give you more power than regex flags. Basic
queries are more readable so only use the <code>$regex</code> operator when you need to use another operator with it</li>
<li><code>$size</code>: if the referenced filed is an Array, matches on the size of the array</li>
<li><code>$elemMatch</code>: matches if at least one array element matches the sub-query entirely</li>
</ul>
</li>
<li>Logical operators: You can combine queries using logical operators:
<ul>
<li>For <code>$or</code> and <code>$and</code>, the syntax is <code>{ $op: [query1, query2, ...] }</code>.</li>
<li>For <code>$not</code>, the syntax is <code>{ $not: query }</code></li>
<li>For <code>$where</code>, the syntax is:</li>
</ul>
<pre class="prettyprint source"><code>{ $where: function () {
  // object is 'this'
  // return a boolean
} }
</code></pre>
</li>
</ul></dd>
<dt><a href="#projection">projection</a> : <code>Object.&lt;string, (0|1)&gt;</code></dt>
<dd><p>Nedb projection.</p>
<p>You can give <code>find</code> and <code>findOne</code> an optional second argument, <code>projections</code>.
The syntax is the same as MongoDB: <code>{ a: 1, b: 1 }</code> to return only the <code>a</code>
and <code>b</code> fields, <code>{ a: 0, b: 0 }</code> to omit these two fields. You cannot use both
modes at the time, except for <code>_id</code> which is by default always returned and
which you can choose to omit. You can project on nested documents.</p>
<p>To reference subfields, you can use the dot-notation.</p></dd>
<dt><a href="#serializationHook">serializationHook</a> ⇒ <code>string</code> | <code>Promise.&lt;string&gt;</code></dt>
<dd><p>The <code>beforeDeserialization</code> and <code>afterSerialization</code> callbacks are hooks which are executed respectively before
parsing each line of the datafile and before writing it. They can be used for example to encrypt the Datastore.
The <code>beforeDeserialization</code> should revert what <code>afterSerialization</code> has done.</p></dd>
<dt><a href="#rawIndex">rawIndex</a></dt>
<dd></dd>
</dl>

<a name="Cursor"></a>

## Cursor ⇐ <code>Promise</code>
<p>Manage access to data, be it to find, update or remove it.</p>
<p>It extends <code>Promise</code> so that its methods (which return <code>this</code>) are chainable &amp; awaitable.</p>

**Kind**: global class  
**Extends**: <code>Promise</code>  

* [Cursor](#Cursor) ⇐ <code>Promise</code>
    * [new Cursor(db, query, [mapFn])](#new_Cursor_new)
    * _instance_
        * [.db](#Cursor+db) : [<code>Datastore</code>](#Datastore)
        * [.query](#Cursor+query) : [<code>query</code>](#query)
        * [.limit(limit)](#Cursor+limit) ⇒ [<code>Cursor</code>](#Cursor)
        * [.skip(skip)](#Cursor+skip) ⇒ [<code>Cursor</code>](#Cursor)
        * [.sort(sortQuery)](#Cursor+sort) ⇒ [<code>Cursor</code>](#Cursor)
        * [.projection(projection)](#Cursor+projection) ⇒ [<code>Cursor</code>](#Cursor)
        * [.exec([_callback])](#Cursor+exec)
        * [.execAsync()](#Cursor+execAsync) ⇒ <code>Promise.&lt;(Array.&lt;document&gt;\|\*)&gt;</code>
    * _inner_
        * [~mapFn](#Cursor..mapFn) ⇒ <code>\*</code> \| <code>Promise.&lt;\*&gt;</code>
        * [~execCallback](#Cursor..execCallback) : <code>function</code>

<a name="new_Cursor_new"></a>

### new Cursor(db, query, [mapFn])
<p>Create a new cursor for this collection.</p>

**Params**

- db [<code>Datastore</code>](#Datastore) - <p>The datastore this cursor is bound to</p>
- query [<code>query</code>](#query) - <p>The query this cursor will operate on</p>
- [mapFn] [<code>mapFn</code>](#Cursor..mapFn) - <p>Handler to be executed after cursor has found the results and before the callback passed to find/findOne/update/remove</p>

<a name="Cursor+db"></a>

### cursor.db : [<code>Datastore</code>](#Datastore)
**Kind**: instance property of [<code>Cursor</code>](#Cursor)  
**Access**: protected  
<a name="Cursor+query"></a>

### cursor.query : [<code>query</code>](#query)
**Kind**: instance property of [<code>Cursor</code>](#Cursor)  
**Access**: protected  
<a name="Cursor+limit"></a>

### cursor.limit(limit) ⇒ [<code>Cursor</code>](#Cursor)
<p>Set a limit to the number of results for the given Cursor.</p>

**Kind**: instance method of [<code>Cursor</code>](#Cursor)  
**Returns**: [<code>Cursor</code>](#Cursor) - <p>the same instance of Cursor, (useful for chaining).</p>  
**Params**

- limit <code>Number</code>

<a name="Cursor+skip"></a>

### cursor.skip(skip) ⇒ [<code>Cursor</code>](#Cursor)
<p>Skip a number of results for the given Cursor.</p>

**Kind**: instance method of [<code>Cursor</code>](#Cursor)  
**Returns**: [<code>Cursor</code>](#Cursor) - <p>the same instance of Cursor, (useful for chaining).</p>  
**Params**

- skip <code>Number</code>

<a name="Cursor+sort"></a>

### cursor.sort(sortQuery) ⇒ [<code>Cursor</code>](#Cursor)
<p>Sort results of the query for the given Cursor.</p>

**Kind**: instance method of [<code>Cursor</code>](#Cursor)  
**Returns**: [<code>Cursor</code>](#Cursor) - <p>the same instance of Cursor, (useful for chaining).</p>  
**Params**

- sortQuery <code>Object.&lt;string, number&gt;</code> - <p>sortQuery is { field: order }, field can use the dot-notation, order is 1 for ascending and -1 for descending</p>

<a name="Cursor+projection"></a>

### cursor.projection(projection) ⇒ [<code>Cursor</code>](#Cursor)
<p>Add the use of a projection to the given Cursor.</p>

**Kind**: instance method of [<code>Cursor</code>](#Cursor)  
**Returns**: [<code>Cursor</code>](#Cursor) - <p>the same instance of Cursor, (useful for chaining).</p>  
**Params**

- projection <code>Object.&lt;string, number&gt;</code> - <p>MongoDB-style projection. {} means take all fields. Then it's { key1: 1, key2: 1 } to take only key1 and key2
{ key1: 0, key2: 0 } to omit only key1 and key2. Except _id, you can't mix takes and omits.</p>

<a name="Cursor+exec"></a>

### cursor.exec([_callback])
<p>Callback version of [exec](#Cursor+exec).</p>

**Kind**: instance method of [<code>Cursor</code>](#Cursor)  
**See**: Cursor#execAsync  
**Params**

- [_callback] [<code>execCallback</code>](#Cursor..execCallback)

<a name="Cursor+execAsync"></a>

### cursor.execAsync() ⇒ <code>Promise.&lt;(Array.&lt;document&gt;\|\*)&gt;</code>
<p>Get all matching elements.
Will return pointers to matched elements (shallow copies), returning full copies is the role of [findAsync](#Datastore+findAsync) or [findOneAsync](#Datastore+findOneAsync).</p>

**Kind**: instance method of [<code>Cursor</code>](#Cursor)  
<a name="Cursor..mapFn"></a>

### Cursor~mapFn ⇒ <code>\*</code> \| <code>Promise.&lt;\*&gt;</code>
<p>Has a callback</p>

**Kind**: inner typedef of [<code>Cursor</code>](#Cursor)  
**Params**

- res [<code>Array.&lt;document&gt;</code>](#document)

<a name="Cursor..execCallback"></a>

### Cursor~execCallback : <code>function</code>
**Kind**: inner typedef of [<code>Cursor</code>](#Cursor)  
**Params**

- err <code>Error</code>
- res [<code>Array.&lt;document&gt;</code>](#document) | <code>\*</code> - <p>If a mapFn was given to the Cursor, then the type of this parameter is the one returned by the mapFn.</p>

<a name="Datastore"></a>

## Datastore ⇐ [<code>EventEmitter</code>](http://nodejs.org/api/events.html)
<p>The <code>Datastore</code> class is the main class of NeDB.</p>

**Kind**: global class  
**Extends**: [<code>EventEmitter</code>](http://nodejs.org/api/events.html)  
**Emits**: <code>Datastore#event:&quot;compaction.done&quot;</code>, <code>Datastore#event:&quot;warning&quot;</code>  

* [Datastore](#Datastore) ⇐ [<code>EventEmitter</code>](http://nodejs.org/api/events.html)
    * [new Datastore(options)](#new_Datastore_new)
    * _instance_
        * [.inMemoryOnly](#Datastore+inMemoryOnly) : <code>boolean</code>
        * [.autoload](#Datastore+autoload) : <code>boolean</code>
        * [.timestampData](#Datastore+timestampData) : <code>boolean</code>
        * [.filename](#Datastore+filename) : <code>string</code>
        * [.persistence](#Datastore+persistence) : [<code>Persistence</code>](#Persistence)
        * [.executor](#Datastore+executor) : [<code>Executor</code>](#new_Executor_new)
        * [.indexes](#Datastore+indexes) : <code>Object.&lt;string, Index&gt;</code>
        * [.ttlIndexes](#Datastore+ttlIndexes) : <code>Object.&lt;string, number&gt;</code>
        * [.autoloadPromise](#Datastore+autoloadPromise) : <code>Promise</code>
        * [.compareStrings()](#Datastore+compareStrings) : [<code>compareStrings</code>](#compareStrings)
        * [.compactDatafileAsync()](#Datastore+compactDatafileAsync) ⇒ <code>Promise.&lt;void&gt;</code>
        * [.compactDatafile([callback])](#Datastore+compactDatafile)
        * [.setAutocompactionInterval(interval)](#Datastore+setAutocompactionInterval)
        * [.stopAutocompaction()](#Datastore+stopAutocompaction)
        * [.loadDatabase([callback])](#Datastore+loadDatabase)
        * [.dropDatabaseAsync()](#Datastore+dropDatabaseAsync) ⇒ <code>Promise</code>
        * [.dropDatabase([callback])](#Datastore+dropDatabase)
        * [.loadDatabaseAsync()](#Datastore+loadDatabaseAsync) ⇒ <code>Promise</code>
        * [.getAllData()](#Datastore+getAllData) ⇒ [<code>Array.&lt;document&gt;</code>](#document)
        * [.ensureIndex(options, [callback])](#Datastore+ensureIndex)
        * [.ensureIndexAsync(options)](#Datastore+ensureIndexAsync) ⇒ <code>Promise.&lt;void&gt;</code>
        * [.removeIndex(fieldName, [callback])](#Datastore+removeIndex)
        * [.removeIndexAsync(fieldName)](#Datastore+removeIndexAsync) ⇒ <code>Promise.&lt;void&gt;</code>
        * [.insert(newDoc, [callback])](#Datastore+insert)
        * [.insertAsync(newDoc)](#Datastore+insertAsync) ⇒ <code>Promise.&lt;(document\|Array.&lt;document&gt;)&gt;</code>
        * [.count(query, [callback])](#Datastore+count) ⇒ <code>Cursor.&lt;number&gt;</code> \| <code>undefined</code>
        * [.countAsync(query)](#Datastore+countAsync) ⇒ <code>Cursor.&lt;number&gt;</code>
        * [.find(query, [projection], [callback])](#Datastore+find) ⇒ <code>Cursor.&lt;Array.&lt;document&gt;&gt;</code> \| <code>undefined</code>
        * [.findAsync(query, [projection])](#Datastore+findAsync) ⇒ <code>Cursor.&lt;Array.&lt;document&gt;&gt;</code>
        * [.findOne(query, [projection], [callback])](#Datastore+findOne) ⇒ [<code>Cursor.&lt;document&gt;</code>](#document) \| <code>undefined</code>
        * [.findOneAsync(query, projection)](#Datastore+findOneAsync) ⇒ [<code>Cursor.&lt;document&gt;</code>](#document)
        * [.update(query, update, [options|], [callback])](#Datastore+update)
        * [.updateAsync(query, update, [options])](#Datastore+updateAsync) ⇒ <code>Promise.&lt;{numAffected: number, affectedDocuments: (Array.&lt;document&gt;\|document\|null), upsert: boolean}&gt;</code>
        * [.remove(query, [options], [cb])](#Datastore+remove)
        * [.removeAsync(query, [options])](#Datastore+removeAsync) ⇒ <code>Promise.&lt;number&gt;</code>
        * ["event:compaction.done"](#Datastore+event_compaction.done)
        * ["event:warning"](#Datastore+event_warning)
    * _inner_
        * [~countCallback](#Datastore..countCallback) : <code>function</code>
        * [~findOneCallback](#Datastore..findOneCallback) : <code>function</code>
        * [~updateCallback](#Datastore..updateCallback) : <code>function</code>
        * [~removeCallback](#Datastore..removeCallback) : <code>function</code>

<a name="new_Datastore_new"></a>

### new Datastore(options)
<p>Create a new collection, either persistent or in-memory.</p>
<p>If you use a persistent datastore without the <code>autoload</code> option, you need to call [loadDatabase](#Datastore+loadDatabase) or
[loadDatabaseAsync](#Datastore+loadDatabaseAsync) manually. This function fetches the data from datafile and prepares the database.
<strong>Don't forget it!</strong> If you use a persistent datastore, no command (insert, find, update, remove) will be executed
before it is called, so make sure to call it yourself or use the <code>autoload</code> option.</p>
<p>Also, if loading fails, all commands registered to the [executor](#Datastore+executor) afterwards will not be executed.
They will be registered and executed, in sequence, only after a successful loading.</p>

**Params**

- options <code>object</code> | <code>string</code> - <p>Can be an object or a string. If options is a string, the behavior is the same as in
v0.6: it will be interpreted as <code>options.filename</code>. <strong>Giving a string is deprecated, and will be removed in the
next major version.</strong></p>
    - [.filename] <code>string</code> <code> = null</code> - <p>Path to the file where the data is persisted. If left blank, the datastore is
automatically considered in-memory only. It cannot end with a <code>~</code> which is used in the temporary files NeDB uses to
perform crash-safe writes. Not used if <code>options.inMemoryOnly</code> is <code>true</code>.</p>
    - [.inMemoryOnly] <code>boolean</code> <code> = false</code> - <p>If set to true, no data will be written in storage. This option has
priority over <code>options.filename</code>.</p>
    - [.modes] <code>object</code> - <p>Permissions to use for FS. Only used for Node.js storage module. Will not work on Windows.</p>
        - [.fileMode] <code>number</code> - <p>Permissions to use for database files, less what the umask removes. Without
it, an existing datafile keeps its permissions, and a new one gets 0o644.</p>
        - [.dirMode] <code>number</code> <code> = 0o755</code> - <p>Permissions to use for directories which NeDB creates, less what the
umask removes.</p>
    - [.timestampData] <code>boolean</code> <code> = false</code> - <p>If set to true, createdAt and updatedAt will be created and
populated automatically (if not specified by user)</p>
    - [.autoload] <code>boolean</code> <code> = false</code> - <p>If used, the database will automatically be loaded from the datafile
upon creation (you don't need to call <code>loadDatabase</code>). Any command issued before load is finished is buffered and
will be executed when load is done. To know when that is, you can either use the <code>onload</code> callback, or
<code>this.autoloadPromise</code>, which resolves (or rejects) then.</p>
    - [.onload] [<code>NoParamCallback</code>](#NoParamCallback) - <p>If you use autoloading, this is the handler called after the <code>loadDatabase</code>. It
takes one <code>error</code> argument. If you use autoloading without specifying this handler, and an error happens during
load, it is thrown as an uncaught exception, even if you handle the rejection of <code>this.autoloadPromise</code>.</p>
    - [.afterSerialization] [<code>serializationHook</code>](#serializationHook) - <p>Hook you can use to transform data after it was serialized and
before it is written to disk. Can be used for example to encrypt data before writing database to disk. This
function takes a string as parameter (one line of an NeDB data file) and outputs the transformed string, which
must not contain a <code>\n</code> character: a save or compaction which meets one fails, and the datafile stays as it was.</p>
    - [.beforeDeserialization] [<code>serializationHook</code>](#serializationHook) - <p>Inverse of <code>afterSerialization</code>. Make sure to include both and
not just one, or you risk data loss. For the same reason, make sure both functions are inverses of one another. Some
failsafe mechanisms are in place to prevent data loss if you misuse the serialization hooks: NeDB checks that never
one is declared without the other, and that they are reverse of one another (see <code>testSerializationHooks</code>). In
addition, if too much data is detected as corrupt, NeDB will refuse to start as it could mean you're not using the
deserialization hook corresponding to the serialization hook used before.</p>
    - [.corruptAlertThreshold] <code>number</code> <code> = 0.1</code> - <p>Between 0 and 1, defaults to 10%. NeDB will refuse to start
if more than this percentage of the lines can't be read, or if none of them is from NeDB. A last line that was only
partly written doesn't count. 0 means you don't tolerate any damage, also no lines which were changed or are missing. Only a last
save that was cut short, because of a crash, is still ignored. 1 means you don't care, and empties a file which isn't a datafile.</p>
    - [.compareStrings] [<code>compareStrings</code>](#compareStrings) - <p>If specified, it overrides default string comparison which is not
well adapted to non-US characters in particular accented letters. Native <code>localeCompare</code> will most of the time be
the right choice.</p>
    - [.testSerializationHooks] <code>boolean</code> <code> = true</code> - <p>Whether the first load checks the serialization hooks, on random
strings of 1 to 29 characters, before the datafile is touched. If they aren't reverse of one another, return a line
break, throw or reject, the load fails with that error and nothing changes: calls which wait for a load keep waiting,
and the next load checks again. In-memory datastores never use the hooks, so they aren't checked.</p>

<a name="Datastore+inMemoryOnly"></a>

### neDB.inMemoryOnly : <code>boolean</code>
<p>Determines if the <code>Datastore</code> keeps data in-memory, or if it saves it in storage. Is not read after
instanciation.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+autoload"></a>

### neDB.autoload : <code>boolean</code>
<p>Determines if the <code>Datastore</code> should autoload the database upon instantiation. Is not read after instanciation.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+timestampData"></a>

### neDB.timestampData : <code>boolean</code>
<p>Determines if the <code>Datastore</code> should add <code>createdAt</code> and <code>updatedAt</code> fields automatically if not set by the user.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+filename"></a>

### neDB.filename : <code>string</code>
<p>If null, it means <code>inMemoryOnly</code> is <code>true</code>. The <code>filename</code> is the name given to the storage module. Is not read
after instanciation.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+persistence"></a>

### neDB.persistence : [<code>Persistence</code>](#Persistence)
<p>The <code>Persistence</code> instance for this <code>Datastore</code>.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
<a name="Datastore+executor"></a>

### neDB.executor : [<code>Executor</code>](#new_Executor_new)
<p>The <code>Executor</code> instance for this <code>Datastore</code>. It is used in all methods exposed by the [Datastore](#Datastore),
any [Cursor](#Cursor) produced by the <code>Datastore</code> and by [compactDatafileAsync](#Datastore+compactDatafileAsync) to ensure operations
are performed sequentially in the database.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+indexes"></a>

### neDB.indexes : <code>Object.&lt;string, Index&gt;</code>
<p>Indexed by field name, dot notation can be used.
_id is always indexed and its tree holds every document</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+ttlIndexes"></a>

### neDB.ttlIndexes : <code>Object.&lt;string, number&gt;</code>
<p>Stores the time to live (TTL) of the indexes created. The key represents the field name, the value the number of
seconds after which data with this index field should be removed.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+autoloadPromise"></a>

### neDB.autoloadPromise : <code>Promise</code>
<p>A Promise that resolves when the autoload has finished.</p>
<p>The onload callback is not awaited by this Promise, it is started immediately after that.</p>

**Kind**: instance property of [<code>Datastore</code>](#Datastore)  
<a name="Datastore+compareStrings"></a>

### neDB.compareStrings() : [<code>compareStrings</code>](#compareStrings)
<p>Overrides default string comparison which is not well adapted to non-US characters in particular accented
letters. Native <code>localeCompare</code> will most of the time be the right choice</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Access**: protected  
<a name="Datastore+compactDatafileAsync"></a>

### neDB.compactDatafileAsync() ⇒ <code>Promise.&lt;void&gt;</code>
<p>Queue a compaction/rewrite of the datafile.
It works by rewriting the database file, and compacts it since the cache always contains only the number of
documents in the collection while the data file is append-only so it may grow larger.</p>
<p>If something else has changed the datafile, this would delete these changes. So it fails with an error whose <code>errorType</code> is
<code>datafileChanged</code>, until [loadDatabaseAsync](#Datastore+loadDatabaseAsync) has read them. This can also happen if another datastore, such as the one of
another browser tab, has only loaded the datafile, since that compacts it.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
<a name="Datastore+compactDatafile"></a>

### neDB.compactDatafile([callback])
<p>Callback version of [compactDatafileAsync](#Datastore+compactDatafileAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#compactDatafileAsync  
**Params**

- [callback] [<code>NoParamCallback</code>](#NoParamCallback)

<a name="Datastore+setAutocompactionInterval"></a>

### neDB.setAutocompactionInterval(interval)
<p>Set automatic compaction every <code>interval</code> ms. If something else has changed the datafile, it is skipped, with a
[Datastore#event:"warning"](Datastore#event:"warning") which comes once until the next load.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Params**

- interval <code>Number</code> - <p>in milliseconds, with an enforced minimum of 5000 milliseconds</p>

<a name="Datastore+stopAutocompaction"></a>

### neDB.stopAutocompaction()
<p>Stop autocompaction (do nothing if automatic compaction was not running)</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
<a name="Datastore+loadDatabase"></a>

### neDB.loadDatabase([callback])
<p>Callback version of [loadDatabaseAsync](#Datastore+loadDatabaseAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#loadDatabaseAsync  
**Params**

- [callback] [<code>NoParamCallback</code>](#NoParamCallback)

<a name="Datastore+dropDatabaseAsync"></a>

### neDB.dropDatabaseAsync() ⇒ <code>Promise</code>
<p>Stops auto-compaction, finishes all queued operations, drops the database both in memory and in storage. Calls which still wait
for the first load are forgotten. Copies of a damaged datafile stay in storage.
<strong>WARNING</strong>: it is not recommended re-using an instance of NeDB if its database has been dropped, it is
preferable to instantiate a new one.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
<a name="Datastore+dropDatabase"></a>

### neDB.dropDatabase([callback])
<p>Callback version of [dropDatabaseAsync](#Datastore+dropDatabaseAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#dropDatabaseAsync  
**Params**

- [callback] [<code>NoParamCallback</code>](#NoParamCallback)

<a name="Datastore+loadDatabaseAsync"></a>

### neDB.loadDatabaseAsync() ⇒ <code>Promise</code>
<p>Load the database from the datafile, and trigger the execution of buffered commands if any.</p>
<p>It can be called again to read a datafile that was changed by something else. Indexes which it doesn't have anymore are kept and
saved again, and so are the expiries of all indexes. If it can't be read, or if its documents violate a unique index, the
documents and the indexes stay as they were. Otherwise the datafile is rewritten, unless it is compact already. If only that fails,
they are what was read, and the error is reported.</p>
<p>If something else changes the datafile before it is rewritten, it is read again. After the third time, this succeeds without
rewriting it, with the warning <code>changed-elsewhere</code>. Then it counts as changed, see [compactDatafileAsync](#Datastore+compactDatafileAsync).</p>
<p>If the datafile is damaged or ends with an unfinished save, it is copied before it is rewritten. If one of both fails,
loading succeeds, but the datafile stays as it is, and all saves fail until both work.</p>
<p>Until this has succeeded for the first time, all other calls wait, except for the ones about indexes.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
<a name="Datastore+getAllData"></a>

### neDB.getAllData() ⇒ [<code>Array.&lt;document&gt;</code>](#document)
<p>Get an array of all the data in the database.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
<a name="Datastore+ensureIndex"></a>

### neDB.ensureIndex(options, [callback])
<p>Callback version of [ensureIndex](#Datastore+ensureIndex).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#ensureIndex  
**Params**

- options <code>object</code>
    - .fieldName <code>string</code> | <code>Array.&lt;string&gt;</code>
    - [.unique] <code>boolean</code> <code> = false</code>
    - [.sparse] <code>boolean</code> <code> = false</code>
    - [.expireAfterSeconds] <code>number</code>
- [callback] [<code>NoParamCallback</code>](#NoParamCallback)

<a name="Datastore+ensureIndexAsync"></a>

### neDB.ensureIndexAsync(options) ⇒ <code>Promise.&lt;void&gt;</code>
<p>Ensure an index is kept for this field. Same parameters as lib/indexes
The index is created and saved after all operations which were called before. If that fails, the index is not kept.</p>
<p>If the index already exists, its options don't change. Only <code>expireAfterSeconds</code> is added if it has none.</p>
<p>Before the database is loaded, nothing is written, and this doesn't wait for a load. The load saves the index. If the datafile
already has it with other options, the ones given here replace them, and options which are left out are off. The load fails if
the index is unique and the documents of the datafile violate it.</p>
<p>While the first load already rewrites the datafile, this waits until the load has ended. Then it is the same as after loading: if
the datafile has the index, its options don't change, and only <code>expireAfterSeconds</code> is added if it has none.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Params**

- options <code>object</code>
    - .fieldName <code>string</code> | <code>Array.&lt;string&gt;</code> - <p>Name of the field to index. Use the dot notation to index a field in a nested
document. For a compound index, use an array of field names. Using a comma in a field name is not permitted.</p>
    - [.unique] <code>boolean</code> <code> = false</code> - <p>Enforce field uniqueness. Note that a unique index will raise an error
if you try to index two documents for which the field is not defined.</p>
    - [.sparse] <code>boolean</code> <code> = false</code> - <p>Don't index documents for which the field is not defined. Use this option
along with &quot;unique&quot; if you want to accept multiple documents for which it is not defined.</p>
    - [.expireAfterSeconds] <code>number</code> - <p>If set, the created index is a TTL (time to live) index, that will
automatically remove documents when the system date becomes larger than the date on the indexed field plus
<code>expireAfterSeconds</code>. Documents where the indexed field is not specified or not a <code>Date</code> object are ignored. Can't be
used on a compound index, and is ignored on <code>_id</code>.</p>

<a name="Datastore+removeIndex"></a>

### neDB.removeIndex(fieldName, [callback])
<p>Callback version of [removeIndexAsync](#Datastore+removeIndexAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#removeIndexAsync  
**Params**

- fieldName <code>string</code> | <code>Array.&lt;string&gt;</code>
- [callback] [<code>NoParamCallback</code>](#NoParamCallback)

<a name="Datastore+removeIndexAsync"></a>

### neDB.removeIndexAsync(fieldName) ⇒ <code>Promise.&lt;void&gt;</code>
<p>Remove an index.</p>
<p>It is removed after all operations which were called before. If that can't be saved, the index is kept. Before the database is
loaded, nothing is written, and this doesn't wait for a load. The load removes the index. The index of <code>_id</code> can't be removed.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#removeIndex  
**Params**

- fieldName <code>string</code> | <code>Array.&lt;string&gt;</code> - <p>Field name of the index to remove. Use the dot notation to remove an index referring to a
field in a nested document. For a compound index, use an array of field names, in any order.</p>

<a name="Datastore+insert"></a>

### neDB.insert(newDoc, [callback])
<p>Callback version of [insertAsync](#Datastore+insertAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#insertAsync  
**Params**

- newDoc [<code>document</code>](#document) | [<code>Array.&lt;document&gt;</code>](#document)
- [callback] [<code>SingleDocumentCallback</code>](#SingleDocumentCallback) | [<code>MultipleDocumentsCallback</code>](#MultipleDocumentsCallback)

<a name="Datastore+insertAsync"></a>

### neDB.insertAsync(newDoc) ⇒ <code>Promise.&lt;(document\|Array.&lt;document&gt;)&gt;</code>
<p>Insert a new document, or new documents.</p>
<p>Values which can't be saved in a datafile are changed, as they are in an update: <code>NaN</code>, <code>Infinity</code>, invalid dates, and
<code>undefined</code> in an array become <code>null</code>, and fields which are <code>undefined</code> are left out. A datastore which is in memory only keeps
them.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Returns**: <code>Promise.&lt;(document\|Array.&lt;document&gt;)&gt;</code> - <p>The document(s) inserted, as they are in the datastore.</p>  
**Params**

- newDoc [<code>document</code>](#document) | [<code>Array.&lt;document&gt;</code>](#document) - <p>Document or array of documents to insert.</p>

<a name="Datastore+count"></a>

### neDB.count(query, [callback]) ⇒ <code>Cursor.&lt;number&gt;</code> \| <code>undefined</code>
<p>Callback-version of [countAsync](#Datastore+countAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#countAsync  
**Params**

- query [<code>query</code>](#query)
- [callback] [<code>countCallback</code>](#Datastore..countCallback)

<a name="Datastore+countAsync"></a>

### neDB.countAsync(query) ⇒ <code>Cursor.&lt;number&gt;</code>
<p>Count all documents matching the query.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Returns**: <code>Cursor.&lt;number&gt;</code> - <p>count</p>  
**Params**

- query [<code>query</code>](#query) - <p>MongoDB-style query</p>

<a name="Datastore+find"></a>

### neDB.find(query, [projection], [callback]) ⇒ <code>Cursor.&lt;Array.&lt;document&gt;&gt;</code> \| <code>undefined</code>
<p>Callback version of [findAsync](#Datastore+findAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#findAsync  
**Params**

- query [<code>query</code>](#query)
- [projection] [<code>projection</code>](#projection) | [<code>MultipleDocumentsCallback</code>](#MultipleDocumentsCallback) <code> = {}</code>
- [callback] [<code>MultipleDocumentsCallback</code>](#MultipleDocumentsCallback)

<a name="Datastore+findAsync"></a>

### neDB.findAsync(query, [projection]) ⇒ <code>Cursor.&lt;Array.&lt;document&gt;&gt;</code>
<p>Find all documents matching the query.
We return the [Cursor](#Cursor) that the user can either <code>await</code> directly or use to can [limit](#Cursor+limit) or
[skip](#Cursor+skip) before.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Params**

- query [<code>query</code>](#query) - <p>MongoDB-style query</p>
- [projection] [<code>projection</code>](#projection) <code> = {}</code> - <p>MongoDB-style projection</p>

<a name="Datastore+findOne"></a>

### neDB.findOne(query, [projection], [callback]) ⇒ [<code>Cursor.&lt;document&gt;</code>](#document) \| <code>undefined</code>
<p>Callback version of [findOneAsync](#Datastore+findOneAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#findOneAsync  
**Params**

- query [<code>query</code>](#query)
- [projection] [<code>projection</code>](#projection) | [<code>SingleDocumentCallback</code>](#SingleDocumentCallback) <code> = {}</code>
- [callback] [<code>SingleDocumentCallback</code>](#SingleDocumentCallback)

<a name="Datastore+findOneAsync"></a>

### neDB.findOneAsync(query, projection) ⇒ [<code>Cursor.&lt;document&gt;</code>](#document)
<p>Find one document matching the query.
We return the [Cursor](#Cursor) that the user can either <code>await</code> directly or use to can [skip](#Cursor+skip) before.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Params**

- query [<code>query</code>](#query) - <p>MongoDB-style query</p>
- projection [<code>projection</code>](#projection) - <p>MongoDB-style projection</p>

<a name="Datastore+update"></a>

### neDB.update(query, update, [options|], [callback])
<p>Callback version of [updateAsync](#Datastore+updateAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#updateAsync  
**Params**

- query [<code>query</code>](#query)
- update [<code>document</code>](#document) | <code>\*</code>
- [options|] <code>Object</code> | [<code>updateCallback</code>](#Datastore..updateCallback)
    - [.multi] <code>boolean</code> <code> = false</code>
    - [.upsert] <code>boolean</code> <code> = false</code>
    - [.returnUpdatedDocs] <code>boolean</code> <code> = false</code>
- [callback] [<code>updateCallback</code>](#Datastore..updateCallback)

<a name="Datastore+updateAsync"></a>

### neDB.updateAsync(query, update, [options]) ⇒ <code>Promise.&lt;{numAffected: number, affectedDocuments: (Array.&lt;document&gt;\|document\|null), upsert: boolean}&gt;</code>
<p>Update one document matching the query, or all of them with <code>options.multi</code>.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Returns**: <code>Promise.&lt;{numAffected: number, affectedDocuments: (Array.&lt;document&gt;\|document\|null), upsert: boolean}&gt;</code> - <ul>
<li><code>upsert</code> is <code>true</code> if and only if the update did insert a document, <strong>cannot be true if <code>options.upsert !== true</code></strong>.</li>
<li><code>numAffected</code> is the number of documents affected by the update or insertion (if <code>options.multi</code> is <code>false</code> or <code>upsert</code> is <code>true</code>, cannot exceed <code>1</code>);</li>
<li><code>affectedDocuments</code> can be one of the following:
<ul>
<li>If <code>upsert</code> is <code>true</code>, the inserted document;</li>
<li>If <code>options.returnUpdatedDocs</code> is <code>false</code>, <code>null</code>;</li>
<li>If <code>options.returnUpdatedDocs</code> is <code>true</code>:
<ul>
<li>If <code>options.multi</code> is <code>false</code>, the updated document, or <code>undefined</code> if nothing matched;</li>
<li>If <code>options.multi</code> is <code>true</code>, the array of updated documents.</li>
</ul>
</li>
</ul>
</li>
</ul>  
**Params**

- query [<code>query</code>](#query) - <p>is the same kind of finding query you use with <code>find</code> and <code>findOne</code>.</p>
- update [<code>document</code>](#document) | <code>\*</code> - <p>specifies how the documents should be modified. It is either a new document or a
set of modifiers (you cannot use both together, it doesn't make sense!). Using a new document will replace the
matched docs. Using a set of modifiers will create the fields they need to modify if they don't exist (except for <code>$pop</code>
and <code>$pull</code>, which fail without an array), and you can apply them to subdocs and elements of arrays. A path through anything
else, such as a date, is refused, except for <code>$unset</code>. Available field modifiers are <code>$set</code> to change a field's value, <code>$unset</code> to delete a field,
<code>$inc</code> to increment a field's value and <code>$min</code>/<code>$max</code> to change field's value, only if provided value is
less/greater than current value. To work on arrays, you have <code>$push</code>, <code>$pop</code>, <code>$addToSet</code>, <code>$pull</code>, and the special
<code>$each</code> and <code>$slice</code>.</p>
- [options] <code>Object</code> <code> = {}</code> - <p>Optional options</p>
    - [.multi] <code>boolean</code> <code> = false</code> - <p>If true, can update multiple documents</p>
    - [.upsert] <code>boolean</code> <code> = false</code> - <p>If true, can insert a new document corresponding to the <code>update</code> rules if
your <code>query</code> doesn't match anything. If your <code>update</code> is a simple object with no modifiers, it is the inserted
document. In the other case, the <code>query</code> is stripped from all operator recursively, and the <code>update</code> is applied to
it.</p>
    - [.returnUpdatedDocs] <code>boolean</code> <code> = false</code> - <p>(not Mongo-DB compatible) If true and update is not an upsert,
will return the array of documents matched by the find query and updated. Updated documents will be returned even
if the update did not actually modify them.</p>

<a name="Datastore+remove"></a>

### neDB.remove(query, [options], [cb])
<p>Callback version of [removeAsync](#Datastore+removeAsync).</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**See**: Datastore#removeAsync  
**Params**

- query [<code>query</code>](#query)
- [options] <code>object</code> | [<code>removeCallback</code>](#Datastore..removeCallback) <code> = {}</code>
    - [.multi] <code>boolean</code> <code> = false</code>
- [cb] [<code>removeCallback</code>](#Datastore..removeCallback)

<a name="Datastore+removeAsync"></a>

### neDB.removeAsync(query, [options]) ⇒ <code>Promise.&lt;number&gt;</code>
<p>Remove one document matching the query, or all of them with <code>options.multi</code>.</p>

**Kind**: instance method of [<code>Datastore</code>](#Datastore)  
**Returns**: <code>Promise.&lt;number&gt;</code> - <p>How many documents were removed</p>  
**Params**

- query [<code>query</code>](#query) - <p>MongoDB-style query</p>
- [options] <code>object</code> <code> = {}</code> - <p>Optional options</p>
    - [.multi] <code>boolean</code> <code> = false</code> - <p>If true, can remove multiple documents</p>

<a name="Datastore+event_compaction.done"></a>

### "event:compaction.done"
<p>Compaction event. Happens when the Datastore's Persistence has been compacted.
It happens after loading, also if the datafile was compact already, and when calling [compactDatafileAsync](#Datastore+compactDatafileAsync), which
is called periodically if you have called [setAutocompactionInterval](#Datastore+setAutocompactionInterval).</p>

**Kind**: event emitted by [<code>Datastore</code>](#Datastore)  
<a name="Datastore+event_warning"></a>

### "event:warning"
<p>Warning event. Happens when there is a problem which has no callback or promise to go to. If nobody listens, it is printed.</p>

**Kind**: event emitted by [<code>Datastore</code>](#Datastore)  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| type | <code>string</code> | <p><code>unhandled-error</code> if a call without a callback failed, or if an expired document couldn't be removed. <code>index-dropped</code> if loading left out an index which can't be used anymore. <code>incomplete-save</code> if the end of the datafile is incomplete. Then loading left out the last save, or only its last line if an older version wrote it. <code>damaged</code> if lines of the datafile were changed, can't be read or are missing. <code>changed-elsewhere</code> if something else has changed the datafile while it was loaded here, or if it was missing or empty. In browsers and React Native, only if it was missing, or if an automatic compaction was skipped.</p> |
| message | <code>string</code> | <p>Never contains values of documents.</p> |
| filename | <code>string</code> | <p>The datafile, <code>null</code> if the datastore is in memory only.</p> |
| [operation] | <code>string</code> | <p>With <code>unhandled-error</code>, the name of the function, or <code>expire</code>.</p> |
| [error] | <code>Error</code> | <p>With <code>unhandled-error</code>, the error. It can contain values of documents.</p> |
| [indexName] | <code>string</code> | <p>With <code>index-dropped</code>, the name of the index.</p> |
| [count] | <code>number</code> | <p>With <code>damaged</code>, the number of lines.</p> |
| [lines] | <code>Array.&lt;number&gt;</code> | <p>With <code>damaged</code>, the first ten line numbers, as they were before loading. A missing line has the one of the line with its checksum. Lines which someone has added can be among them.</p> |
| [copy] | <code>string</code> | <p>With <code>incomplete-save</code> and <code>damaged</code>, the name of the copy of the datafile as it was before loading. NeDB doesn't delete it. It is <code>null</code> if the datafile couldn't be copied and repaired. Then nothing in it was changed, and all saves fail until both work.</p> |

<a name="Datastore..countCallback"></a>

### Datastore~countCallback : <code>function</code>
<p>Callback for [countAsync](#Datastore+countAsync).</p>

**Kind**: inner typedef of [<code>Datastore</code>](#Datastore)  
**Params**

- err <code>Error</code>
- count <code>number</code>

<a name="Datastore..findOneCallback"></a>

### Datastore~findOneCallback : <code>function</code>
**Kind**: inner typedef of [<code>Datastore</code>](#Datastore)  
**Params**

- err <code>Error</code>
- doc [<code>document</code>](#document)

<a name="Datastore..updateCallback"></a>

### Datastore~updateCallback : <code>function</code>
<p>See [updateAsync](#Datastore+updateAsync) return type for the definition of the callback parameters.</p>
<p><strong>WARNING:</strong> Prior to 3.0.0, <code>upsert</code> was either <code>true</code> of falsy (but not <code>false</code>), it is now always a boolean.
<code>affectedDocuments</code> could be <code>undefined</code> when <code>returnUpdatedDocs</code> was <code>false</code>, it is now <code>null</code> in these cases.</p>
<p><strong>WARNING:</strong> Prior to 1.8.0, the <code>upsert</code> argument was not given, it was impossible for the developer to determine
during a <code>{ multi: false, returnUpdatedDocs: true, upsert: true }</code> update if it inserted a document or just updated
it.</p>

**Kind**: inner typedef of [<code>Datastore</code>](#Datastore)  
**See**: {Datastore#updateAsync}  
**Params**

- err <code>Error</code>
- numAffected <code>number</code>
- affectedDocuments [<code>?Array.&lt;document&gt;</code>](#document) | [<code>document</code>](#document)
- upsert <code>boolean</code>

<a name="Datastore..removeCallback"></a>

### Datastore~removeCallback : <code>function</code>
**Kind**: inner typedef of [<code>Datastore</code>](#Datastore)  
**Params**

- err <code>Error</code>
- numRemoved <code>number</code>

<a name="Persistence"></a>

## Persistence
<p>Under the hood, NeDB's persistence uses an append-only format, meaning that all
updates and deletes actually result in lines added at the end of the datafile,
for performance reasons. The database is automatically compacted (i.e. put back
in the one-line-per-document format) every time you load each database within
your application, unless it already is.</p>
<p>Each save starts with a line that has a checksum for each of its other lines. A rewritten datafile has such a line before every
1,000 lines, or earlier if the lines are long. Loading compares them.</p>
<p>Persistence handles the compaction exposed in the Datastore [compactDatafileAsync](#Datastore+compactDatafileAsync),
[setAutocompactionInterval](#Datastore+setAutocompactionInterval).</p>
<p>Since version 3.0.0, using [persistence](#Datastore+persistence) methods manually is deprecated.</p>
<p>No other operation can happen during a compaction. Most projects don't need more
than the one at loading.</p>
<p>Loading leaves out the last save if it was cut short, and lines which can't be
read, as long as they aren't more than the option <code>corruptAlertThreshold</code> allows.
The compaction after it copies the datafile first, and then removes both from it.
Lines which were changed but can still be read are kept. All of this is reported
with a <code>warning</code> event.</p>
<p>If something else has changed the datafile, such as another program, a compaction
is refused, since it would delete these changes. Saves are still added to the file.</p>
<p>Compaction forces the OS to physically flush the data to disk, while appends to
the datafile don't: the OS decides when it writes these. So a crash of the whole
system, or a power failure, can lose the last changes, but not the ones which
were there at the last compaction. A crash of only your program doesn't lose
saves which were reported as successful.</p>

**Kind**: global class  

* [Persistence](#Persistence)
    * [new Persistence()](#new_Persistence_new)
    * [.isLoaded](#Persistence+isLoaded) : <code>boolean</code>
    * [.isEndingLoad](#Persistence+isEndingLoad) : <code>boolean</code>
    * [.waitingDrops](#Persistence+waitingDrops) : <code>number</code>
    * ~~[.compactDatafile([callback])](#Persistence+compactDatafile)~~
    * ~~[.setAutocompactionInterval()](#Persistence+setAutocompactionInterval)~~
    * ~~[.stopAutocompaction()](#Persistence+stopAutocompaction)~~

<a name="new_Persistence_new"></a>

### new Persistence()
<p>Create a new Persistence object for database options.db</p>

**Params**

    - .db [<code>Datastore</code>](#Datastore)
    - [.corruptAlertThreshold] <code>Number</code> - <p>Optional, threshold after which an alert is thrown if too many lines can't be read.
With 0, for any damage</p>
    - [.afterSerialization] [<code>serializationHook</code>](#serializationHook) - <p>Hook you can use to transform data after it was serialized and
before it is written to disk. It must not return a line break (<code>\n</code>), or the save fails.</p>
    - [.beforeDeserialization] [<code>serializationHook</code>](#serializationHook) - <p>Inverse of <code>afterSerialization</code>.</p>
    - [.testSerializationHooks] <code>boolean</code> <code> = true</code> - <p>Whether the first load checks on random strings that one hook is
the inverse of the other. If it isn't, the load fails without touching the datafile, and the next one checks again.</p>
    - [.modes] <code>object</code> - <p>Modes to use for FS permissions. Will not work on Windows.</p>
        - [.fileMode] <code>number</code> - <p>Mode to use for files, less what the umask removes. Without it, an existing
datafile keeps its permissions, and a new one gets 0o644.</p>
        - [.dirMode] <code>number</code> <code> = 0o755</code> - <p>Mode to use for directories.</p>

<a name="Persistence+isLoaded"></a>

### persistence.isLoaded : <code>boolean</code>
<p>Whether what the datafile holds is known, since a load has succeeded and the database wasn't dropped after that. Unlike
<code>executor.ready</code>, it only changes when it is the turn of <code>dropDatabase</code>. Without a datafile, it is always <code>true</code>.</p>

**Kind**: instance property of [<code>Persistence</code>](#Persistence)  
<a name="Persistence+isEndingLoad"></a>

### persistence.isEndingLoad : <code>boolean</code>
<p>Whether a load has read the datafile, but hasn't ended yet. It would miss an index which is created or removed in memory now.</p>

**Kind**: instance property of [<code>Persistence</code>](#Persistence)  
<a name="Persistence+waitingDrops"></a>

### persistence.waitingDrops : <code>number</code>
<p>How many calls of dropDatabaseAsync wait for their turn.</p>

**Kind**: instance property of [<code>Persistence</code>](#Persistence)  
<a name="Persistence+compactDatafile"></a>

### ~~persistence.compactDatafile([callback])~~
***Deprecated***

**Kind**: instance method of [<code>Persistence</code>](#Persistence)  
**See**

- Datastore#compactDatafile
- Persistence#compactDatafileAsync

**Params**

- [callback] [<code>NoParamCallback</code>](#NoParamCallback) <code> = () &#x3D;&gt; {}</code>

<a name="Persistence+setAutocompactionInterval"></a>

### ~~persistence.setAutocompactionInterval()~~
***Deprecated***

**Kind**: instance method of [<code>Persistence</code>](#Persistence)  
**See**: Datastore#setAutocompactionInterval  
<a name="Persistence+stopAutocompaction"></a>

### ~~persistence.stopAutocompaction()~~
***Deprecated***

**Kind**: instance method of [<code>Persistence</code>](#Persistence)  
**See**: Datastore#stopAutocompaction  
<a name="NoParamCallback"></a>

## NoParamCallback : <code>function</code>
<p>Callback with no parameter</p>

**Kind**: global typedef  
**Params**

- err <code>Error</code>

<a name="compareStrings"></a>

## compareStrings ⇒ <code>number</code>
<p>String comparison function.</p>
<pre class="prettyprint source"><code>  if (a &lt; b) return -1
  if (a > b) return 1
  return 0
</code></pre>

**Kind**: global typedef  
**Params**

- a <code>string</code>
- b <code>string</code>

<a name="MultipleDocumentsCallback"></a>

## MultipleDocumentsCallback : <code>function</code>
<p>Callback that returns an Array of documents.</p>

**Kind**: global typedef  
**Params**

- err <code>Error</code>
- docs [<code>Array.&lt;document&gt;</code>](#document)

<a name="SingleDocumentCallback"></a>

## SingleDocumentCallback : <code>function</code>
<p>Callback that returns a single document.</p>

**Kind**: global typedef  
**Params**

- err <code>Error</code>
- docs [<code>document</code>](#document)

<a name="AsyncFunction"></a>

## AsyncFunction ⇒ <code>Promise.&lt;\*&gt;</code>
<p>Generic async function.</p>

**Kind**: global typedef  
**Params**

- ...args <code>\*</code>

<a name="GenericCallback"></a>

## GenericCallback : <code>function</code>
<p>Callback with generic parameters.</p>

**Kind**: global typedef  
**Params**

- err <code>Error</code>
- ...args <code>\*</code>

<a name="document"></a>

## document : <code>object</code>
<p>Generic document in NeDB.
It consists of an Object with anything you want inside.</p>

**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| [_id] | <code>string</code> | <p>Internal <code>_id</code> of the document, which can be <code>null</code> or undefined at some points (when not inserted yet for example).</p> |

<a name="query"></a>

## query : <code>Object.&lt;string, \*&gt;</code>
<p>Nedb query.</p>
<p>Each key of a query references a field name, which can use the dot-notation to reference subfields inside nested
documents, arrays, arrays of subdocuments and to match a specific element of an array.</p>
<p>Each value of a query can be one of the following:</p>
<ul>
<li><code>string</code>: matches all documents which have this string as value for the referenced field name</li>
<li><code>number</code>: matches all documents which have this number as value for the referenced field name</li>
<li><code>Regexp</code>: matches all documents which have a value that matches the given <code>Regexp</code> for the referenced field name</li>
<li><code>object</code>: matches all documents which have this object as deep-value for the referenced field name</li>
<li>Comparison operators: the syntax is <code>{ field: { $op: value } }</code> where <code>$op</code> is any comparison operator:
<ul>
<li><code>$lt</code>, <code>$lte</code>: less than, less than or equal</li>
<li><code>$gt</code>, <code>$gte</code>: greater than, greater than or equal</li>
<li><code>$in</code>: member of. <code>value</code> must be an array of values</li>
<li><code>$ne</code>, <code>$nin</code>: not equal, not a member of</li>
<li><code>$exists</code>: checks whether the document posses the property <code>field</code>. <code>value</code> should be true or false</li>
<li><code>$regex</code>: checks whether a string is matched by the regular expression. Contrary to MongoDB, the use of
<code>$options</code> with <code>$regex</code> is not supported, because it doesn't give you more power than regex flags. Basic
queries are more readable so only use the <code>$regex</code> operator when you need to use another operator with it</li>
<li><code>$size</code>: if the referenced filed is an Array, matches on the size of the array</li>
<li><code>$elemMatch</code>: matches if at least one array element matches the sub-query entirely</li>
</ul>
</li>
<li>Logical operators: You can combine queries using logical operators:
<ul>
<li>For <code>$or</code> and <code>$and</code>, the syntax is <code>{ $op: [query1, query2, ...] }</code>.</li>
<li>For <code>$not</code>, the syntax is <code>{ $not: query }</code></li>
<li>For <code>$where</code>, the syntax is:</li>
</ul>
<pre class="prettyprint source"><code>{ $where: function () {
  // object is 'this'
  // return a boolean
} }
</code></pre>
</li>
</ul>

**Kind**: global typedef  
<a name="projection"></a>

## projection : <code>Object.&lt;string, (0\|1)&gt;</code>
<p>Nedb projection.</p>
<p>You can give <code>find</code> and <code>findOne</code> an optional second argument, <code>projections</code>.
The syntax is the same as MongoDB: <code>{ a: 1, b: 1 }</code> to return only the <code>a</code>
and <code>b</code> fields, <code>{ a: 0, b: 0 }</code> to omit these two fields. You cannot use both
modes at the time, except for <code>_id</code> which is by default always returned and
which you can choose to omit. You can project on nested documents.</p>
<p>To reference subfields, you can use the dot-notation.</p>

**Kind**: global typedef  
<a name="serializationHook"></a>

## serializationHook ⇒ <code>string</code> \| <code>Promise.&lt;string&gt;</code>
<p>The <code>beforeDeserialization</code> and <code>afterSerialization</code> callbacks are hooks which are executed respectively before
parsing each line of the datafile and before writing it. They can be used for example to encrypt the Datastore.
The <code>beforeDeserialization</code> should revert what <code>afterSerialization</code> has done.</p>

**Kind**: global typedef  
**Params**

- x <code>string</code>

<a name="rawIndex"></a>

## rawIndex
**Kind**: global typedef  
**Properties**

| Name | Type | Description |
| --- | --- | --- |
| fieldName | <code>string</code> |  |
| [unique] | <code>boolean</code> |  |
| [sparse] | <code>boolean</code> |  |
| [expireAfterSeconds] | <code>number</code> |  |
| [wasList] | <code>boolean</code> | <p>Whether the datafile has a list as <code>fieldName</code>, as up to our 2.1.0</p> |

