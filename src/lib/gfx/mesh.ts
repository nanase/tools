/**
 * 三角形を集めて部品の形を作る。座標は世界の座標（X 右・Y 手前・Z 上。長さは等倍）で、
 * 頂点は 位置 3・法線 3・色 3・電圧 3（線の番号 a・b と割合 t。色で塗る所は a = −1）・つや 1 の 13 個の数。
 * 法線が 0 の面は光を受けずに、色のまま塗る。555 の基板の図と、水晶発振回路の水晶の図で使う
 */
export type V3 = readonly [number, number, number];
type RGB = readonly [number, number, number];
/** 塗り: 色か、線の電圧（番号）か、2 本の線の電圧の間 */
export type Paint = string | { a: number; b: number; t: number };
export const STRIDE = 13;

const TAU = Math.PI * 2;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const FLAT: V3 = [0, 0, 0];
const WHITE: RGB = [1, 1, 1];
const cache = new Map<string, RGB>();
export function rgb(hex: string): RGB {
  let c = cache.get(hex);
  if (!c) {
    const n = Number.parseInt(hex.slice(1), 16);
    c = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    cache.set(hex, c);
  }
  return c;
}

/** 一度作った形。値を変えるたびに図を組み直すので、変わらない部品の形を使い回す */
const made = new Map<string, Float32Array>();
const KEEP = 200;

export class Mesh {
  private buf = new Float32Array(0);
  private len = 0;
  /** つや（0〜1）。このあとに足す面に付く */
  gloss = 0.25;
  /** off なら何も作らない */
  constructor(private readonly off = false) {}

  get count(): number {
    return this.len / STRIDE;
  }
  /** 頂点の列 */
  get data(): Float32Array {
    return this.buf.subarray(0, this.len);
  }
  /** あと n 個の数を書けるようにする */
  private room(n: number): void {
    if (this.len + n <= this.buf.length) return;
    const big = new Float32Array(Math.max(this.buf.length * 2, this.len + n, STRIDE * 384));
    big.set(this.data);
    this.buf = big;
  }
  /** draw で足す形を key で覚えておき、次からは写すだけにする。key には、形を決める値をすべて入れる */
  once(key: string, draw: () => void): void {
    if (this.off) return;
    const old = made.get(key);
    if (old) {
      this.room(old.length);
      this.buf.set(old, this.len);
      this.len += old.length;
      return;
    }
    const from = this.len,
      { gloss } = this;
    draw();
    this.gloss = gloss;
    if (made.size >= KEEP) made.clear();
    made.set(key, this.buf.slice(from, this.len));
  }
  private v(p: V3, n: V3, c: Paint): void {
    this.room(STRIDE);
    const { buf: d, len: i } = this,
      ink = typeof c === 'string',
      k = ink ? rgb(c) : WHITE;
    d[i] = p[0];
    d[i + 1] = p[1];
    d[i + 2] = p[2];
    d[i + 3] = n[0];
    d[i + 4] = n[1];
    d[i + 5] = n[2];
    d[i + 6] = k[0];
    d[i + 7] = k[1];
    d[i + 8] = k[2];
    d[i + 9] = ink ? -1 : c.a;
    d[i + 10] = ink ? -1 : c.b;
    d[i + 11] = ink ? 0 : c.t;
    d[i + 12] = this.gloss;
    this.len += STRIDE;
  }
  tri(p: V3, q: V3, r: V3, np: V3, nq: V3, nr: V3, cp: Paint, cq = cp, cr = cp): void {
    if (this.off) return;
    this.v(p, np, cp);
    this.v(q, nq, cq);
    this.v(r, nr, cr);
  }
  /** 平らな四角。角は外から見て左回り */
  quad(a: V3, b: V3, c: V3, d: V3, col: Paint, n: V3 = norm(cross(sub(b, a), sub(c, a)))): void {
    const g = this.gloss;
    /* 平らな面は、面の全体が一度に光って白くなるので弱める */
    if (n !== FLAT) this.gloss *= 0.3;
    this.tri(a, b, c, n, n, n, col);
    this.tri(a, c, d, n, n, n, col);
    this.gloss = g;
  }

  /** 箱。角を e だけ面取りする。底は作らない */
  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: string, e = 0): void {
    if (this.off) return;
    const ring = (i: number, z: number): V3[] => [
        [x0 + i, y0 + i, z],
        [x1 - i, y0 + i, z],
        [x1 - i, y1 - i, z],
        [x0 + i, y1 - i, z],
      ],
      side = (lo: V3[], hi: V3[]) => {
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          this.quad(lo[i] as V3, lo[j] as V3, hi[j] as V3, hi[i] as V3, c);
        }
      },
      t = ring(e, z1) as [V3, V3, V3, V3];
    side(ring(0, z0), ring(0, z1 - e));
    if (e) side(ring(0, z1 - e), t);
    this.quad(...t, c);
  }

  /**
   * 軸のまわりに回した形。軸は 'x'・'y'・'z' の向きで o を通る。prof は軸の位置 t・半径 r・そこから先の色。
   * 同じ t が続く所は段で、角を丸めずに塗る
   */
  spin(
    o: V3,
    axis: 'x' | 'y' | 'z',
    prof: readonly (readonly [t: number, r: number, c: string])[],
    n = 28,
    tint?: (a: number, c: string) => string,
  ): void {
    if (this.off) return;
    const turn = Array.from({ length: n + 1 }, (_, i) => [Math.cos((i / n) * TAU), Math.sin((i / n) * TAU)] as const),
      at = (t: number, r: number, i: number): V3 => {
        const [cos, sin] = turn[i] as (typeof turn)[number],
          u = r * cos,
          w = r * sin;
        return axis === 'z'
          ? [o[0] + u, o[1] + w, o[2] + t]
          : axis === 'x'
            ? [o[0] + t, o[1] + u, o[2] + w]
            : [o[0] + w, o[1] + t, o[2] + u];
      },
      nr = (s: V3, i: number): V3 => {
        const [cos, sin] = turn[i] as (typeof turn)[number],
          u = s[1] * cos,
          w = s[1] * sin;
        return axis === 'z' ? [u, w, s[0]] : axis === 'x' ? [s[0], u, w] : [w, s[0], u];
      },
      /* 区間の向き [軸, 半径] */
      sl = prof.slice(1).map((q, k): V3 => {
        const p = prof[k] as (typeof prof)[number],
          dt = q[0] - p[0],
          dr = q[1] - p[1],
          l = Math.hypot(dt, dr) || 1;
        return [-dr / l, dt / l, 0];
      }),
      /* 向きがほぼ同じ区間の間だけ、法線をならす */
      mid = (a: V3 | undefined, b: V3): V3 => {
        if (!a || a[0] * b[0] + a[1] * b[1] < 0.72) return b;
        return norm([a[0] + b[0], a[1] + b[1], 0]);
      };
    sl.forEach((s, k) => {
      const [t0, r0, c] = prof[k] as (typeof prof)[number],
        [t1, r1] = prof[k + 1] as (typeof prof)[number],
        s0 = mid(sl[k - 1], s),
        s1 = mid(sl[k + 1], s);
      let a = at(t0, r0, 0),
        p = at(t1, r1, 0),
        na = nr(s0, 0),
        np = nr(s1, 0);
      for (let i = 0; i < n; i++) {
        const col = tint ? tint(((i + 0.5) / n) * TAU, c) : c,
          b = at(t0, r0, i + 1),
          q = at(t1, r1, i + 1),
          nb = nr(s0, i + 1),
          nq = nr(s1, i + 1);
        if (r0 > 1e-3) this.tri(a, b, q, na, nb, nq, col);
        if (r1 > 1e-3) this.tri(a, q, p, na, nq, np, col);
        [a, p, na, np] = [b, q, nb, nq];
      }
    });
  }

  /** 針金。点を順につなぐ */
  tube(ps: readonly V3[], r: number, c: string, n = 8): void {
    if (this.off) return;
    const rings = ps.map((p, k) => {
      const w = norm(sub((ps[k + 1] ?? p) as V3, (ps[k - 1] ?? p) as V3)),
        a = norm(cross(w, Math.abs(w[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1])),
        b = cross(w, a);
      return Array.from({ length: n + 1 }, (_, i) => {
        const g = (i / n) * TAU,
          m: V3 = [0, 1, 2].map(
            (j) => (a[j] as number) * Math.cos(g) + (b[j] as number) * Math.sin(g),
          ) as unknown as V3;
        return { p: [p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r] as V3, m };
      });
    });
    for (let k = 1; k < rings.length; k++)
      for (let i = 0; i < n; i++) {
        const A = rings[k - 1]?.[i],
          B = rings[k - 1]?.[i + 1],
          C = rings[k]?.[i + 1],
          D = rings[k]?.[i];
        if (!A || !B || !C || !D) continue;
        this.tri(A.p, B.p, C.p, A.m, B.m, C.m, c);
        this.tri(A.p, C.p, D.p, A.m, C.m, D.m, c);
      }
  }

  /* ---------- 水平な面に刷ったもの（光を受けない） ---------- */
  disc(x: number, y: number, z: number, r: number, c: Paint, n = 20, lit = false): void {
    if (this.off) return;
    const m: V3 = lit ? [0, 0, 1] : FLAT,
      at = (i: number): V3 => [x + r * Math.cos((i / n) * TAU), y + r * Math.sin((i / n) * TAU), z];
    for (let i = 0; i < n; i++) this.tri([x, y, z], at(i), at(i + 1), m, m, m, c);
  }
  /** 折れ線。角と端は丸い */
  ribbon(ps: readonly (readonly [number, number])[], z: number, w: number, c: Paint, round = true): void {
    if (this.off) return;
    const h = w / 2;
    ps.forEach((p, k) => {
      if (round) this.disc(p[0], p[1], z, h, c, 12);
      const q = ps[k + 1];
      if (!q) return;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        ux = (-(q[1] - p[1]) / l) * h,
        uy = ((q[0] - p[0]) / l) * h;
      this.quad(
        [p[0] - ux, p[1] - uy, z],
        [q[0] - ux, q[1] - uy, z],
        [q[0] + ux, q[1] + uy, z],
        [p[0] + ux, p[1] + uy, z],
        c,
        FLAT,
      );
    });
  }
  /** 四角。a・b を渡すと、縦（v）か横（h）に電圧の色が変わる */
  rect(x0: number, y0: number, x1: number, y1: number, z: number, c: Paint | [number, number], dir = 'v'): void {
    const [ca, cb, cc, cd]: Paint[] = Array.isArray(c)
      ? [0, dir === 'v' ? 0 : 1, 1, dir === 'v' ? 1 : 0].map((t) => ({ a: c[0], b: c[1], t }))
      : [c, c, c, c];
    const p: [V3, V3, V3, V3] = [
      [x0, y0, z],
      [x1, y0, z],
      [x1, y1, z],
      [x0, y1, z],
    ];
    this.tri(p[0], p[1], p[2], FLAT, FLAT, FLAT, ca as Paint, cb as Paint, cc as Paint);
    this.tri(p[0], p[2], p[3], FLAT, FLAT, FLAT, ca as Paint, cc as Paint, cd as Paint);
  }
}

/** SVG の path の書き方（M L H V と h v l z）を折れ線の組にする */
export function lines(d: string): [number, number][][] {
  const out: [number, number][][] = [];
  let x = 0,
    y = 0;
  for (const m of d.matchAll(/([MLHVhvlz])([^MLHVhvlz]*)/g)) {
    const n = [...(m[2] as string).matchAll(/-?\d*\.?\d+/g)].map((q) => +q[0]),
      cur = out.at(-1);
    const go = (nx: number, ny: number) => {
      x = nx;
      y = ny;
      out.at(-1)?.push([x, y]);
    };
    switch (m[1]) {
      case 'M':
        [x, y] = n as [number, number];
        out.push([[x, y]]);
        break;
      case 'L':
      case 'l':
        for (let i = 0; i + 1 < n.length; i += 2)
          m[1] === 'L' ? go(n[i] as number, n[i + 1] as number) : go(x + (n[i] as number), y + (n[i + 1] as number));
        break;
      case 'H':
        go(n[0] as number, y);
        break;
      case 'h':
        go(x + (n[0] as number), y);
        break;
      case 'V':
        go(x, n[0] as number);
        break;
      case 'v':
        go(x, y + (n[0] as number));
        break;
      case 'z':
        if (cur) go(...(cur[0] as [number, number]));
    }
  }
  return out;
}
