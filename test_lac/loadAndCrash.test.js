/* eslint-env mocha */
/**
 * Load and modify part of fs to ensure writeFile will crash after writing 5000 bytes
 */
const fs = require('fs')

fs.promises.writeFile = async function (filehandle, data) {
  let left = 5000

  for await (const chunk of data) {
    const { bytesWritten } = await filehandle.write(Buffer.from(chunk).subarray(0, left))
    left -= bytesWritten
    if (left === 0) { process.exit(1) } // Crash on purpose before rewrite done
  }
}

// End of fs monkey patching
const Nedb = require('../lib/datastore.js')
const db = new Nedb({ filename: 'workspace/lac.db' })

db.loadDatabaseAsync() // no need to await
