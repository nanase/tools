/** このページだけの部品の形。座標は世界の座標で、基板の表が Z = 0。p 型と n 型の色は拡大図にそろえる */
import { lead, TIN } from '@lib/circuit/board/parts';
import { type DiodeKind, legs, resin } from '@lib/circuit/board/shapes';
import type { Mesh, V3 } from '@lib/gfx/mesh';

const P_TYPE = '#e2884a',
  N_TYPE = '#3f9ccb',
  METAL = '#d3d9de',
  BLACK = '#23272c',
  CUT = '#4a5159',
  STEEL = '#aeb7be',
  COPPER = '#c07a43',
  GOLD = '#c8ad6c',
  BASE = '#343b43',
  BOBBIN = '#e8e2d2';

/* ---------- 切り開いたダイオード ---------- */
/** チップの中央と、横の半分の幅。拡大図の円を置く所 */
export interface Chip {
  c: V3;
  w: number;
}
interface Turn {
  axis: 'x' | 'z';
  /** 残す角度の範囲 [rad] */
  from: number;
  to: number;
  c: string;
  /** 内側の面 */
  inside?: boolean;
}
/** 回した形の一部だけの面。prof は [軸の位置, 半径] */
function shell(
  m: Mesh,
  o: V3,
  prof: readonly (readonly [number, number])[],
  { axis, from, to, c, inside }: Turn,
): void {
  const n = 40,
    f = inside ? -1 : 1,
    /** 軸の向き t と、角度 a の向きの半径 r の点 */
    put = (t: number, r: number, a: number): V3 =>
      axis === 'x' ? [t, r * Math.cos(a), r * Math.sin(a)] : [r * Math.cos(a), r * Math.sin(a), t],
    at = (t: number, r: number, a: number): V3 => {
      const p = put(t, r, a);
      return [o[0] + p[0], o[1] + p[1], o[2] + p[2]];
    };
  for (let k = 0; k + 1 < prof.length; k++) {
    const [t0, r0] = prof[k],
      [t1, r1] = prof[k + 1],
      l = Math.hypot(t1 - t0, r1 - r0) || 1,
      [u, w] = [(-f * (r1 - r0)) / l, (f * (t1 - t0)) / l];
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / n,
        b = from + ((to - from) * (i + 1)) / n,
        [na, nb] = [put(u, w, a), put(u, w, b)];
      m.tri(at(t0, r0, a), at(t0, r0, b), at(t1, r1, b), na, nb, nb, c);
      m.tri(at(t0, r0, a), at(t1, r1, b), at(t1, r1, a), na, nb, na, c);
    }
  }
}
/** 上の手前を切り取った、寝かせたダイオード。左が陽極 */
export function lying(m: Mesh, x: number, y: number, pad: number, kind: DiodeKind, H: number, R: number): Chip {
  const z = R + 2,
    o: V3 = [x, y, z],
    zd = kind === 'zd',
    /* チップの半分の厚さと半径 */
    w = R * 0.34 + 1.4,
    r = R * 0.72,
    open = { axis: 'x', from: 1.75, to: Math.PI * 2 - 0.22 } as const;
  for (const s of [-1, 1]) lead(m, x, y, z, 'h', s * H, s * pad, 2.1);
  m.gloss = zd ? 0.9 : 0.4;
  shell(
    m,
    o,
    [
      [-H, 0],
      [-H, R * 0.92],
      [1.4 - H, R],
      [H - 1.4, R],
      [H, R * 0.92],
      [H, 0],
    ],
    { ...open, c: zd ? '#d9763a' : BLACK },
  );
  /* 陰極の線 */
  m.gloss = 0.4;
  shell(
    m,
    o,
    [
      [H * 0.6, R + 0.25],
      [H * 0.8, R + 0.25],
    ],
    { ...open, c: zd ? '#1b1d20' : '#dfe4e8' },
  );
  shell(
    m,
    o,
    [
      [0.2 - H, 0],
      [0.2 - H, R - 0.4],
      [H - 0.2, R - 0.4],
      [H - 0.2, 0],
    ],
    { ...open, c: CUT, inside: true },
  );
  /* 電極 */
  const c = zd ? COPPER : '#b9c1c7';
  m.gloss = 0.7;
  m.spin(o, 'x', [
    [-H - 1, 2.1, c],
    [-H * 0.62, 2.1, c],
    [-H * 0.62, r * 0.8, c],
    [-w, r * 0.8, c],
    [-w, 0, c],
  ]);
  m.spin(o, 'x', [
    [w, 0, c],
    [w, r * 0.8, c],
    [H * 0.62, r * 0.8, c],
    [H * 0.62, 2.1, c],
    [H + 1, 2.1, c],
  ]);
  /* チップ */
  const p = kind === 'sb' ? METAL : P_TYPE;
  m.gloss = 0.5;
  m.spin(
    o,
    'x',
    [
      [-w, 0, p],
      [-w, r, p],
      [0, r, N_TYPE],
      [w, r, N_TYPE],
      [w, 0, N_TYPE],
    ],
    32,
  );
  return { c: o, w };
}
/** 手前を切り取った、立ったダイオード。p 型が上で、左の足が p 型につながる */
export function upright(m: Mesh, glass: Mesh, x: number, y: number, pad: number, kind: 'ph' | 'vc'): Chip {
  legs(m, x, y, 'h', 15, pad, 2);
  const chip = (z: number, cx: number): Chip => {
    m.gloss = 0.5;
    m.box(cx - 9, y - 7, cx + 9, y + 7, z, z + 7, N_TYPE);
    m.box(cx - 9, y - 7, cx + 9, y + 7, z + 7, z + 11, P_TYPE);
    m.gloss = 0.8;
    m.tube(
      [
        [x - 15, y, z + 9],
        [x - 14.4, y, z + 15],
        [x - 11, y, z + 17.5],
        [cx - 6, y, z + 15],
        [cx - 4.5, y, z + 11],
      ],
      0.8,
      GOLD,
    );
    return { c: [cx, y, z + 7], w: 9 };
  };
  if (kind === 'ph') {
    const H = 36,
      open = { axis: 'z', from: Math.PI * 0.86, to: Math.PI * 2.14 } as const,
      o: V3 = [x, y, 0];
    m.gloss = 0.7;
    m.spin(
      o,
      'z',
      [
        [2.4, 25, GOLD],
        [5.6, 25, GOLD],
        [5.6, 0, GOLD],
      ],
      44,
    );
    shell(
      m,
      o,
      [
        [5.6, 22],
        [H - 1.6, 22],
        [H, 20.4],
        [H, 15],
      ],
      { ...open, c: STEEL },
    );
    m.gloss = 0.3;
    shell(
      m,
      o,
      [
        [5.6, 20.6],
        [H - 1.2, 20.6],
      ],
      { ...open, c: '#7d8790', inside: true },
    );
    glass.gloss = 1;
    glass.disc(x, y, H - 0.4, 15.6, '#bfe3f2', 36, true);
    m.gloss = 0.6;
    m.spin(
      [x - 15, y, 0],
      'z',
      [
        [5.6, 3.6, '#2d3338'],
        [6.6, 3.6, '#2d3338'],
        [6.6, 1.7, TIN],
        [17, 1.7, TIN],
        [17, 0, TIN],
      ],
      16,
    );
    return chip(5.6, x + 1.5);
  }
  resin(m, x, y, 24, 2, 12);
  /* 奥に残した樹脂 */
  resin(m, x, y - 7, 22, 12, 46, -0.05);
  m.gloss = 0.25;
  m.quad([x - 21.9, y - 6, 12], [x + 21.9, y - 6, 12], [x + 21.9, y - 6, 46], [x - 21.9, y - 6, 46], CUT);
  m.gloss = 0.7;
  m.box(x - 8, y - 6, x + 17, y + 8, 14, 16.4, TIN);
  m.box(x + 13, y - 2, x + 17, y + 2, 8, 14, TIN);
  m.box(x - 17, y - 2, x - 13, y + 2, 8, 25, TIN);
  return chip(16.4, x + 2);
}

/* ---------- 回路例の部品 ---------- */
/** リレーの鉄片の軸の高さと、中央から奥へのずれ */
export const RELAY = { pivot: 33, back: 13 };
/** リレー。鉄片は動くので別の部品にする */
export function relay(m: Mesh, arm: Mesh, x: number, y: number): void {
  const { pivot } = RELAY;
  m.gloss = 0.3;
  m.box(x - 14, y - 16, x + 14, y + 14, 0.5, 4, BASE, 0.6);
  m.gloss = 0.7;
  m.box(x - 9, y - 15, x + 9, y - 12, 4, pivot, STEEL, 0.3);
  m.spin(
    [x, y, 0],
    'z',
    [
      [4, 11, BOBBIN],
      [6, 11, BOBBIN],
      ...Array.from({ length: 19 }, (_, i) => [6 + i, i % 2 ? 9.6 : 9, COPPER] as const),
      [24, 11, BOBBIN],
      [26, 11, BOBBIN],
      [26, 3.6, STEEL],
      [30, 3.6, STEEL],
      [30, 0, STEEL],
    ],
    32,
  );
  arm.gloss = 0.7;
  arm.box(x - 8, y - 15, x + 8, y + 12, pivot, pivot + 2.4, '#c9d0d5', 0.3);
}
/** 空心コイル。軸は奥から手前。pad は穴の位置、h は巻いた所の半分の長さ、r は半径 */
export function spring(m: Mesh, x: number, y: number, pad: number, h: number, r: number): void {
  const turns = 7,
    n = turns * 16,
    z = r + 1.6,
    coil = Array.from({ length: n + 1 }, (_, i): V3 => {
      const a = -Math.PI / 2 + (i / 16) * Math.PI * 2;
      return [x + r * Math.cos(a), y - h + (2 * h * i) / n, z + r * Math.sin(a)];
    });
  m.gloss = 0.8;
  m.tube(
    [
      [x, y - pad, -0.5],
      [x, y - pad, 2],
      [x, y - h - 3, 3],
      ...coil,
      [x, y + h + 3, 3],
      [x, y + pad, 2],
      [x, y + pad, -0.5],
    ],
    1.35,
    COPPER,
    7,
  );
}
/** アンテナの高さ */
export const MAST = 62;
export function antenna(m: Mesh, x: number, y: number): void {
  m.gloss = 0.4;
  m.spin(
    [x, y, 0],
    'z',
    [
      [0, 6, BASE],
      [5, 5, BASE],
      [5, 0, BASE],
    ],
    24,
  );
  m.gloss = 0.8;
  m.tube(
    [
      [x, y, 4],
      [x, y, MAST],
    ],
    1.2,
    TIN,
  );
  m.spin(
    [x, y, MAST],
    'z',
    [
      [-2.6, 0, TIN],
      [-1.8, 1.9, TIN],
      [0, 2.6, TIN],
      [1.8, 1.9, TIN],
      [2.6, 0, TIN],
    ],
    16,
  );
}
