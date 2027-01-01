#include "tree.h"
#define EXPORT(name) __attribute__((export_name(#name)))
#define OUT 1024
extern u8 __heap_base;
static u8 *top; static Tree tree; static u32 out[OUT];
void *memcpy(void *d, const void *s, size_t n) { u8 *a = d; const u8 *b = s; while (n--) *a++ = *b++; return d; }
void *chunk(size_t bytes) {
  if (!top) top = (u8 *)(((size_t)&__heap_base + 15) & ~(size_t)15);
  size_t have = __builtin_wasm_memory_size(0) << 16, need = (size_t)top + bytes;
  if (need > have) {
    size_t pages = (need - have + 65535) >> 16, more = (have >> 16) / 8; // grow by an eighth, so it doesn't happen often
    if (__builtin_wasm_memory_grow(0, pages > more ? pages : more) == (size_t)-1 && __builtin_wasm_memory_grow(0, pages) == (size_t)-1) __builtin_trap();
  }
  void *p = top; top += bytes; return p;
}
EXPORT(init) void init(void) { T = &tree; t_init(); }
EXPORT(nothing) int nothing(int x) { return x; }
EXPORT(out) u32 *outAt(void) { return out; }
EXPORT(all) void all(void) { t_all(); }
EXPORT(fill) u32 fill(void) { return t_fill(out, OUT); }
#ifdef STR
#define K ((KEY){ tree.key, len })
EXPORT(room) u8 *room(u32 len) { if (len > tree.keyCap) { tree.keyCap = len * 2; tree.key = take(tree.keyCap); } return tree.key; }
EXPORT(get) int get(u32 len) { return (int)t_get(K); }
EXPORT(insert) int insert(u32 len, u32 v) { return t_insert(K, v); }
EXPORT(delete) int del(u32 len) { return (int)t_delete(K); }
EXPORT(from) void from(u32 len, int above) { seek(K, above, &tree.from, &tree.fromAt); }
EXPORT(to) void to(u32 len, int above) { seek(K, above, &tree.to, &tree.toAt); }
// Many keys in one call, at most OUT: each is a length of four bytes and then the bytes. Answers go to `out`
EXPORT(getMany) void getMany(u32 n) { u8 *p = tree.key; for (u32 i = 0; i < n; i++) { u32 len; __builtin_memcpy(&len, p, 4); out[i] = (u32)t_get((KEY){ p + 4, len }); p += 4 + len; } }
EXPORT(insertMany) void insertMany(u32 n, u32 first) { u8 *p = tree.key; for (u32 i = 0; i < n; i++) { u32 len; __builtin_memcpy(&len, p, 4); out[i] = t_insert((KEY){ p + 4, len }, first + i); p += 4 + len; } }
// What the crossing itself costs: nothing, or reading the key and nothing else
EXPORT(readKey) u32 readKey(u32 len) { u32 h = len; for (u32 i = 0; i < len; i++) h = h * 31 + tree.key[i]; return h; }
#else
EXPORT(get) int get(double k) { return (int)t_get(k); }
EXPORT(insert) int insert(double k, u32 v) { return t_insert(k, v); }
EXPORT(delete) int del(double k) { return (int)t_delete(k); }
EXPORT(from) void from(double k, int above) { seek(k, above, &tree.from, &tree.fromAt); }
EXPORT(to) void to(double k, int above) { seek(k, above, &tree.to, &tree.toAt); }
static double in[OUT];
EXPORT(in) double *inAt(void) { return in; }
EXPORT(getMany) void getMany(u32 n) { for (u32 i = 0; i < n; i++) out[i] = (u32)t_get(in[i]); }
EXPORT(insertMany) void insertMany(u32 n, u32 first) { for (u32 i = 0; i < n; i++) out[i] = t_insert(in[i], first + i); }
#endif
