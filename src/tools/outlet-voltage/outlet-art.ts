/** 壁のコンセント。上の口は空けて穴を見せ、下の口に家電のプラグを差す */
import type { Iso, Pt } from '@lib/gfx/iso';
import type { Circuit, RoomIndex } from './circuit';
import { PLATE } from './layout';

/** 口の形: 日本の 100 V・単相 200 V・三相 200 V、北米、ドイツなどの丸形 */
export type Face = 'jp' | 'jp200' | 'jp3' | 'us' | 'de';

/** 絵の 1 目盛り [m]。プレートの幅を 66 目盛り、高さを 108 目盛りとする */
export const UNIT = PLATE.w / 66;
/** 上の口と下の口の中心の高さ（中央から下へ、目盛り） */
const UPPER = -26;
const LOWER = 26;

/** 上の口の、活線の穴ともう片方の穴の位置（中央から、目盛り） */
const HOLES: Readonly<Record<Face, { hot: Pt; back: Pt }>> = {
  jp: { hot: [9, -26], back: [-9, -26] },
  jp200: { hot: [10, -26], back: [-10, -26] },
  jp3: { hot: [-11, -23], back: [11, -23] },
  us: { hot: [9, -29], back: [-9, -29] },
  de: { hot: [9, -26], back: [-9, -26] },
};

/** 部屋のコンセントの形。日本では、大きな電流を使うストーブを接地極つきの口にする */
export function faceOf(c: Circuit, i: RoomIndex): Face {
  const { system } = c;
  if (c.rooms[i].back !== 'N') return system === 'v' ? 'jp3' : 'jp200';
  if (system === 'eu') return 'de';
  return system === 'us' || i === 1 ? 'us' : 'jp';
}

const slot = (x: number, y: number, w: number, h: number): string =>
  `<rect class="ho" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx=".8"/>`;
/** U 字の接地極の穴 */
const ground = (y: number): string => `<path class="ho" d="M-3.5 ${y + 3}v-3a3.5 3.5 0 0 1 7 0v3z"/>`;
const SLOTS: Readonly<Record<Face, string>> = {
  /* 日本と北米の口は、中性線の側の穴が長い */
  jp: slot(-9, -26, 3, 16) + slot(9, -26, 3, 12),
  us: slot(-9, -29, 3, 14) + slot(9, -29, 3, 11) + ground(-14),
  jp200: slot(-10, -26, 13, 3) + slot(10, -26, 13, 3) + ground(-14),
  jp3: slot(-11, -23, 3, 12) + slot(11, -23, 3, 12) + slot(0, -38, 12, 3) + ground(-13),
  de: '<circle class="ho" cx="-9" cy="-26" r="2.9"/><circle class="ho" cx="9" cy="-26" r="2.9"/><path class="po fx" d="M-3-43h6v5h-6zM-3-14h6v5h-6z"/>',
};
const socket = (f: Face, y: number): string =>
  f === 'de'
    ? `<circle class="pf2" cy="${y}" r="21.5"/><circle class="mt fx" cy="${y}" r="18"/><circle class="pf" cy="${y}" r="16.8"/>`
    : `<rect class="pf2" x="-22" y="${y - 20}" width="44" height="40" rx="3"/>`;

/** 壁のコンセント。y・z は中心、on は家電を入れているか */
export function outletArt(I: Iso, y: number, z: number, f: Face, on: boolean): string {
  const { w, h } = PLATE,
    round = f === 'de',
    pw = round ? 0.1 : 0.085,
    ph = round ? 0.1 : 0.08,
    pz = z - LOWER * UNIT;
  return (
    I.box('wh2', 0, y - w / 2, z - h / 2, 0.04, y + w / 2, z + h / 2) +
    `<g transform="${I.mX(0.04, y, z, UNIT)}"><rect class="pf" x="-33" y="-54" width="66" height="108"/>${socket(f, UPPER)}${socket(f, LOWER)}<circle class="po fx" cy="-50.5" r="2"/><circle class="po fx" cy="50.5" r="2"/>${SLOTS[f]}</g>` +
    `<g opacity="${on ? 1 : 0.55}">${I.box('dk', 0.04, y - pw, pz - ph, 0.17, y + pw, pz + ph)}</g>`
  );
}
/** コードがプラグから出る点 */
export const plugEnd = (I: Iso, y: number, z: number): Pt => I.on(0.17, y, z, 0, LOWER * UNIT);
/** 上の口の穴の点 */
export const holeAt = (I: Iso, y: number, z: number, f: Face, side: 'hot' | 'back'): Pt => {
  const [u, v] = HOLES[f][side];
  return I.on(0.045, y, z, u * UNIT, v * UNIT);
};
