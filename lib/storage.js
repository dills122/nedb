/**
 * Way data is stored for this database
 * For a Node.js/Node Webkit database it's the file system
 * For a browser-side database it's localforage which chooses the best option depending on user browser (IndexedDB then WebSQL then localStorage)
 *
 * This version is the Node.js/Node Webkit version
 * It's essentially fs and crash safe write and read functions
 */

var fs = require('fs')
  , async = require('async')
  , path = require('path')
  , storage = {}
  ;

storage.exists = fs.exists;
storage.rename = fs.rename;
storage.writeFile = fs.writeFile;
storage.unlink = fs.unlink;
storage.readFile = fs.readFile;


/**
 * Append data to a file, leaving the file unchanged if it fails
 * A failed append (e.g. disk full) can be partial, in which case the next one would continue a truncated line and both would be lost
 * Nothing else should write to the file at the same time
 */
storage.appendFile = function (filename, data, options, callback) {
  fs.stat(filename, function (errStat, stats) {
    if (errStat && errStat.code !== 'ENOENT') { return callback(errStat); }

    fs.appendFile(filename, data, options, function (err) {
      if (!err) { return callback(null); }

      fs.truncate(filename, stats ? stats.size : 0, function () { return callback(err); });
    });
  });
};


function mkdirpLegacy(dir, callback) {
  fs.mkdir(dir, function (err) {
    if (!err || err.code === 'EEXIST') { return callback(null); }
    if (err.code !== 'ENOENT') { return callback(err); }

    var parent = path.dirname(dir);
    if (parent === dir) { return callback(err); }

    mkdirpLegacy(parent, function (parentErr) {
      if (parentErr) { return callback(parentErr); }
      fs.mkdir(dir, function (mkdirErr) {
        if (!mkdirErr || mkdirErr.code === 'EEXIST') { return callback(null); }
        return callback(mkdirErr);
      });
    });
  });
}

function mkdirp(dir, callback) {
  var cb = callback || function () {};

  if (!dir || dir === '.') { return cb(null); }

  try {
    fs.mkdir(dir, { recursive: true }, function (err) {
      if (!err || err.code === 'EEXIST') { return cb(null); }
      if (err instanceof TypeError || err.code === 'ERR_INVALID_ARG_TYPE' || err.code === 'ERR_INVALID_ARG_VALUE') {
        return mkdirpLegacy(dir, cb);
      }
      return cb(err);
    });
  } catch (e) {
    mkdirpLegacy(dir, cb);
  }
}

storage.mkdirp = mkdirp;


/**
 * Explicit name ...
 */
storage.ensureFileDoesntExist = function (file, callback) {
  storage.exists(file, function (exists) {
    if (!exists) { return callback(null); }

    storage.unlink(file, function (err) { return callback(err); });
  });
};


/**
 * Flush data in OS buffer to storage if corresponding option is set
 * @param {String} options.filename
 * @param {Boolean} options.isDir Optional, defaults to false
 * If options is a string, it is assumed that the flush of the file (not dir) called options was requested
 */
storage.flushToStorage = function (options, callback) {
  var filename, flags;
  if (typeof options === 'string') {
    filename = options;
    flags = 'r+';
  } else {
    filename = options.filename;
    flags = options.isDir ? 'r' : 'r+';
  }

  // Windows can't fsync (FlushFileBuffers) directories. We can live with this as it cannot cause 100% dataloss
  // except in the very rare event of the first time database is loaded and a crash happens
  if (flags === 'r' && (process.platform === 'win32' || process.platform === 'win64')) { return callback(null); }

  fs.open(filename, flags, function (err, fd) {
    if (err) { return callback(err); }
    fs.fsync(fd, function (errFS) {
      fs.close(fd, function (errC) {
        if (errFS || errC) {
          var e = new Error('Failed to flush to storage');
          e.errorOnFsync = errFS;
          e.errorOnClose = errC;
          return callback(e);
        } else {
          return callback(null);
        }
      });
    });
  });
};


/**
 * Fully write or rewrite the datafile, immune to crashes during the write operation (data will not be lost)
 * @param {String} filename
 * @param {String} data
 * @param {Function} cb Optional callback, signature: err
 */
storage.crashSafeWriteFile = function (filename, data, cb) {
  var callback = cb || function () {}
    , tempFilename = filename + '~';

  async.waterfall([
    async.apply(storage.flushToStorage, { filename: path.dirname(filename), isDir: true })
  , function (cb) {
      storage.exists(filename, function (exists) {
        if (exists) {
          storage.flushToStorage(filename, function (err) { return cb(err); });
        } else {
          return cb();
        }
      });
    }
  , function (cb) {
      storage.writeFile(tempFilename, data, function (err) { return cb(err); });
    }
  , async.apply(storage.flushToStorage, tempFilename)
  , function (cb) {
      storage.rename(tempFilename, filename, function (err) { return cb(err); });
    }
  , async.apply(storage.flushToStorage, { filename: path.dirname(filename), isDir: true })
  ], function (err) { return callback(err); })
};


/**
 * Ensure the datafile contains all the data, even if there was a crash during a full file write
 * @param {String} filename
 * @param {Function} callback signature: err
 */
storage.ensureDatafileIntegrity = function (filename, callback) {
  var tempFilename = filename + '~';

  storage.exists(filename, function (filenameExists) {
    // Write was successful
    if (filenameExists) { return callback(null); }

    storage.exists(tempFilename, function (oldFilenameExists) {
      // New database
      if (!oldFilenameExists) {
        return storage.writeFile(filename, '', 'utf8', function (err) { callback(err); });
      }

      // Write failed, use old version
      storage.rename(tempFilename, filename, function (err) { return callback(err); });
    });
  });
};


/**
 * The browser version uses this to keep other tabs from writing to the datafile while task runs
 * Nothing to do here, a datafile must not be shared between processes
 */
storage.withLock = function (filename, task, callback) { return task(callback); };


// Interface
module.exports = storage;
