'use strict'
// Builds the C tree as WebAssembly and as a Node module, into native/out/ (not committed). Needs clang, wasm-ld and gcc
const { execFileSync } = require('child_process')
const fs = require('fs'); const path = require('path')
const out = path.join(__dirname, 'out')
const run = (cmd, args) => execFileSync(cmd, args, { cwd: __dirname, stdio: 'inherit' })
const headers = path.join(path.dirname(process.execPath), '..', 'include', 'node')
fs.mkdirSync(out, { recursive: true })

const variants = { '': [], '-count': ['-DCOUNT'], '-cap16': ['-DCAP=16'], '-cap64': ['-DCAP=64'], '-cap4': ['-DCAP=4'] }
for (const [kind, flag] of [['num', []], ['str', ['-DSTR']]]) {
  for (const [name, extra] of Object.entries(variants)) {
    run('clang', ['--target=wasm32', '-O3', '-mbulk-memory', '-nostdlib', '-ffreestanding', ...flag, ...extra, '-Wl,--no-entry', '-o', `out/${kind}${name}.wasm`, 'wasm.c'])
    run('clang', ['--target=wasm32', '-O3', '-mbulk-memory', '-msimd128', '-nostdlib', '-ffreestanding', ...flag, ...extra, '-Wl,--no-entry', '-o', `out/${kind}${name}-simd.wasm`, 'wasm.c'])
    run('gcc', ['-O3', '-march=x86-64-v2', '-shared', '-fPIC', '-I' + headers, ...flag, ...extra, '-o', `out/${kind}${name}.node`, 'addon.c'])
  }
}
