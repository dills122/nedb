'use strict'
// Shows result files as tables: node bench/table.js results.jsonl [more.jsonl]
const fs = require('fs')
const rows = process.argv.slice(2).flatMap(f => fs.readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l)))
const cols = ['insert', 'insertSorted', 'get', 'miss', 'delete', 'range10', 'range1000', 'walk', 'mix']
const show = x => x === undefined ? '–' : x >= 100 ? Math.round(x).toLocaleString('en') : x.toFixed(x < 10 ? 1 : 0)
for (const key of new Set(rows.map(r => r.kind + ' ' + r.n))) {
  const [kind, n] = key.split(' ')
  console.log(`\n**${kind}, ${(+n).toLocaleString('en')} keys** (nanoseconds per operation, bytes per key)\n`)
  console.log('| Tree | ' + cols.join(' | ') + ' | bytes |\n|---' + '|---:'.repeat(cols.length + 1) + '|')
  for (const r of rows.filter(r => r.kind === kind && r.n === +n)) console.log(`| ${r.tree} | ${cols.map(c => show(r.ns[c])).join(' | ')} | ${Math.round(r.bytes)} |`)
}
