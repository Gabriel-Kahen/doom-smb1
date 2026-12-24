// Host-side tile matcher. Reads the mounted cartridge's two pattern tables
// and emits only tile, palette and sprite selections, never new pattern data.
#include <wasm_simd128.h>

#define EXPORT(name) __attribute__((export_name(#name)))
typedef unsigned char u8;
static int enhanced;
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
static u8 shape[512][64];
static struct Mask {
  int len;
  u8 probe[64];
} masks[1024];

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

EXPORT(init) void init(int tuned) {
  enhanced = tuned;
  for (int i = 0; i < 32; i++)
    colors[i] = (RGB){palette[i][0], palette[i][1], palette[i][2]};
  for (int i = 0; i < 512; i++)
    for (int j = 0; j < 64; j++) {
      int a = i * 16 + j / 8, bit = 7 - j % 8;
      shape[i][j] = ((chr[a] >> bit) & 1) + 2 * ((chr[a + 8] >> bit) & 1);
    }
  for (int i = 0; i < 1024; i++) {
    RGB tile[64];
    struct Mask *m = masks + i;
    m->len = 0;
    int flip = ((i & 256) ? 7 : 0) ^ ((i & 512) ? 56 : 0);
    for (int j = 0; j < 64; j++) {
      tile[j] = colors[(i >> 8) * 4 + shape[256 + (i & 255)][j]];
      int v = shape[i & 255][j ^ flip];
      if (v)
        m->probe[m->len++] = j * 4 + v;
    }
    penalty[i] = features(basis + i, tile) / 2;
    int cost = 0;
    for (int j = 0; j < 64; j++) {
      int k = j ^ 1, h = j ^ 8;
      RGB a = tile[j], b = tile[k], c = tile[h];
      cost += (a.r - b.r) * (a.r - b.r) + (a.g - b.g) * (a.g - b.g) + (a.b - b.b) * (a.b - b.b);
      cost += (a.r - c.r) * (a.r - c.r) + (a.g - c.g) * (a.g - c.g) + (a.b - c.b) * (a.b - c.b);
    }
    penalty[i] += cost / (enhanced ? 42 : 22) + dot(basis + i, basis + i);
  }
}

static int limit(int v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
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
        rgb[c] = limit(enhanced ? val * 11 / 10 : val * 6 / 5 - 6);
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

static Match bestTile(int cell, int pal) {
  Match best = {0x7fffffff, 0};
  Features *a = target + cell;
  // Skip digits and letters. Squared norms of our candidates are cached.
  for (int i = pal * 256 + 36; i < (pal + 1) * 256; i++) {
    Features *b = basis + i;
    int e = penalty[i] - 2 * dot(a, b);
    if (e < best.loss)
      best = (Match){e, i & 255};
  }
  best.loss += dot(a, a);
  return best;
}

static void background(void) {
  for (int b = 0; b < 48; b++)
    attrs[b] = 0;
  for (int y = 0; y < 12; y++)
    for (int x = 0; x < 16; x++) {
      int cost = 0x7fffffff, chosen = 0;
      int base = y * 64 + x * 2;
      for (int pal = 0; pal < 4; pal++) {
        Match set[4];
        int loss = 0;
        for (int j = 0; j < 4; j++) {
          set[j] = bestTile(base + (j >> 1) * 32 + (j & 1), pal);
          loss += set[j].loss;
        }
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
  v128_t scores[256];
  const u8 *pattern = shape[256 + ids[cell]];
  for (int j = 0; j < 64; j++) {
    RGB ref = pixels[cell][j];
    int loss = error(ref, colors[layer[cell] * 4 + pattern[j]]);
    for (int c = 1; c < 4; c++) {
      scores[4 * j + c] =
          wasm_i32x4_make(loss - error(ref, colors[16 + c]), loss - error(ref, colors[20 + c]),
                          loss - error(ref, colors[24 + c]), loss - error(ref, colors[28 + c]));
    }
  }
  Candidate best = {0, cell, 0, 0};
  for (int k = 0; k < 1024; k++) {
    struct Mask *m = masks + k;
    v128_t total = wasm_i32x4_splat(0);
    for (int j = 0; j < m->len; j++)
      total = wasm_i32x4_add(total, scores[m->probe[j]]);
    int gain[4];
    wasm_v128_store(gain, total);
    for (int p = 0; p < 4; p++)
      if (gain[p] > best.gain)
        best = (Candidate){gain[p], cell, k, p};
  }
  return best;
}

EXPORT(render) int render(int rows) {
  sample(rows);
  background();
  for (int i = 0; i < 256; i++)
    oam[i] = i % 4 == 0 ? 255 : 0;
  // Search large residuals first. At most eight sprites may share a row.
  Candidate pool[160];
  int used[24] = {0}, n = 0;
  for (int k = 0; k < 160; k++) {
    int cell = 0;
    for (int i = 1; i < 768; i++)
      if (weight[i] > weight[cell])
        cell = i;
    pool[k] = refine(cell);
    weight[cell] = -1;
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
