/**
 * 小型ロケットのページの地面（public/sounding-rocket/）を、USGS の衛星・航空写真と標高から作る。
 *
 *   bun run data:sounding-rocket-land [保存先]
 *
 * 保存先（リポジトリの外のディレクトリ。省略すると OS の一時ディレクトリの nanase-tools-sounding-rocket-land）に
 * 色の i<段>.png と標高の d<段>.tif がなければ、USGS のサーバから取る（合わせて約 17 MB）。
 * 出典と許諾は src/tools/sounding-rocket/SOURCES.md
 *
 * - どの画像も発射台が中心の正方形で、範囲は src/tools/sounding-rocket/land.ts の EXT。座標は UTM 第 11 帯
 * - 色は c<段>.webp。州ごとに撮影日が違う航空写真の色をそろえ、空気の青いかすみを減らし、海を暗くする
 * - 標高は h<段>.webp。発射台を 0 とし、1,400 m を足して 1/8 m 刻みの 16 ビットで赤と緑に入れる
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { EXT, HN } from '../src/tools/sounding-rocket/land';
import { cacheDir, download } from './lib/cache';
import { toLinear } from './lib/srgb';
import { ifdTags } from './lib/tiff';

const OUT = fileURLToPath(new URL('../public/sounding-rocket/', import.meta.url));
/** 発射台（ブラックロック砂漠）の緯度と経度 [°] */
const SITE = { lat: 40.87, lon: -119.1 };
/** UTM 第 11 帯（測地系は WGS 84）の番号と、中央の経度 [°] */
const EPSG = 32611,
  MERIDIAN = -117;
/** 色の画像の 1 辺の画素数 */
const N = 1024;
/** 州の境。北緯 42 度の線の北、西経 120 度の線の西とその東で、航空写真の撮影日が違う */
const BORDER = { lat: 42, lon: -120 };
/** 航空写真だけでできた、いちばん広い段と、その外側の広い段 */
const AERIAL = 4,
  WIDE = 5;

type RGB = [number, number, number];
/** 線形の光の強さ。1 画素に 3 つ */
type Picture = Float32Array;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const luminance = (a: RGB): number => a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;

/* ---------- 座標と取得 ---------- */
/** 緯度・経度 [°] から UTM の座標 [m] */
function utm(lat: number, lon: number): [number, number] {
  const a = 6378137,
    f = 1 / 298.257223563,
    k0 = 0.9996,
    e2 = f * (2 - f),
    ep = e2 / (1 - e2),
    p = (lat * Math.PI) / 180,
    n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2),
    t = Math.tan(p) ** 2,
    c = ep * Math.cos(p) ** 2,
    A = (Math.cos(p) * ((lon - MERIDIAN) * Math.PI)) / 180,
    m =
      a *
      ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * p -
        ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * p) +
        ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * p) -
        ((35 * e2 ** 3) / 3072) * Math.sin(6 * p));
  return [
    k0 * n * (A + ((1 - t + c) * A ** 3) / 6) + 5e5,
    k0 * (m + n * Math.tan(p) * ((A * A) / 2 + ((5 - t + 9 * c + 4 * c * c) * A ** 4) / 24)),
  ];
}
const CENTER = utm(SITE.lat, SITE.lon);

/** 段 l の範囲の画像を取り、保存した場所を返す */
function take(dir: string, kind: 'color' | 'height', l: number): Promise<string> {
  const [x, y] = CENTER,
    e = EXT[l],
    color = kind === 'color',
    size = color ? N : HN,
    query = new URLSearchParams({
      bbox: [x - e, y - e, x + e, y + e].join(),
      bboxSR: String(EPSG),
      imageSR: String(EPSG),
      size: `${size},${size}`,
      f: 'image',
      ...(color
        ? { format: 'png24' }
        : { format: 'tiff', pixelType: 'F32', interpolation: 'RSP_BilinearInterpolation' }),
    }),
    url = color
      ? 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export'
      : 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage',
    name = color ? `i${l}.png` : `d${l}.tif`;
  return download(`${url}?${query}`, join(dir, name), { log: `${name} を取得しています` });
}

/* ---------- 色 ---------- */
async function readColor(path: string): Promise<Picture> {
  const b = await sharp(path).removeAlpha().raw().toBuffer();
  return Float32Array.from(b, (v) => toLinear(v / 255));
}
/** 半径 r の箱形のぼかしを、縦横に 3 回ずつかける */
function blur(src: Picture, r: number): Picture {
  let s = src;
  for (let k = 0; k < 3; k++)
    for (const [step, line] of [
      [3, 3 * N],
      [3 * N, 3],
    ]) {
      const t = new Float32Array(s.length);
      for (let l = 0; l < N; l++)
        for (let c = 0; c < 3; c++) {
          const at = (i: number): number => l * line + i * step + c;
          let sum = 0,
            n = 0;
          for (let i = 0; i < r; i++) {
            sum += s[at(i)];
            n++;
          }
          for (let i = 0; i < N; i++) {
            if (i + r < N) {
              sum += s[at(i + r)];
              n++;
            }
            if (i - r - 1 >= 0) {
              sum -= s[at(i - r - 1)];
              n--;
            }
            t[at(i)] = sum / n;
          }
        }
      s = t;
    }
  return s;
}
/** 画素の間を直線でつないで読む */
function sample(a: Picture, px: number, py: number, c: number): number {
  const x = clamp(px, 0, N - 1.001),
    y = clamp(py, 0, N - 1.001),
    i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    v = (p: number, q: number): number => a[(q * N + p) * 3 + c];
  return (v(i, j) * (1 - f) + v(i + 1, j) * f) * (1 - g) + (v(i, j + 1) * (1 - f) + v(i + 1, j + 1) * f) * g;
}
/** 海（青の強い所）を、海らしい暗い色にする */
function darkenSea(a: Picture): void {
  for (let i = 0; i < a.length; i += 3) {
    const [r, g, b] = [a[i], a[i + 1], a[i + 2]];
    if (b <= r * 1.7 || b <= g * 1.15) continue;
    a[i] = 0.006;
    a[i + 1] = 0.016 + g * 0.1;
    a[i + 2] = 0.035 + b * 0.12;
  }
}
/** 広い段の絵から、航空写真の段と同じ範囲を切り出す */
function cropWide(g: Picture): Picture {
  const out = new Float32Array(N * N * 3),
    k = EXT[AERIAL] / EXT[WIDE];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++)
      for (let c = 0; c < 3; c++)
        out[(y * N + x) * 3 + c] = sample(g, ((x / N - 0.5) * k + 0.5) * N, ((y / N - 0.5) * k + 0.5) * N, c);
  return out;
}
/** 州の境の画素の位置。north は列ごとの縦の位置、west は行ごとの横の位置 */
function borders(): { north: number[]; west: number[] } {
  const north = Array<number>(N).fill(0),
    west = Array<number>(N).fill(0),
    px = (lat: number, lon: number): [number, number] => {
      const [x, y] = utm(lat, lon),
        e = EXT[AERIAL];
      return [((x - CENTER[0]) / e + 1) * 512, (1 - (y - CENTER[1]) / e) * 512];
    },
    steps = 6000;
  for (let q = 0; q < steps; q++) {
    const [x, y] = px(BORDER.lat, -122.6 + (q / steps) * 7),
      [u, v] = px(38.4 + (q / steps) * 5, BORDER.lon);
    if (x >= 0 && x < N) north[Math.floor(x)] = y;
    if (v >= 0 && v < N) west[Math.floor(v)] = u;
  }
  return { north, west };
}
/** 航空写真の段の色むらを直し、ほかの段の色をそろえる。im を書き換える */
function correct(im: readonly Picture[]): void {
  const aerial = im[AERIAL],
    wider = [im[WIDE], im[WIDE + 1]];
  wider.forEach(darkenSea);
  const wide = cropWide(im[WIDE]),
    { north, west } = borders(),
    region = Uint8Array.from({ length: N * N }, (_, i) => {
      const x = i % N,
        y = (i - x) / N;
      return y < north[x] ? 0 : x < west[y] ? 1 : 2;
    });

  /* 航空写真には空気の青いかすみが入っている。地面の反射率に直してある広い絵の色へ寄せる */
  const mine: RGB = [0, 0, 0],
    theirs: RGB = [0, 0, 0];
  for (let y = 312; y < 712; y++)
    for (let x = 312; x < 712; x++)
      for (let c = 0; c < 3; c++) {
        const i = (y * N + x) * 3 + c;
        mine[c] += aerial[i];
        theirs[c] += wide[i];
      }
  const light = luminance(mine) / luminance(theirs),
    tint = mine.map((v, c) => ((theirs[c] * light) / v) ** 0.45);
  for (const a of im.slice(0, WIDE)) for (let i = 0; i < a.length; i++) a[i] *= tint[i % 3];
  for (const a of [...wider, wide]) for (let i = 0; i < a.length; i++) a[i] *= light;

  /* 州の中だけでぼかしてから、大まかな色を広い絵にそろえる倍率を求める */
  const soft = [0, 1, 2].map((g) => {
      const [a, b, w] = [aerial, wide, null].map((src) =>
        Float32Array.from({ length: N * N * 3 }, (_, i) => (region[Math.floor(i / 3)] === g ? (src ? src[i] : 1) : 0)),
      );
      return { mine: blur(a, 14), theirs: blur(b, 14), area: blur(w, 14) };
    }),
    gain = Float32Array.from({ length: N * N * 3 }, (_, i) => {
      const { mine: a, theirs: b, area } = soft[region[Math.floor(i / 3)]];
      return clamp((b[i] / area[i] + 0.008) / (a[i] / area[i] + 0.008), 0.4, 2.4);
    });
  /* 北の州は写真の色が大きく違うので、色は広い絵から、明暗の模様だけを航空写真から取る */
  for (let i = 0; i < N * N; i++) {
    if (region[i] !== 0) continue;
    const j = i * 3,
      { mine: a, theirs: b, area } = soft[0],
      sum = (p: Picture): number => p[j] + p[j + 1] + p[j + 2];
    for (let c = 0; c < 3; c++) {
      /* 明暗は、赤から順に書き換えた後の色で測る（緑と青の模様が少し弱まる。いまの地面の色はこの順で決めた） */
      const detail = sum(aerial) / (sum(a) / area[j]);
      aerial[j + c] = Math.min(1, (b[j + c] / area[j + c]) * detail ** 1.4);
      gain[j + c] = 1;
    }
  }
  /* 発射台から 15 km までは写真の色のまま残し、45 km にかけて倍率を効かせる */
  for (let l = 2; l <= AERIAL; l++) {
    const a = im[l],
      s = EXT[l] / EXT[AERIAL];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = (x / N - 0.5) * s,
          v = (y / N - 0.5) * s,
          w = clamp((Math.hypot(u, v) * 2 * EXT[AERIAL] - 30000) / 60000, 0, 1) * 0.9,
          X = Math.min(N - 1, Math.round((u + 0.5) * N)),
          Y = Math.min(N - 1, Math.round((v + 0.5) * N));
        for (let c = 0; c < 3; c++) {
          const i = (y * N + x) * 3 + c,
            g = l === AERIAL ? gain[i] : sample(gain, X, Y, c);
          a[i] *= 1 + (g - 1) * w;
        }
      }
  }

  /* 北の州と広い段を、境の南側の仕上がりの色にそろえる */
  const south: RGB = [0, 0, 0],
    far: RGB = [0, 0, 0],
    upper: RGB = [0, 0, 0];
  for (let x = 0; x < N; x++)
    for (let d = 8; d < 70; d++) {
      const y = Math.round(north[x]) + d,
        z = Math.round(north[x]) - d;
      if (z < 0) continue;
      for (let c = 0; c < 3; c++) {
        south[c] += aerial[(y * N + x) * 3 + c];
        far[c] += wide[(y * N + x) * 3 + c];
        upper[c] += aerial[(z * N + x) * 3 + c];
      }
    }
  for (let i = 0; i < N * N * 3; i++) {
    const c = i % 3;
    if (region[Math.floor(i / 3)] === 0) aerial[i] *= south[c] / upper[c];
    for (const a of [...wider, wide]) a[i] *= south[c] / far[c];
  }
  /* 州の境の前後だけ、まわりの色でならす */
  const before = aerial.slice(),
    near = blur(aerial, 2);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = Math.min(Math.abs(y - north[x]), y > north[x] ? Math.abs(x - west[y]) : 99),
        w = Math.max(0, 1 - d / 9) * 0.9;
      if (w <= 0) continue;
      for (let c = 0; c < 3; c++) {
        const i = (y * N + x) * 3 + c;
        aerial[i] = before[i] * (1 - w) + (0.4 * near[i] + 0.6 * wide[i]) * w;
      }
    }
}

/* ---------- 標高 ---------- */
/** 32 ビットの浮動小数点数の GeoTIFF（圧縮なし） */
function readHeight(path: string): Float32Array {
  const b = readFileSync(path),
    v = new DataView(b.buffer, b.byteOffset, b.length),
    tags = ifdTags(v, true),
    tag = (id: number): number[] => tags.get(id) ?? [],
    [w] = tag(256),
    [h] = tag(257),
    out = new Float32Array(w * h),
    [tw] = tag(322),
    [th] = tag(323);
  if (tw) {
    /* 正方形のタイルに分けて入っている */
    const nx = Math.ceil(w / tw);
    tag(324).forEach((p, i) => {
      if (!p) return;
      for (let y = 0; y < th; y++)
        for (let x = 0; x < tw; x++) {
          const X = (i % nx) * tw + x,
            Y = Math.floor(i / nx) * th + y;
          if (X < w && Y < h) out[Y * w + X] = v.getFloat32(p + (y * tw + x) * 4, true);
        }
    });
    return out;
  }
  const [rows] = tag(278);
  tag(273).forEach((p, i) => {
    for (let j = 0; j < Math.min(rows, h - i * rows) * w; j++) out[i * rows * w + j] = v.getFloat32(p + j * 4, true);
  });
  return out;
}

/* ---------- 書き出し ---------- */
const dir = cacheDir('sounding-rocket-land'),
  levels = EXT.map((_, l) => l),
  paths: { color: string; height: string }[] = [];
/* サーバへ続けて頼みすぎないよう、1 枚ずつ取る */
for (const l of levels) paths.push({ color: await take(dir, 'color', l), height: await take(dir, 'height', l) });
mkdirSync(OUT, { recursive: true });

const colors = await Promise.all(paths.map((p) => readColor(p.color)));
correct(colors);
for (const [l, a] of colors.entries()) {
  const b = Uint8Array.from(a, (v) => Math.min(255, Math.round(Math.sqrt(Math.min(1, v * 0.86)) * 255)));
  await sharp(b, { raw: { width: N, height: N, channels: 3 } })
    .webp({ quality: l < 2 ? 62 : 74, effort: 6 })
    .toFile(join(OUT, `c${l}.webp`));
}

const tall = paths.map((p) => readHeight(p.height)),
  zero = tall[0][(HN / 2) * HN + HN / 2];
console.log(`発射台の標高 ${zero.toFixed(1)} m`);
for (const [l, d] of tall.entries()) {
  const b = new Uint8Array(HN * HN * 3);
  d.forEach((v, i) => {
    /* 値のない所（海など）は 0 m とする */
    const q = Math.round(((v > -500 && v < 5000 ? v : 0) - zero + 1400) * 8);
    b[i * 3] = q >> 8;
    b[i * 3 + 1] = q & 255;
  });
  await sharp(b, { raw: { width: HN, height: HN, channels: 3 } })
    .webp({ lossless: true, effort: 6 })
    .toFile(join(OUT, `h${l}.webp`));
}
