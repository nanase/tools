/* マウス: マウスパッドから浮かせたマウス。底のセンサが撮る範囲を四角の並びで描き、マウスと一緒に動かす */
import { mod, P, pl, r1, TAU } from '../draw';

/* 斜め上から見たマウス。長さは mm で、前（ケーブルの側）が −z、上が y */
type P3 = readonly [number, number, number];
type P2 = [number, number];
/** yaw は真横からの振れ、tilt は見下ろす角度 [rad] */
function view(yaw: number, tilt: number, s: number, ox: number, oy: number): (x: number, y: number, z: number) => P2 {
  const c = Math.cos(yaw),
    q = Math.sin(yaw),
    ct = Math.cos(tilt),
    st = Math.sin(tilt);
  return (x, y, z) => {
    const u = -z * c + x * q,
      d = z * q + x * c;
    return [ox + u * s, oy - (y * ct - d * st) * s];
  };
}
const L = 56,
  wide = (z: number): number => {
    const t = z / L;
    return (29.5 + 2.6 * Math.cos((t - 0.45) * 2.6)) * Math.max(0, 1 - Math.abs(t) ** 4.2) ** 0.34;
  };
const tall = (z: number): number => {
  const t = z / L;
  return (25 + 13 * Math.exp(-((t - 0.3) ** 2) / 0.3)) * Math.max(0, 1 - Math.abs(t) ** 3.4) ** 0.4;
};
const side = (z: number, a: number): P3 => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [wide(z) * Math.sign(c) * Math.abs(c) ** 0.62, tall(z) * Math.abs(s) ** 0.78, z];
};
const zs = Array.from({ length: 41 }, (_, i) => Math.sin(((i / 20 - 1) * Math.PI) / 2) * L);
function hull(p: P2[]): P2[] {
  const q = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    half = (r: P2[]): P2[] => {
      const o: P2[] = [];
      for (const c of r) {
        while (o.length > 1) {
          const a = o[o.length - 2],
            b = o[o.length - 1];
          if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
          o.pop();
        }
        o.push(c);
      }
      return o.slice(0, -1);
    };
  return [...half(q), ...half(q.reverse())];
}
type V = ReturnType<typeof view>;
const outline = (v: V, y = 0): string =>
  `${pl(
    hull(
      zs.flatMap((z) =>
        Array.from({ length: 13 }, (_, k) => {
          const [a, b, c] = side(z, (k / 12) * Math.PI);
          return v(a, b + y, c);
        }),
      ),
    ),
  )}Z`;
/** 左右のボタンの境と、ボタンの後ろの線 */
const seams = (v: V, y = 0): string =>
  pl(
    Array.from({ length: 13 }, (_, k) => {
      const [a, b, c] = side(-6, (k / 12) * Math.PI * 0.6 + 0.02);
      return v(a, b + y, c);
    }),
  ) +
  pl(
    Array.from({ length: 10 }, (_, k) => {
      const z = -55 + k * 5.4;
      return v(0, tall(z) + y, z);
    }),
  );
const wheel = (v: V, y = 0): string =>
  `${pl(
    hull(
      Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * 2 * Math.PI;
        return v(i % 2 ? 3 : -3, tall(-30) - 4 + 10 * Math.cos(a) + y, -30 + 10 * Math.sin(a));
      }).filter((_, i) => Math.cos((i / 24) * 2 * Math.PI) > 0.38),
    ),
  )}Z`;

export const loop = 4;
const UP = 52,
  N = 4,
  Q = 11.5;
export function art(t: number): string {
  const a = TAU * mod(t / loop, 1),
    mx = 5 * Math.sin(a),
    mz = 17 * Math.sin(a),
    V = view(0.42, 0.6, 0.42, 60, 36.6),
    v = (x: number, y: number, z: number) => V(x + mx, y, z + mz),
    O = outline(v, UP),
    at = (x: number, y: number, z: number): string => {
      const [p, q] = v(x, y, z);
      return `${r1(p)} ${r1(q)}`;
    };
  let dark = '',
    grid = '';
  const h = (N * Q) / 2;
  for (let i = 0; i <= N; i++)
    grid += `M${at(-h + i * Q, 0, -h)}L${at(-h + i * Q, 0, h)}M${at(-h, 0, -h + i * Q)}L${at(h, 0, -h + i * Q)}`;
  /* 面の模様は面に付いたままなので、四角の中の明暗はマウスと逆へ流れる */
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const wx = Math.floor((mx + i * Q) / Q),
        wz = Math.floor((mz + j * Q) / Q),
        n = Math.sin(wx * 12.9 + wz * 78.2) * 43758.5;
      if (n - Math.floor(n) < 0.48)
        dark += `M${at(-h + i * Q, 0, -h + j * Q)}L${at(-h + (i + 1) * Q, 0, -h + j * Q)}L${at(-h + (i + 1) * Q, 0, -h + (j + 1) * Q)}L${at(-h + i * Q, 0, -h + (j + 1) * Q)}Z`;
    }
  /* 角の丸いマウスパッド */
  const pad = (w: number, l: number, r: number): string =>
    `${pl(
      (
        [
          [1, -1],
          [1, 1],
          [-1, 1],
          [-1, -1],
        ] as const
      ).flatMap(([p, q], k) =>
        [0, 1, 2, 3].map((i) => {
          const b = ((k - 1) * Math.PI) / 2 + (i * Math.PI) / 6;
          return V(p * (w - r) + r * Math.cos(b), 0, q * (l - r) + r * Math.sin(b));
        }),
      ),
    )}Z`;
  return (
    `<g opacity=".3">${P('fb', pad(66, 108, 12))}</g>` +
    P('b t', pad(66, 108, 12)) +
    P('hd', `M${at(-h, 0, -h)}L${at(h, 0, -h)}L${at(h, 0, h)}L${at(-h, 0, h)}Z`) +
    P('fc', dark) +
    P('ka', `M${at(-h, 0, h)}L${at(h, 0, h)}L${at(h, 0, -h)}L${at(9, UP, -6)}L${at(-3, UP, 10)}Z`, ' opacity=".38"') +
    P('kr t', grid) +
    P('c', `M${at(0, UP + 12, -56)}C${at(0, UP + 14, -80)} ${at(0, UP, -110)} ${at(0, UP + 40, -170)}`) +
    P('hd', O) +
    `<g opacity=".4">${P('fc', O)}</g>` +
    P('c t', seams(v, UP)) +
    P('fc', wheel(v, UP)) +
    P('c', O)
  );
}
