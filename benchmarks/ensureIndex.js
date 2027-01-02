var Datastore = require('../lib/datastore')
  , benchDb = 'workspace/insert.bench.db'
  , async = require('async')
  , commonUtilities = require('./commonUtilities')
  , parseOptions = require('./cli').parseOptions
  , execTime = require('exec-time')
  , profiler = new execTime('INSERT BENCH')
  , d = new Datastore(benchDb)
  , program = parseOptions()
  , n
  ;

n = program.number || 10000;

console.log("----------------------------");
console.log("Test with " + n + " documents");
console.log("----------------------------");

async.waterfall([
  async.apply(commonUtilities.prepareDb, benchDb)
, function (cb) {
    d.loadDatabase(function (err) {
      if (err) { return cb(err); }
      cb();
    });
  }
, function (cb) { profiler.beginProfiling(); return cb(); }
, async.apply(commonUtilities.insertDocs, d, n, profiler)
, function (cb) {
    profiler.step('Begin calling ensureIndex ' + n + ' times');

    async.timesSeries(n, function (i, next) {
      d.ensureIndex({ fieldName: 'docNumber' }, function (err) {
        delete d.indexes.docNumber;
        next(err);
      });
    }, function (err) {
      if (err) { return cb(err); }
      console.log("Average time for one ensureIndex: " + (profiler.elapsedSinceLastStep() / n) + "ms");
      profiler.step('Finished calling ensureIndex ' + n + ' times');
      cb();
    });
  }
], function (err) {
  profiler.step("Benchmark finished");

  if (err) { return console.log("An error was encountered: ", err); }
});
