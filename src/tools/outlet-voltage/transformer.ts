/** 変圧器の中の巻線の絵。原点を中心にした半径 84 の丸に収める */
import { f1 } from '@lib/gfx/iso';
import { text, wire } from './draw';
import type { SystemKey, Wire } from './supply';

/** 丸の半径 */
export const COIL_R = 84;
const WIRE_W = 4.5;

/** 銅の巻線。縦に巻いたものと横に巻いたもの。at は芯の位置、a〜b は巻く範囲、r は太さの半分 */
function coil(
  dir: 'v' | 'h',
  at: number,
  a: number,
  b: number,
  r: number,
  [c0, c1]: readonly [string, string],
): string {
  const n = Math.round((b - a) / 7),
    p = (b - a) / n,
    rect = (cls: string, q: number, len: number, side: number, w: number, attr: string) =>
      dir === 'v'
        ? `<rect class="cu ${cls}" x="${side}" y="${f1(q)}" width="${w}" height="${f1(len)}" ${attr}/>`
        : `<rect class="cu ${cls}" x="${f1(q)}" y="${side}" width="${f1(len)}" height="${w}" ${attr}/>`,
    turns = Array.from({ length: n }, (_, i) => rect(i % 2 ? c1 : c0, a + i * p, p + 0.3, at - r, r * 2, 'rx="3"'));
  return turns.join('') + rect('fy', a, b - a, at + r * 0.45, r * 0.55, 'opacity=".5"');
}
const BRIGHT = ['fx', 'ft'] as const;
const DIM = ['fy', 'fx'] as const;

/** 鉄心 */
const core = (d: string, w: number): string =>
  [
    ['var(--po-y)', w],
    ['var(--po-t)', w * 0.4],
  ]
    .map(
      ([c, k]) =>
        `<path d="${d}" fill="none" stroke="${c}" stroke-width="${k}" stroke-linejoin="miter" stroke-linecap="butt"/>`,
    )
    .join('');
/** 右の縁へ出る線の名前と高さ */
type Leads = readonly (readonly [Wire, number])[];

/** 単相 3 線: 真ん中から中性線を出す巻線。左は高圧側の巻線 */
const SPLIT: Leads = [
  ['L1', -42],
  ['N', 0],
  ['L2', 42],
];
const split = (): string =>
  core('M-46-58H8V58H-46Z', 13) +
  coil('v', -46, -42, 42, 15, DIM) +
  coil('v', 8, -42, 42, 15, BRIGHT) +
  SPLIT.map(([w, y]) => wire(w, `M8 ${y}H90`, WIRE_W)).join('');

/** V 結線: 真ん中から中性線を出す巻線と、L3 を作る巻線の 2 つ */
const DELTA: Leads = [
  ['L1', -52],
  ['N', -20],
  ['L2', 12],
  ['L3', 46],
];
const openDelta = (): string =>
  core('M-34-64V22M10-6V66', 11) +
  coil('v', -34, -52, 12, 14, BRIGHT) +
  coil('v', 10, 4, 58, 14, BRIGHT) +
  wire('L1', 'M-34-52H90', WIRE_W) +
  wire('N', 'M-34-20H90', WIRE_W) +
  wire('L2', 'M-34 12H-14V-4H30V12H90M10-4V5', WIRE_W) +
  wire('L3', 'M10 58H30V46H90', WIRE_W);

/** 三相の Y 結線: 3 つの巻線の片側をまとめて中性線にする */
const STAR: Leads = [
  ['L1', -46],
  ['L2', -16],
  ['L3', 14],
  ['N', 44],
];
const star = (): string =>
  core('M-52-46H22V14H-52M-52-16H22', 9) +
  wire('N', 'M-42-46H-58V44H90M-42-16H-58M-42 14H-58', WIRE_W) +
  STAR.slice(0, 3)
    .map(([w, y]) => coil('h', y, -44, 14, 10, BRIGHT) + wire(w, `M14 ${y}H90`, WIRE_W))
    .join('');

const KIND: Readonly<Record<SystemKey, { art: () => string; leads: Leads; name: string }>> = {
  jp: { art: split, leads: SPLIT, name: '柱上変圧器の中' },
  us: { art: split, leads: SPLIT, name: '柱上変圧器の中' },
  v: { art: openDelta, leads: DELTA, name: '低圧側の巻線（V 結線）' },
  eu: { art: star, leads: STAR, name: '低圧側の巻線（3 つ）' },
};
/** 巻線の絵。named なら線の名前も書く */
export const coils = (k: SystemKey, named: boolean): string =>
  KIND[k].art() +
  (named ? KIND[k].leads.map(([w, y]) => text([38, y - 5], w, { size: 12, bold: true, fill: '#fff' })).join('') : '');
export const coilsName = (k: SystemKey): string => KIND[k].name;
