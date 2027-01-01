'use strict'
// Put this in place of lib/tree.js to choose the tree with NEDB_TREE: avl, sorted-btree (kept as tree-original.js), quick compare or tree-of-bee
module.exports = {
  avl: () => require('@seald-io/binary-search-tree').AVLTree,
  'sorted-btree': () => require('./tree-original.js'),
  'quick compare': () => require('./quick-compare.js'),
  'tree-of-bee': () => require('./tree-of-bee.js')
}[process.env.NEDB_TREE || 'sorted-btree']()
