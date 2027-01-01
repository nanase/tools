/**
 * 人さし指の先の立体の形 [mm]。上から見た図・断面の図・電界の計算（field.ts）は、すべてこの形から求める。
 * 寸法の根拠は SOURCES.md。指の軸の方向を s（先端から付け根へ）、厚さの方向を n（爪の側が正）とする
 */
import { GLOVE } from './model';

/** 指の形のあるもの。手袋は指の外側を同じ厚さでおおう */
export type Skin = 'finger' | 'thin' | 'thick';
type P = readonly [number, number];
/** 下の面と上の面の高さ */
export type Span = readonly [number, number];

/** 指とガラスの角度 */
const TILT = (22 * Math.PI) / 180;
const COS = Math.cos(TILT),
  SIN = Math.sin(TILT);
/** 触れている面の直径。静電容量の論文の条件 */
const TOUCH = 5;

/** 横から見た輪郭。腹の側の付け根から先端を回り、爪の側の付け根へ戻る */
// biome-ignore format: 座標の表
const SIDE: readonly P[] = [
  [56, -7.8], [46, -7.5], [38, -7.4], [32, -6.9], [27, -6.2], [23, -6.2], [19, -6.6], [15, -7], [11.5, -7], [8.5, -6.7],
  [5.6, -5.8], [3.1, -4.4], [1.2, -2.5], [0.3, -0.4], [0.6, 1.4], [1.8, 2.8], [4.5, 4], [8, 4.95], [11.5, 5.5],
  [14, 5.8], [15.2, 6.05], [17, 6.25], [19, 6.25], [23, 6.4], [27, 6.5], [33, 6.5], [44, 6.9], [56, 7.4],
];
/** 先端からの距離と、幅の半分。関節でふくらむ */
// biome-ignore format: 座標の表
const WIDTH: readonly P[] = [
  [0, 8], [12, 8], [16, 7.75], [20, 7.45], [23, 7.6], [26, 7.95], [29, 7.75], [34, 7.35], [44, 7.7], [56, 8.4],
];

/** 点の間を 12 に分けた、なめらかな曲線（Catmull-Rom） */
function spline(ps: readonly P[]): P[] {
  const out: P[] = [];
  for (let i = 0; i < ps.length - 1; i++) {
    const a = ps[Math.max(0, i - 1)],
      b = ps[i],
      c = ps[i + 1],
      d = ps[Math.min(ps.length - 1, i + 2)];
    for (let m = 0; m < 12; m++) {
      const t = m / 12,
        f = (k: 0 | 1): number =>
          0.5 *
          (2 * b[k] +
            (c[k] - a[k]) * t +
            (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
            (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
/** 曲線のつなぎ目の弱い角をならす */
function soften(ps: readonly P[]): P[] {
  return ps.map((p, i) => {
    const r = Math.min(7, i, ps.length - 1 - i);
    if (!r) return p;
    const q = ps.slice(i - r, i + r + 1);
    return [q.reduce((s, v) => s + v[0], 0) / q.length, q.reduce((s, v) => s + v[1], 0) / q.length];
  });
}
/** 輪郭を外へ g だけ広げる */
function grow(ps: readonly P[], g: number): P[] {
  return ps.map((p, i) => {
    const a = ps[Math.max(0, i - 1)],
      b = ps[Math.min(ps.length - 1, i + 1)],
      x = b[0] - a[0],
      y = b[1] - a[1],
      l = Math.hypot(x, y) || 1;
    return [p[0] - (y / l) * g, p[1] + (x / l) * g];
  });
}
/** 表の間を直線で補間する */
function lerp(t: readonly P[], v: number): number {
  let i = 1;
  while (i < t.length - 1 && t[i][0] < v) i++;
  const [a, p] = t[i - 1],
    [b, q] = t[i];
  return p + (q - p) * Math.max(0, Math.min(1, (v - a) / (b - a)));
}
/** 先端から s の位置での、指の幅の半分。先端は丸い */
const half = (s: number): number => lerp(WIDTH, s) * Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - s / 12) ** 2.4));
/** 傾けた指の、ガラスに沿う位置と高さ */
const tilt = ([s, n]: P): P => [s * COS - n * SIN, s * SIN + n * COS];

/** 立体を刻む数。等間隔では丸い先端に平らな部分ができるので、先端ほど細かくする */
const STEPS = 500;
/**
 * 横から見た輪郭と幅から作る立体。ガラスの上の位置ごとに、下の面と上の面の高さを返す。
 * a は指の軸の向きで付け根の側が正、b は横の向き。最も低い位置を原点とする
 */
class Solid {
  /** 先端の位置 */
  readonly from: number;
  /** 付け根の位置 */
  readonly to: number;
  private readonly long: number;
  private readonly lo: number[] = [];
  private readonly hi: number[] = [];
  constructor(
    side: readonly P[],
    private readonly wide: (a: number) => number,
    [x0, y0]: P,
  ) {
    const q = side.map(tilt).map(([x, y]): P => [x - x0, y - y0]);
    this.from = Math.min(...q.map((p) => p[0]));
    this.long = Math.min(q[0][0], q[q.length - 1][0]) - this.from;
    this.to = this.from + this.long - 0.2;
    for (let n = 0; n <= STEPS; n++) {
      const a = this.from + 1e-6 + (n / STEPS) ** 2 * (this.long - 1e-3),
        z: number[] = [];
      for (let i = 1; i < q.length; i++) {
        const [u, p] = q[i - 1],
          [v, r] = q[i];
        if (u <= a !== v <= a) z.push(p + ((a - u) / (v - u)) * (r - p));
      }
      this.lo.push(Math.min(...z));
      this.hi.push(Math.max(...z));
    }
  }
  /** 上から見た幅の半分 */
  width(a: number): number {
    return a <= this.from || a >= this.to ? 0 : this.wide(a - this.from);
  }
  at(a: number, b: number): Span | null {
    const t = Math.abs(b) / this.width(a);
    if (!(t < 1)) return null;
    const u = Math.sqrt((a - this.from) / this.long) * STEPS,
      i = Math.floor(u),
      f = u - i,
      l = this.lo[i] + (this.lo[i + 1] - this.lo[i]) * f,
      h = this.hi[i] + (this.hi[i + 1] - this.hi[i]) * f,
      m = l + (h - l) * 0.48;
    /* 指を輪切りにした形。上の半分は、楕円よりわずかに平たい */
    return [m - (m - l) * Math.sqrt(1 - t * t), m + (h - m) * (1 - t ** 2.05) ** (1 / 2.05)];
  }
}

const side = soften(spline(SIDE));
/** 最も低い位置 */
const LOW = side.map(tilt).reduce((m, p) => (p[1] < m[1] ? p : m));
const bare = new Solid(side, (d) => half(d / COS), LOW);
const cover = (g: number): Solid =>
  new Solid(grow(side, g), (d) => (half(d / COS) * (8 + g)) / 8, [LOW[0], LOW[1] - g]);
const SOLIDS: Readonly<Record<Skin, Solid>> = { finger: bare, thin: cover(GLOVE.thin), thick: cover(GLOVE.thick) };

/** 爪。上から見た前後の端と、幅の半分 */
export const NAIL = {
  from: tilt([2.2, 3])[0] - LOW[0],
  to: tilt([14.4, 5.9])[0] - LOW[0],
  w: 5.3,
} as const;
/** 関節のしわの位置（指の軸の向き） */
export const CREASE: readonly number[] = [23.4, 25.4, 27.8].map((s) => tilt([s, 6.5])[0] - LOW[0]);

/** 触れている面が直径 5 mm の円と同じ広さになる、押し込みの深さ */
function depth(s: Solid): number {
  let a = 0,
    b = 2;
  for (let n = 0; n < 16; n++) {
    const d = (a + b) / 2;
    let area = 0;
    for (let x = -8; x < 8; x += 0.2)
      for (let y = -8; y < 8; y += 0.2) {
        const q = s.at(x, y);
        if (q && q[0] < d) area += 0.04;
      }
    if (area < (Math.PI * TOUCH * TOUCH) / 4) a = d;
    else b = d;
  }
  return a;
}
const PRESS: Readonly<Record<Skin, number>> = {
  finger: depth(SOLIDS.finger),
  thin: depth(SOLIDS.thin),
  thick: depth(SOLIDS.thick),
};
/** 押し込みの深さ。触れている間だけ、腹が平らにつぶれる。z はガラスとの距離 */
const press = (kind: Skin, z: number): number => PRESS[kind] * Math.max(0, 1 - z / 0.3);
/** 手袋の中の指の押し込み。厚い手袋の中では、力が広がるので腹をつぶさない */
const push = (kind: Skin, z: number): number => (kind === 'thick' ? 0 : press('finger', z));
/** d だけ押し込んだときの面の高さ。ガラスに当たる部分は平らになる。full は最も深い押し込み */
function squash(q: Span | null, d: number, full: number): Span | null {
  if (!q) return null;
  const e = q[0] - d;
  return [e <= 0 ? 0 : (e * e) / (e + (0.12 * d) / full), q[1] - d];
}

/** 手袋を含めた下の面と上の面の高さ。b は横、a は指の軸の向きの位置で、触れている中心から測る */
export function outer(kind: Skin, b: number, a: number, z: number): Span | null {
  return squash(SOLIDS[kind].at(a, b), press(kind, z), PRESS[kind]);
}
/** 指そのものの下の面と上の面の高さ */
export function inner(kind: Skin, b: number, a: number, z: number): Span | null {
  const q = squash(bare.at(a, b), push(kind, z), PRESS.finger),
    g = GLOVE[kind];
  return q && [q[0] + g, q[1] + g];
}
/** 爪の側の面の高さ */
export function back(kind: Skin, b: number, a: number, z: number): number | null {
  const q = bare.at(a, b);
  return q && q[1] + GLOVE[kind] - push(kind, z);
}

/** 上から見た輪郭。[横, 指の軸の向き] の並びで、付け根の側は開いている */
function around(kind: Skin): readonly P[] {
  const s = SOLIDS[kind],
    right: P[] = [],
    end = Math.min(44, s.to - 0.1);
  for (let n = 0; n <= 90; n++) {
    const a = s.from + (end - s.from) * (n / 90) ** 2;
    right.push([s.width(a), a]);
  }
  return [...[...right].reverse().map(([w, a]): P => [-w, a]), ...right.slice(1)];
}
export const OUTLINE: Readonly<Record<Skin, readonly P[]>> = {
  finger: around('finger'),
  thin: around('thin'),
  thick: around('thick'),
};
/** 距離 0 で触れている面の輪郭 */
export const PRINT: readonly P[] = Array.from({ length: 48 }, (_, i): P => {
  const t = (i / 24) * Math.PI;
  let r = 0;
  while (r < 6 && (bare.at(Math.sin(t) * r, Math.cos(t) * r)?.[0] ?? 9) < PRESS.finger) r += 0.05;
  return [Math.cos(t) * r, Math.sin(t) * r];
});
