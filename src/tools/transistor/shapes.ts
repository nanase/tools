/** このページだけで使う部品の形。座標は世界の座標で、基板の表が Z = 0 */
import { TIN } from '@lib/circuit/board/parts';
import { resin } from '@lib/circuit/board/shapes';
import type { Mesh, V3 } from '@lib/gfx/mesh';
import type { Pol } from './bjt';

const P_TYPE = '#e2884a',
  N_TYPE = '#3f9ccb',
  CUT = '#4a5159',
  GOLD = '#d8b866',
  SKIN = '#e8b48c',
  NAIL = '#f6d6c4',
  IVORY = '#e6e2d8',
  MESH = '#24282c';

/**
 * 立てたトランジスタ（TO-92）。平らな面は、エミッタが手前（e = 1）なら右、奥なら左を向く。
 * 足は奥と手前が pad、ベースは base の側へ leg だけ曲げて穴に入れる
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

/** 切り開いたトランジスタの、断面が見える面の中央と、その幅の半分 */
export interface Chip {
  c: V3;
  w: number;
}
/** 切り開いた大きなトランジスタ。左がエミッタ、奥がベース、右がコレクタ。pad は左右の穴、back は奥の穴までの長さ */
export function opened(m: Mesh, x: number, y: number, pol: Pol, pad: number, back: number): Chip {
  const [N, P] = pol === 'npn' ? [N_TYPE, P_TYPE] : [P_TYPE, N_TYPE];
  m.gloss = 0.7;
  for (const s of [-1, 1])
    m.tube(
      [
        [x + s * 15, y, 8],
        [x + s * 15, y, 2.6],
        [x + s * 18, y, 2],
        [x + s * (pad - 2), y, 2],
        [x + s * pad, y, -0.5],
      ],
      2,
      TIN,
    );
  m.tube(
    [
      [x, y - 12, 8],
      [x, y - 12, 2.6],
      [x, y - 15, 2],
      [x, y - back + 2, 2],
      [x, y - back, -0.5],
    ],
    2,
    TIN,
  );
  /* 下と奥に残した樹脂と、その切り口 */
  resin(m, x, y, 24, 2, 12);
  resin(m, x, y - 8, 23, 12, 48, -0.05);
  m.gloss = 0.25;
  m.quad(
    [x - 22.9, y - 6.8, 12],
    [x + 22.9, y - 6.8, 12],
    [x + 22.9, y - 6.8, 48],
    [x - 22.9, y - 6.8, 48],
    CUT,
    [0, 1, 0],
  );
  /* チップを載せる台と、エミッタとベースの足の先 */
  m.gloss = 0.7;
  m.box(x - 10, y - 6, x + 17, y + 8, 14, 16.4, TIN);
  m.box(x + 13, y - 2, x + 17, y + 2, 8, 14, TIN);
  m.box(x - 19, y - 2, x - 14.5, y + 2, 8, 27, TIN);
  m.box(x + 6, y - 6.6, x + 12, y - 4.6, 12, 38, TIN);
  /* チップ。手前の面に、下の拡大図と同じ断面が見える */
  const cx = x + 1.5,
    half = 10.5,
    front = y + 7,
    [z0, z1] = [16.4, 28],
    layer = (x0: number, x1: number, z: number, y0: number, c: string, lift: number): void => {
      const f = front + lift,
        t = z1 + lift;
      m.quad([x0, f, z], [x1, f, z], [x1, f, t], [x0, f, t], c, [0, 1, 0]);
      m.quad([x0, f, t], [x1, f, t], [x1, y0, t], [x0, y0, t], c, [0, 0, 1]);
    };
  m.gloss = 0.5;
  m.box(cx - half, y - 6, cx + half, front, z0, z1, N);
  layer(cx - 9, cx + 9, 22, y - 4.8, P, 0.06);
  layer(cx - 6.8, cx + 2.6, 25, y - 3, N, 0.12);
  /* 足とチップをつなぐ金の線 */
  m.gloss = 0.9;
  const bond = (...ps: V3[]): void => m.tube(ps, 0.85, GOLD);
  bond([x - 16.8, y, 26.5], [x - 15.5, y, 32], [x - 10, y, 34], [cx - 3.6, y + 1, 31.5], [cx - 2.1, y + 1, z1 + 0.3]);
  bond([x + 9, y - 5, 37.5], [x + 9.2, y - 3.4, 40], [x + 9, y - 0.6, 38], [cx + 6, y + 1.4, z1 + 0.3]);
  return { c: [cx, front, 22.4], w: half };
}

/** 触れる 2 枚の金属板 */
export function plates(m: Mesh, x: number, y: number): void {
  m.gloss = 0.9;
  m.box(x - 17, y - 15, x - 2, y + 15, 0.4, 3, GOLD, 0.5);
  m.box(x + 2, y - 15, x + 17, y + 15, 0.4, 3, GOLD, 0.5);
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
/** ほかの線をまたぐ被覆線 */
export function jumper(m: Mesh, x0: number, x1: number, y: number): void {
  m.gloss = 0.5;
  m.tube(
    [
      [x0, y, -0.5],
      [x0, y, 6],
      [x0 + 3, y, 9.5],
      [x1 - 3, y, 9.5],
      [x1, y, 6],
      [x1, y, -0.5],
    ],
    1.7,
    '#e9edf0',
  );
}
