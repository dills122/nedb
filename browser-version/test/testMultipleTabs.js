console.log("Beginning tests");
console.log("Please note these tests need the Web Locks API, i.e. a recent browser and a page served over HTTPS or from localhost");

// This tab and a second one insert N documents each in the same datastore at the same time
// Meanwhile the second tab also opens the datastore again and again, as if it was reloaded
// Then the datastore is opened one last time and should contain all the documents
// After that, one tab must not delete what the other one saves, or bring back a datastore which the other one has dropped
var N = 200
  , filename = 'testMultipleTabs'
  , isSecondTab = window.location.hash === '#second'
  ;

function showResults (text) {
  document.getElementById("results").innerHTML = text;
}

function testsFailed (reason) {
  console.log(reason);
  showResults("TESTS FAILED: " + reason);
}

function openDatastore (callback) {
  var db = new Nedb({ filename: filename });
  db.warnings = [];
  db.on('warning', function (warning) { db.warnings.push(warning.type); });
  db.loadDatabase(function (err) { return callback(err, db); });
}

// Gives 'ok' or the kind of error, and then the types of the warnings there were, which are sent a bit later
function compact (db, callback) {
  db.compactDatafile(function (err) {
    setTimeout(function () { callback([err ? err.errorType || err.message : 'ok'].concat(db.warnings).join()); }, 50);
  });
}

// Insert N documents one after the other, reopening the datastore every reopenEvery documents if it is supplied
function insertAll (db, reopenEvery, callback) {
  var i = 0;

  function next (err) {
    if (err || i === N) { return callback(err); }
    i += 1;
    if (!reopenEvery || i % reopenEvery !== 0) { return db.insert({ secondTab: isSecondTab, i: i }, next); }
    openDatastore(function (err, newDb) {
      if (err) { return callback(err); }
      db = newDb;
      db.insert({ secondTab: isSecondTab, i: i }, next);
    });
  }

  next();
}

function runSecondTab () {
  document.getElementById("start").style.display = 'none';
  showResults("Second tab, see the results in the first one");

  var lastDb;

  function save (callback) {
    lastDb.insert({ last: true }, function (err) { callback(err ? err.message : 'ok'); });
  }

  // What the first tab can ask for, after all the documents are inserted
  var tasks = {
    openAndSave: function (callback) {
      openDatastore(function (err, db) {
        if (err) { return callback(err.message); }
        lastDb = db;
        save(callback);
      });
    },
    save: save,
    compact: function (callback) { compact(lastDb, callback); }
  };

  window.addEventListener('message', function (e) {
    if (e.source !== window.opener) { return; }   // Browserify's process.nextTick may send messages to its own window
    if (e.data.task) {
      return tasks[e.data.task](function (result) { window.opener.postMessage({ result: result }, '*'); });
    }

    openDatastore(function (err, db) {
      if (err) { return window.opener.postMessage({ done: true, error: err.message }, '*'); }
      insertAll(db, 5, function (err) {
        window.opener.postMessage({ done: true, error: err && err.message }, '*');
      });
    });
  });
  window.opener.postMessage({ ready: true }, '*');
}

function runFirstTab (secondTab) {
  var remaining = 2
    , onResult
    ;

  function inSecondTab (task, expected, callback) {
    onResult = function (result) {
      if (result !== expected) { return testsFailed("'" + task + "' in the second tab gave '" + result + "' instead of '" + expected + "'"); }
      callback();
    };
    secondTab.postMessage({ task: task }, '*');
  }

  // db was opened before the second tab saves again
  function testCompactions (db) {
    inSecondTab('openAndSave', 'ok', function () {
      compact(db, function (result) {
        if (result !== 'datafileChanged') { return testsFailed("A compaction which would delete what the other tab has saved gave '" + result + "'"); }
        openDatastore(function (err, newDb) {
          if (err) { return testsFailed("Could not open the datastore: " + err.message); }
          if (newDb.getAllData().length !== 2 * N + 1) { return testsFailed("What the other tab has saved last is missing"); }
          testDrop(newDb);
        });
      });
    });
  }

  function testDrop (db) {
    db.dropDatabase(function (err) {
      if (err) { return testsFailed("Could not drop the datastore: " + err.message); }
      inSecondTab('compact', 'datafileChanged', function () {
        inSecondTab('save', 'ok', function () {
          inSecondTab('compact', 'datafileChanged,changed-elsewhere', function () {
            openDatastore(function (err, newDb) {
              if (err) { return testsFailed("Could not open the datastore: " + err.message); }
              if (newDb.getAllData().length !== 1) { return testsFailed("The dropped datastore has " + newDb.getAllData().length + " documents instead of 1"); }
              secondTab.close();
              showResults("MULTIPLE TABS TEST PASSED");
            });
          });
        });
      });
    });
  }

  function tabDone (error) {
    if (error) { return testsFailed("An operation returned an error: " + error); }
    remaining -= 1;
    if (remaining > 0) { return; }

    openDatastore(function (err, db) {
      if (err) { return testsFailed("Could not open the datastore: " + err.message); }
      db.count({}, function (err, count) {
        if (count !== 2 * N) { return testsFailed("Found " + count + " documents instead of " + 2 * N); }
        testCompactions(db);
      });
    });
  }

  window.addEventListener('message', function (e) {
    if (e.source !== secondTab) { return; }
    if (e.data.done) { return tabDone(e.data.error); }
    if (e.data.result) { return onResult(e.data.result); }

    // Second tab is ready
    openDatastore(function (err, db) {
      if (err) { return testsFailed("Could not open the datastore: " + err.message); }
      db.remove({}, { multi: true }, function (err) {
        if (err) { return testsFailed("Could not empty the datastore: " + err.message); }
        secondTab.postMessage({ start: true }, '*');
        insertAll(db, null, function (err) { tabDone(err && err.message); });
      });
    });
  });
}

if (isSecondTab) {
  runSecondTab();
} else {
  document.getElementById("start").onclick = function () {
    showResults("Running");
    runFirstTab(window.open(window.location.href.replace(/#.*$/, '') + '#second'));
  };
}
