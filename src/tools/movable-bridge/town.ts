/** 岸に置く木・街灯・建物 */
import { chain, RZ, rng, T, TAU, type V3 } from './math';
import { type Col, GLOW, type Mesh } from './mesh';
export function tree(
  m: Mesh,
  x: number,
  y: number,
  z: number,
  s: number,
  seed: number,
  col: Col = '#4c6641',
  col2: Col = '#5d774c',
): void {
  const r = rng(seed * 7919 + 13);
  m.rod([x, y, z - 0.3], [x, y, z + s * 1.1], 0.05 * s + 0.09, '#6a5340', 6, 0.03 * s + 0.05);
  for (let i = 0; i < 6; i++) {
    const a = r() * TAU,
      d = i ? s * (0.25 + r() * 0.35) : 0,
      q = s * (0.42 + r() * 0.26);
    m.ball(
      [x + d * Math.cos(a), y + d * Math.sin(a), z + s * (1.15 + r() * 0.75)],
      q,
      i % 2 ? col : col2,
      8,
      6,
      [1, 1, 0.86],
    );
  }
}
export function pine(m: Mesh, x: number, y: number, z: number, s: number, seed: number): void {
  const r = rng(seed * 104729 + 7),
    lean = (r() - 0.5) * s * 0.7,
    l2 = (r() - 0.5) * s * 0.5;
  m.rod([x, y, z - 0.3], [x + lean * 0.5, y + l2 * 0.5, z + s * 1.1], 0.06 * s + 0.08, '#6d4c3a', 6, 0.05 * s);
  m.rod([x + lean * 0.5, y + l2 * 0.5, z + s * 1.1], [x + lean, y + l2, z + s * 2.2], 0.05 * s, '#6d4c3a', 6, 0.03 * s);
  for (let i = 0; i < 6; i++) {
    const a = r() * TAU,
      d = s * (0.2 + r() * 0.55),
      h = 1.35 + r() * 1.0;
    m.ball(
      [x + lean * 0.8 + d * Math.cos(a), y + l2 * 0.8 + d * Math.sin(a), z + s * h],
      s * (0.38 + r() * 0.2),
      i % 2 ? '#365738' : '#41663f',
      8,
      5,
      [1, 1, 0.42],
    );
  }
}
export function lamp(m: Mesh, x: number, y: number, z: number, h = 6, dir: V3 = [0, 1, 0]): void {
  m.rod([x, y, z], [x, y, z + h], 0.08, '#6f787d', 6, 0.05);
  const e: V3 = [x + dir[0] * 1.1, y + dir[1] * 1.1, z + h + 0.15];
  m.rod([x, y, z + h], e, 0.045, '#6f787d', 6);
  m.as(GLOW, () => m.ball([e[0], e[1], e[2] - 0.07], 0.14, '#fff0c8', 8, 5, [1.4, 1.4, 0.5]));
}
/** 建物。中心 (x,y)・幅 w（x 方向）・奥行 d・階の数・屋根 */
export function house(
  m: Mesh,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  fl: number,
  wall: Col,
  roof: Col,
  kind: 'flat' | 'gable' | 'gableY' = 'flat',
  fh = 3.1,
): void {
  const x0 = x - w / 2,
    x1 = x + w / 2,
    y0 = y - d / 2,
    y1 = y + d / 2,
    h = fl * fh + 0.4;
  m.box(x0, x1, y0, y1, z - 1, z + h, wall);
  const nx = Math.max(1, Math.round(w / 2.7)),
    ny = Math.max(1, Math.round(d / 2.7));
  m.panes('y', y0, -1, x0 + 0.4, x1 - 0.4, z + 0.2, z + h - 0.3, nx, fl, 1.15, 1.6);
  m.panes('y', y1, 1, x0 + 0.4, x1 - 0.4, z + 0.2, z + h - 0.3, nx, fl, 1.15, 1.6);
  m.panes('x', x0, -1, y0 + 0.4, y1 - 0.4, z + 0.2, z + h - 0.3, ny, fl, 1.15, 1.6);
  m.panes('x', x1, 1, y0 + 0.4, y1 - 0.4, z + 0.2, z + h - 0.3, ny, fl, 1.15, 1.6);
  if (kind === 'flat') {
    m.box(x0 - 0.25, x1 + 0.25, y0 - 0.25, y1 + 0.25, z + h, z + h + 0.45, roof);
    m.box(x - w * 0.2, x + w * 0.12, y - d * 0.2, y + d * 0.15, z + h + 0.4, z + h + 2.2, wall);
  } else if (kind === 'gable') m.gable(x0, x1, y0, y1, z + h, d * 0.33, roof, wall);
  else
    m.in(chain(T(x, y, 0), RZ(Math.PI / 2)), () => m.gable(-d / 2, d / 2, -w / 2, w / 2, z + h, w * 0.33, roof, wall));
}

type Slab = (a: number, b: number, y0: number, y1: number, z0: number, z1: number, col: Col, top?: Col) => void;
/** 左右の岸に同じ物を置く直方体。a・b は中央からの距離、s は岸の側（右が 1） */
export const sideBox =
  (m: Mesh, s: number): Slab =>
  (a, b, y0, y1, z0, z1, col, top = col) =>
    m.box(Math.min(s * a, s * b), Math.max(s * a, s * b), y0, y1, z0, z1, col, top);

/** x に沿う手すり。z は床の高さ、step は柱の間隔 */
export function railing(
  m: Mesh,
  [x0, x1]: readonly [number, number],
  y: number,
  z: number,
  { h = 1.1, step = 2, col }: { h?: number; step?: number; col: Col },
): void {
  const n = Math.max(1, Math.round((x1 - x0) / step));
  for (const k of [0.5, 1]) m.box(x0, x1, y - 0.04, y + 0.04, z + h * k - 0.05, z + h * k + 0.04, col);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    m.box(x - 0.045, x + 0.045, y - 0.045, y + 0.045, z, z + h, col);
  }
}
/** 遠くの丘。[x, y, 高さ, 広さ] */
export function hills(m: Mesh, list: readonly (readonly [number, number, number, number])[], col: Col): void {
  for (const [x, y, h, w] of list) m.ball([x, y, -h * 0.08], 1, col, 18, 6, [w, w * 0.65, h]);
}
/** 地面を格子で張る。h は (x, y) の高さ */
export function ground(
  m: Mesh,
  xs: readonly number[],
  ys: readonly number[],
  h: (x: number, y: number) => number,
  col: (x: number, y: number) => Col,
): void {
  const at = (x: number, y: number): V3 => [x, y, h(x, y)];
  for (let i = 1; i < xs.length; i++)
    for (let j = 1; j < ys.length; j++) {
      const [a, b, c, d] = [xs[i - 1], xs[i], ys[j - 1], ys[j]];
      m.quad(at(a, c), at(b, c), at(b, d), at(a, d), col((a + b) / 2, (c + d) / 2));
    }
}
/** 4 本の柱と斜めの材で組んだ、鉄の細い柱。p から q へ、太さは w0 から w1 */
export function lattice(m: Mesh, p: V3, q: V3, w0: number, w1: number, n: number, col: Col, bar: number): void {
  const at = (k: number, i: number): V3 => {
      const u = k / n,
        w = (w0 + (w1 - w0) * u) / 2,
        sx = i === 0 || i === 3 ? -1 : 1,
        sy = i < 2 ? -1 : 1;
      return [p[0] + (q[0] - p[0]) * u + sx * w, p[1] + (q[1] - p[1]) * u + sy * w, p[2] + (q[2] - p[2]) * u];
    },
    thin = bar * 0.55;
  for (let i = 0; i < 4; i++) {
    m.beam(at(0, i), at(n, i), bar, bar, col);
    for (let k = 0; k < n; k++) {
      m.beam(at(k, i), at(k + 1, (i + 1) % 4), thin, thin, col);
      m.beam(at(k, (i + 1) % 4), at(k + 1, i), thin, thin, col);
      m.beam(at(k + 1, i), at(k + 1, (i + 1) % 4), thin, thin, col);
    }
  }
}
/** 水路の先を閉じる、遠くの岸と家並み。y は岸の位置、z は岸の高さ */
export function farBank(m: Mesh, y: number, z: number, wall: readonly Col[], roof: Col, seed: number): void {
  const r = rng(seed),
    s = Math.sign(y);
  m.box(-420, 420, Math.min(y, y + s * 260), Math.max(y, y + s * 260), -4, z, '#8f8a80', '#a5a69a');
  for (let i = 0; i < 26; i++) {
    const x = -325 + i * 26 + r() * 5;
    house(
      m,
      x,
      y + s * 30,
      z,
      22 + r() * 4,
      16,
      3 + Math.floor(r() * 3),
      wall[Math.floor(r() * wall.length)],
      roof,
      'gable',
    );
    tree(m, x + 11, y + s * 10, z, 4 + r() * 2, seed + i, '#587049', '#70875a');
  }
}
