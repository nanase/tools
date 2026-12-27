/**
 * ホワイトバランスのページの、写真から作る場面（public/white-balance/<id>.jpg）を作る。縮小に ffmpeg を使う。
 *
 *   bun run data:white-balance-photos <元の写真のフォルダ> [id ...]
 *
 * 元の写真のフォルダはリポジトリの外のディレクトリで、画像生成で作った元の写真 <id>.png（約 1,600×1,000）を置く。
 * id を並べると、その場面だけを作り直す。元の写真の作り方は src/tools/white-balance/SOURCES.md。
 *
 * 作り方:
 * - ffmpeg の既定の縮小（bicubic）で 800×500 にする。縦横比は合わせず、そのまま縮める
 * - 場面ごとの手直し（TWEAKS）を当てる
 * - JPEG（品質 Q、4:2:0）にする
 *
 * ページ（src/tools/white-balance/scenes/surface.ts）は、明暗 (R+2G+B)/4 を 800×500、色差 R−G・B−G を 2×2 の平均で
 * 400×250 にして使う。場面を足すときは PHOTOS に id を足し、要るなら TWEAKS に手直しを書く
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encode } from '../src/lib/imgfmt/jpeg/encoder';

const OUT = new URL('../public/white-balance/', import.meta.url);
const W = 800,
  H = 500,
  Q = 90;

/** 写真から作る場面の id */
const PHOTOS = [
  'table',
  'chart',
  'washroom',
  'autumn',
  'beach',
  'aquarium',
  'cake',
  'study',
  'cafe',
  'room',
  'snowdusk',
  'snowshop',
];

type Rgb = [number, number, number];
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** 明暗 (R+2G+B)/4 を保ったまま、色差 R−G・B−G を k 倍にする */
function scaleChroma([r, g, b]: Rgb, k: number): Rgb {
  const l = (r + 2 * g + b) / 4,
    dr = k * (r - g),
    db = k * (b - g),
    g2 = l - (dr + db) / 4;
  return [g2 + dr, g2, g2 + db];
}

type Tweak = (c: Rgb, x: number, y: number) => Rgb;

/** 明暗 (R+2G+B)/4 を l にした灰色 */
const gray = (l: number): Rgb => [l, l, l];

/** 色見本の 24 面の中心（設計座標）。4 段 × 6 列 */
const CHART_CENTERS = [93, 182, 268, 355].flatMap((cy) =>
  [128, 238, 348, 458, 568, 678].map((cx) => [cx, cy] as const),
);

/** 場面ごとの手直し。縮めた写真全体（RGB）を受けて、画素 (x, y) の RGB（0〜255）を直す関数を返す */
const TWEAKS: Record<string, (src: Uint8Array) => Tweak> = {
  // 見本の面は平均の明るさをそろえ、紙の質感と左からの光だけを残す。色は分光反射率で付けるので、見本の板は灰色にする。
  chart(src) {
    const means = CHART_CENTERS.map(([cx, cy]) => {
      let sum = 0;
      for (let y = cy - 30; y < cy + 30; y++)
        for (let x = cx - 45; x < cx + 45; x++) {
          const i = (y * W + x) * 3;
          sum += ((src[i] as number) + 2 * (src[i + 1] as number) + (src[i + 2] as number)) / 4;
        }
      return sum / 5400;
    });
    return ([r, g, b], x, y) => {
      if (x < 63 || x >= 741 || y < 40 || y >= 405) return [r, g, b];
      const l = (r + 2 * g + b) / 4;
      const k = CHART_CENTERS.findIndex(([cx, cy]) => Math.abs(x - cx) <= 54 && Math.abs(y - cy) <= 42);
      if (k < 0) return gray(l);
      const [cx, cy] = CHART_CENTERS[k] as readonly [number, number];
      if (Math.abs(x - cx) <= 49 && Math.abs(y - cy) <= 37)
        return gray(250 - x / 100 + Math.max(-12, Math.min(5, l - (means[k] as number))));
      return gray(Math.min(l, 26 - x / 55));
    };
  },
  // タイルと戸の青の明暗を広く使い、白い部分が占める比率を抑える。
  washroom:
    () =>
    ([r, g, b], _x, y) => {
      if (y >= 342 && y < 436) return [r, g, b];
      const k = 1 + clamp01((b - g - 18) / 25) * (y >= 436 ? 1.42 : 0.47);
      return [r, Math.min(255, g * k), Math.min(255, b * k)];
    },
  // 水の青みを少し緑側に寄せる。魚や砂、台には掛けない。
  aquarium:
    () =>
    ([r, g, b], _x, y) => {
      if (y >= 330) return [r, g, b];
      const water = clamp01((Math.min(g, b) - r - 20) / 70);
      return [r, Math.min(255, g * (1 + 0.12 * water)), b + (g * 0.8 - b) * water];
    },
  // クリームや布に残る撮影時の色を抜く。いちごや飾り、炎の周りは色を残す。
  cake: () => (c, x, y) => {
    const [r, g, b] = c;
    const cast = (x < 182 && y < 341 && r - g < 7) || y < 96 ? 10 : x > 637 && y < 336 ? 21 : 28;
    let k = clamp01((Math.max(Math.abs(r - g), Math.abs(b - g)) - cast) / 37);
    if (x > 198 && x < 610 && y >= 148 && y < 260) k *= Math.max(clamp01((r - g - 31) / 35), clamp01((b - g) / 18));
    return scaleChroma(c, k);
  },
  // 夕空の色は撮影時に付く。夕日に照らされた左の雪のほかは、雪・空・遠景の色を抜く。
  snowdusk: () => (c, x, y) => {
    const [r, g] = c;
    return scaleChroma(c, x < 320 && y > 100 && y < 335 && r - g > 12 ? 1 : 0);
  },
  // 夕空と電球の色は撮影時に付く。雪と空の青み、窓の中の電球色を抜く。
  snowshop: () => (c, x, y) => {
    const [r, g, b] = c;
    let k = 1;
    if (b > r) k = y > 240 ? 0 : Math.min(0.66, clamp01((b - r - 34) / 70));
    if (y >= 310 && g > 150) k = 0;
    if (x > 430 && y < 315 && r > g) k = 0.45;
    return scaleChroma(c, k);
  },
};

/** 元の写真を 800×500 の RGB に縮める */
function scaled(path: string): Uint8Array {
  const buf = execFileSync(
    'ffmpeg',
    ['-loglevel', 'error', '-i', path, '-vf', `scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: W * H * 3 + 1024 },
  );
  if (buf.length !== W * H * 3) throw new Error(`${path}: ffmpeg の出力が ${buf.length} バイトです`);
  return new Uint8Array(buf);
}

const dir = process.argv[2];
if (!dir) throw new Error('元の写真のフォルダを引数に渡してください');
const ids = process.argv.length > 3 ? process.argv.slice(3) : PHOTOS;
for (const id of ids) if (!PHOTOS.includes(id)) throw new Error(`${id}: PHOTOS にない場面です`);
mkdirSync(OUT, { recursive: true });

for (const id of ids) {
  const src = scaled(join(dir, `${id}.png`)),
    tweak = TWEAKS[id]?.(src),
    rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    let c: Rgb = [src[i * 3], src[i * 3 + 1], src[i * 3 + 2]];
    if (tweak) c = tweak(c, i % W, Math.floor(i / W));
    rgba.set([...c, 255], i * 4);
  }
  const jpg = encode(rgba, W, H, { q: Q, sub: '420', qt: 'k', huff: 'opt' }).bytes;
  writeFileSync(new URL(`${id}.jpg`, OUT), jpg);
  console.log(`${id}.jpg: ${jpg.length} バイト`);
}
