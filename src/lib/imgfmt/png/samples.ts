/**
 * PNG のページの見本 4 枚。GIF と画像の破損のページでも使う。どれも画素ごとの式と決まった種の乱数で描き、毎回同じ画素になる。
 * - 試験図: 横 6 段の帯。段ごとに Sub・Up・Paeth・Average・None が効くように作り、最後の段は LZ77 の一致が効く繰り返し
 * - 写真風: 空・山・湖の滑らかな絵にわずかな雑音。PNG が苦手な画像
 * - 画面: 平らな色と同じ部品の繰り返し。色が少なくパレットにでき、一致が長くなる
 * - イラスト: 平らな塗りと透明・半透明の所。16 色で深度 4 のパレットにできる
 */
import { xorshift32 as rng } from '@lib/num/rng';

/** 決まった種から作る疑似乱数（xorshift、0〜1） */
const clamp8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
/** 2 次元の滑らかな雑音（格子点の乱数を smoothstep でつなぐ。0〜1） */
function valueNoise(seed: number): (x: number, y: number) => number {
  const h = (i: number, j: number): number => {
    let n = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
  };
  const sm = (t: number): number => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      fx = sm(x - i),
      fy = sm(y - j),
      a = h(i, j) + (h(i + 1, j) - h(i, j)) * fx,
      b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/* ---------- 試験図 ---------- */
export const CHART_W = 384;
export const CHART_H = 288;
/** 1 段の高さ */
export const CHART_BAND = 48;
/** 各段で最も小さくなるフィルタ（最後の段は一致を見せる段なので決めない） */
export const CHART_FILTERS = [1, 2, 4, 3, 0] as const;

/** 試験図: 段ごとに効くフィルタが違う 6 段の帯 */
export function chart(): Uint8ClampedArray {
  const W = CHART_W,
    B = CHART_BAND,
    d = new Uint8ClampedArray(W * CHART_H * 4),
    r = rng(7),
    set = (x: number, y: number, R: number, G: number, Bl: number): void =>
      d.set([clamp8(R), clamp8(G), clamp8(Bl), 255], (y * W + x) * 4);
  /*
   * 1 段目 Sub: 行ごとに傾きが一定のぎざぎざ（256 で折り返す）。緩い行と急な行を交互に置くので、
   * 上の行からの予測（Up・Average）は外れ、左からの予測が当たる。Paeth は左を選ぶことが多く、Sub に近い
   */
  for (let y = 0; y < B; y++) {
    const o = r() * 3,
      s = y % 2 ? [1.9, 1.3, 2.3] : [0.35, 0.25, 0.3];
    for (let x = 0; x < W; x++)
      d.set([(o + x * s[0]) & 255, (o + 4 + x * s[1]) & 255, (o + 2 + x * s[2]) & 255, 255], (y * W + x) * 4);
  }
  /* 2 段目 Up: 列ごとに色が跳ぶ縦縞。6 行ごとに全体が明るくなる */
  const col = Array.from({ length: W }, () => [r() * 190, r() * 190, r() * 190]);
  for (let y = B; y < 2 * B; y++)
    for (let x = 0; x < W; x++) {
      const k = Math.floor((y - B) / 6) * 8;
      set(x, y, col[x][0] + k, col[x][1] + k * 0.5, col[x][2] + 40 - k * 0.5);
    }
  /* 3 段目 Paeth: 縦にも横にも傾いた平面（a + b − c がほぼそのまま当たる） */
  for (let y = 2 * B; y < 3 * B; y++)
    for (let x = 0; x < W; x++) {
      const v = y - 2 * B;
      set(x, y, 20 + x * 0.55 + v * 1.6, 230 - x * 0.4 + v * 0.9, 60 + x * 0.25 + v * 2.4);
    }
  /* 4 段目 Average: 滑らかな起伏にわずかな雑音（左と上の平均で雑音がならされる） */
  for (let y = 3 * B; y < 4 * B; y++)
    for (let x = 0; x < W; x++) {
      const v = y - 3 * B,
        g = 120 + 90 * Math.sin(x / 40) * Math.cos(v / 30),
        n = (): number => (r() - 0.5) * 10;
      set(x, y, g + n(), g * 0.7 + 40 + n(), 255 - g + n());
    }
  /* 5 段目 None: 黒地にまばらな星（差をとると 1 つの星が 2 か所の差になる） */
  for (let y = 4 * B; y < 5 * B; y++)
    for (let x = 0; x < W; x++)
      if (r() < 0.04) set(x, y, 120 + r() * 135, 120 + r() * 135, 140 + r() * 115);
      else set(x, y, 0, 0, 0);
  /* 6 段目 LZ77: 24×24 の模様の繰り返し（同じ並びが 96 画素ごと・24 行ごとに出る） */
  const SH = [
    [230, 80, 70],
    [70, 150, 230],
    [240, 190, 50],
    [80, 190, 110],
  ];
  for (let y = 5 * B; y < CHART_H; y++)
    for (let x = 0; x < W; x++) {
      const v = y - 5 * B,
        k = (Math.floor(x / 24) + Math.floor(v / 24)) % 4,
        cx = (x % 24) - 11.5,
        cy = (v % 24) - 11.5,
        inS =
          k === 0
            ? Math.hypot(cx, cy) < 8
            : k === 1
              ? Math.abs(cx) < 7 && Math.abs(cy) < 7
              : k === 2
                ? Math.abs(cx) + Math.abs(cy) < 9
                : Math.abs(cx) < 2.5 || Math.abs(cy) < 2.5;
      if (inS) set(x, y, SH[k][0], SH[k][1], SH[k][2]);
      else set(x, y, 244, 242, 236);
    }
  return d;
}

/* ---------- 写真風 ---------- */
export const PHOTO_W = 384;
export const PHOTO_H = 256;

/** 写真風: 夕方の空・山・湖。撮った写真のように、わずかな雑音を足す */
export function originalPhoto(): Uint8ClampedArray {
  const W = PHOTO_W,
    H = PHOTO_H,
    d = new Uint8ClampedArray(W * H * 4),
    r = rng(11),
    nz = valueNoise(3),
    cl = valueNoise(9),
    horizon = 170,
    sunX = 270,
    sunY = 120;
  const ridge = (x: number, f: number, a: number, base: number): number =>
    base - a * (nz(x / f, 0.5) * 0.7 + nz(x / (f / 3), 4.5) * 0.3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      /* 湖は上下を返して暗くする */
      const refl = y > horizon,
        yy = refl ? 2 * horizon - y : y,
        t = yy / horizon,
        sd = Math.hypot(x - sunX, yy - sunY);
      let R = 70 + 170 * t + 120 * Math.exp(-sd / 40),
        G = 90 + 90 * t + 90 * Math.exp(-sd / 30),
        B = 170 - 60 * t + 20 * Math.exp(-sd / 60);
      if (sd < 14) [R, G, B] = [255, 238, 200];
      /* 雲 */
      const c = cl(x / 60, yy / 18) * cl(x / 23, yy / 9 + 7);
      if (yy < 120 && c > 0.35) {
        const k = Math.min(1, (c - 0.35) * 4) * (1 - yy / 140);
        R += (250 - R) * k;
        G += (210 - G) * k;
        B += (220 - B) * k;
      }
      /* 山 2 列（遠い山は青く、近い山は暗い）。稜線は画素にかかる割合で混ぜる */
      const mix = (k: number, c: number[]): void => {
        R += (c[0] - R) * k;
        G += (c[1] - G) * k;
        B += (c[2] - B) * k;
      };
      const k1 = Math.min(1, Math.max(0, yy - ridge(x, 90, 70, horizon - 10) + 0.5)),
        s1 = 0.75 + 0.25 * nz(x / 12, yy / 12);
      if (k1 > 0) mix(k1, [90 * s1 + 20, 100 * s1 + 25, 140 * s1 + 30]);
      const k2 = Math.min(1, Math.max(0, yy - ridge(x + 500, 60, 50, horizon + 2) + 0.5)),
        s2 = 0.6 + 0.4 * nz(x / 8, yy / 8 + 30);
      if (k2 > 0) mix(k2, [50 * s2 + 10, 65 * s2 + 15, 60 * s2 + 20]);
      if (refl) {
        const w = 0.7 + 0.08 * Math.sin(y * 1.3 + nz(x / 20, y / 3) * 6);
        R *= w;
        G *= w;
        B = B * w + 12;
      }
      const n = (): number => (r() - 0.5) * 5;
      d.set([clamp8(R + n()), clamp8(G + n()), clamp8(B + n()), 255], (y * W + x) * 4);
    }
  return d;
}

/** 夕映えの湖。PNG と、半分に縮める GIF とで同じ風景を使う。 */
export function sunset(): Uint8ClampedArray {
  const w = PHOTO_W,
    d = new Uint8ClampedArray(w * PHOTO_H * 4),
    random = rng(11),
    noise = valueNoise(9),
    shore = 158,
    sunX = 266,
    sunY = 101;
  const unit = (v: number): number => Math.min(1, Math.max(0, v));
  // 岸までを先に描く。山の起伏と木立の高さは列ごとに一度だけ求める。
  for (let x = 0; x < w; x++) {
    const dx = x - sunX,
      distance = Math.abs(dx),
      haze = Math.exp(-distance / 80),
      crags = (u: number): number =>
        16 * noise(u / 26, 1) + 9 * noise(u / 10, 2) + 5 * noise(u / 4, 3) + 2 * noise(u, 4),
      far = 145 - crags(x) - Math.max(0, 54 - Math.abs(x - 94) * 0.48, 35 - Math.abs(x - 164) * 0.56, (x - 301) * 0.44),
      mid = 155 - crags(x + 300) * 0.68 - Math.max((198 - x) * 0.26, (x - 272) * 0.33, 0),
      near = 164 - Math.max((215 - x) * 0.21, (x - 278) * 0.27) - 9 * noise(x / 42, 7),
      trees = near - (1 + (7 * Math.abs(x - 240)) / 240) * (random() + noise(x / 3, 8));
    for (let y = 0; y <= shore; y++) {
      const t = unit(y / 124),
        sd = Math.hypot(dx, y - sunY),
        glow = Math.exp(-sd / 43),
        // 横にたなびく薄雲。遠くほど上下の間隔を狭める。
        v = y / (24 - t * 10) + 0.6 * noise(x / 80, y / 20),
        cloud = unit((noise(x / 72, v) + 0.42 * noise(x / 24, v * 3) + 0.16 * noise(x / 8, v * 7) - 0.83) * 2);
      let red = 54 + 198 * t + 100 * glow,
        green = 91 + 78 * t + 99 * glow,
        blue = 161 - 50 * t * t + 34 * glow;
      const mix = (amount: number, r: number, g: number, b: number): void => {
        red += (r - red) * amount;
        green += (g - green) * amount;
        blue += (b - blue) * amount;
      };
      mix(cloud * (1 - glow), 208 + 46 * t, 175 - 33 * t, 208 - 86 * t);
      mix(unit(11.5 - sd), 255, 252, 218);
      if (y > far - 1) {
        const light = 62 * haze + (y - far) * 0.52 + 9 * noise((x + y) / 12, y / 34);
        mix(unit(y - far + 0.5), 107 + light, 93 + light * 0.66, 136 + light * 0.22);
      }
      mix(unit(y - mid + 0.5), 60 + 66 * haze, 65 + 34 * haze, 102 + 17 * haze);
      if (y > trees - 1) {
        const light = 9 * noise(x / 2, y / 9) + 17 * haze;
        mix(unit(y - trees + 0.5), 18 + light, 34 + light, 56 + light);
      }
      const i = (y * w + x) * 4;
      d[i] = red;
      d[i + 1] = green;
      d[i + 2] = blue;
      d[i + 3] = 255;
    }
  }
  // 手前ほど大きな波で映り込みを崩す。夕日の光が波頭で縦に連なる。
  for (let y = shore + 1; y < PHOTO_H; y++) {
    const depth = y - shore;
    for (let x = 0; x < w; x++) {
      const ripple = noise(x / (5 + depth * 0.13), y * 1.7) - 0.5,
        sy = Math.round(shore - depth + ripple * depth * 0.64),
        src = (sy * w + x) * 4,
        i = (y * w + x) * 4,
        k = 0.76 + ripple * 0.22,
        glint =
          unit((noise(x / 9, y * 2) - 0.56) * 4) *
          Math.exp(-Math.abs(x - sunX) / (4 + depth * 0.19)) *
          unit(depth / 44);
      d[i] = d[src] * k + glint * 174;
      d[i + 1] = d[src + 1] * k + glint * 125 + 6;
      d[i + 2] = d[src + 2] * k + glint * 52 + 21;
      d[i + 3] = 255;
    }
  }
  // 水面と空で撮像ノイズが鏡写しにならないよう最後に加える。
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] += (random() - 0.5) * 5;
  return d;
}

export const photo = sunset;

/* ---------- 画面 ---------- */
export const SCREEN_W = 384;
export const SCREEN_H = 256;

/** 画面: 左に並ぶ項目、上の帯、カード、ボタン、表。文字は幅のばらばらな短い棒で表し、ぼかしがないので色は少ない */
export function screen(): Uint8ClampedArray {
  const W = SCREEN_W,
    H = SCREEN_H,
    d = new Uint8ClampedArray(W * H * 4);
  const fill = (x0: number, y0: number, w: number, h: number, c: readonly number[]): void => {
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++)
      for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) d.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
  };
  const LINE = [210, 214, 222],
    TXT = [60, 66, 80],
    SUB = [140, 146, 158],
    ACC = [52, 120, 220],
    WHITE = [255, 255, 255],
    ICON = [
      [230, 90, 80],
      [70, 170, 110],
      [240, 180, 60],
      [130, 100, 210],
    ];
  /** 文字の代わり: 幅のばらばらな短い棒（1 語ずつ） */
  const words = (x0: number, y0: number, w: number, c: readonly number[], seed: number): void => {
    const q = rng(seed);
    for (let x = x0; ; ) {
      const n = 6 + Math.floor(q() * 22);
      if (x + n > x0 + w) break;
      fill(x, y0, n, 4, c);
      x += n + 4;
    }
  };
  const box = (x: number, y: number, w: number, h: number, bg: readonly number[]): void => {
    fill(x, y, w, h, bg);
    fill(x, y, w, 1, LINE);
    fill(x, y + h - 1, w, 1, LINE);
    fill(x, y, 1, h, LINE);
    fill(x + w - 1, y, 1, h, LINE);
  };
  fill(0, 0, W, H, [246, 247, 249]);
  fill(0, 0, W, 22, [38, 44, 56]);
  for (let i = 0; i < 3; i++) fill(8 + i * 10, 8, 6, 6, ICON[i]);
  words(60, 9, 120, [220, 224, 232], 1);
  /* 左の一覧: 同じ形の項目が 24 行ごとに並ぶ（選んだ 1 つだけ地の色が違う） */
  fill(0, 22, 112, H - 22, [232, 235, 240]);
  for (let i = 0; i < 9; i++) {
    const y = 30 + i * 24;
    if (i === 2) fill(4, y - 4, 104, 20, [210, 224, 246]);
    fill(10, y + 1, 6, 3, ICON[i % 4]);
    fill(10, y + 3, 14, 9, ICON[i % 4]);
    words(30, y + 2, 70, TXT, 100 + (i % 3));
    words(30, y + 8, 50, SUB, 200 + (i % 2));
  }
  fill(112, 22, 1, H - 22, LINE);
  /* 同じ部品を繰り返す集計画面。カードと表の棒は同じ色で対応させる */
  words(126, 34, 110, TXT, 7);
  words(126, 44, 124, SUB, 306);
  box(272, 32, 42, 16, WHITE);
  fill(280, 38, 17, 4, TXT);
  fill(303, 39, 5, 2, SUB);
  fill(324, 32, 46, 16, ACC);
  fill(331, 39, 8, 2, WHITE);
  fill(334, 36, 2, 8, WHITE);
  fill(344, 38, 18, 4, WHITE);

  const series = [
    [7, 12, 9, 19, 15, 24, 21, 28],
    [15, 23, 28, 16, 9, 18, 22, 14],
    [10, 9, 17, 13, 22, 26, 20, 24],
  ];
  for (let k = 0; k < 3; k++) {
    const x = 126 + k * 84;
    box(x, 60, 76, 69, WHITE);
    fill(x + 7, 68, 7, 7, ICON[k]);
    words(x + 19, 70, 52, TXT, 400 + k);
    words(x + 7, 81, 54, SUB, 500 + k);
    for (let i = 0; i < 8; i++) {
      const h = series[k][i];
      fill(x + 7 + i * 8, 121 - h, 6, h, ICON[k]);
    }
  }
  box(126, 141, 244, 102, WHITE);
  fill(127, 142, 242, 16, [228, 233, 240]);
  for (const x of [134, 151, 229, 280, 337]) fill(x, 148, x === 134 ? 7 : 22, 4, SUB);
  for (let i = 0; i < 6; i++) {
    const y = 158 + i * 14;
    if (i % 2) fill(127, y, 242, 14, [244, 246, 249]);
    box(134, y + 3, 8, 8, WHITE);
    words(151, y + 5, 69, TXT, 600 + i);
    words(229, y + 5, 44, SUB, 700 + i);
    fill(280, y + 5, 45, 4, LINE);
    fill(280, y + 5, 8 + series[i % 3][i], 4, ICON[i % 3]);
    fill(337, y + 5, 22, 4, ACC);
  }
  return d;
}

/* ---------- イラスト ---------- */
export const ILLUST_W = 256;
export const ILLUST_H = 192;

type C = readonly [number, number, number, number];
const SKY: C = [0, 0, 0, 0];
const SUN: C = [255, 196, 46, 255];
const RAY: C = [255, 220, 120, 255];
const HILL1: C = [92, 170, 76, 255];
const HILL2: C = [58, 128, 64, 255];
const WALL: C = [236, 228, 210, 255];
const ROOF: C = [196, 64, 52, 255];
const DOOR: C = [110, 72, 40, 255];
const WIN: C = [120, 196, 236, 255];
const LINE: C = [32, 36, 40, 255];
const SHADOW: C = [38, 95, 65, 255];
const CLOUD: C = [255, 255, 255, 200];
const LEAF: C = [146, 201, 72, 255];
// 同じ青の不透明度だけを変え、山が遠ざかるほど背景が透けるようにする。
const MOUNTAINS: C[] = [
  [62, 128, 200, 64],
  [62, 128, 200, 144],
  [62, 128, 200, 224],
];

/** 画素 (x, y) の色 */
function pix(x: number, y: number): C {
  const cx = x + 0.5,
    cy = y + 0.5;
  /* 太陽と光線 */
  const dx = cx - 52,
    dy = cy - 44,
    r = Math.hypot(dx, dy);
  if (r < 20) return r > 18 ? LINE : SUN;
  if (r > 24 && r < 34) {
    const a = Math.atan2(dy, dx) / (Math.PI / 6);
    if (Math.abs(a - Math.round(a)) < 0.16) return RAY;
  }
  /* 雲（半透明の白） */
  if (
    cy < 44 &&
    (Math.hypot(cx - 120, cy - 36) < 12 || Math.hypot(cx - 134, cy - 30) < 15 || Math.hypot(cx - 150, cy - 38) < 11)
  )
    return CLOUD;
  if (
    cy < 61 &&
    (Math.hypot(cx - 206, cy - 57) < 8 || Math.hypot(cx - 218, cy - 52) < 12 || Math.hypot(cx - 230, cy - 56) < 8)
  )
    return CLOUD;

  /* 切妻の家。軒の下と煙突に影をつける */
  const roof = Math.abs(cx - 182) - (cy - 76) * 1.25;
  if (cy < 108 && roof < 1) {
    if (Math.hypot(cx - 182, cy - 96) < 6) return Math.hypot(cx - 182, cy - 96) < 4 ? WIN : WALL;
    return roof > -2 || cy >= 106 ? LINE : ROOF;
  }
  if (x >= 197 && x < 207 && y >= 76 && y < 100) return y < 79 || x >= 204 ? LINE : DOOR;
  if (x >= 150 && x < 214 && y >= 108 && y < 154) {
    if (x === 150 || x === 213 || y === 153) return LINE;
    if (y < 112) return DOOR;
    if (x >= 173 && x < 191 && y >= 124) return x >= 186 && x < 189 && y >= 139 && y < 142 ? SUN : DOOR;
    const u = Math.abs(cx - 182);
    if (u >= 13 && u < 26 && y >= 118 && y < 134) return Math.floor(u) === 19 || y === 125 || y >= 132 ? LINE : WIN;
    return WALL;
  }

  /* 樹冠と幹 */
  const crown = Math.min(
    Math.hypot(cx - 62, cy - 103) - 22,
    Math.hypot(cx - 48, cy - 111) - 17,
    Math.hypot(cx - 76, cy - 110) - 18,
  );
  if (crown < 0) return cy > 115 - (cx - 62) * 0.42 ? HILL2 : cx + cy < 148 ? LEAF : HILL1;
  if (x >= 57 && x < 67 && y >= 110 && y < 150) return x < 64 ? DOOR : LINE;

  /* 地面を右へ延びる影と、戸口から手前へ広がる小道 */
  if (
    ((cx - 76) / 24) ** 2 + ((cy - 151) / 4) ** 2 < 1 ||
    (cy >= 154 && cy < 161 && cx > 193 + (cy - 154) * 3 && cx < 214 + (cy - 154) * 4)
  )
    return SHADOW;
  if (cy >= 154) {
    const t = (cy - 154) / 38;
    if (Math.abs(cx - (182 - 55 * t + 8 * Math.sin(t * 6))) < 9 + 16 * t) return WALL;
  }
  if (cy > 166 + 10 * Math.sin(cx / 44)) {
    // 花の中心を小道と丘の境から離し、花びらが途中で切れないようにする。
    const u = ((x + (y < 182 ? 0 : 14)) % 30) - 12,
      v = y - (y < 182 ? 179 : 188);
    if (Math.abs(u) + Math.abs(v) <= 2 && (x - u < 94 || x - u > 182)) return !u && !v ? SUN : WALL;
    return HILL2;
  }
  if (cy > 132 + 5 * Math.sin(cx / 42)) return HILL1;
  if (cy > 118 - 10 * Math.sin(cx / 30)) return LEAF;
  if (cy > 89 + Math.min(Math.abs(cx - 18), Math.abs(cx - 242)) * 0.44) return MOUNTAINS[2];
  if (cy > 83 + Math.abs(cx - 132) * 0.54) return MOUNTAINS[1];
  if (cy > 65 + Math.abs(cx - 103) * 0.85) return MOUNTAINS[0];
  return SKY;
}

/** イラストの RGBA */
export function illust(): Uint8ClampedArray {
  const d = new Uint8ClampedArray(ILLUST_W * ILLUST_H * 4);
  for (let y = 0; y < ILLUST_H; y++) for (let x = 0; x < ILLUST_W; x++) d.set(pix(x, y), (y * ILLUST_W + x) * 4);
  return d;
}

/** 見本の一覧（入力の選択肢と同じ順） */
export interface Sample {
  id: string;
  w: number;
  h: number;
  draw: () => Uint8ClampedArray;
  /** 初めに選ぶ画素 [y, x] */
  at: [number, number];
}
export const SAMPLES: readonly Sample[] = [
  { id: 'chart', w: CHART_W, h: CHART_H, draw: chart, at: [100, 120] },
  { id: 'photo', w: PHOTO_W, h: PHOTO_H, draw: photo, at: [150, 230] },
  { id: 'screen', w: SCREEN_W, h: SCREEN_H, draw: screen, at: [80, 30] },
  { id: 'illust', w: ILLUST_W, h: ILLUST_H, draw: illust, at: [44, 30] },
];
