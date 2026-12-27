/**
 * 手ぶれ補正のページの被写体の写真（public/image-stabilizer/<id>-<段>.webp）を作る。
 *
 *   bun run data:image-stabilizer-photos <元の写真のフォルダ> [id ...]
 *
 * 元の写真のフォルダはリポジトリの外のディレクトリで、写真 <id>.jpg を置く。id を並べると、その被写体だけを作り直す。
 * 元の写真の名前・作者・ライセンス・読み込み元は src/tools/image-stabilizer/SOURCES.md にある。
 *
 * 作り方:
 * - 横 3・縦 2 に切り、4 段の範囲（src/tools/image-stabilizer/subjects.ts の cropOf）を切り出す
 * - 横 2,000 画素を超える段だけを縮める
 * - 動く被写体は 3 枚に分ける。被写体を消した背景、もとの写真（-car）、切り抜きの形（-mask）
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type Sharp } from 'sharp';
import { cropOf, LEVELS, SUBJECTS, type Subject } from '../src/tools/image-stabilizer/subjects';

const OUT = fileURLToPath(new URL('../public/image-stabilizer/', import.meta.url));
/** 1 段の横の画素の上限と、WebP の品質。細かい模様の多い写真は、容量を抑えるために下げる */
const WIDE = 2000,
  ROUGH = { wide: 1600, q: 60 },
  Q = 84;

/** もとの写真から切り出す範囲。左上の位置と幅（写真の幅・高さに対する割合）。高さは横 3・縦 2 になるように決める。なければ中央を使う */
const CROPS: Partial<Record<string, { x: number; y: number; w: number }>> = {
  /* 左下の車のナンバーと看板を外す */
  clock: { x: 0.05, y: 0, w: 0.8 },
};

const COARSE: ReadonlySet<string> = new Set(['board', 'wheel', 'tram']);

/** 動く被写体の輪郭。写真の幅と高さに対する割合 */
const OUTLINES: Partial<Record<string, readonly (readonly [x: number, y: number])[]>> = {
  tram: [
    [0.3467, 0.626],
    [0.348, 0.565],
    [0.3511, 0.5086],
    [0.3335, 0.5083],
    [0.3334, 0.5153],
    [0.3308, 0.5218],
    [0.3287, 0.5126],
    [0.3298, 0.505],
    [0.352, 0.5047],
    [0.3513, 0.5],
    [0.354, 0.48],
    [0.3633, 0.4625],
    [0.375, 0.455],
    [0.3833, 0.4525],
    [0.4033, 0.449],
    [0.4267, 0.4475],
    [0.4497, 0.4475],
    [0.555, 0.4485],
    [0.5567, 0.439],
    [0.57, 0.4365],
    [0.6067, 0.4375],
    [0.6183, 0.443],
    [0.65, 0.445],
    [0.65, 0.449],
    [0.6833, 0.461],
    [0.71, 0.4675],
    [0.7217, 0.4775],
    [0.7283, 0.49],
    [0.73, 0.53],
    [0.731, 0.595],
    [0.73, 0.604],
    [0.71, 0.606],
    [0.7067, 0.615],
    [0.6933, 0.624],
    [0.66, 0.626],
    [0.6, 0.6275],
    [0.55, 0.64],
    [0.41, 0.639],
    [0.3767, 0.632],
  ],
};

interface Photo {
  data: Buffer;
  w: number;
  h: number;
}
const open = ({ data, w, h }: Photo): Sharp => sharp(data, { raw: { width: w, height: h, channels: 3 } });

/** 横 3・縦 2 に切った、もとの大きさの写真 */
async function load(dir: string, id: string): Promise<Photo> {
  const { data, info } = await sharp(join(dir, `${id}.jpg`), { limitInputPixels: false })
      .rotate()
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }),
    c = CROPS[id],
    w = c ? Math.round(info.width * c.w) : Math.min(info.width, Math.floor((info.height * 3) / 2)),
    h = Math.floor((w * 2) / 3),
    left = c ? Math.round(info.width * c.x) : Math.floor((info.width - w) / 2),
    top = c ? Math.round(info.height * c.y) : Math.floor((info.height - h) / 2);
  return {
    data: await open({ data, w: info.width, h: info.height })
      .extract({ left, top, width: w, height: h })
      .raw()
      .toBuffer(),
    w,
    h,
  };
}

/** 1 段を切り出して書き、大きさ [byte] を返す */
async function write(p: Photo, s: Subject, level: number, part = ''): Promise<number> {
  const c = cropOf(s, level),
    [left, top] = [Math.round(c.x * p.w), Math.round(c.y * p.h)],
    width = Math.min(p.w - left, Math.round(c.size * p.w)),
    height = Math.min(p.h - top, Math.round(c.size * p.h)),
    { size } = await open(p)
      .extract({ left, top, width, height })
      .resize({ width: Math.min(COARSE.has(s.id) ? ROUGH.wide : WIDE, width), kernel: 'lanczos3' })
      .webp({ quality: COARSE.has(s.id) ? ROUGH.q : Q, effort: 6, smartSubsample: true })
      .toFile(join(OUT, `${s.id}-${level}${part}.webp`));
  return size;
}

/** 輪郭の中を白、外を黒にした絵。grow は輪郭を外へ広げる幅、soft は境目をぼかす幅 [画素] */
async function shape(p: Photo, id: string, grow: number, soft: number): Promise<Photo> {
  const d = (OUTLINES[id] ?? []).map(([x, y]) => `${x * p.w} ${y * p.h}`).join('L'),
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${p.w}" height="${p.h}"><rect width="100%" height="100%"/>` +
      `<path d="M${d}Z" fill="#fff" stroke="#fff" stroke-width="${grow * 2}" stroke-linejoin="round"/></svg>`;
  return { ...p, data: await sharp(Buffer.from(svg)).removeAlpha().blur(soft).raw().toBuffer() };
}
/** 被写体が動いても背景の見えない所の色。何でもよいので、容量の小さい単色にする */
const HIDDEN = [60, 50, 45];
/** 被写体だけを残した写真。まわりは単色にする */
function lone(p: Photo, area: Photo): Photo {
  const data = Buffer.from(p.data);
  for (let i = 0; i < data.length; i++) {
    const k = area.data[i] / 255;
    data[i] = p.data[i] * k + HIDDEN[i % 3] * (1 - k);
  }
  return { ...p, data };
}
/** 動く被写体を消した背景。被写体の左右の端を折り目にして、外側の景色を内側へ折り返す */
function hide(p: Photo, id: string, mask: Photo): Photo {
  const data = Buffer.from(p.data),
    xs = (OUTLINES[id] ?? []).map(([x]) => x * p.w),
    [x0, x1] = [Math.floor(Math.min(...xs)) - 12, Math.ceil(Math.max(...xs)) + 12],
    middle = (x0 + x1) / 2,
    /* 0.5 秒の露光で左右に動く幅（写真の幅の約 5 %）より広く取る */
    sway = Math.round(p.w * 0.055),
    inside = (x: number, y: number): boolean => mask.data[(y * p.w + x) * 3] > 250;
  for (let y = 0; y < p.h; y++) {
    /* 左右とも sway より長く輪郭の中が続く所は、被写体がどこへ動いても見えない */
    const left = new Int32Array(p.w),
      right = new Int32Array(p.w);
    for (let x = x0; x <= x1; x++) left[x] = inside(x, y) ? left[x - 1] + 1 : 0;
    for (let x = x1; x >= x0; x--) right[x] = inside(x, y) ? right[x + 1] + 1 : 0;
    for (let x = x0; x <= x1; x++) {
      const i = (y * p.w + x) * 3,
        k = mask.data[i] / 255;
      if (!k) continue;
      const fold = x < middle ? x0 : x1,
        far = Math.min(left[x], right[x]) > sway,
        from = (y * p.w + 2 * fold - x) * 3;
      for (let c = 0; c < 3; c++) data[i + c] = p.data[i + c] * (1 - k) + (far ? HIDDEN[c] : p.data[from + c]) * k;
    }
  }
  return { ...p, data };
}

const [dir, ...ids] = process.argv.slice(2);
if (!dir) throw new Error('元の写真のフォルダを渡してください');
mkdirSync(OUT, { recursive: true });
for (const s of SUBJECTS) {
  if (ids.length && !ids.includes(s.id)) continue;
  const photo = await load(dir, s.id),
    parts: [string, Photo][] = [['', photo]];
  if (OUTLINES[s.id])
    parts.splice(
      0,
      1,
      ['', hide(photo, s.id, await shape(photo, s.id, 10, 5))],
      ['-car', lone(photo, await shape(photo, s.id, 12, 3))],
      ['-mask', await shape(photo, s.id, 0, 1)],
    );
  const sizes = await Promise.all(parts.flatMap(([name, p]) => LEVELS.map((_, k) => write(p, s, k, name))));
  console.log(s.id, `${photo.w}×${photo.h}`, sizes.map((v) => `${Math.round(v / 1024)} KB`).join(' '));
}
