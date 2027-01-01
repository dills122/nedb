/* eslint-env mocha */
/**
 * Load and modify part of fs to ensure the rewrite will crash after writing 5000 bytes
 */
const fs = require('fs')

const { open } = fs.promises
let left = 5000
fs.promises.open = async function (...args) {
  const filehandle = await open(...args)
  const write = filehandle.write.bind(filehandle)
  filehandle.write = async function (data) {
    const result = await write(data.subarray(0, left))
    left -= result.bytesWritten
    if (left === 0) { process.exit(1) } // Crash on purpose before rewrite done
    return result
  }
  return filehandle
}

// End of fs monkey patching
const Nedb = require('../lib/datastore.js')
const db = new Nedb({ filename: 'workspace/lac.db' })

db.loadDatabaseAsync() // no need to await
