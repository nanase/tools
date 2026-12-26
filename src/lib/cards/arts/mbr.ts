/** 可動橋: 2 枚の桁が塔のあいだで跳ね上がり、船が通って、閉じると車が渡る */
import { ease, mod, P, r1 } from '../draw';
export const loop = 6;
type V = readonly [number, number, number];
const T0 = 3.4,
  S = Math.sin(0.23),
  C = Math.cos(0.23),
  E = Math.sin(0.69),
  F = Math.cos(0.69),
  K = 0.95,
  CX = 60,
  CY = 36,
  /** 塔の中心・塔の半分の厚み・桁の長さと半分の幅・路面の高さ */
  TX = 24,
  TW = 3.4,
  HX = TX - TW,
  EX = 62,
  B = 4,
  Z = 6;
/** x が道、y が水路（奥が正）、z が高さ */
const to = ([x, y, z]: V): string => `${r1(CX + K * (x * C - y * S))} ${r1(CY - K * ((x * S + y * C) * E + z * F))}`;
const line = (...p: V[]): string => `M${p.map(to).join('L')}`,
  poly = (...p: V[]): string => `${line(...p)}Z`;
/** 後ろを隠し、薄く塗って縁を線で描く面 */
const face = (k: 'a' | 'b' | 'c', d: string, o: number, thin = ''): string =>
  P('hd', d) + P(`f${k}`, d, ` style="opacity:${o}"`) + P(k + thin, d);
const box = (
  k: 'a' | 'b' | 'c',
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  o: number,
  thin = '',
): string =>
  face(k, poly([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]), o + 0.12, thin) +
  face(k, poly([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]), o, thin) +
  face(k, poly([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]), o * 0.5, thin);
/** 塔は、道をまたぐ 2 本の脚と、屋根の載った上の部分。前の脚と上は車の上にもう一度描く */
const leg = (x: number, v: number): string => box('c', x - 2.5, x + 2.5, v - 1.1, v + 1.1, 3.6, 15, 0.12);
const base = (x: number): string => box('c', x - 5.2, x + 5.2, -7.6, 7.6, 0, 3.6, 0.1, ' t') + leg(x, 5);
const front = (x: number): string => {
  const a = x - TW,
    b = x + TW,
    w = 6,
    top = 23,
    e = 0.5,
    k: V = [x, 0, 33.6];
  return (
    leg(x, -5) +
    box('c', a, b, -w, w, 14, top, 0.16) +
    face('c', poly([a - e, w + e, top], [a - e, -w - e, top], k), 0.5) +
    face('c', poly([a - e, -w - e, top], [b + e, -w - e, top], k), 0.28)
  );
};
/** 桁。g は右が 1・左が -1、o は開いた角度 */
const leaf = (g: 1 | -1, o: number): string => {
  const c = Math.cos(o),
    s = Math.sin(o),
    q = (r: number, v: number, h: number): V => [g * (HX - r * c + h * s), v, Z + r * s + h * c],
    L = HX - 0.25,
    h = -2;
  const top =
      face('a', poly(q(0, -B, 0), q(L, -B, 0), q(L, B, 0), q(0, B, 0)), 0.16) +
      P('a t', line(q(1.5, 0, 0), q(L - 1.5, 0, 0)), ` opacity="${r1(1 - o)}" stroke-dasharray="2.4 2.4"`),
    under = face('a', poly(q(0, -B, h), q(L, -B, h), q(L, B, h), q(0, B, h)), 0.34),
    edge = face('a', poly(q(0, -B, h), q(L, -B, h), q(L, -B, 0), q(0, -B, 0)), 0.5);
  const tip = o > 0.2 ? face('a', poly(q(L, -B, h), q(L, B, h), q(L, B, 0), q(L, -B, 0)), 0.5) : '';
  return (g * s * S * F > c * E ? under : top) + tip + edge;
};
/** 道。塔の下を抜けて桁の付け根まで続く。岸の側の端は閉じない */
const road = (g: 1 | -1): string => {
  const q = (e: number, v: number, h: number): V => [g * (HX + (EX - HX) * e), v, Z + h],
    side = poly(q(0, -B, 0), q(1, -B, 0), q(1, -B, -2), q(0, -B, -2)),
    top = poly(q(0, -B, 0), q(1, -B, 0), q(1, B, 0), q(0, B, 0));
  return (
    P('hd', side + top) +
    P('fa', side, ' style="opacity:.32"') +
    P('fa', top, ' style="opacity:.16"') +
    P('a', line(q(1, -B, 0), q(0, -B, 0), q(0, B, 0), q(1, B, 0))) +
    P('a t', line(q(1, -B, -2), q(0, -B, -2), q(0, -B, 0))) +
    P('a t', line(q(1, 0, 0), q(0.06, 0, 0)), ' stroke-dasharray="2.4 2.4"')
  );
};
const bank = (a: number, b: number): string => {
  const n = Math.min(a, b),
    m = Math.max(a, b),
    v = 15;
  return (
    P('fc', poly([n, -v, 3], [m, -v, 3], [m, v, 3], [n, v, 3]), ' style="opacity:.16"') +
    P('c t', line([a, v, 3], [a, -v, 3]) + line([a, -v, 3], [b, -v, 3]))
  );
};
/** 船。手前（y の負）へ進む */
const ship = (y: number): string => {
  const n = 3.9,
    f = y - 14,
    r = y + 11,
    rail: V[] = [
      [0, f, 5],
      [n * 0.75, f + 5, 4.4],
      [n, f + 10, 4.2],
      [n, r, 4.2],
      [-n, r, 4.2],
      [-n, f + 10, 4.2],
      [-n * 0.75, f + 5, 4.4],
    ];
  const low = (p: V, k = 0.86): V => [p[0] * k, p[1] + (p[1] === f ? 1.6 : 0), 0];
  return (
    face('b', poly(rail[0], ...rail.slice(4).reverse(), low(rail[4]), low(rail[5]), low(rail[6]), low(rail[0])), 0.55) +
    face('b', poly(rail[0], rail[1], rail[2], low(rail[2]), low(rail[1]), low(rail[0])), 0.4) +
    face('b', poly(...rail), 0.16) +
    box('b', -2.6, 2.6, y - 1, y + 8, 4.2, 9.4, 0.14) +
    box('b', -1.2, 1.2, y + 3, y + 5.4, 9.4, 13.4, 0.5)
  );
};
export const art = (t: number): string => {
  const p = mod(t + T0, loop),
    o = (ease((p - 0.8) / 1.2) - ease((p - 4.55) / 1.15)) * 1.03,
    y = (3.36 - p) * 27,
    q = mod(p - 5.72, loop) / 1.05;
  const cx = q < 1 ? -66 + 132 * q : 999;
  const car = (): string => {
    const l = Math.max(-EX, cx - 3.2),
      m = Math.min(EX, cx + 3.2);
    return m - l < 0.3 ? '' : box('c', l, m, -2.6, 0.8, Z, Z + 2.8, 0.55, ' t') + (cx > 0 ? front(TX) : '');
  };
  const sea = [
    [7, 31],
    [-31, 19],
    [2, 14],
    [31, -14],
    [11, -17],
    [-9, -13],
  ]
    .map(([x, v], i) => {
      const d = Math.sin(((t * 2 + i) / loop) * 2 * Math.PI) * 1.2;
      return line([x - 2.4 + d, v, 0], [x + 2.4 + d, v, 0]);
    })
    .join('');
  return (
    P('b t', sea) +
    bank(40, EX) +
    bank(-40, -EX) +
    base(TX) +
    road(1) +
    front(TX) +
    leaf(1, o) +
    (y < 62 && y > -62 ? ship(y) : '') +
    base(-TX) +
    road(-1) +
    leaf(-1, o) +
    car() +
    front(-TX)
  );
};
