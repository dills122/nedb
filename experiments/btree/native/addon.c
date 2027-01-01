// The same tree as a Node module, through Node-API. Trees are numbered; that number is the first argument everywhere
#include <node_api.h>
#include <stdlib.h>
#include "tree.h"
#define OUT 1024
typedef struct Chunk { struct Chunk *next; } Chunk;
typedef struct { Tree t; Chunk *chunks; size_t bytes; } Owner;
static Owner **all; static u32 count; static u32 out[OUT];
void *chunk(size_t bytes) {
  Chunk *c = malloc(bytes + 16); if (!c) abort();
  Owner *o = (Owner *)T; c->next = o->chunks; o->chunks = c; o->bytes += bytes + 16; return (u8 *)c + 16;
}
#define ARGS(n) napi_value a[n]; size_t argc = n; napi_get_cb_info(env, info, &argc, a, 0, 0); u32 id; napi_get_value_uint32(env, a[0], &id); T = &all[id]->t
static napi_value num(napi_env env, long long x) { napi_value v; napi_create_int32(env, (int)x, &v); return v; }
#ifdef STR
static uint16_t *wide; static size_t wideCap;
static KEY key(napi_env env, napi_value v) {
  if (!wide) wide = malloc(2 * (wideCap = 256));
  size_t n; napi_get_value_string_utf16(env, v, (char16_t *)wide, wideCap, &n);
  if (n >= wideCap - 1) { napi_get_value_string_utf16(env, v, 0, 0, &n); free(wide); wide = malloc(2 * (wideCap = n * 2 + 2)); napi_get_value_string_utf16(env, v, (char16_t *)wide, wideCap, &n); }
  if (3 * n > T->keyCap) { T->keyCap = 6 * n; T->key = take(T->keyCap); }
  u8 *b = T->key; u32 j = 0;
  for (size_t i = 0; i < n; i++) { u32 c = wide[i]; if (c < 255) b[j++] = c; else { b[j++] = 255; b[j++] = c >> 8; b[j++] = c; } }
  return (KEY){ b, j };
}
#else
static double key(napi_env env, napi_value v) { double d; napi_get_value_double(env, v, &d); return d; }
#endif
static napi_value Create(napi_env env, napi_callback_info info) {
  all = realloc(all, sizeof(*all) * (count + 1)); all[count] = calloc(1, sizeof(Owner)); T = &all[count]->t; t_init(); return num(env, count++);
}
static napi_value Destroy(napi_env env, napi_callback_info info) { ARGS(1); Owner *o = all[id]; for (Chunk *c = o->chunks; c;) { Chunk *n = c->next; free(c); c = n; } free(o); all[id] = 0; return 0; }
static napi_value Bytes(napi_env env, napi_callback_info info) { ARGS(1); napi_value v; napi_create_double(env, (double)all[id]->bytes, &v); return v; }
static napi_value Get(napi_env env, napi_callback_info info) { ARGS(2); return num(env, t_get(key(env, a[1]))); }
static napi_value Insert(napi_env env, napi_callback_info info) { ARGS(3); u32 v; napi_get_value_uint32(env, a[2], &v); return num(env, t_insert(key(env, a[1]), v)); }
static napi_value Delete(napi_env env, napi_callback_info info) { ARGS(2); return num(env, t_delete(key(env, a[1]))); }
static napi_value All(napi_env env, napi_callback_info info) { ARGS(1); t_all(); return 0; }
static napi_value From(napi_env env, napi_callback_info info) { ARGS(3); int32_t s; napi_get_value_int32(env, a[2], &s); seek(key(env, a[1]), s, &T->from, &T->fromAt); return 0; }
static napi_value To(napi_env env, napi_callback_info info) { ARGS(3); int32_t s; napi_get_value_int32(env, a[2], &s); seek(key(env, a[1]), s, &T->to, &T->toAt); return 0; }
static napi_value Fill(napi_env env, napi_callback_info info) { ARGS(1); return num(env, t_fill(out, OUT)); }
static napi_value Init(napi_env env, napi_value exports) {
  napi_property_descriptor p[] = {
#define F(n, f) { n, 0, f, 0, 0, 0, napi_enumerable, 0 }
    F("create", Create), F("destroy", Destroy), F("bytes", Bytes), F("get", Get), F("insert", Insert), F("delete", Delete), F("all", All), F("from", From), F("to", To), F("fill", Fill) };
  napi_define_properties(env, exports, sizeof p / sizeof *p, p);
  napi_value b, view; napi_create_external_arraybuffer(env, out, sizeof out, 0, 0, &b); napi_create_typedarray(env, napi_uint32_array, OUT, b, 0, &view);
  napi_set_named_property(env, exports, "out", view);
  return exports;
}
NAPI_MODULE(btree, Init)
