'use strict'

const fs = require('fs')
const path = require('path')
const webpack = require('webpack')

// Their code is included, so their licenses have to be, too. That of localforage is in its code
const licenses = ['sorted-btree', 'events']
  .map(name => `Includes ${name}:\n\n${fs.readFileSync(path.join(__dirname, 'node_modules', name, 'LICENSE'), 'utf8').trim()}`)

module.exports = (env, argv) => {
  const minimize = argv.optimizationMinimize || false
  return {
    mode: 'production',
    cache: false,
    watch: false,
    target: 'web',
    node: {
      global: true
    },
    optimization: {
      minimize
    },
    plugins: [
      new webpack.NormalModuleReplacementPlugin(new RegExp(path.resolve(__dirname, 'lib/storage.js')), path.resolve(__dirname, 'browser-version/lib/storage.browser.js')),
      new webpack.NormalModuleReplacementPlugin(new RegExp(path.resolve(__dirname, 'lib/customUtils.js')), path.resolve(__dirname, 'browser-version/lib/customUtils.js')),
      new webpack.BannerPlugin(licenses.join('\n\n'))
    ],
    entry: {
      Nedb: path.join(__dirname, 'lib', 'datastore.js')
    },
    output: {
      path: path.join(__dirname, 'browser-version/out'),
      filename: pathData => `${pathData.chunk.name.toLowerCase()}${minimize ? '.min' : ''}.js`,
      // As a global, also in web workers, and with CommonJS and AMD
      library: { name: '[name]', type: 'umd' },
      globalObject: 'globalThis'
    }
  }
}
