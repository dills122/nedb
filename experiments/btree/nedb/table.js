'use strict'
// node table.js results.jsonl: medians in microseconds
const rows = require('fs').readFileSync(process.argv[2], 'utf8').trim().split('\n').map(l => JSON.parse(l))
const median = a => a.sort((x, y) => x - y)[a.length >> 1]
for (const n of new Set(rows.map(r => r.n))) {
  console.log(`\n**${n.toLocaleString('en')} documents** (microseconds per operation)\n\n| | AVL | sorted-btree | the same, quick compare | tree-of-bee |\n|---|---:|---:|---:|---:|`)
  for (const what of Object.keys(rows[0].result)) {
    const v = ['avl', 'sorted-btree', 'quick compare', 'tree-of-bee'].map(t => median(rows.filter(r => r.n === n && r.tree === t).map(r => r.result[what])))
    if (what === 'found') { if (new Set(v).size > 1) throw new Error('not the same documents found'); continue }
    console.log(`| ${what} | ${v.map(x => x.toFixed(1)).join(' | ')} |`)
  }
}
