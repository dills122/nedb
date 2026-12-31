/**
 * Way data is stored for this database
 * For a Node.js/Node Webkit database it's the file system
 * For a browser-side database it's localforage, which uses the best backend available (IndexedDB then WebSQL then localStorage)
 *
 * This version is the browser version
 */

var localforage = require('localforage')

// Configure localforage to display NeDB name for now. Would be a good idea to let user use his own app name
localforage.config({
  name: 'NeDB'
, storeName: 'nedbdata'
});


/**
 * Pass the outcome of a localforage operation to callback, signature: err, value
 * We can't give localforage the callback directly: it never calls it if no storage at all is available, only the promise is rejected
 */
function whenDone (promise, callback) {
  promise.then(function (value) {
    return callback(null, value);
  }, function (err) {
    return callback(err || new Error("The browser's storage failed without giving a reason"));
  });
}


/**
 * Run task while no other tab (or other datastore of this tab) can run one for the same filename
 * Needed when data is read then written back, otherwise what the others write in between is lost
 * Browsers without the Web Locks API, or which don't expose it because the page is not served over HTTPS, get no such protection
 * @param {Function} task Signature: done. MUST call done(err), if not all other tabs wait until this one is closed.
 *                        Must not call withLock or appendFile for the same filename, they would wait for the task to finish
 * @param {Function} callback Signature: err. Called once the lock is released
 */
function withLock (filename, task, callback) {
  if (typeof navigator === 'undefined' || !navigator.locks) { return task(callback); }

  whenDone(navigator.locks.request('nedb:' + filename, function () {
    return new Promise(function (resolve, reject) {
      task(function (err) { return err ? reject(err) : resolve(); });
    });
  }), function (err) { return callback(err); });
}


function exists (filename, callback) {
  localforage.getItem(filename, function (err, value) {
    if (value !== null) {   // Even if value is undefined, localforage returns null
      return callback(true);
    } else {
      return callback(false);
    }
  });
}


function rename (filename, newFilename, callback) {
  whenDone(localforage.getItem(filename), function (err, value) {
    if (err) { return callback(err); }
    if (value === null) { return unlink(newFilename, callback); }

    writeFile(newFilename, value, function (err) {
      if (err) { return callback(err); }
      return unlink(filename, callback);
    });
  });
}


// No need for a lock, the value is replaced in one operation. withLock tasks can use it
function writeFile (filename, contents, options, callback) {
  // Options do not matter in browser setup
  if (typeof options === 'function') { callback = options; }
  whenDone(localforage.setItem(filename, contents), function (err) { return callback(err); });
}


function appendFile (filename, toAppend, options, callback) {
  // Options do not matter in browser setup
  if (typeof options === 'function') { callback = options; }

  withLock(filename, function (done) {
    readFile(filename, null, function (err, contents) {
      if (err) { return done(err); }
      return writeFile(filename, contents + toAppend, null, done);
    });
  }, callback);
}


function readFile (filename, options, callback) {
  // Options do not matter in browser setup
  if (typeof options === 'function') { callback = options; }
  whenDone(localforage.getItem(filename), function (err, contents) {
    if (err) { return callback(err); }
    return callback(null, contents || '');
  });
}


function unlink (filename, callback) {
  whenDone(localforage.removeItem(filename), function (err) { return callback(err); });
}


// Nothing to do, no directories will be used on the browser
function mkdirp (dir, callback) {
  return callback();
}


// Nothing to do, no data corruption possible in the brower
function ensureDatafileIntegrity (filename, callback) {
  return callback(null);
}


// Interface
module.exports.exists = exists;
module.exports.rename = rename;
module.exports.writeFile = writeFile;
module.exports.crashSafeWriteFile = writeFile;   // No need for a crash safe function in the browser
module.exports.appendFile = appendFile;
module.exports.readFile = readFile;
module.exports.unlink = unlink;
module.exports.withLock = withLock;
module.exports.mkdirp = mkdirp;
module.exports.ensureDatafileIntegrity = ensureDatafileIntegrity;

