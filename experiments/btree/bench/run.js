'use strict'
// Runs the benchmark one process at a time and adds the results to a file with one JSON line per run.
// node bench/run.js --trees plain,heads --kinds num,id --sizes 1000,100000 --out results.jsonl
const { execFileSync } = require('child_process')
const fs = require('fs'); const path = require('path')
const { trees } = require('../trees')
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1] }
const list = (name, fallback) => arg(name, fallback).split(',')
const out = arg('out', path.join(__dirname, 'latest.jsonl'))
for (const n of list('sizes', '1000,100000,1000000')) {
  for (const kind of list('kinds', 'num,id,path,mixed')) {
    for (const tree of list('trees', Object.keys(trees).join(',') + ',map')) {
      if ((tree === 'sorted<' || tree === 'map') && kind === 'mixed') continue
      const line = execFileSync(process.execPath, ['--expose-gc', '--max-old-space-size=8192', path.join(__dirname, 'one.js'), tree, kind, n], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
      fs.appendFileSync(out, line)
    }
  }
}
