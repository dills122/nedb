/* eslint-env mocha */
const { spawn } = require('child_process')
const { once } = require('events')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { assert } = require('chai')

const Datastore = require('../index')

const count = 20000

// Node.js writes these 10 MB in many steps, so that there is something to interrupt. What is printed is there for sure, also if the
// process is killed right after it
const script = `
  const fs = require('fs')
  const Datastore = require(${JSON.stringify(require.resolve('../index'))})
  const main = async () => {
    const docs = Array.from({ length: ${count} }, (_, i) => ({ _id: 'id' + i, text: 'x'.repeat(500) }))
    const db = new Datastore({ filename: process.argv[1] })
    await db.loadDatabaseAsync()
    fs.writeSync(1, 'loaded ')
    await db.insertAsync(docs)
    fs.writeSync(1, 'confirmed')
  }
  main()
`

// Saves all documents with one call in another process, which is killed once the datafile has this size. Returns what it has printed
const saveAsync = async (filename, size) => {
  const child = spawn(process.execPath, ['-e', script, filename], { stdio: ['ignore', 'pipe', 'inherit'] })
  let output = ''
  let hasEnded = false
  child.stdout.on('data', data => { output += data })
  const ended = once(child, 'close').then(() => { hasEnded = true })

  // Not before it has loaded: on Windows, looking at the datafile can get in the way of replacing it
  while (!hasEnded && !(output.includes('loaded') && fs.statSync(filename).size >= size)) {
    await new Promise(resolve => setImmediate(resolve))
  }
  child.kill('SIGKILL')
  await ended
  return output
}

describe('Integration - Killing a program while it saves', function () {
  let directory

  beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nedb-crash-')) })

  afterEach(() => fs.rmSync(directory, { recursive: true, force: true }))

  it('A save is there completely or not at all, and completely if it was confirmed', async function () {
    this.timeout(60000)
    const complete = path.join(directory, 'complete.db')
    assert.equal(await saveAsync(complete, Infinity), 'loaded confirmed')
    const completeSize = fs.statSync(complete).size

    for (let i = 0; i < 8; i += 1) {
      const size = 1 + Math.floor(Math.random() * completeSize)
      const filename = path.join(directory, `${i}.db`)
      const output = await saveAsync(filename, size)
      const what = `killed at ${size} bytes, with ${fs.statSync(filename).size} written, after "${output}"`

      const db = new Datastore({ filename })
      const warnings = []
      db.on('warning', ({ type }) => warnings.push(type))
      await db.loadDatabaseAsync()
      await new Promise(resolve => setTimeout(resolve, 0)) // Warnings come from a timer
      const nbDocs = await db.countAsync({})
      assert.include(output.includes('confirmed') ? [count] : [0, count], nbDocs, what)
      assert.deepEqual(warnings, nbDocs === count ? [] : ['incomplete-save'], what)
    }
  })
})
