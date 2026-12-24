/** 立体の部品の形（mm）: 平たい板・環・棒・直方体を、頂点と法線の並びにする */
import { mod } from '@lib/num/mod';
import { cross, sub, unit, type V3 } from './matrix';

export type P2 = readonly [number, number];
type Loop = readonly P2[];

export class Shape {
  /** 頂点の並び（位置 3 と法線 3） */
  readonly data: number[] = [];

  tri(a: V3, b: V3, c: V3, na: V3, nb = na, nc = na): this {
    this.data.push(...a, ...na, ...b, ...nb, ...c, ...nc);
    return this;
  }
  /** 四角形 a b c d */
  quad(a: V3, b: V3, c: V3, d: V3, na: V3, nb = na, nc = nb, nd = na): this {
    return this.tri(a, b, c, na, nb, nc).tri(a, c, d, na, nc, nd);
  }
  /** o を (x, y, z) だけずらして足す */
  add({ data }: Shape, x = 0, y = 0, z = 0): this {
    for (let i = 0; i < data.length; i += 6)
      this.data.push(data[i] + x, data[i + 1] + y, data[i + 2] + z, data[i + 3], data[i + 4], data[i + 5]);
    return this;
  }
}

const area = (p: Loop): number =>
  p.reduce((s, [x, y], i) => {
    const [X, Y] = p[(i + 1) % p.length];
    return s + x * Y - X * y;
  }, 0) / 2;
/** 向きをそろえる（sign が正なら反時計回り） */
const wind = (p: Loop, sign: number): P2[] => (area(p) * sign > 0 ? [...p] : [...p].reverse());
/** a → b の左側に c があれば正 */
const turn = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const same = (a: P2, b: P2): boolean => a[0] === b[0] && a[1] === b[1];

/** 穴を外の輪郭へ橋でつなぎ、1 本の輪郭にする */
function bridge(outer: Loop, holes: readonly Loop[]): P2[] {
  let p = wind(outer, 1);
  const right = (h: Loop): number => Math.max(...h.map((q) => q[0])),
    hs = holes.map((h) => wind(h, -1)).sort((a, b) => right(b) - right(a)),
    cuts = (a: P2, b: P2, c: P2, d: P2): boolean =>
      turn(a, b, c) * turn(a, b, d) < -1e-12 && turn(c, d, a) * turn(c, d, b) < -1e-12;
  for (const h of hs) {
    let at: [number, number] = [0, 0],
      near = Infinity;
    for (const [j, q] of h.entries())
      for (const [i, r] of p.entries()) {
        const d = Math.hypot(q[0] - r[0], q[1] - r[1]);
        if (d >= near) continue;
        if ([p, ...hs].some((l) => l.some((a, k) => cuts(q, r, a, l[(k + 1) % l.length])))) continue;
        near = d;
        at = [i, j];
      }
    const [i, j] = at;
    p = [...p.slice(0, i + 1), ...h.slice(j), ...h.slice(0, j + 1), ...p.slice(i)];
  }
  return p;
}
/** 輪郭の中を三角形に分ける（耳を 1 つずつ切る） */
function triangles(outer: Loop, holes: readonly Loop[]): [P2, P2, P2][] {
  const q = bridge(outer, holes),
    out: [P2, P2, P2][] = [];
  let left = q.length ** 2;
  for (let i = 0; q.length > 2 && left > 0; left--) {
    const n = q.length,
      k = i % n,
      [a, b, c] = [q[(k + n - 1) % n], q[k], q[(k + 1) % n]],
      bend = turn(a, b, c),
      covers = (r: P2): boolean =>
        !same(r, a) &&
        !same(r, b) &&
        !same(r, c) &&
        turn(a, b, r) >= -1e-9 &&
        turn(b, c, r) >= -1e-9 &&
        turn(c, a, r) >= -1e-9;
    if (Math.abs(bend) <= 1e-9) q.splice(k, 1);
    else if (bend > 0 && !q.some(covers)) {
      out.push([a, b, c]);
      q.splice(k, 1);
      i = Math.max(0, k - 1);
    } else i = (i + 1) % n;
  }
  return out;
}

/** 平たい形に z0〜z1 の厚みを付ける。smooth なら側面を丸く見せる */
export function plate(outer: Loop, z0: number, z1: number, holes: readonly Loop[] = [], smooth = false): Shape {
  const s = new Shape(),
    at = ([x, y]: P2, z: number): V3 => [x, y, z];
  for (const [a, b, c] of triangles(outer, holes)) {
    s.tri(at(a, z1), at(b, z1), at(c, z1), [0, 0, 1]);
    s.tri(at(a, z0), at(c, z0), at(b, z0), [0, 0, -1]);
  }
  const walls = (p: Loop): void => {
    const n = p.length,
      /** 辺 i の外向きの法線 */
      out = (i: number): V3 => {
        const [a, b] = [p[mod(i, n)], p[mod(i + 1, n)]];
        return unit([b[1] - a[1], a[0] - b[0], 0]);
      };
    for (let i = 0; i < n; i++) {
      const [a, b] = [p[i], p[(i + 1) % n]],
        e = out(i),
        mid = (o: V3): V3 => (smooth ? unit([o[0] + e[0], o[1] + e[1], 0]) : e);
      s.quad(at(a, z0), at(b, z0), at(b, z1), at(a, z1), mid(out(i - 1)), mid(out(i + 1)));
    }
  };
  walls(wind(outer, 1));
  for (const h of holes) walls(wind(h, -1));
  return s;
}

const TAU = 2 * Math.PI;
export const circle = (r: number, n = 96, x = 0, y = 0): P2[] =>
  Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * TAU), y + r * Math.sin((i / n) * TAU)] as const);
/** 長方形。r は角の丸み */
export function rect(x0: number, y0: number, x1: number, y1: number, r = 0): P2[] {
  const corners = [
    [x1 - r, y0 + r, -90],
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, 90],
    [x0 + r, y0 + r, 180],
  ] as const;
  if (!r) return corners.map(([x, y]) => [x, y] as const);
  return corners.flatMap(([x, y, from]) =>
    Array.from({ length: 5 }, (_, k): P2 => {
      const a = ((from + k * 22.5) * Math.PI) / 180;
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    }),
  );
}
/** 直方体。縦の角をわずかに丸める */
export const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.35): Shape =>
  plate(rect(x0, y0, x1, y1, Math.min(r, (x1 - x0) / 3, (y1 - y0) / 3)), z0, z1);
/** 環。内側の半径 r0 が 0 なら円板 */
export function ring(r0: number, r1: number, z0: number, z1: number, n = 128): Shape {
  const s = new Shape(),
    dir = (i: number): V3 => [Math.cos((i / n) * TAU), Math.sin((i / n) * TAU), 0],
    at = (d: V3, r: number, z: number): V3 => [d[0] * r, d[1] * r, z],
    back = (d: V3): V3 => [-d[0], -d[1], 0];
  for (let i = 0; i < n; i++) {
    const [a, b] = [dir(i), dir(i + 1)];
    for (const [z, k] of [
      [z1, 1],
      [z0, -1],
    ]) {
      if (r0 > 0) s.quad(at(a, r0, z), at(a, r1, z), at(b, r1, z), at(b, r0, z), [0, 0, k]);
      else s.tri([0, 0, z], at(a, r1, z), at(b, r1, z), [0, 0, k]);
    }
    s.quad(at(a, r1, z0), at(b, r1, z0), at(b, r1, z1), at(a, r1, z1), a, b);
    if (r0 > 0) s.quad(at(b, r0, z0), at(a, r0, z0), at(a, r0, z1), at(b, r0, z1), back(b), back(a));
  }
  return s;
}
/** y 軸に沿う棒。lead（1 回転で進む長さ）を渡すと、ねじの溝を付ける */
export function rod(r: number, y0: number, y1: number, lead = 0): Shape {
  const s = new Shape(),
    n = 28,
    rows = lead ? Math.ceil(((y1 - y0) / lead) * 14) : 1,
    depth = Math.min(0.75, lead * 0.24);
  const at = (i: number, j: number): V3 => {
    const a = (i / n) * TAU,
      y = y0 + ((y1 - y0) * j) / rows,
      q = lead ? r - depth * Math.abs(mod(y / lead + i / n, 1) - 0.5) * 2 : r;
    return [q * Math.cos(a), y, q * Math.sin(a)];
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < rows; j++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      if (lead) s.quad(a, b, c, d, unit(cross(sub(d, a), sub(b, a))));
      else s.quad(a, b, c, d, unit([a[0], 0, a[2]]), unit([b[0], 0, b[2]]));
    }
    for (const [y, k] of [
      [y0, -1],
      [y1, 1],
    ]) {
      const [a, b] = [at(i, 0), at(i + 1, 0)];
      s.tri([0, y, 0], [a[0], y, a[2]], [b[0], y, b[2]], [0, k, 0]);
    }
  }
  return s;
}
