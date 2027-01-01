// B+tree in C, for WebAssembly (one tree per instance) and for a Node module (many trees).
// Same design as trees/num.js and trees/str.js: heads next to each other, prefix skipping, empty leaves removed.
// Build with -DSTR for strings, without for numbers. It stores a number per key; JavaScript keeps the documents.
//
// Strings come in as bytes that sort like JavaScript's `<`: characters below 255 as one byte, others as 255, high, low.
#include <stdint.h>
#include <stddef.h>
typedef uint32_t u32; typedef uint64_t u64; typedef uint8_t u8;
#ifndef CAP
#define CAP 32
#endif
#define WORTH 3

void *chunk(size_t bytes); // from the system. Never given back, only reused

typedef struct { u32 len; u8 b[]; } Rec; // a key's bytes
#ifdef STR
typedef u64 HEAD;
#else
typedef double HEAD;
#endif
typedef struct Node {
  HEAD h[CAP];
#ifdef STR
  Rec *k[CAP];
  u32 skip;
#endif
  u32 n, leaf;
  struct Node *prev, *next;
  union { u32 v[CAP]; struct Node *c[CAP + 1]; } r;
} Node;

#define CLASSES 65
typedef struct {
  Node *root, *freeNodes;
  u32 size;
  u8 *at, *end;            // what is left of the current chunk
  void *freeBytes[CLASSES]; // by size, in steps of 8
  Node *from; u32 fromAt; Node *to; u32 toAt; // the running range
#ifdef STR
  u8 *key; u32 keyCap;     // where the caller puts the key
  Rec *prefix;             // what all keys start with
#endif
} Tree;
static Tree *T;

// ---- memory ----
static void *take(size_t bytes) {
  bytes = (bytes + 7) & ~(size_t)7;
  size_t c = bytes >> 3;
  if (c < CLASSES && T->freeBytes[c]) { void *p = T->freeBytes[c]; T->freeBytes[c] = *(void **)p; return p; }
  if ((size_t)(T->end - T->at) < bytes) {
    size_t size = bytes > 65536 ? bytes : 65536;
    T->at = chunk(size); T->end = T->at + size;
  }
  void *p = T->at; T->at += bytes; return p;
}
#ifdef STR
// Blocks above 512 bytes are not reused, which is fine for an experiment
static void give(void *p, size_t bytes) { size_t c = (bytes + 7) >> 3; if (c < CLASSES) { *(void **)p = T->freeBytes[c]; T->freeBytes[c] = p; } }
#endif
static Node *mk(u32 leaf) {
  Node *x = T->freeNodes;
  if (x) T->freeNodes = x->next; else x = take(sizeof(Node));
  x->n = 0; x->leaf = leaf; x->prev = x->next = 0;
#ifdef STR
  x->skip = 0;
#endif
  return x;
}
static void drop(Node *x) { x->next = T->freeNodes; T->freeNodes = x; }

// ---- keys ----
#ifdef STR
typedef struct { const u8 *b; u32 len; } KEY;
#define KEYOF(rec) ((KEY){ (rec)->b, (rec)->len })
static inline u64 be(const u8 *p) { u64 x; __builtin_memcpy(&x, p, 8); return __builtin_bswap64(x); }
static inline u64 head(KEY k, u32 skip) {
  if (skip + 8 <= k.len) return be(k.b + skip);
  if (skip >= k.len) return 0;
  u32 rest = k.len - skip;
  if (k.len >= 8) return be(k.b + k.len - 8) << (8 * (8 - rest));
  u64 h = 0; for (u32 i = 0; i < rest; i++) h |= (u64)k.b[skip + i] << (56 - 8 * i); return h;
}
static inline u32 shared(KEY a, KEY b) { u32 n = a.len < b.len ? a.len : b.len, i = 0; while (i < n && a.b[i] == b.b[i]) i++; return i; }
static inline int cmp(KEY a, KEY b) {
  u32 n = a.len < b.len ? a.len : b.len, i = 0;
  for (; i + 8 <= n; i += 8) { u64 x = be(a.b + i), y = be(b.b + i); if (x != y) return x < y ? -1 : 1; }
  for (; i < n; i++) if (a.b[i] != b.b[i]) return a.b[i] < b.b[i] ? -1 : 1;
  return a.len < b.len ? -1 : a.len > b.len;
}
static Rec *rec(KEY k, u32 len) { Rec *r = take(sizeof(Rec) + len); r->len = len; __builtin_memcpy(r->b, k.b, len); return r; }
static void unrec(Rec *r) { give(r, sizeof(Rec) + r->len); }
#define BELOW(x, m, key, hd) ((x)->h[m] < (hd) || ((x)->h[m] == (hd) && cmp(KEYOF((x)->k[m]), key) < 0))
#define ABOVE(x, m, key, hd) ((hd) < (x)->h[m] || ((x)->h[m] == (hd) && cmp(key, KEYOF((x)->k[m])) < 0))
#define SAME(x, m, key, hd) ((x)->h[m] == (hd) && cmp(KEYOF((x)->k[m]), key) == 0)
#define HEADKEY(x, key, hd) do { if ((x)->skip != skip) { skip = (x)->skip; hd = head(key, skip); } } while (0)
#define STARTHEAD(x, key) u32 skip = (x)->skip; HEAD hd = head(key, skip)
#else
typedef double KEY;
#define BELOW(x, m, key, hd) ((x)->h[m] < (key))
#define ABOVE(x, m, key, hd) ((key) < (x)->h[m])
#define SAME(x, m, key, hd) ((x)->h[m] == (key))
#define HEADKEY(x, key, hd) ((void)0)
#define STARTHEAD(x, key) const HEAD hd = key; (void)hd
#endif

// ---- search inside a node ----
#ifdef COUNT
// Instead of halving: count how many heads are smaller. More comparisons, but nothing for the processor to guess wrong
static inline u32 lower(Node *x, KEY key, HEAD hd) {
  u32 i = 0, n = x->n;
  for (u32 j = 0; j < n; j++) i += x->h[j] < hd;
#ifdef STR
  while (i < n && x->h[i] == hd && cmp(KEYOF(x->k[i]), key) < 0) i++;
#endif
  return i;
}
static inline u32 upper(Node *x, KEY key, HEAD hd) {
  u32 i = 0, n = x->n;
  for (u32 j = 0; j < n; j++) i += x->h[j] <= hd;
#ifdef STR
  while (i > 0 && x->h[i - 1] == hd && cmp(key, KEYOF(x->k[i - 1])) < 0) i--;
#endif
  return i;
}
#else
static inline u32 lower(Node *x, KEY key, HEAD hd) { u32 lo = 0, hi = x->n; while (lo < hi) { u32 m = (lo + hi) >> 1; if (BELOW(x, m, key, hd)) lo = m + 1; else hi = m; } return lo; }
static inline u32 upper(Node *x, KEY key, HEAD hd) { u32 lo = 0, hi = x->n; while (lo < hi) { u32 m = (lo + hi) >> 1; if (ABOVE(x, m, key, hd)) hi = m; else lo = m + 1; } return lo; }
#endif

#ifdef STR
static void fit(Node *x, Rec *low, Rec *high) {
  u32 max = !low || !high ? T->prefix->len : shared(KEYOF(low), KEYOF(high));
  if (x->skip <= max && max - x->skip < WORTH) return;
  x->skip = max;
  for (u32 j = 0; j < x->n; j++) x->h[j] = head(KEYOF(x->k[j]), max);
}
static void fitEdge(Node *x, Rec *low, Rec *high, int right) {
  for (;;) {
    fit(x, low, high);
    if (x->leaf) return;
    if (right) { if (x->n) low = x->k[x->n - 1]; x = x->r.c[x->n]; } else { if (x->n) high = x->k[0]; x = x->r.c[0]; }
  }
}
static int starts(KEY k) { Rec *p = T->prefix; return k.len >= p->len && shared(k, KEYOF(p)) == p->len; }
#endif

// ---- the tree ----
static void t_init(void) {
  T->root = mk(1); T->size = 0;
#ifdef STR
  T->keyCap = 256; T->key = take(T->keyCap); T->prefix = rec((KEY){ 0, 0 }, 0);
#endif
}

static long long t_get(KEY key) {
  Node *x = T->root; STARTHEAD(x, key);
  while (!x->leaf) { x = x->r.c[upper(x, key, hd)]; HEADKEY(x, key, hd); }
  u32 i = lower(x, key, hd);
  return i < x->n && SAME(x, i, key, hd) ? (long long)x->r.v[i] : -1;
}

#ifdef STR
#define MOVE(a, i, b, j) ((a)->h[i] = (b)->h[j], (a)->k[i] = (b)->k[j])
static void split(Node *p, u32 i, KEY key, Rec *low, Rec *high)
#else
#define MOVE(a, i, b, j) ((a)->h[i] = (b)->h[j])
static void split(Node *p, u32 i, KEY key, int last)
#endif
{
  Node *l = p->r.c[i], *r = mk(l->leaf);
#ifdef STR
  int edge = !high && cmp(key, KEYOF(l->k[CAP - 1])) > 0; Rec *sep; r->skip = l->skip;
#else
  int edge = last && key > l->h[CAP - 1]; double sep;
#endif
  u32 h;
  if (l->leaf) {
    h = edge ? CAP - 1 : CAP / 2;
    for (u32 j = h; j < CAP; j++) { MOVE(r, j - h, l, j); r->r.v[j - h] = l->r.v[j]; }
    r->n = CAP - h;
#ifdef STR
    // The shortest text that still separates the two halves
    sep = rec(KEYOF(r->k[0]), shared(KEYOF(l->k[h - 1]), KEYOF(r->k[0])) + 1);
#else
    sep = r->h[0];
#endif
    r->next = l->next; r->prev = l; if (r->next) r->next->prev = r; l->next = r;
  } else {
    h = edge ? CAP - 2 : CAP / 2;
#ifdef STR
    sep = l->k[h];
#else
    sep = l->h[h];
#endif
    for (u32 j = h + 1; j < CAP; j++) MOVE(r, j - h - 1, l, j);
    for (u32 j = h + 1; j <= CAP; j++) r->r.c[j - h - 1] = l->r.c[j];
    r->n = CAP - h - 1;
  }
  l->n = h;
  for (u32 j = p->n; j > i; j--) { MOVE(p, j, p, j - 1); p->r.c[j + 1] = p->r.c[j]; }
#ifdef STR
  p->k[i] = sep; p->h[i] = head(KEYOF(sep), p->skip);
#else
  p->h[i] = sep;
#endif
  p->r.c[i + 1] = r; p->n++;
#ifdef STR
  fit(l, low, sep); fit(r, sep, high);
#endif
}

static int t_insert(KEY key, u32 value) {
#ifdef STR
  if (T->size == 0) { unrec(T->prefix); T->prefix = rec(key, key.len); T->root->skip = 0; }
  else if (!starts(key)) {
    Rec *old = T->prefix; T->prefix = rec(KEYOF(old), shared(key, KEYOF(old))); unrec(old);
    fitEdge(T->root, 0, 0, 0); fitEdge(T->root, 0, 0, 1);
  }
  Rec *low = 0, *high = 0;
#define SPLIT(p, i) split(p, i, key, (i) > 0 ? (p)->k[(i) - 1] : low, (i) < (p)->n ? (p)->k[i] : high)
#define AFTER(x, i) (cmp(key, KEYOF((x)->k[i])) >= 0)
#else
  int last = 1;
#define SPLIT(p, i) split(p, i, key, last && (i) == (p)->n)
#define AFTER(x, i) (key >= (x)->h[i])
#endif
  if (T->root->n == CAP) {
    Node *root = mk(0);
#ifdef STR
    root->skip = T->prefix->len;
#endif
    root->r.c[0] = T->root; SPLIT(root, 0); T->root = root;
  }
  Node *x = T->root; STARTHEAD(x, key);
  while (!x->leaf) {
    u32 i = upper(x, key, hd);
    if (x->r.c[i]->n == CAP) { SPLIT(x, i); if (AFTER(x, i)) i++; }
#ifdef STR
    if (i > 0) low = x->k[i - 1];
    if (i < x->n) high = x->k[i];
#else
    last = last && i == x->n;
#endif
    x = x->r.c[i]; HEADKEY(x, key, hd);
  }
  u32 i = lower(x, key, hd);
  if (i < x->n && SAME(x, i, key, hd)) return 0;
  for (u32 j = x->n; j > i; j--) { MOVE(x, j, x, j - 1); x->r.v[j] = x->r.v[j - 1]; }
  x->h[i] = hd; x->r.v[i] = value;
#ifdef STR
  x->k[i] = rec(key, key.len);
#endif
  x->n++; T->size++;
  return 1;
}

static long long t_delete(KEY key) {
  Node *path[32]; u32 at[32]; int d = 0;
  Node *x = T->root; STARTHEAD(x, key);
  while (!x->leaf) { u32 i = upper(x, key, hd); path[d] = x; at[d++] = i; x = x->r.c[i]; HEADKEY(x, key, hd); }
  u32 i = lower(x, key, hd);
  if (i == x->n || !SAME(x, i, key, hd)) return -1;
  long long value = x->r.v[i];
#ifdef STR
  unrec(x->k[i]);
#endif
  x->n--; T->size--;
  for (u32 j = i; j < x->n; j++) { MOVE(x, j, x, j + 1); x->r.v[j] = x->r.v[j + 1]; }
  if (x->n || !d) return value;

  if (x->prev) x->prev->next = x->next;
  if (x->next) x->next->prev = x->prev;
  drop(x);
  d--; while (path[d]->n == 0) { if (d == 0) { T->root = mk(1); drop(path[0]); return value; } drop(path[d--]); }
  Node *p = path[d]; i = at[d];
  u32 gone = i > 0 ? i - 1 : 0;
#ifdef STR
  unrec(p->k[gone]);
#endif
  for (u32 j = gone; j + 1 < p->n; j++) MOVE(p, j, p, j + 1);
  for (u32 j = i; j < p->n; j++) p->r.c[j] = p->r.c[j + 1];
  p->n--;
#ifdef STR
  Rec *low = 0, *high = 0;
  for (int j = 0; j < d; j++) { if (at[j] > 0) low = path[j]->k[at[j] - 1]; if (at[j] < path[j]->n) high = path[j]->k[at[j]]; }
  fitEdge(p->r.c[gone], gone > 0 ? p->k[gone - 1] : low, gone < p->n ? p->k[gone] : high, i > 0);
#endif
  while (!T->root->leaf && T->root->n == 0) { Node *o = T->root; T->root = o->r.c[0]; drop(o); }
  return value;
}

// ---- ranges: set both ends, then ask for the numbers in portions. Don't change the tree in between ----
static void seek(KEY key, int above, Node **leaf, u32 *at) {
  Node *x = T->root;
#ifdef STR
  if (!starts(key)) {
    int before = cmp(key, KEYOF(T->prefix)) < 0;
    while (!x->leaf) x = x->r.c[before ? 0 : x->n];
    *leaf = x; *at = before ? 0 : x->n; return;
  }
#endif
  STARTHEAD(x, key);
  while (!x->leaf) { x = x->r.c[upper(x, key, hd)]; HEADKEY(x, key, hd); }
  *leaf = x; *at = above ? upper(x, key, hd) : lower(x, key, hd);
}
static void t_all(void) {
  Node *x = T->root; while (!x->leaf) x = x->r.c[0]; T->from = x; T->fromAt = 0;
  x = T->root; while (!x->leaf) x = x->r.c[x->n]; T->to = x; T->toAt = x->n;
}
static u32 t_fill(u32 *out, u32 max) {
  u32 n = 0; Node *x = T->from; u32 i = T->fromAt;
  while (x) {
    u32 stop = x == T->to ? T->toAt : x->n;
    for (; i < stop && n < max; i++) out[n++] = x->r.v[i];
    if (i < stop) break;
    if (x == T->to) { x = 0; break; }
    x = x->next; i = 0;
  }
  T->from = x; T->fromAt = i;
  return n;
}
