/** 分解して見せる大きな部品。t は分解の程度（0〜1）で、樹脂が持ち上がって中が見える */
import { TIN } from '@lib/circuit/board/parts';
import { resin } from '@lib/circuit/board/shapes';
import { KY } from '@lib/circuit/board/view';
import type { Mesh, V3 } from '@lib/gfx/mesh';
import type { RealId } from './opened';
import type { Parts } from './parts';
import { BLACK, GOLD } from './shapes';

/** 部位の名前。at は文字、to は部位の位置（回路図の座標と高さ） */
export interface Tag {
  s: string;
  at: readonly [number, number, number];
  to: readonly [number, number, number];
  an: 'l' | 'r';
}
/** 部品の名前と、チップの位置 */
export interface Big {
  tags: readonly Tag[];
  chip: readonly [number, number, number];
}
/** チップ・アルミ・リードフレームの色 */
const DIE = '#5d7f9e',
  ALU = '#dfe5e9',
  FRAME = '#c98f5a';
/** 足 3 本の、真ん中からの位置。手前へ曲げて基板に下ろす */
function feet(m: Mesh, xs: readonly number[], z: number, r: number, out: number): void {
  m.gloss = 0.7;
  for (const x of xs)
    m.tube(
      [
        [x, 0, z],
        [x, 0, 5],
        [x, 4, 2.4],
        [x, out - 3, 2.2],
        [x, out, -0.5],
      ],
      r,
      TIN,
    );
}
/** TO-92 の中: 台に載せたチップと、金の線 */
function small(m: Mesh, lift: number): Big {
  const Z = 30;
  feet(m, [-15, 0, 15], Z - 8, 2.1, 46);
  m.gloss = 0.7;
  m.box(-19, -1.4, -11, 1.4, Z - 10, Z + 6, FRAME, 0.3);
  m.box(-4, -1.4, 4, 1.4, Z - 10, Z + 6, FRAME, 0.3);
  /* 右の足は、チップを載せる台につながる */
  m.box(8, -1.4, 20, 1.4, Z - 10, Z + 26, FRAME, 0.3);
  m.gloss = 0.5;
  m.box(9, 1.4, 19, 3.6, Z + 11, Z + 22, DIE, 0.2);
  m.gloss = 0.9;
  m.box(10, 3.6, 18, 4, Z + 12.4, Z + 17, ALU);
  m.box(12.6, 3.6, 15.4, 4, Z + 18.2, Z + 20.8, ALU);
  const bond = (...ps: V3[]): void => m.tube(ps, 0.55, GOLD);
  bond([11.5, 4, Z + 14.5], [6, 9, Z + 17], [-6, 8, Z + 12], [-15, 1.6, Z + 3]);
  bond([14, 4, Z + 19.5], [10, 9, Z + 22], [3, 7, Z + 14], [0, 1.6, Z + 3]);
  resin(m, 0, 0, 25, 14 + lift, 62 + lift, 0.42, Math.PI / 2);
  return {
    chip: [14, 4 / KY, Z + 16],
    tags: [
      { s: '樹脂', at: [50, 0, 50 + lift], to: [20, 4, 36 + lift], an: 'l' },
      { s: 'チップ', at: [52, 10, Z + 22], to: [17, 3, Z + 18], an: 'l' },
      { s: '金線', at: [-42, 0, Z + 26], to: [-5, 8 / KY, Z + 12.4], an: 'r' },
      { s: 'ソース', at: [-32, 50 / KY, 0], to: [-15, 40 / KY, 3], an: 'r' },
      { s: 'ゲート', at: [-26, 68 / KY, 0], to: [0, 44 / KY, 3], an: 'r' },
      { s: 'ドレイン', at: [34, 54 / KY, 0], to: [15, 40 / KY, 3], an: 'l' },
    ],
  };
}
/** TO-220 の中 */
function power(m: Mesh, lift: number): Big {
  feet(m, [-16, 0, 16], 24, 2.5, 46);
  m.gloss = 0.8;
  m.box(-30, -5, 30, 0, 20, 92, '#b9c1c7', 0.6);
  m.gloss = 0.1;
  m.spin(
    [0, 0.4, 82],
    'y',
    [
      [0, 5.5, '#22303d'],
      [0.05, 0, '#22303d'],
    ],
    24,
  );
  m.gloss = 0.7;
  m.box(-20, -1, -11, 2, 14, 30, TIN, 0.3);
  m.box(11, -1, 20, 2, 14, 30, TIN, 0.3);
  m.box(-3.4, -1, 3.4, 1, 14, 34, TIN, 0.3);
  m.gloss = 0.5;
  m.box(-13, 0, 13, 2.6, 38, 60, DIE, 0.3);
  m.gloss = 0.9;
  m.box(-11.5, 2.6, 11.5, 3, 42.5, 58.5, ALU);
  m.box(-11.5, 2.6, -6, 3, 39, 41.6, ALU);
  const wire = (r: number, ...ps: V3[]): void => m.tube(ps, r, ALU);
  for (const d of [-3, 3])
    wire(1.5, [3 + d, 3, 50 - d], [8 + d, 12, 45], [14 + d * 0.6, 9, 36], [15.5 + d * 0.5, 2.4, 27]);
  wire(0.8, [-9, 3, 40.4], [-12, 9, 39], [-15, 7, 34], [-15.5, 2.4, 27]);
  /* 樹脂は横へ離れる */
  m.gloss = 0.3;
  m.box(-30 + lift, 0.5, 30 + lift, 16, 17, 64, BLACK, 1.6);
  return {
    chip: [0, 3 / KY, 50],
    tags: [
      { s: '樹脂', at: [lift * 1.32, 0, 84], to: [lift + 12, 16 / KY, 58], an: 'l' },
      { s: 'チップ', at: [-48, 0, 62], to: [-10, 3, 55], an: 'r' },
      { s: '放熱板（ドレイン）', at: [38, 0, 108], to: [26, 1, 86], an: 'l' },
      { s: 'アルミ線', at: [-44, 10, 34], to: [-12, 8, 38], an: 'r' },
      { s: 'ゲート', at: [-34, 50 / KY, 0], to: [-16, 40 / KY, 3], an: 'r' },
      { s: 'ドレイン', at: [-26, 68 / KY, 0], to: [0, 44 / KY, 3], an: 'r' },
      { s: 'ソース', at: [36, 54 / KY, 0], to: [16, 40 / KY, 3], an: 'l' },
    ],
  };
}
/** 14 本足の IC の中 */
function cmos(m: Mesh, lift: number): Big {
  const xs = Array.from({ length: 7 }, (_, k) => (k - 3) * 15);
  m.gloss = 0.7;
  for (const x of xs)
    for (const s of [-1, 1]) {
      m.box(x - 3.2, Math.min(s * 26, s * 36), x + 3.2, Math.max(s * 26, s * 36), 13, 15, TIN);
      m.box(x - 2.2, Math.min(s * 35, s * 37.5), x + 2.2, Math.max(s * 35, s * 37.5), -0.5, 15, TIN);
      const a = x * 0.42;
      m.tube(
        [
          [x, s * 27, 15.6],
          [(x + a) / 2, s * 19, 15.6],
          [a, s * 13, 15.6],
        ],
        1.5,
        FRAME,
      );
      m.tube(
        [
          [a * 0.34, s * 5, 18.4],
          [a * 0.62, s * 9, 21],
          [a, s * 13, 16.8],
        ],
        0.5,
        GOLD,
      );
    }
  m.gloss = 0.3;
  m.box(-54, -27, 54, 27, 4, 13.6, BLACK, 1.2);
  m.gloss = 0.7;
  m.box(-12, -9, 12, 9, 13.6, 15.4, FRAME, 0.2);
  m.gloss = 0.5;
  m.box(-8, -6, 8, 6, 15.4, 18, DIE, 0.2);
  m.gloss = 0.9;
  for (const x of [-4.5, 0, 4.5])
    for (const s of [-1, 1]) m.box(x - 1.6, s * 2.6 - 1.4, x + 1.6, s * 2.6 + 1.4, 18, 18.2, '#9fb9cf');
  m.gloss = 0.3;
  m.box(-54, -27, 54, 27, 14.4 + lift, 25 + lift, BLACK, 1.6);
  m.gloss = 0;
  m.disc(-44, 14, 25.1 + lift, 3, '#14171a', 20, true);
  return {
    chip: [0, 0, 18],
    tags: [
      { s: '樹脂', at: [74, -14, 20 + lift], to: [52, 0, 18 + lift], an: 'l' },
      { s: 'チップ', at: [72, 8, 18], to: [6, 2, 18], an: 'l' },
      { s: '金線', at: [-72, 6, 18], to: [-9, 8, 19], an: 'r' },
      { s: 'リードフレーム', at: [70, 34, 8], to: [38, 20, 15.6], an: 'l' },
    ],
  };
}
/** 種類 id の部品を b に置く。t は分解の程度（0〜1） */
export function big(b: Parts, id: RealId, t: number, wide: boolean): Big {
  const e = t * t * (3 - 2 * t),
    m = b.solid,
    lift = e * (id === 'cmos' ? 34 : id === 'power' ? 78 : 42),
    r = id === 'power' ? power(m, lift) : id === 'cmos' ? cmos(m, lift) : small(m, lift);
  if (id !== 'cmos') {
    const xs = id === 'power' ? [-16, 0, 16] : [-15, 0, 15];
    for (const x of xs) b.hole(x, 46 / KY);
  }
  if (wide) return r;
  /* 狭い幅では、文字を部品に寄せる */
  return {
    ...r,
    tags: r.tags.map((q) => {
      const s = q.s === '放熱板（ドレイン）' ? '放熱板' : q.s,
        k = id === 'cmos' ? 0.86 : 0.94;
      return { ...q, s, at: [q.at[0] * k, q.at[1], q.at[2]] as const };
    }),
  };
}
