const { rejects } = require('assert')
const { callbackify, promisify } = require('util')
const { promises: fs, constants: fsConstants } = require('fs')
const storage = require('../lib/storage')

const waterfallAsync = async tasks => {
  for (const task of tasks) {
    await promisify(task)()
  }
}

const waterfall = callbackify(waterfallAsync)

const eachAsync = async (arr, iterator) => Promise.all(arr.map(el => promisify(iterator)(el)))

const each = callbackify(eachAsync)

const apply = function (fn) {
  const args = Array.prototype.slice.call(arguments, 1)
  return function () {
    return fn.apply(
      null, args.concat(Array.prototype.slice.call(arguments))
    )
  }
}

const whilstAsync = async (test, fn) => {
  while (test()) await promisify(fn)()
}

const whilst = callbackify(whilstAsync)

const wait = delay => new Promise(resolve => {
  setTimeout(resolve, delay)
})
const exists = path => fs.access(path, fsConstants.FS_OK).then(() => true, () => false)

// eslint-disable-next-line n/no-callback-literal
const existsCallback = (path, callback) => fs.access(path, fsConstants.FS_OK).then(() => callback(true), () => callback(false))

// The message has to be equal to a string, or match a regular expression
const assertRejects = (promise, message) => rejects(promise, typeof message === 'string' ? { message } : message)

// Have the datastore use another storage module, like the browser and react-native fields of package.json do. Returns a
// function which undoes that
const replaceStorage = replacement => {
  const original = { ...storage }
  const use = functions => {
    for (const name of Object.keys(storage)) delete storage[name]
    Object.assign(storage, functions)
  }

  use(replacement)
  return () => use(original)
}

module.exports.assertRejects = assertRejects
module.exports.replaceStorage = replaceStorage
module.exports.whilst = whilst
module.exports.apply = apply
module.exports.waterfall = waterfall
module.exports.each = each
module.exports.wait = wait
module.exports.exists = exists
module.exports.existsCallback = existsCallback
module.exports.callbackify = callbackify
