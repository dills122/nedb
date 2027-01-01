'use strict'
// The same data for every tree: always the same random numbers
function random (seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const copy = s => typeof s === 'string' ? Buffer.from(s, 'utf16le').toString('utf16le') : s // a new string with the same text, as one from a request would be
const flat = s => Buffer.from(s, 'latin1').toString('latin1')
const pad = (n, w) => String(n).padStart(w, '0')

const makers = {
  // Half whole numbers, half with decimals
  num: r => r() < 0.5 ? Math.floor(r() * 2 ** 40) : r() * 2 ** 40,
  // Like NeDB's own _id: 16 random characters
  id: r => { let s = ''; for (let i = 0; i < 16; i++) s += LETTERS[Math.floor(r() * 62)]; return flat(s) },
  // About 45 characters, and neighbours only differ near the end
  path: r => flat('customers/' + ['eu-west', 'eu-north', 'us-east', 'us-west', 'asia'][Math.floor(r() * 5)] + '/' + pad(Math.floor(r() * 500), 6) + '/orders/' + pad(Math.floor(r() * 1e8), 12)),
  mixed: r => { const x = r(); return x < 0.4 ? makers.num(r) : x < 0.8 ? makers.id(r) : x < 0.9 ? new Date(Math.floor(r() * 2e12)) : [Math.floor(r() * 1000), makers.id(r)] }
}

function shuffle (a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t } return a }

// n different keys in random order, and as many more that are not in the tree
function data (kind, n, seed = 1) {
  const r = random(seed); const seen = new Set(); const keys = []
  while (keys.length < n * 2) {
    const k = makers[kind](r); const same = typeof k === 'object' ? JSON.stringify(k) : k
    if (!seen.has(same)) { seen.add(same); keys.push(k) }
  }
  return { keys: keys.slice(0, n), others: keys.slice(n), r }
}
module.exports = { data, shuffle, copy }
