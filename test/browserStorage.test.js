/**
 * Tests for the browser version of lib/storage.js, run in Node.js
 * The real localforage is used, on top of an in-memory driver which can be told to fail
 * See browser-version/test/testMultipleTabs.html for the same thing with real tabs
 */

var assert = require('chai').assert
  , async = require('async')
  , Datastore = require('../lib/datastore')
  , nodeStorage = require('../lib/storage')
  , localforagePath = require.resolve('localforage')
  , browserStoragePath = require.resolve('../browser-version/browser-specific/lib/storage')
  ;


// What the browser keeps, shared by all tabs
// * fail[method] is the reason given when the next call to method is rejected
// * duringRead is called once the next read got its value, which then takes some time to reach the reader
function createDriver (name) {
  var driver = { _driver: name, _support: true, _initStorage: function () { return Promise.resolve(); }, stored: {}, fail: {}, duringRead: null };

  function operation (method, fn) {
    driver[method] = function (key, value) {
      return new Promise(function (resolve, reject) {
        setImmediate(function () {
          var reason, result, hook;
          if (driver.fail.hasOwnProperty(method)) {
            reason = driver.fail[method];
            delete driver.fail[method];
            return reject(reason);
          }
          result = fn(key, value);
          if (method === 'getItem' && driver.duringRead) {
            hook = driver.duringRead;
            driver.duringRead = null;
            hook();
            return setTimeout(function () { resolve(result); }, 50);
          }
          return resolve(result);
        });
      });
    };
  }

  operation('getItem', function (key) { return driver.stored.hasOwnProperty(key) ? driver.stored[key] : null; });
  operation('setItem', function (key, value) { driver.stored[key] = value; return value; });
  operation('removeItem', function (key) { delete driver.stored[key]; });
  ['clear', 'iterate', 'key', 'keys', 'length'].forEach(function (method) { operation(method, function () {}); });

  // Drivers must handle callbacks on top of returning a promise
  ['getItem', 'setItem', 'removeItem'].forEach(function (method) {
    var original = driver[method];
    driver[method] = function () {
      var args = Array.prototype.slice.call(arguments)
        , callback = typeof args[args.length - 1] === 'function' ? args.pop() : null
        , promise = original.apply(driver, args);
      if (callback) { promise.then(function (value) { callback(null, value); }, function (err) { callback(err); }); }
      return promise;
    };
  });

  return driver;
}


// Exclusive locks only, that's all we use. Node.js has the real ones from v24 on
function createLocks () {
  var locks = { tails: {}, names: [], refuse: null };

  locks.request = function (name, fn) {
    var result;
    if (locks.refuse) { return Promise.reject(locks.refuse); }
    locks.names.push(name);
    result = (locks.tails[name] || Promise.resolve()).then(function () { return fn({ name: name, mode: 'exclusive' }); });
    locks.tails[name] = result.then(function () {}, function () {});
    return result;
  };

  return locks;
}


describe('Browser storage', function () {
  var storage   // Used by the tests to call the browser storage directly
    , driver, locks
    , driverCount = 0
    , originalStorage = {}
    , originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    ;

  function setNavigator (value) {
    Object.defineProperty(globalThis, 'navigator', { value: value, configurable: true, writable: true });
  }

  // As if the page was just opened
  function requireBrowserStorage () {
    delete require.cache[localforagePath];
    delete require.cache[browserStoragePath];
    return require(browserStoragePath);
  }

  // Storage callbacks are called from a promise, which would swallow the assertion errors thrown by the tests
  function throwOutsidePromises (browserStorage) {
    var res = {};
    Object.keys(browserStorage).forEach(function (k) {
      res[k] = function () {
        var args = Array.prototype.slice.call(arguments)
          , callback = args.pop();
        args.push(function () { setImmediate(Function.prototype.apply.bind(callback, null, arguments)); });
        browserStorage[k].apply(null, args);
      };
    });
    return res;
  }

  function rows (contents) {
    return contents.split('\n').filter(function (line) { return line.length > 0; }).map(function (line) { return JSON.parse(line); });
  }

  beforeEach(function () {
    var localforage, browserStorage;

    locks = createLocks();
    setNavigator({ locks: locks });

    browserStorage = requireBrowserStorage();
    storage = throwOutsidePromises(browserStorage);
    localforage = require('localforage');
    driverCount += 1;
    driver = createDriver('nedbTestDriver' + driverCount);

    // Have the datastore use the browser storage, like the browser field of package.json does
    Object.keys(nodeStorage).forEach(function (k) { originalStorage[k] = nodeStorage[k]; });
    Object.keys(browserStorage).forEach(function (k) { nodeStorage[k] = browserStorage[k]; });

    // localforage first has to find out that none of its own drivers work in Node.js, or it would discard ours
    return localforage.ready().then(null, function () { return localforage.defineDriver(driver); })
                              .then(function () { return localforage.setDriver(driver._driver); });
  });

  afterEach(function () {
    Object.keys(nodeStorage).forEach(function (k) { delete nodeStorage[k]; });
    Object.keys(originalStorage).forEach(function (k) { nodeStorage[k] = originalStorage[k]; });
    if (originalNavigator) { Object.defineProperty(globalThis, 'navigator', originalNavigator); } else { delete globalThis.navigator; }
  });


  describe('Errors', function () {
    var failure = new Error('QuotaExceededError');

    it('appendFile reports a failed write', function (done) {
      driver.fail.setItem = failure;
      storage.appendFile('d', 'new\n', 'utf8', function (err) {
        assert.strictEqual(err, failure);
        done();
      });
    });

    it('appendFile reports a failed read and leaves the stored data alone', function (done) {
      driver.stored.d = 'old\n';
      driver.fail.getItem = failure;
      storage.appendFile('d', 'new\n', 'utf8', function (err) {
        assert.strictEqual(err, failure);
        assert.equal(driver.stored.d, 'old\n');
        done();
      });
    });

    it('writeFile and crashSafeWriteFile report a failed write', function (done) {
      driver.fail.setItem = failure;
      storage.writeFile('d', 'new\n', function (err) {
        assert.strictEqual(err, failure);
        driver.fail.setItem = failure;
        storage.crashSafeWriteFile('d', 'new\n', function (err) {
          assert.strictEqual(err, failure);
          done();
        });
      });
    });

    it('readFile reports a failed read', function (done) {
      driver.fail.getItem = failure;
      storage.readFile('d', 'utf8', function (err) {
        assert.strictEqual(err, failure);
        done();
      });
    });

    it('unlink reports a failed removal', function (done) {
      driver.fail.removeItem = failure;
      storage.unlink('d', function (err) {
        assert.strictEqual(err, failure);
        done();
      });
    });

    ['getItem', 'setItem'].forEach(function (method) {
      it('rename reports a failed ' + method + ' and leaves the stored data alone', function (done) {
        driver.stored = { from: 'a\n', to: 'b\n' };
        driver.fail[method] = failure;
        storage.rename('from', 'to', function (err) {
          assert.strictEqual(err, failure);
          assert.deepEqual(driver.stored, { from: 'a\n', to: 'b\n' });
          done();
        });
      });
    });

    it('rename reports a failed removal, whether or not there was something to rename', function (done) {
      driver.stored.from = 'a\n';
      driver.fail.removeItem = failure;
      storage.rename('from', 'to', function (err) {
        assert.strictEqual(err, failure);
        driver.fail.removeItem = failure;
        storage.rename('missing', 'to', function (err) {
          assert.strictEqual(err, failure);
          done();
        });
      });
    });

    it('Reports an error even if the browser gives no reason for the failure', function (done) {
      driver.fail.setItem = null;
      storage.writeFile('d', 'new\n', function (err) {
        assert.instanceOf(err, Error);
        done();
      });
    });

    it('Reports an error if no storage is available at all, for which localforage does not call back', function (done) {
      // No driver set, and none of the default ones work in Node.js
      throwOutsidePromises(requireBrowserStorage()).readFile('d', 'utf8', function (err) {
        assert.instanceOf(err, Error);
        done();
      });
    });

    it('Reaches the callback of a datastore operation', function (done) {
      var db = new Datastore({ filename: 'd', autoload: true });
      db.insert({ _id: '1' }, function (err) {
        assert.isNull(err);
        driver.fail.setItem = failure;
        db.insert({ _id: '2' }, function (err) {
          assert.strictEqual(err, failure);
          assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }]);
          done();
        });
      });
    });

    it('A datastore whose data cannot be read is reported, not replaced by an empty one', function (done) {
      driver.stored.d = '{"_id":"1"}\n';
      driver.fail.getItem = failure;
      new Datastore({ filename: 'd' }).loadDatabase(function (err) {
        assert.strictEqual(err, failure);
        assert.equal(driver.stored.d, '{"_id":"1"}\n');
        done();
      });
    });
  });


  describe('Basic behavior', function () {

    it('Creates, appends to, reads, renames and removes data stored as one string per datastore', function (done) {
      async.series([
        async.apply(storage.appendFile, 'd', 'a\n', 'utf8')
      , async.apply(storage.appendFile, 'd', 'b\n')
      , function (cb) { assert.deepEqual(driver.stored, { d: 'a\nb\n' }); cb(); }
      , async.apply(storage.rename, 'd', 'e')
      , function (cb) { assert.deepEqual(driver.stored, { e: 'a\nb\n' }); cb(); }
      , function (cb) { storage.readFile('e', 'utf8', function (err, contents) { assert.equal(contents, 'a\nb\n'); cb(err); }); }
      , async.apply(storage.rename, 'missing', 'e')
      , function (cb) { assert.deepEqual(driver.stored, {}); cb(); }
      , function (cb) { storage.readFile('e', 'utf8', function (err, contents) { assert.strictEqual(contents, ''); cb(err); }); }
      , async.apply(storage.writeFile, 'f', 'c\n')
      , async.apply(storage.unlink, 'f')
      , function (cb) { assert.deepEqual(driver.stored, {}); cb(); }
      ], done);
    });

    it('Still works without the Web Locks API', function (done) {
      var db;
      setNavigator({});
      driver.stored.d = '{"_id":"1"}\n';
      db = new Datastore({ filename: 'd', autoload: true });
      db.insert({ _id: '2' }, function (err) {
        assert.isNull(err);
        assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '2' }]);
        done();
      });
    });
  });


  describe('Several tabs using the same datastore', function () {

    it('Appends made at the same time are all kept', function (done) {
      var tabs = [new Datastore({ filename: 'd', autoload: true }), new Datastore({ filename: 'd', autoload: true })];

      async.each(tabs, function (db, cb) {
        async.timesSeries(20, function (n, next) { db.insert({ tab: tabs.indexOf(db), n: n }, next); }, cb);
      }, function (err) {
        assert.isNull(err);
        assert.equal(rows(driver.stored.d).length, 40);
        done();
      });
    });

    it('Opening the datastore keeps what another tab appends in the meantime', function (done) {
      var tab1 = new Datastore({ filename: 'd', autoload: true });

      tab1.insert({ _id: '1' }, function () {
        async.parallel([
          // The other tab inserts just after this one read the data, and before it writes them back compacted
          function (cb) { driver.duringRead = function () { tab1.insert({ _id: '2' }, cb); }; }
        , function (cb) { new Datastore({ filename: 'd' }).loadDatabase(cb); }
        ], function (err) {
          assert.isNull(err);
          assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '2' }]);
          done();
        });
      });
    });

    it('A tab which failed to append or to load does not block the others', function (done) {
      var tab1 = new Datastore({ filename: 'd', autoload: true })
        , tab2 = new Datastore({ filename: 'd', autoload: true })
        , tab3 = new Datastore({ filename: 'd' })
        ;

      tab1.insert({ _id: '1' }, function () {
        driver.fail.setItem = new Error('Failed append');
        tab1.insert({ _id: '2' }, function (err) {
          assert.equal(err.message, 'Failed append');
          driver.fail.getItem = new Error('Failed load');
          tab3.loadDatabase(function (err) {
            assert.equal(err.message, 'Failed load');
            tab2.insert({ _id: '3' }, function (err) {
              assert.isNull(err);
              assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '3' }]);
              done();
            });
          });
        });
      });
    });

    it('A serialization hook which throws during a load does not block the others', function (done) {
      var broken = false
        , tab1 = new Datastore({ filename: 'd', autoload: true })
        , tab2 = new Datastore({ filename: 'd'
                                , afterSerialization: function (s) { if (broken) { throw new Error('Broken hook'); } return s; }
                                , beforeDeserialization: function (s) { return s; } })
        ;

      tab1.insert({ _id: '1' }, function () {
        broken = true;
        tab2.loadDatabase(function (err) {
          assert.equal(err.message, 'Broken hook');
          tab1.insert({ _id: '2' }, function (err) {
            assert.isNull(err);
            assert.deepEqual(rows(driver.stored.d), [{ _id: '1' }, { _id: '2' }]);
            done();
          });
        });
      });
    });

    // ensureIndex and removeIndex write without waiting for a load to finish. They must not wait for each other forever
    it('Indexes can be created and removed while the datastore is being loaded', function (done) {
      var tab1 = new Datastore({ filename: 'd', autoload: true })
        , tab2 = new Datastore({ filename: 'd' })
        ;

      async.series([
        async.apply(tab1.ensureIndex.bind(tab1), { fieldName: 'a', unique: true })
      , async.apply(tab1.insert.bind(tab1), { _id: '1', a: 1 })
      , function (cb) {
          async.parallel([
            function (cb) { driver.duringRead = function () { tab2.ensureIndex({ fieldName: 'b' }, cb); }; }
          , function (cb) { tab2.loadDatabase(cb); }
          , function (cb) { tab2.ensureIndex({ fieldName: 'c' }, cb); }
          , function (cb) { tab2.removeIndex('unknown', cb); }
          ], function (err) { return cb(err); });
        }
      , async.apply(tab1.insert.bind(tab1), { _id: '2', a: 2 })
      ], function (err) {
        var reopened = new Datastore({ filename: 'd' });
        assert.isNull(err);
        reopened.loadDatabase(function (err) {
          assert.isNull(err);
          assert.sameMembers(Object.keys(reopened.indexes), ['_id', 'a', 'b', 'c']);
          assert.equal(reopened.getAllData().length, 2);
          done();
        });
      });
    });

    it('Uses one lock per datastore', function (done) {
      storage.appendFile('d', 'a\n', 'utf8', function () {
        storage.appendFile('e', 'a\n', 'utf8', function () {
          assert.deepEqual(locks.names, ['nedb:d', 'nedb:e']);
          done();
        });
      });
    });

    it('Reports an error and writes nothing if the browser refuses the lock', function (done) {
      locks.refuse = new Error('SecurityError');
      storage.appendFile('d', 'a\n', 'utf8', function (err) {
        assert.strictEqual(err, locks.refuse);
        assert.deepEqual(driver.stored, {});
        done();
      });
    });
  });

});
