/** 部品の形を作る道具と、マウスの輪郭。前（ケーブルの側）が z の負、底が y = 0。長さは mm */
import { type P3, Solid } from '@lib/gfx/solid';

const TAU = Math.PI * 2;
export type Axis = 0 | 1 | 2;
/** 断面の輪郭。[軸の位置, 半径] の並び */
export type Profile = readonly (readonly [number, number])[];

/** 軸のまわりに回した形 */
export function rod(axis: Axis, c: P3, prof: Profile, n = 48): Solid {
  const dir = (u: number, v: number, w: number): P3 => (axis === 0 ? [w, u, v] : axis === 1 ? [v, w, u] : [u, v, w]);
  return new Solid().lathe(
    prof,
    n,
    (u, v, w) => {
      const p = dir(u, v, w);
      return [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
    },
    dir,
  );
}
/** 円柱。a から b まで */
export const drum = (axis: Axis, c: P3, r: number, a: number, b: number, n = 48): Solid =>
  rod(
    axis,
    c,
    [
      [a, 0],
      [a, r],
      [b, r],
      [b, 0],
    ],
    n,
  );

/** 原点を中心とする球 */
export function sphere(r: number, n: number): Solid {
  const o = new Solid(),
    p = (i: number, j: number): P3 => {
      const a = (i / n) * TAU,
        b = (j / (n / 2)) * Math.PI;
      return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
    },
    q = (v: P3): P3 => [v[0] * r, v[1] * r, v[2] * r];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n / 2; j++) {
      const A = p(i, j),
        B = p(i, j + 1),
        C = p(i + 1, j + 1),
        D = p(i + 1, j);
      o.tri(q(A), q(D), q(C), A, D, C).tri(q(A), q(C), q(B), A, C, B);
    }
  return o;
}

/** 点の列を滑らかにつないだ丸い線。n は長さ、m は円の分割の数 */
export function cord(pts: readonly P3[], r: number, n: number, m: number): Solid {
  const o = new Solid(),
    last = pts.length - 1;
  /** Catmull–Rom 曲線の点 */
  const along = (t: number): P3 => {
    const k = Math.min(last - 1, Math.floor(t * last)),
      f = t * last - k,
      a = pts[Math.max(0, k - 1)],
      b = pts[k],
      c = pts[k + 1],
      d = pts[Math.min(last, k + 2)],
      at = (i: 0 | 1 | 2): number =>
        0.5 *
        (2 * b[i] +
          (c[i] - a[i]) * f +
          (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * f * f +
          (3 * b[i] - a[i] - 3 * c[i] + d[i]) * f ** 3);
    return [at(0), at(1), at(2)];
  };
  const ring = (t: number): readonly (readonly [P3, P3])[] => {
    const a = along(Math.max(0, t - 0.004)),
      b = along(Math.min(1, t + 0.004)),
      c = along(t),
      l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
      sx = -(b[2] - a[2]) / l,
      sz = (b[0] - a[0]) / l;
    return Array.from({ length: m + 1 }, (_, j) => {
      const g = (j / m) * TAU,
        d: P3 = [Math.cos(g) * sx, Math.sin(g), Math.cos(g) * sz];
      return [[c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r], d];
    });
  };
  let from = ring(0);
  for (let i = 1; i <= n; i++) {
    const to = ring(i / n);
    for (let j = 0; j < m; j++) {
      const [A, a] = from[j],
        [B, b] = to[j],
        [C, c] = to[j + 1],
        [D, d] = from[j + 1];
      o.tri(A, B, C, a, b, c).tri(A, C, D, a, c, d);
    }
    from = to;
  }
  return o;
}

/** 太さのある光の線。両端は開いている */
export function beam(o: Solid, a: P3, b: P3, r: number): void {
  const n = 6,
    l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1,
    w: P3 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l],
    t: P3 = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0],
    u: P3 = [w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]],
    m = Math.hypot(...u),
    p: P3 = [u[0] / m, u[1] / m, u[2] / m],
    q: P3 = [w[1] * p[2] - w[2] * p[1], w[2] * p[0] - w[0] * p[2], w[0] * p[1] - w[1] * p[0]],
    at = (c: P3, k: number): P3 => {
      const g = (k / n) * TAU,
        x = Math.cos(g) * r,
        y = Math.sin(g) * r;
      return [c[0] + p[0] * x + q[0] * y, c[1] + p[1] * x + q[1] * y, c[2] + p[2] * x + q[2] * y];
    };
  for (let k = 0; k < n; k++) o.quad(at(a, k), at(b, k), at(b, k + 1), at(a, k + 1));
}

/* ---------- マウスの輪郭 ---------- */

/** マウスの奥行きの半分 */
const LEN = 56;
/** 前後の位置 z での半分の幅 */
function wide(z: number): number {
  const t = z / LEN,
    end = Math.max(0, 1 - Math.abs(t) ** 4.2);
  return (29.5 + 2.6 * Math.cos((t - 0.45) * 2.6) - 1.6 * Math.exp(-((t + 0.1) ** 2) / 0.05)) * end ** 0.34;
}
/** 前後の位置 z での高さ */
function tall(z: number): number {
  const t = z / LEN,
    end = Math.max(0, 1 - Math.abs(t) ** 3.4);
  return (23.5 + 12.5 * Math.exp(-((t - 0.3) ** 2) / 0.3)) * end ** 0.4;
}
/** 外側の底の高さ */
const SHELL_Y = 1.2;
export const topAt = (z: number): number => SHELL_Y + tall(z);

/** 外側の面を、内側へ d だけ寄せた点。i は前後、j は左右（0〜1） */
const shellAt =
  (d: number) =>
  (i: number, j: number): P3 => {
    const z = Math.sin(((2 * i - 1) * Math.PI) / 2) * (LEN - d),
      w = Math.max(0, wide(z) - d),
      h = Math.max(0, tall(z) - d),
      a = Math.PI * (1 - j),
      c = Math.cos(a);
    return [w * Math.sign(c) * Math.abs(c) ** 0.62, SHELL_Y + h * Math.abs(Math.sin(a)) ** 0.78, z];
  };
/** 面の点を格子につなぐ。side は法線の向きで、外側なら 1 */
function loft(o: Solid, f: (i: number, j: number) => P3, n: number, m: number, side: 1 | -1): void {
  const p = (i: number, j: number): P3 => f(Math.min(n, Math.max(0, i)) / n, Math.min(m, Math.max(0, j)) / m),
    normal = (i: number, j: number): P3 => {
      const a = p(i + 0.5, j),
        b = p(i - 0.5, j),
        c = p(i, j + 0.5),
        e = p(i, j - 0.5),
        u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
        v = [c[0] - e[0], c[1] - e[1], c[2] - e[2]],
        k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        l = Math.hypot(k[0], k[1], k[2]);
      if (l < 1e-7) return [0, 0, i < n / 2 ? -side : side];
      return [(k[0] / l) * side, (k[1] / l) * side, (k[2] / l) * side];
    };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const A = p(i, j),
        B = p(i + 1, j),
        C = p(i + 1, j + 1),
        D = p(i, j + 1),
        a = normal(i, j),
        b = normal(i + 1, j),
        c = normal(i + 1, j + 1),
        d = normal(i, j + 1);
      if (side > 0) o.tri(A, B, C, a, b, c).tri(A, C, D, a, c, d);
      else o.tri(A, C, B, a, c, b).tri(A, D, C, a, d, c);
    }
}
/** 厚さ 1.8 mm の外側 */
export function shell(): Solid {
  const o = new Solid();
  loft(o, shellAt(0), 72, 48, 1);
  loft(o, shellAt(1.8), 72, 48, -1);
  return o;
}

/** 四角い穴。中心 (x, z) と半分の大きさ */
export type Hole = readonly [number, number, number, number];
/** 輪郭より 1.6 mm 小さい、穴のある底の板。y0 が下、y1 が上 */
export function plate(y0: number, y1: number, [hx, hz, hw, hd]: Hole): Solid {
  const inset = 1.6,
    n = 150,
    o = new Solid(),
    half = (z: number): number => Math.max(0, wide(z) - inset),
    zs = Array.from({ length: n + 1 }, (_, i) => Math.sin((i / n - 0.5) * Math.PI) * (LEN - inset));
  zs.push(hz - hd, hz + hd);
  zs.sort((a, b) => a - b);
  const x0 = hx - hw,
    x1 = hx + hw;
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i],
      b = zs[i + 1],
      wa = half(a),
      wb = half(b);
    if (b - a < 1e-6) continue;
    /* 上の面と下の面。左の端は la から lb、右の端は ra から rb */
    const strip = (la: number, ra: number, lb: number, rb: number): void => {
      o.quad([la, y1, a], [lb, y1, b], [rb, y1, b], [ra, y1, a]);
      o.quad([la, y0, a], [ra, y0, a], [rb, y0, b], [lb, y0, b]);
    };
    if (Math.abs((a + b) / 2 - hz) < hd) {
      strip(-wa, x0, -wb, x0);
      strip(x1, wa, x1, wb);
      o.quad([x0, y0, b], [x0, y0, a], [x0, y1, a], [x0, y1, b]);
      o.quad([x1, y0, a], [x1, y0, b], [x1, y1, b], [x1, y1, a]);
    } else strip(-wa, wa, -wb, wb);
    o.quad([-wa, y0, a], [-wb, y0, b], [-wb, y1, b], [-wa, y1, a]);
    o.quad([wb, y0, b], [wa, y0, a], [wa, y1, a], [wb, y1, b]);
  }
  o.quad([x0, y0, hz - hd], [x1, y0, hz - hd], [x1, y1, hz - hd], [x0, y1, hz - hd]);
  return o.quad([x1, y0, hz + hd], [x0, y0, hz + hd], [x0, y1, hz + hd], [x1, y1, hz + hd]);
}
