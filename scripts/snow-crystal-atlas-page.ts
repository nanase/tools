/** scripts/snow-crystal-atlas.ts がブラウザの中で動かす部分。結晶を 1 つずつ育てて描き、1 枚の絵に並べて返す */
import { TEMPS, TILE, VAPORS } from '../src/tools/snow-crystal/atlas';
import { IceGL } from '../src/tools/snow-crystal/ice-gl';
import { type Texel, texelRadius, texels } from '../src/tools/snow-crystal/lattice';
import { AGE_MAX, ARMS, Limb, RADIUS, stack } from '../src/tools/snow-crystal/limb';
import { stampColors } from '../src/tools/snow-crystal/tint';

/** 育てる大きさ（半径か上半分の高さ。格子の間隔が単位）と、手数の上限 */
const SIZE = 44;
const ROUNDS_MAX = 275;
/** ページと同じ、境をやり取りする間隔 */
const STEPS = 8;
/** 小さくても見えるよう、描いた後に明るくする */
const FILTER = 'brightness(1.75) saturate(.8)';
const YAW = 0.26;

/** 乱れがなければ 6 本とも同じなので、1 本だけを計算し、その境を自分の隣にも使う。描く画素だけは枝ごとに作る */
function crystal(limbs: readonly Limb[], lists: readonly Texel[][], t: number, g: number) {
  const [first] = limbs,
    base = { id: 0, t, g, amp: 0, until: 0, wholeR: 0, wholeZ: 0 };
  let last = first.run({ ...base, seed: 1, age: 1, steps: 16, borders: null, show: null });
  const around = () => Array.from({ length: ARMS }, () => last.border);
  for (let n = 0; n < ROUNDS_MAX && last.r < SIZE && last.z < SIZE; n++)
    last = first.run({ ...base, age: Math.min(AGE_MAX, 1 + n), steps: STEPS, borders: around(), show: null });
  const { r, z } = last,
    show = { radius: Math.min(texelRadius(RADIUS), r + 4), layers: z + 5 },
    borders = around(),
    parts = limbs.map((l) => l.run({ ...base, age: AGE_MAX, steps: 0, borders, show }));
  return { ...stack(parts, lists, show.radius, show.layers), r, z, colors: stampColors([{ t, g, r, z }]) };
}

async function drawAtlas(): Promise<string> {
  const canvas = document.createElement('canvas'),
    sheet = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  sheet.width = TILE * TEMPS.length;
  sheet.height = TILE * VAPORS.length;
  const c = sheet.getContext('2d'),
    ice = new IceGL(canvas),
    first = new Limb(0),
    limbs = Array.from({ length: ARMS }, (_, a) => (a ? new Limb(a, first.growth) : first)),
    lists = limbs.map((_, a) => texels(a, texelRadius(RADIUS)));
  if (!c) throw new Error('キャンバスに描けません');
  await ice.prepare();
  c.filter = FILTER;
  for (const [i, t] of TEMPS.entries())
    for (const [j, g] of VAPORS.entries()) {
      const v = crystal(limbs, lists, t, g);
      ice.load(v);
      /* 柱は横から、板は斜めから見る。傾けた高さも含めて、絵の中に収める */
      const pitch = v.z > v.r ? 1.2 : 0.6,
        tall = v.r * Math.cos(pitch) + v.z * Math.sin(pitch);
      ice.draw(
        { yaw: YAW, pitch, scale: Math.max(v.r, tall) * 1.12 },
        { bright: false, tint: 0, center: [0, 0, 0], rim: [0, 0, 0], fine: true, clear: true },
      );
      c.drawImage(canvas, i * TILE, j * TILE);
    }
  return sheet.toDataURL('image/webp', 0.86);
}
Object.assign(window, { drawAtlas });
