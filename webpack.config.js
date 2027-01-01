'use strict'

const path = require('path')
const webpack = require('webpack')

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
      new webpack.NormalModuleReplacementPlugin(new RegExp(path.resolve(__dirname, 'lib/customUtils.js')), path.resolve(__dirname, 'browser-version/lib/customUtils.js'))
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
