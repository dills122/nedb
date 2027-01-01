#!/bin/bash
# The smaller questions, one at a time. Run from experiments/btree
set -e
run() { node bench/run.js --sizes 100000 "$@"; }
node --expose-gc bench/crossing.js > measured/crossing.txt
run --trees wasm,native --kinds id --out measured/again.jsonl
run --trees 'sorted<' --kinds num,id --out measured/sorted-simple.jsonl
PURE=1 run --trees sorted,plain,heads,flat --kinds num,id --out measured/one-type-only.jsonl
run --trees wasm-simd,wasm-count,wasm-count-simd,wasm-cap16,wasm-cap64,native-count --kinds num,id --out measured/wasm-variants.jsonl
for c in 16 64 128; do CAP=$c run --trees plain,heads --kinds num,id --out measured/node-size-$c.jsonl; done
