/**
 * 部品の図で使う部品の形: ダイオード・立てたトランジスタ・豆電球・乾電池・電源装置・切り替えスイッチ・電流計・スピーカ・イヤホン・
 * 白い LED・金属板と指。トランジスタと、金属板と指はページの部品が置き、ほかは kit.ts の Kit が置く。
 * 座標は parts.ts と同じ世界の座標で、基板の表が Z = 0
 */
import type { Mesh, V3 } from '@lib/gfx/mesh';
import { boneOf } from '@lib/gfx/turned';
import { body, type Dir, KNOB, lead, TIN } from './parts';

/** ダイオードの種類: 整流用・ショットキー・ツェナー・フォト・可変容量 */
export type DiodeKind = 'pn' | 'sb' | 'zd' | 'ph' | 'vc';
const BLACK = '#23272c',
  STEEL = '#aeb7be',
  BRASS = '#d8b257',
  GOLD = '#c8ad6c',
  BASE = '#343b43';

/* ---------- ダイオード ---------- */
/** 寝かせたダイオード。k は陰極（色の線）の側で、1 が手前か右 */
export function axial(m: Mesh, x: number, y: number, dir: Dir, pad: number, k: 1 | -1, kind: DiodeKind): void {
  const H = 13,
    R = 6.6,
    z = R + 1.2;
  for (const s of [-1, 1]) lead(m, x, y, z, dir, s * H, s * pad);
  if (kind === 'zd') {
    m.gloss = 0.9;
    body(m, [x, y, z], dir, boneOf(H, R, R, R * 0.8, H, 1.2), H + 1.5, '#d9763a', [
      [k * H * 0.62, H * 0.3, '#1b1d20'],
      [-k * H * 0.12, H * 0.9, '#b6532a'],
    ]);
    return;
  }
  m.gloss = 0.35;
  const rho = (t: number) => (Math.abs(t) > H ? 0 : Math.abs(t) > H - 0.9 ? R * 0.9 : R);
  body(m, [x, y, z], dir, rho, H + 0.4, BLACK, [[k * H * 0.66, H * 0.26, '#dfe4e8']]);
}
/** 窓のある金属の缶のフォトダイオード。足は legs が作る */
export function can(m: Mesh, x: number, y: number): void {
  m.gloss = 0.7;
  m.spin(
    [x, y, 0],
    'z',
    [
      [1.5, 12.6, GOLD],
      [3.4, 12.6, GOLD],
      [3.4, 11, STEEL],
      [12.4, 11, STEEL],
      [13.2, 10.2, STEEL],
      [13.2, 8.2, '#15293c'],
      [12.4, 8, '#15293c'],
      [12.4, 0, '#15293c'],
    ],
    36,
  );
  m.gloss = 0.6;
  m.box(x - 4, y - 4.6, x + 4, y + 4.6, 12.3, 12.9, '#3d6f97');
}
/** 上から見て D の形の樹脂。cut は中心から平らな面までの長さ（半径に対する割合）、face は平らな面の向き [rad]（右が 0、手前が π/2） */
export function resin(
  m: Mesh,
  x: number,
  y: number,
  r: number,
  z0: number,
  z1: number,
  cut = 0.55,
  face = Math.PI / 2,
): void {
  m.gloss = 0.35;
  const ps: [number, number][] = [],
    a0 = Math.asin(cut),
    up: V3 = [0, 0, 1];
  for (let i = 22; i >= 0; i--) {
    const a = a0 - ((Math.PI + 2 * a0) * i) / 22 + (face - Math.PI / 2);
    ps.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  ps.forEach((p, i) => {
    const q = ps[(i + 1) % ps.length] as [number, number];
    m.quad([...p, z0], [...q, z0], [...q, z1], [...p, z1], BLACK);
    m.tri([x, y, z1], [...p, z1], [...q, z1], up, up, up, BLACK);
  });
}
/** 立った部品の 2 本の足: 本体の下の from から、pad の穴へ */
export function legs(m: Mesh, x: number, y: number, dir: Dir, from: number, pad: number, r = 1.15): void {
  m.gloss = 0.7;
  for (const s of [-1, 1]) {
    const p = (d: number, z: number): V3 => (dir === 'h' ? [x + s * d, y, z] : [x, y + s * d, z]);
    m.tube([p(from, 4), p(from, 2.2), p(from + 2, 1.4), p(pad - 2, 1.4), p(pad, 0.8), p(pad, -0.5)], r, TIN);
  }
}

/* ---------- 豆電球 ---------- */
export const BULB_Z = 29;
/** 豆電球。透けるガラスと光るフィラメントは、別の部品として作る */
export function bulb(m: Mesh, glass: Mesh, wire: Mesh, x: number, y: number): void {
  m.gloss = 0.35;
  m.spin(
    [x, y, 0],
    'z',
    [
      [0.5, 14, BASE],
      [5, 14, BASE],
      [6, 13, BASE],
      [6, 8, BASE],
      [8, 8, BASE],
      [8, 0, BASE],
    ],
    32,
  );
  m.gloss = 0.7;
  for (const s of [-1, 1]) {
    m.box(x - 3, y + s * 14 - 3.5, x + 3, y + s * 14 + 3.5, 0.5, 3.4, BRASS, 0.4);
    m.disc(x, y + s * 14.4, 3.6, 1.9, TIN, 14, true);
  }
  const screw: [number, number, string][] = [];
  for (let i = 0; i <= 8; i++) screw.push([8 + i, i % 2 ? 7.4 : 6.6, BRASS]);
  screw.push([16, 6, BRASS], [17.5, 5.4, '#c9ced2'], [17.5, 0, '#c9ced2']);
  m.spin([x, y, 0], 'z', screw, 28);
  for (const s of [-1, 1])
    m.tube(
      [
        [x + s * 2, y, 17],
        [x + s * 3, y, 22],
        [x + s * 5, y, BULB_Z],
      ],
      0.6,
      '#9aa4ac',
      6,
    );
  wire.gloss = 0.4;
  wire.tube(
    Array.from(
      { length: 21 },
      (_, i): V3 => [x - 5 + i * 0.5, y + Math.sin(i * 1.57) * 0.9, BULB_Z + Math.cos(i * 1.57) * 0.9],
    ),
    0.75,
    '#5d5148',
    6,
  );
  const c = '#dcebf5',
    g: [number, number, string][] = [
      [17, 6, c],
      [19.5, 7.4, c],
    ];
  for (let i = 0; i <= 14; i++) {
    const a = -0.86 + ((Math.PI / 2 + 0.86) * i) / 14;
    g.push([BULB_Z + 1 + 12 * Math.sin(a), i === 14 ? 0 : 12 * Math.cos(a), c]);
  }
  glass.gloss = 1;
  glass.spin([x, y, 0], 'z', g, 36);
}

/* ---------- 電源 ---------- */
/** 軸に沿って d、横へ s だけ動いた点 */
const off = (x: number, y: number, dir: Dir, d: number, s: number, z: number): V3 =>
  dir === 'h' ? [x + d, y + s, z] : [x + s, y + d, z];
/** 箱。u は軸に沿う範囲、w は横の半分の幅 */
function slab(
  m: Mesh,
  x: number,
  y: number,
  dir: Dir,
  [u0, u1]: readonly [number, number],
  w: number,
  [z0, z1]: readonly [number, number],
  c: string,
  e = 0,
): void {
  if (dir === 'h') m.box(x + u0, y - w, x + u1, y + w, z0, z1, c, e);
  else m.box(x - w, y + u0, x + w, y + u1, z0, z1, c, e);
}
/** ＋ か − のマーク。最初の視点で、縦横が同じ長さに見える */
function sign(m: Mesh, [x, y, z]: V3, plus: boolean, c: string, r: number): void {
  m.gloss = 1;
  m.ribbon(
    [
      [x - r, y],
      [x + r, y],
    ],
    z,
    2.2,
    c,
  );
  if (plus)
    m.ribbon(
      [
        [x, y - r * 1.2],
        [x, y + r * 1.2],
      ],
      z,
      2.2,
      c,
    );
}
/** 乾電池の ＋（s = 1）と −（s = -1）のマークの、軸からのずれ。半回転すると入れ替わる向きに置く。横向きは、奥のマークが電池に隠れない分だけ離す */
export const markAt = (dir: Dir, s: number, R: number): number => -s * (R + (dir === 'h' ? 17 : 10));
/** 台に寝かせた円筒の乾電池を n 本つないだもの。H は台を除く本体の半分の長さ、pad は穴の位置、plus は ＋ の向き（1 が手前か右） */
export function cells(
  m: Mesh,
  x: number,
  y: number,
  dir: Dir,
  plus: 1 | -1,
  H: number,
  pad: number,
  n: number,
  R: number,
  marks: boolean,
): void {
  const z = R - 1,
    L = (2 * H - 4) / n,
    w = R + 3;
  m.gloss = 0.3;
  slab(m, x, y, dir, [-H - 3, H + 3], w, [0, 6], '#2b323a', 1);
  m.gloss = 0.7;
  for (const e of [-1, 1])
    m.tube(
      [
        off(x, y, dir, e * (H + 2), 0, z),
        off(x, y, dir, e * (H + 6), 0, z - 1),
        off(x, y, dir, e * pad, 0, 2),
        off(x, y, dir, e * pad, 0, -0.5),
      ],
      1.3,
      TIN,
    );
  m.gloss = 0.45;
  /* − の端から ＋ の端へ: [1 本の中の位置, 半径, 次の点までの色] */
  const cut: readonly (readonly [number, number, string])[] = [
    [0, 0, TIN],
    [0, R * 0.93, TIN],
    [0.05, R * 0.95, '#2a3037'],
    [0.07, R, '#2a3037'],
    [0.3, R, '#e0a53f'],
    [0.9, R, '#e0a53f'],
    [0.92, R * 0.9, TIN],
    [0.94, R * 0.42, TIN],
    [1, R * 0.42, TIN],
    [1, 0, TIN],
  ];
  /* spin は軸の小さいほうから描くので、＋ が奥か左なら並びを逆にする。色は区間に付くので、1 つずらす */
  const prof = plus > 0 ? cut : cut.map((_, i) => at(cut, cut.length - 1 - i));
  for (let i = 0; i < n; i++) {
    const c0 = plus * (i - n / 2) * L;
    m.spin(
      [x, y, z],
      dir === 'h' ? 'x' : 'y',
      prof.map(([t, r, c]) => [c0 + plus * t * L, r, c] as const),
      28,
    );
  }
  if (!marks) return;
  for (const s of [1, -1])
    sign(m, off(x, y, dir, s * plus * (H - 2), markAt(dir, s, R), 0.2), s > 0, s > 0 ? '#ff9d86' : '#dfe7ee', 4.6);
}
/** 逆向きに並べたときの i 番目の点。色は、その点から先の区間の色にする */
function at(cut: readonly (readonly [number, number, string])[], i: number): readonly [number, number, string] {
  const [t, r] = cut[i] as readonly [number, number, string];
  return [t, r, (cut[Math.max(0, i - 1)] as readonly [number, number, string])[2]];
}

export const SUPPLY_Z = 17;
/** 電源装置の幅の半分 */
export const SUPPLY_W = 27;
/** 電源装置。H は箱の半分の長さ、pad は穴の位置。直流は ＋ が赤・− が黒の端子で、交流はどちらも金色 */
export function supply(
  m: Mesh,
  x: number,
  y: number,
  dir: Dir,
  plus: 1 | -1,
  H: number,
  pad: number,
  ac: boolean,
): void {
  m.gloss = 0.35;
  slab(m, x, y, dir, [-H, H], SUPPLY_W, [0.5, SUPPLY_Z], '#aab4bc', 1.6);
  m.gloss = 0.15;
  slab(m, x, y, dir, [17 - H, H - 17], SUPPLY_W - 4, [SUPPLY_Z, SUPPLY_Z + 0.5], '#1c242c', 0.3);
  for (const s of [-1, 1]) {
    const pos = s === plus,
      c = ac ? BRASS : pos ? '#d8452f' : '#23282d',
      u = s * (H - 8.5);
    m.gloss = 0.7;
    slab(m, x, y, dir, s > 0 ? [H - 1, pad] : [-pad, 1 - H], 2.6, [0.6, 2.4], TIN, 0.3);
    m.gloss = 0.5;
    m.spin(
      off(x, y, dir, u, 0, SUPPLY_Z),
      'z',
      [
        [0, 6, c],
        [6, 6, c],
        [7, 5, c],
        [7, 2.2, TIN],
        [9, 2.2, TIN],
        [9, 0, TIN],
      ],
      24,
    );
    if (!ac) sign(m, off(x, y, dir, u, s * plus * -16, SUPPLY_Z + 0.2), pos, pos ? '#a92a17' : '#2a3037', 4.4);
  }
}

/* ---------- 切り替えスイッチ・電流計 ---------- */
/** 切り替えスイッチの台。中央 (x, y) が軸で、受けは左と奥。r は軸から受けまでの長さ */
export function leverBase(m: Mesh, x: number, y: number, r: number): void {
  m.gloss = 0.3;
  m.box(x - r - 8, y - 9, x + 9, y + 9, 0, 2.4, '#e9e4d8', 0.6);
  m.box(x - 9, y - r - 8, x + 9, y - 9, 0, 2.4, '#e9e4d8', 0.6);
  m.gloss = 0.7;
  for (const s of [-3.4, 3.4]) {
    m.box(x - r - 3, y + s - 1.1, x - r + 3, y + s + 1.1, 2.4, 9.5, BRASS, 0.3);
    m.box(x + s - 1.1, y - r - 3, x + s + 1.1, y - r + 3, 2.4, 9.5, BRASS, 0.3);
  }
}
/** 切り替えスイッチの刃。左を向いた形で作る */
export function lever(m: Mesh, x: number, y: number, r: number): void {
  m.gloss = 0.8;
  m.box(x - r - 4, y - 1.6, x + 2, y + 1.6, 5, 8.6, BRASS, 0.4);
  m.spin([x, y, 0], 'z', [
    [2.4, 5, BRASS],
    [10, 5, BRASS],
    [11.5, 3.6, TIN],
    [11.5, 0, TIN],
  ]);
  m.gloss = 0.35;
  m.spin(
    [x, y, 7],
    'x',
    [
      [-r - 18, 0, KNOB],
      [-r - 18, 3.6, KNOB],
      [-r - 5, 3.6, KNOB],
      [-r - 5, 0, KNOB],
    ],
    16,
  );
}

/** 電流計の本体の幅と奥行きの半分・高さ、軸の位置（中央から手前へ）、針の長さ */
const METER = { w: 31, h: 25, z: 13, pivot: 14, l: 27 };
/** 電流計の針が振り切れる角度 [rad] */
export const SWING = 0.86;
/** 針の軸の、本体の中央からの位置 */
export const PIVOT = METER.pivot;
/** 中央が 0 の電流計。針は needle が作る */
export function meter(m: Mesh, x: number, y: number, pad: number): void {
  const { w, h, z, pivot, l } = METER,
    INK = '#2a3037';
  for (const s of [-1, 1]) lead(m, x, y, 6, 'h', s * w, s * pad, 1.6);
  m.gloss = 0.35;
  m.box(x - w, y - h, x + w, y + h, 0.5, z, BASE, 1.6);
  m.gloss = 0.1;
  m.box(x - w + 4, y - h + 4, x + w - 4, y + h - 10, z, z + 0.4, '#f3efe2', 0.2);
  m.gloss = 1;
  const at = (t: number, r: number): [number, number] => {
    const a = t * SWING;
    return [x + r * Math.sin(a), y + pivot - r * Math.cos(a)];
  };
  m.ribbon(
    Array.from({ length: 21 }, (_, i) => at((i - 10) / 10, l + 1.5)),
    z + 0.5,
    0.9,
    INK,
    false,
  );
  for (let i = -5; i <= 5; i++) m.ribbon([at(i / 5, l + 1), at(i / 5, l + (i % 5 ? 4 : 6))], z + 0.5, 1.1, INK, false);
}
export function needle(m: Mesh, x: number, y: number): void {
  const { z, pivot, l } = METER,
    c = '#23282d';
  m.gloss = 0.3;
  m.box(x - 0.8, y + pivot - l - 1, x + 0.8, y + pivot, z + 1.4, z + 2.2, '#d8452f');
  m.spin([x, y + pivot, 0], 'z', [
    [z, 4.4, c],
    [z + 3, 4.4, c],
    [z + 3, 0, c],
  ]);
}

/* ---------- スピーカ・白い LED ---------- */
/** 上を向いたスピーカ */
export function speaker(m: Mesh, x: number, y: number): void {
  const RUBBER = '#15191d',
    CONE = '#4a5159';
  m.gloss = 0.4;
  m.spin(
    [x, y, 0],
    'z',
    [
      [1, 25, BASE],
      [7, 25, BASE],
      [8, 24, BASE],
      [8, 21.5, RUBBER],
      [9, 19.5, RUBBER],
      [7.6, 17.5, CONE],
      [3, 7, CONE],
      [3, 6.6, STEEL],
      [6, 5, STEEL],
      [7.2, 2.6, STEEL],
      [7.5, 0, STEEL],
    ],
    40,
  );
}
/** 照明用の白い LED の台と、光る部分 */
export function flash(m: Mesh, lamp: Mesh, x: number, y: number): void {
  const c = '#c9b75e';
  m.gloss = 0.3;
  m.box(x - 14, y - 15, x + 14, y + 15, 0.5, 5, '#dfe4e8', 0.8);
  lamp.gloss = 0.6;
  lamp.spin(
    [x, y, 0],
    'z',
    [
      [5, 10.5, c],
      [7, 10.5, c],
      [9.6, 8.6, c],
      [11.4, 5, c],
      [12, 0, c],
    ],
    32,
  );
}

/* ---------- トランジスタ・FET ---------- */
/**
 * 立てた 3 本足の部品（TO-92）。平らな面は、エミッタかソースが手前（e = 1）なら右、奥なら左を向く。
 * 足は奥と手前が pad、ベースかゲートは base の側へ leg だけ曲げて穴に入れる
 */
export function to92(m: Mesh, x: number, y: number, e: 1 | -1, base: 1 | -1, pad: number, leg: number): void {
  const foot = (...ps: V3[]): void => m.tube(ps, 1.15, TIN);
  m.gloss = 0.7;
  for (const s of [-1, 1])
    foot(
      [x, y + s * 5, 9],
      [x, y + s * 5, 3],
      [x, y + s * 7.5, 1.6],
      [x, y + s * (pad - 2), 1.4],
      [x, y + s * pad, -0.5],
    );
  foot([x, y, 9], [x, y, 3], [x + base * 3, y, 1.6], [x + base * (leg - 2), y, 1.4], [x + base * leg, y, -0.5]);
  resin(m, x, y, 10.5, 7, 29, 0.55, e > 0 ? 0 : Math.PI);
}

/* ---------- 金属板と指 ---------- */
const PLATE = '#d8b866',
  SKIN = '#e8b48c',
  NAIL = '#f6d6c4';
/** 触れる 2 枚の金属板 */
export function plates(m: Mesh, x: number, y: number): void {
  m.gloss = 0.9;
  m.box(x - 17, y - 15, x - 2, y + 15, 0.4, 3, PLATE, 0.5);
  m.box(x + 2, y - 15, x + 17, y + 15, 0.4, 3, PLATE, 0.5);
}
/** 金属板に載せた指 */
export function finger(m: Mesh, x: number, y: number): void {
  const tip = Array.from({ length: 9 }, (_, i): [number, number, string] => {
    const t = (i / 8) * (Math.PI / 2);
    return [-1 - 10 * Math.cos(t), 10.5 * Math.sin(t), SKIN];
  });
  m.gloss = 0.3;
  m.spin([x, y - 2, 13.4], 'y', [...tip, [10, 11, SKIN], [34, 11.6, SKIN], [58, 12, SKIN]], 26);
  /* 爪は指の丸みに沿わせる */
  const edge = Array.from({ length: 16 }, (_, i): [number, number] => {
      const a = (i / 8) * Math.PI;
      return [x + 5.6 * Math.cos(a), y + 1.5 + 7 * Math.sin(a)];
    }),
    lift = ([px, py]: readonly [number, number]): number =>
      13.6 + Math.sqrt(11 ** 2 - (px - x) ** 2) * (py < y - 3 ? 0.93 : 1),
    up: V3 = [0, 0.1, 0.99];
  m.gloss = 0.8;
  edge.forEach((p, i) => {
    const q = edge[(i + 1) % edge.length];
    m.tri([x, y + 1.5, 24.9], [...p, lift(p)], [...q, lift(q)], up, up, up, NAIL);
  });
}

/* ---------- イヤホン ---------- */
const IVORY = '#e6e2d8',
  MESH = '#24282c';
/** 上を向いたイヤホン。half は奥と手前の穴までの長さ */
export function earphone(m: Mesh, x: number, y: number, half: number): void {
  m.gloss = 0.7;
  for (const s of [-1, 1])
    m.tube(
      [
        [x, y + s * 6, 3],
        [x, y + s * (half - 2), 2.4],
        [x, y + s * half, -0.5],
      ],
      1.3,
      TIN,
    );
  m.gloss = 0.5;
  m.spin(
    [x, y, 0],
    'z',
    [
      [1, 11, '#b9b4a6'],
      [6, 11.6, IVORY],
      [10, 11.6, IVORY],
      [12, 10, IVORY],
      [13.5, 5.4, IVORY],
      [17, 4.4, IVORY],
      [23, 4, IVORY],
      [24.5, 5.2, IVORY],
      [27, 5.2, IVORY],
      [28.5, 3.8, IVORY],
      [28.5, 2, MESH],
      [27, 0, MESH],
    ],
    36,
  );
}
