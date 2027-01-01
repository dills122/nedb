# How fast can a sorted tree for JavaScript get?

**This continued as [Tree of Bee](https://github.com/Shrimpworks/tree-of-bee).** What is below is the first round, and isn't kept up to date. New here: [Tree of Bee inside NeDB](nedb/README.md).

Experiments, for fun and learning. Nothing in the NeDB package uses them.

## Short answer

**A better design in plain JavaScript gains far more than compiling does.** With 100,000 ids, our JavaScript tree is more than twice as fast as `sorted-btree`. Writing the same design in C makes inserts and deletes faster again, but lookups hardly.

Nanoseconds per operation, lower is better. All of these are complete trees: they delete, hold mixed types of keys, and accept a custom string order.

| 100,000 ids | insert | look up | delete | app-like mix | bytes per key |
|---|---:|---:|---:|---:|---:|
| `avl`: NeDB today | 1,931 | 1,679 | 2,760 | 2,294 | 153 |
| `sorted`: `sorted-btree` | 949 | 931 | 1,104 | 1,068 | 35 |
| `plain`: ours, ordinary arrays | 512 | 586 | 686 | 689 | 32 |
| `heads`: ours, key starts as numbers | 421 | 384 | 548 | 500 | 54 |
| `flat`: the same in one block of memory | 372 | 392 | 538 | 497 | 53 |
| `wasm`: the same in C, WebAssembly | 325 | 371 | 337 | 452 | 63 |
| `native`: the same in C, Node module | 291 | 355 | 335 | 437 | 72 |
| `Map`: no order, only to compare | 113 | 189 | 106 | – | 37 |

| 1,000,000 ids | insert | look up | delete | app-like mix |
|---|---:|---:|---:|---:|
| `avl` | 4,323 | 3,690 | 5,846 | 5,043 |
| `sorted` | 2,035 | 2,274 | 2,810 | 2,731 |
| `plain` | 1,228 | 1,660 | 1,791 | 1,924 |
| `heads` | 723 | 1,029 | 1,145 | 3,013 (one odd result, not explained) |
| `flat` | 496 | 777 | 978 | 816 |
| `wasm` | 632 | 867 | 791 | 903 |
| `native` | 463 | 843 | 830 | 864 |

Small differences mean nothing here: treat anything under about 15% as equal. All numbers are in [measured](measured/README.md).

## What helped

- **Comparing with `<` directly** (`plain`). NeDB's comparison checks the type of both keys every time. Our tree remembers that all keys have one type, and skips that.
- **Key starts as numbers** (`heads`). Six characters of each key are kept as one number, next to each other. Most comparisons then never touch the string. Lookups of ids: 586 to 384.
- **A tree per type of key** (`trees/split.js`). NeDB sorts by type first anyway. This is what lets trees that only know numbers or strings handle everything. Mixed keys, lookup: 1,022 to 474.
- **One block of memory** (`flat`). Hardly matters at 100,000 keys, but at a million ids inserts go from 723 to 496.
- **A `Map` next to the tree** (`heads+map`). Exact lookups of ids go from 384 to 236. Inserts get about a third slower, and it takes some 36 bytes more per key.
- **Counting instead of halving, with SIMD**, in WebAssembly with number keys. SIMD compares several numbers at once. Lookup: 277 to 190. With ids there was no clear gain from SIMD.

## What didn't help

- **Sending 1,024 keys per WebAssembly call.** Only about 10% faster. The crossing costs just 7 ns. Copying an id costs 50 of the 281 ns, and the rest is the search itself.
- **Branch-free search in JavaScript.** Within the noise, for better and worse.
- **A separate copy of the code for each type of key** (`copies`). Helps mixed keys, but `heads` does better without that trick.
- **Key starts when keys share long beginnings** (`path`, like `customers/eu-west/000123/orders/…`). At 100,000 keys `heads` and `flat` do no better than `plain`. At a million they do.
- **Sorting only when needed** (`lazy`). Great until you mix reading and writing: 75,000 ns per operation at 100,000 ids, against 500 for the trees.

## What others are exploring

| Idea | Fits JavaScript? | Source |
|---|---|---|
| Key starts next to each other, and skipping shared beginnings | Yes, this is `heads` | [B-Trees Are Back](https://dl.acm.org/doi/10.1145/3709664), 2025 (only the abstract and summaries were readable from here) |
| The same in a new Rust map, with a SIMD count inside the node | Partly. SIMD needs WebAssembly | [bbtree](https://github.com/XiangpengHao/bbtree) |
| Gaps in nodes, so inserts move less, and SIMD search | In WebAssembly. Numbers only, no strings yet | [BS-tree](https://arxiv.org/html/2505.01180v2), 2025 |
| Comparing a few bytes of all keys in a node at once | In WebAssembly | [FB+-tree](https://arxiv.org/html/2503.23397v1), 2025 |
| Big leaves that are not fully sorted | Yes, not tried | [BP-tree](https://www.vldb.org/pvldb/vol16/p2976-xu.pdf), 2023 |
| Tries: walk through the bytes of a key and never compare whole keys | Best in WebAssembly, not tried | [ART](https://db.in.tum.de/~leis/papers/ART.pdf), [HOT](https://15721.courses.cs.cmu.edu/spring2019/papers/08-oltpindexes2/p521-binna.pdf) |
| Learned indexes: predict where a key sits | Poor fit. Good at reading numbers, but sensitive to the data, and the authors say older trees remain better for keys of different lengths | [Are Updatable Learned Indexes Ready?](https://www.vldb.org/pvldb/vol15/p3004-wongkham.pdf), 2022 |
| WebAssembly reading JavaScript strings without copying | Chrome 130, Firefox 134, Safari 26.2. Not tried. It can save at most the 50 ns of copying | [Proposal](https://github.com/WebAssembly/js-string-builtins), versions from MDN's compatibility data |

WebAssembly works in Node and browsers. React Native is only [starting to support it](https://www.callstack.com/newsletters/react-native-evals-expo-sdk-55-and-webassembly-in-hermes), and we tested nothing there. Native modules need a build for every system and don't work in browsers.

## Limits

- One cloud machine, one version of Node, one processor type. Browsers and React Native were not measured.
- This measures the tree alone. Inside NeDB it is only part of the work, so the gain there is smaller.
- `NaN` as a key gets its own place, before the numbers. NeDB's comparison calls it equal to every number.
- Nodes are removed when empty, but never merged. After many deletes a tree takes more memory than it needs.
- WebAssembly needs at least 64 kB per tree, which is a lot for an index with 100 keys.

## Try it

```bash
npm install
npm run build   # needs clang, wasm-ld and gcc
npm test        # random work on every tree, all answers compared with a sorted array
npm run bench   # slow, run it with nothing else going on. Smaller: -- --trees plain,heads --kinds id --sizes 100000
```

With a million keys, leave `lazy` out: we stopped it after several minutes on one test.
