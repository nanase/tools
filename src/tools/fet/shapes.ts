/** このページだけの部品の形。座標は世界の座標で、基板の表が Z = 0 */
import { TIN } from '@lib/circuit/board/parts';
import { resin } from '@lib/circuit/board/shapes';
import type { Mesh, V3 } from '@lib/gfx/mesh';

const P_TYPE = '#e2884a',
  N_TYPE = '#3f9ccb',
  OXIDE = '#e7e2cf',
  /** 樹脂を切り開いた面 */
  CUT = '#4a5159';
export const GOLD = '#d8b866',
  /** 樹脂 */
  BLACK = '#2b2f34';
/** チップの手前の面の中心と、幅の半分 */
export interface Chip {
  c: V3;
  w: number;
}
/** 立てた電力用の FET（TO-220）。金属の放熱板が奥を向く */
export function to220(m: Mesh, x: number, y: number, base: 1 | -1, pad: number, leg: number): void {
  const foot = (...ps: V3[]): void => m.tube(ps, 1.5, TIN);
  m.gloss = 0.7;
  for (const s of [-1, 1])
    foot(
      [x, y + s * 5.5, 12],
      [x, y + s * 5.5, 4],
      [x, y + s * 8, 2],
      [x, y + s * (pad - 2), 1.8],
      [x, y + s * pad, -0.5],
    );
  foot([x, y, 12], [x, y, 4], [x + base * 3, y, 2], [x + base * (leg - 2), y, 1.8], [x + base * leg, y, -0.5]);
  /* 放熱板は右、樹脂は左（文字の面） */
  const q = -base;
  m.gloss = 0.75;
  m.box(Math.min(x + q * 3.4, x + q * 6), y - 12, Math.max(x + q * 3.4, x + q * 6), y + 12, 12, 52, '#b9c1c7', 0.5);
  m.gloss = 0.3;
  m.box(Math.min(x - q * 5.5, x + q * 3.4), y - 12, Math.max(x - q * 5.5, x + q * 3.4), y + 12, 11, 36, BLACK, 0.8);
}
/** 切り開いた FET。左がソース、奥がゲート、右がドレイン */
export function slit(m: Mesh, x: number, y: number, ch: 'n' | 'p', pad: number, back: number): Chip {
  const [N, P] = ch === 'n' ? [N_TYPE, P_TYPE] : [P_TYPE, N_TYPE];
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
  m.gloss = 0.7;
  m.box(x - 12, y - 6, x + 12, y + 8, 14, 16.4, TIN);
  m.box(x - 19, y - 2, x - 15, y + 2, 8, 27, TIN);
  m.box(x + 15, y - 2, x + 19, y + 2, 8, 27, TIN);
  m.box(x - 3, y - 6.6, x + 3, y - 4.6, 12, 38, TIN);
  /* チップ。手前の面に、下の拡大図と同じ断面が見える */
  const half = 11,
    front = y + 7,
    [z0, z1] = [16.4, 27],
    layer = (x0: number, x1: number, z: number, c: string): void => {
      const f = front + 0.08,
        t = z1 + 0.08;
      m.quad([x0, f, z], [x1, f, z], [x1, f, t], [x0, f, t], c, [0, 1, 0]);
      m.quad([x0, f, t], [x1, f, t], [x1, y - 4.5, t], [x0, y - 4.5, t], c, [0, 0, 1]);
    };
  const bond = (...ps: V3[]): void => m.tube(ps, 0.85, GOLD);
  m.gloss = 0.5;
  m.box(x - half, y - 6, x + half, front, z0, z1, P);
  layer(x - 9.6, x - 4, 22.5, N);
  layer(x + 4, x + 9.6, 22.5, N);
  m.box(x - 4.6, y - 4.5, x + 4.6, front, z1, z1 + 1.1, OXIDE);
  m.gloss = 0.9;
  m.box(x - 4.4, y - 4.5, x + 4.4, front, z1 + 1.1, z1 + 3.4, GOLD);
  for (const s of [-1, 1]) m.box(x + s * 7 - 1.9, y - 4.5, x + s * 7 + 1.9, front, z1, z1 + 1.8, GOLD);
  for (const s of [-1, 1])
    bond(
      [x + s * 17, y, 26.5],
      [x + s * 15.5, y, 32],
      [x + s * 11, y, 34],
      [x + s * 7.5, y + 1, 32],
      [x + s * 7, y + 1, z1 + 2],
    );
  bond([x, y - 5, 37.5], [x, y - 3, 40], [x, y - 0.6, 38], [x, y + 0.6, z1 + 3.5]);
  return { c: [x, front, 23.5], w: half };
}
/** 上を向いたモータ */
export function motor(m: Mesh, x: number, y: number, half: number): void {
  m.gloss = 0.7;
  for (const s of [-1, 1])
    m.tube(
      [
        [x, y + s * 12, 4],
        [x, y + s * (half - 2), 2.4],
        [x, y + s * half, -0.5],
      ],
      1.4,
      TIN,
    );
  m.gloss = 0.75;
  m.spin(
    [x, y, 0],
    'z',
    [
      [1, 14, '#e9eef2'],
      [6, 14.4, '#e9eef2'],
      [6.2, 15, '#aeb7be'],
      [27, 15, '#aeb7be'],
      [28.5, 13.6, '#aeb7be'],
      [28.5, 4.6, '#aeb7be'],
      [30, 4.4, '#c8d0d6'],
      [30, 1.2, '#c8d0d6'],
      [36, 1.2, '#e3e8ec'],
      [36, 0, '#e3e8ec'],
    ],
    36,
  );
}
/** 3 枚羽根のファン */
export function fan(m: Mesh, x: number, y: number): void {
  m.gloss = 0.5;
  m.spin([x, y, 0], 'z', [
    [32, 3.8, '#f2823f'],
    [37.5, 3.8, '#f2823f'],
    [39, 2.6, '#f2823f'],
    [39, 0, '#f2823f'],
  ]);
  for (let n = 0; n < 3; n++) {
    const a0 = (n / 3) * Math.PI * 2,
      at = (r: number, a: number, z: number): V3 => [x + r * Math.cos(a0 + a), y + r * Math.sin(a0 + a), z];
    for (let k = 0; k < 7; k++) {
      const r = (q: number): number => 3 + (q / 7) * 25,
        w = (q: number): number => 0.3 + 0.28 * Math.sin((q / 7) * 2.6),
        [r0, r1, w0, w1] = [r(k), r(k + 1), w(k), w(k + 1)];
      m.quad(at(r0, -w0, 33.4), at(r1, -w1, 33.4), at(r1, w1, 37), at(r0, w0, 37), '#f6a267', [0.1, 0.2, 0.96]);
      m.quad(at(r0, w0, 37), at(r1, w1, 37), at(r1, -w1, 33.4), at(r0, -w0, 33.4), '#c96c34', [0, 0, -1]);
    }
  }
}
/** 電子機器の電源のランプ */
export function pilot(m: Mesh, x: number, y: number): void {
  m.gloss = 1;
  m.spin([x, y, 0], 'z', [
    [11.8, 3.4, '#1f5a33'],
    [13.6, 3.2, '#1f5a33'],
    [14.8, 1.8, '#1f5a33'],
    [15.1, 0, '#1f5a33'],
  ]);
}
