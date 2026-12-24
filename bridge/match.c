// Host-side tile matcher. Reads the mounted cartridge's two pattern tables
// and emits only tile, palette and sprite selections, never new pattern data.
#include <wasm_simd128.h>

#define EXPORT(name) __attribute__((export_name(#name)))
typedef unsigned char u8;
typedef unsigned short u16;
typedef struct {
  int r, g, b;
} RGB;
typedef struct {
  short d[24];
} Features;
typedef struct {
  int loss, tile;
} Match;

static u8 chr[8192], rgba[200][320][4], palette[32][4];
static u8 ids[768], attrs[48], oam[256], layer[768];
static RGB colors[32], pixels[768][64];
static Features basis[1024], target[768];
static int penalty[1024], weight[768];
static u8 shape[512][64], curve[256];

// Intern four-pixel sprite strips by position and pattern. Each lookup is
// a byte offset into a SIMD score table, at most 4095 * 16.
static u16 strips[1024][16], halves[16 * 256][2];
static int stripCount;

EXPORT(graphics) u8 *graphics(void) { return chr; }
EXPORT(source) void *source(void) { return rgba; }
EXPORT(swatches) void *swatches(void) { return palette; }
EXPORT(tiles) u8 *tiles(void) { return ids; }
EXPORT(attributes) u8 *attributes(void) { return attrs; }
EXPORT(sprites) u8 *sprites(void) { return oam; }

static int dot(Features *a, Features *b) {
  v128_t sum = wasm_i32x4_splat(0);
  for (int i = 0; i < 24; i += 8)
    sum =
        wasm_i32x4_add(sum, wasm_i32x4_dot_i16x8(wasm_v128_load(a->d + i), wasm_v128_load(b->d + i)));
  return wasm_i32x4_extract_lane(sum, 0) + wasm_i32x4_extract_lane(sum, 1) +
         wasm_i32x4_extract_lane(sum, 2) + wasm_i32x4_extract_lane(sum, 3);
}

static int lum(RGB c) { return (c.r * 3 + c.g * 4 + c.b + 4) >> 3; }

// Luminance at 4x4, chroma at 2x2. Suppress stipple within a flat patch.
static int features(Features *f, RGB *s) {
  int loss = 0;
  for (int q = 0; q < 4; q++) {
    int cr = 0, cb = 0;
    for (int j = 0; j < 4; j++) {
      int x = (q & 1) * 4 + (j & 1) * 2, y = (q >> 1) * 4 + (j >> 1) * 2;
      int l = 0, l2 = 0;
      for (int p = 0; p < 4; p++) {
        RGB c = s[x + 8 * y + (p & 1) + 8 * (p >> 1)];
        int v = lum(c);
        l += v;
        l2 += v * v;
        cr += c.r - v;
        cb += c.b - v;
      }
      f->d[q * 4 + j] = (l + 1) / 2;
      loss += l2 - l * l / 4;
    }
    f->d[16 + q] = cr / 5;
    f->d[20 + q] = cb / 5;
  }
  return loss;
}

static int limit(int v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

EXPORT(init) void init(int tuned) {
  for (int i = 0; i < 256; i++)
    curve[i] = limit(tuned ? i * 11 / 10 : i * 6 / 5 - 6);
  for (int i = 0; i < 32; i++)
    colors[i] = (RGB){palette[i][0], palette[i][1], palette[i][2]};
  for (int i = 0; i < 512; i++)
    for (int j = 0; j < 64; j++) {
      int a = i * 16 + j / 8, bit = 7 - j % 8;
      shape[i][j] = ((chr[a] >> bit) & 1) + 2 * ((chr[a + 8] >> bit) & 1);
    }
  u16 seen[16][256] = {0};
  stripCount = 0;
  for (int i = 0; i < 1024; i++) {
    RGB tile[64];
    for (int j = 0; j < 64; j++)
      tile[j] = colors[(i >> 8) * 4 + shape[256 + (i & 255)][j]];
    int flip = ((i & 256) ? 7 : 0) ^ ((i & 512) ? 56 : 0);
    for (int j = 0; j < 16; j++) {
      int code = 0;
      for (int p = 0; p < 4; p++)
        code |= shape[i & 255][(4 * j + p) ^ flip] << (2 * p);
      u16 *entry = &seen[j][code];
      if (!*entry) {
        halves[stripCount][0] = (j * 32 + (code & 15)) * 16;
        halves[stripCount][1] = (j * 32 + 16 + code / 16) * 16;
        *entry = ++stripCount;
      }
      strips[i][j] = (*entry - 1) * 16;
    }
    penalty[i] = features(basis + i, tile) / 2;
    int cost = 0;
    for (int j = 0; j < 64; j++) {
      int k = j ^ 1, h = j ^ 8;
      RGB a = tile[j], b = tile[k], c = tile[h];
      cost += (a.r - b.r) * (a.r - b.r) + (a.g - b.g) * (a.g - b.g) + (a.b - b.b) * (a.b - b.b);
      cost += (a.r - c.r) * (a.r - c.r) + (a.g - c.g) * (a.g - c.g) + (a.b - c.b) * (a.b - c.b);
    }
    penalty[i] += cost / (tuned ? 42 : 22) + dot(basis + i, basis + i);
  }
}

static void sample(int rows) {
  // Fractional sampling keeps diagonals stable as the camera turns.
  for (int y = 0; y < 192; y++)
    for (int x = 0; x < 256; x++) {
      int u = x * 20 + 2, v = ((2 * y + 1) * rows + 12) / 24 - 8;
      if (v < 0)
        v = 0;
      int x0 = u >> 4, y0 = v >> 4, dx = u & 15, dy = v & 15;
      int x1 = x0 < 319 ? x0 + 1 : x0, y1 = y0 < rows - 1 ? y0 + 1 : y0;
      int rgb[3];
      for (int c = 0; c < 3; c++) {
        int top = rgba[y0][x0][c] * (16 - dx) + rgba[y0][x1][c] * dx;
        int bot = rgba[y1][x0][c] * (16 - dx) + rgba[y1][x1][c] * dx;
        int val = (top * (16 - dy) + bot * dy + 128) >> 8;
        rgb[c] = curve[val];
      }
      pixels[(y >> 3) * 32 + (x >> 3)][(y & 7) * 8 + (x & 7)] = (RGB){rgb[0], rgb[1], rgb[2]};
    }
  static int area[193][257];
  for (int y = 0; y < 192; y++) {
    int sum = 0;
    for (int x = 0; x < 256; x++) {
      sum += lum(pixels[y / 8 * 32 + x / 8][y % 8 * 8 + x % 8]);
      area[y + 1][x + 1] = sum + area[y][x + 1];
    }
  }
  for (int y = 0; y < 192; y++)
    for (int x = 0; x < 256; x++) {
      int l = x > 6 ? x - 6 : 0, t = y > 6 ? y - 6 : 0, r = x < 249 ? x + 7 : 256,
          b = y < 185 ? y + 7 : 192;
      int avg = (area[b][r] + area[t][l] - area[t][r] - area[b][l]) / ((b - t) * (r - l));
      RGB *p = &pixels[y / 8 * 32 + x / 8][y % 8 * 8 + x % 8];
      int diff = (lum(*p) - avg) / 2;
      if (diff > 30)
        diff = 30;
      if (diff < -25)
        diff = -25;
      p->r = limit(p->r + diff);
      p->g = limit(p->g + diff);
      p->b = limit(p->b + diff);
    }
  for (int i = 0; i < 768; i++)
    features(target + i, pixels[i]);
}

// Four neighboring tiles share a palette. Keep one tile in each SIMD lane,
// with pairs of features laid out for i16 dot products.
typedef struct {
  v128_t pairs[12];
  int cost[4];
} Group;
static void group(Group *g, int base) {
  for (int j = 0; j < 4; j++) {
    Features *a = target + base + (j / 2) * 32 + (j % 2);
    g->cost[j] = dot(a, a);
    for (int i = 0; i < 12; i++)
      __builtin_memcpy((u8 *)&g->pairs[i] + j * 4, &a->d[i * 2], 4);
  }
}

static int bestTiles(Match *out, Group *g, int pal) {
  v128_t min = wasm_i32x4_splat(0x7fffffff), idx = min;
  for (int i = pal * 256 + 36; i < (pal + 1) * 256; i++) {
    v128_t product = wasm_i32x4_splat(0);
#pragma clang loop unroll(full)
    for (int k = 0; k < 12; k++)
      product = wasm_i32x4_add(
          product, wasm_i32x4_dot_i16x8(g->pairs[k], wasm_v128_load32_splat(basis[i].d + k * 2)));
    v128_t loss = wasm_i32x4_sub(wasm_i32x4_splat(penalty[i]), wasm_i32x4_add(product, product));
    idx = wasm_v128_bitselect(wasm_i32x4_splat(i), idx, wasm_i32x4_lt(loss, min));
    min = wasm_i32x4_min(min, loss);
  }
  int score[4], tile[4];
  wasm_v128_store(score, min);
  wasm_v128_store(tile, idx);
  int loss = 0;
  for (int j = 0; j < 4; j++) {
    out[j] = (Match){score[j] + g->cost[j], tile[j] & 255};
    loss += out[j].loss;
  }
  return loss;
}
static void background(void) {
  for (int b = 0; b < 48; b++)
    attrs[b] = 0;
  for (int y = 0; y < 12; y++)
    for (int x = 0; x < 16; x++) {
      int cost = 0x7fffffff, chosen = 0;
      int base = y * 64 + x * 2;
      Group g;
      group(&g, base);
      for (int pal = 0; pal < 4; pal++) {
        Match set[4];
        int loss = bestTiles(set, &g, pal);
        if (loss >= cost)
          continue;
        chosen = pal;
        cost = loss;
        for (int j = 0; j < 4; j++) {
          int i = base + (j >> 1) * 32 + (j & 1);
          layer[i] = pal;
          ids[i] = set[j].tile;
          weight[i] = set[j].loss;
        }
      }
      attrs[(y >> 1) * 8 + (x >> 1)] |= chosen << (2 * (x & 1) + 4 * (y & 1));
    }
}

static int error(RGB a, RGB b) {
  int r = a.r - b.r, g = a.g - b.g, d = a.b - b.b;
  return 2 * r * r + 3 * g * g + d * d;
}

typedef struct {
  int gain, cell, pattern, pal;
} Candidate;
static Candidate refine(int cell) {
  // Each SIMD lane scores one sprite palette. Transparent pixels cost nothing.
  v128_t scores[256], duo[32][16];
  const u8 *pattern = shape[256 + ids[cell]];
  for (int j = 0; j < 64; j++) {
    scores[j * 4] = wasm_i32x4_splat(0);
    RGB ref = pixels[cell][j];
    int loss = error(ref, colors[layer[cell] * 4 + pattern[j]]);
    for (int c = 1; c < 4; c++) {
      scores[4 * j + c] =
          wasm_i32x4_make(loss - error(ref, colors[16 + c]), loss - error(ref, colors[20 + c]),
                          loss - error(ref, colors[24 + c]), loss - error(ref, colors[28 + c]));
    }
  }

  // Reuse pair and strip sums across all 1,024 sprite orientations.
  for (int j = 0; j < 32; j++)
    for (int p = 0; p < 16; p++)
      duo[j][p] = wasm_i32x4_add(scores[8 * j + (p & 3)], scores[8 * j + 4 + p / 4]);
  static v128_t sums[4096];
  for (int j = 0; j < stripCount; j++) {
    sums[j] = wasm_i32x4_add(wasm_v128_load((u8 *)duo + halves[j][0]),
                             wasm_v128_load((u8 *)duo + halves[j][1]));
  }
  v128_t best = wasm_i32x4_splat(0), index = best;
  for (int k = 0; k < 1024; k++) {
    v128_t total = wasm_i32x4_splat(0);
#pragma clang loop unroll(full)
    for (int j = 0; j < 16; j++)
      total = wasm_i32x4_add(total, wasm_v128_load((u8 *)sums + strips[k][j]));

    index = wasm_v128_bitselect(wasm_i32x4_splat(k), index, wasm_i32x4_gt(total, best));
    best = wasm_i32x4_max(best, total);
  }
  // Resolve equal gains by the original search order, pattern then palette.
  int gain[4], k[4];
  wasm_v128_store(gain, best);
  wasm_v128_store(k, index);
  Candidate c = {0, cell, 0, 0};
  for (int p = 0; p < 4; p++)
    if (gain[p] > c.gain || (gain[p] == c.gain && k[p] < c.pattern))
      c = (Candidate){gain[p], cell, k[p], p};
  return c;
}

static int rowLeader(int row) {
  int cell = row * 32;
  for (int i = 1; i < 32; i++)
    if (weight[row * 32 + i] > weight[cell])
      cell = row * 32 + i;
  return cell;
}

EXPORT(render) int render(int rows) {
  sample(rows);
  background();
  for (int i = 0; i < 256; i++)
    oam[i] = i % 4 == 0 ? 255 : 0;
  // Search large residuals first. At most eight sprites may share a row.
  Candidate pool[160];
  int used[24] = {0}, n = 0;
  // Only the winning row needs another scan after each selection.
  int leaders[24];
  for (int row = 0; row < 24; row++)
    leaders[row] = rowLeader(row);
  for (int k = 0; k < 160; k++) {
    int row = 0;
    for (int i = 1; i < 24; i++)
      if (weight[leaders[i]] > weight[leaders[row]])
        row = i;
    int cell = leaders[row];
    pool[k] = refine(cell);
    weight[cell] = -1;
    leaders[row] = rowLeader(row);
  }
  while (n < 64) {
    int key = -1, gain = 0;
    for (int i = 0; i < 160; i++) {
      int row = pool[i].cell / 32;
      if (used[row] < 8 && pool[i].gain > gain) {
        key = i;
        gain = pool[i].gain;
      }
    }
    if (key < 0)
      break;
    Candidate c = pool[key];
    int row = c.cell / 32;
    used[row]++;
    oam[4 * n] = 31 + row * 8;
    oam[4 * n + 1] = c.pattern & 255;
    oam[4 * n + 2] = c.pal + ((c.pattern >> 8) << 6);
    oam[4 * n + 3] = (c.cell % 32) * 8;
    pool[key].gain = 0;
    n++;
  }
  return n;
}
