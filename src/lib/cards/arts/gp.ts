/** GPS: 地球の上の 4 本の線が 1 点に集まり、そこにピンが立つ。線は衛星からの距離が等しい所 */
import { ease, mod, P, pl, r1, TAU } from '../draw';

type V = readonly [number, number, number];
const D = Math.PI / 180;
/** 衛星。中心 (x, y)、傾き [°]、大きさ */
const craft = (x: number, y: number, a = 0, k = 1): string =>
  `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(a)}) scale(${k})">${P('hd', 'M-10 -3.500h20v7h-20Z')}${P('fb', 'M-9 -2.500h5.500v5h-5.500ZM3.500 -2.500h5.500v5h-5.500Z')}${P('fa', 'M-2.300 -3.200h4.600v6.400h-4.600Z')}${P('c t', 'M-9 -2.500h5.500v5h-5.500ZM3.500 -2.500h5.500v5h-5.500Z')}</g>`;
/** 地球の外形をした陸（緯度・経度）。小さく見せるので、大まかな形だけを取る */
const LAND: readonly (readonly [number, number])[][] = [
  [
    [70, 180],
    [66, 190],
    [60, 163],
    [52, 157],
    [59, 155],
    [60, 143],
    [53, 140],
    [43, 132],
    [39, 127],
    [35, 129],
    [37, 122],
    [30, 121],
    [22, 113],
    [20, 106],
    [10, 107],
    [9, 100],
    [2, 103],
    [14, 98],
    [22, 91],
    [16, 81],
    [8, 77],
    [20, 72],
    [25, 62],
    [40, 50],
    [55, 50],
    [70, 60],
    [74, 100],
    [72, 140],
  ],
  [
    [45, 142],
    [43, 145],
    [36, 141],
    [34, 137],
    [33, 131],
    [36, 134],
    [39, 140],
  ],
  [
    [-11, 142],
    [-20, 148],
    [-28, 153],
    [-38, 147],
    [-32, 134],
    [-35, 118],
    [-22, 114],
    [-13, 130],
    [-17, 140],
  ],
  [
    [6, 117],
    [0, 118],
    [-4, 115],
    [1, 109],
  ],
  [
    [-1, 132],
    [-3, 141],
    [-9, 148],
    [-8, 139],
  ],
  [
    [18, 121],
    [8, 126],
    [7, 122],
  ],
];
const vec = (lat: number, lon: number): V => [
  Math.cos(lat * D) * Math.cos(lon * D),
  Math.cos(lat * D) * Math.sin(lon * D),
  Math.sin(lat * D),
];
/** 緯度・経度 (la, lo) を正面に見る向き。x は右、y は上、z は手前 */
const facing = (la: number, lo: number): ((v: V) => V) => {
  const [ca, sa, co, so] = [Math.cos(la * D), Math.sin(la * D), Math.cos(lo * D), Math.sin(lo * D)];
  return ([x, y, z]) => {
    const u = x * co + y * so;
    return [-x * so + y * co, z * ca - u * sa, u * ca + z * sa];
  };
};
/** 中心 (x, y)、半径 r の地球 */
function globe(x: number, y: number, r: number, see: (v: V) => V): string {
  const land = LAND.map((q) => {
    const p: [number, number][] = [];
    q.forEach(([a, b], i) => {
      const [c, d] = q[(i + 1) % q.length];
      for (let k = 0; k < 4; k++) {
        const [u, v, w] = see(vec(a + ((c - a) * k) / 4, b + ((d - b) * k) / 4)),
          m = w < 0 ? 1 / Math.hypot(u, v) : 1;
        p.push([x + r * u * m, y - r * v * m]);
      }
    });
    return `${pl(p)}Z`;
  }).join('');
  return `<circle class="hd" cx="${x}" cy="${y}" r="${r}"/><circle class="fb" cx="${x}" cy="${y}" r="${r}" opacity=".2"/>${P('fa', land, ' opacity=".5"')}<circle class="c" cx="${x}" cy="${y}" r="${r}"/>`;
}
/** 地図のピン。先が (x, y)、大きさ k、濃さ o */
const pin = (x: number, y: number, k = 1, o = 1): string =>
  `<g transform="translate(${r1(x)} ${r1(y)}) scale(${k})" opacity="${r1(o)}">${P('hl', 'M0 0C-1.500 -4 -5 -6 -5 -10A5 5 0 0 1 5 -10C5 -6 1.500 -4 0 0Z')}${P('ka', 'M0 0C-1.500 -4 -5 -6 -5 -10A5 5 0 0 1 5 -10C5 -6 1.500 -4 0 0Z')}<circle class="hd" cx="0" cy="-10" r="1.9"/></g>`;

export const loop = 6;
const X = 60,
  Y = 45,
  R = 38,
  see = facing(14, 137),
  AT = vec(36, 139);
/** 衛星の真下の点（緯度・経度）と線の色 */
const S = [
  [52, 112, 'a'],
  [28, 176, 'b'],
  [2, 104, 'kr'],
  [2, 152, 's4'],
] as const;
const EARTH =
  globe(X, Y, R, see) + craft(13, 24, -38) + craft(31, 8, -20, 0.8) + craft(89, 8, 20, 0.8) + craft(107, 24, 38);
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** 中心の向き n から角度 g の所を結ぶ線。裏側は描かない */
function ring(n: V, g: number): string {
  const l = Math.hypot(n[0], n[1]),
    x: V = [-n[1] / l, n[0] / l, 0],
    y = cross(n, x);
  let d = '',
    on = false;
  for (let i = 0; i <= 80; i++) {
    const a = (i / 80) * TAU,
      [u, v, w] = see(
        [0, 1, 2].map(
          (k) => n[k] * Math.cos(g) + Math.sin(g) * (x[k] * Math.cos(a) + y[k] * Math.sin(a)),
        ) as unknown as V,
      );
    if (w > 0) d += `${on ? 'L' : 'M'}${r1(X + R * u)} ${r1(Y - R * v)}`;
    on = w > 0;
  }
  return d;
}
const [PX, PY] = see(AT);
export function art(t: number): string {
  const u = mod(t, loop),
    off = 0.24 * (ease((u - 1.4) / 1.3) - ease((u - 3.5) / 1.7)),
    done = 1 - Math.min(1, Math.max(0, off / 0.03));
  let s = EARTH,
    w = '';
  for (const [a, b, c] of S) {
    const n = vec(a, b),
      g = Math.acos(n[0] * AT[0] + n[1] * AT[1] + n[2] * AT[2]) + off,
      d = ring(n, g);
    s += P('hl', d, ' opacity=".55"');
    w += P(c, d);
  }
  return s + w + (done > 0 ? pin(X + R * PX, Y - R * PY + (1 - done) * -4, 1.15, done) : '');
}
