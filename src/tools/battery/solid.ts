/** 三角形の並び。1 頂点は位置 3・法線 3・色 3・材質 1 の 10 個の数 */
export type P3 = [number, number, number];
export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: P3, b: P3): P3 => add(a, b, -1);
export const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: P3): P3 => mul(a, 1 / (Math.hypot(...a) || 1));
export const FLOATS = 10;
/** 材質 */
export const M = { plain: 0, glow: 1, shiny: 2, metal: 3, grain: 4, desk: 5, cloth: 6 } as const;
export type Mat = (typeof M)[keyof typeof M];
export const rgb = (h: string): P3 => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2) as P3;
/** 物を置く座標系。x・u・n は右・上・手前の向き */
export interface Frame {
  o: P3;
  x: P3;
  u: P3;
  n: P3;
}
export const to = (f: Frame, x: number, u: number, n: number): P3 => add(add(add(f.o, f.x, x), f.u, u), f.n, n);
export const turn = (f: Frame, x: number, u: number, n: number): P3 => add(add(mul(f.x, x), f.u, u), f.n, n);
export const frame = (o: P3, tilt = 0): Frame => ({
  o,
  x: [1, 0, 0],
  u: [0, Math.cos(tilt), -Math.sin(tilt)],
  n: [0, Math.sin(tilt), Math.cos(tilt)],
});

export class Solid {
  d: number[] = [];
  quad(p: readonly P3[], n: P3 | readonly P3[], c: P3, k: Mat): void {
    const N = (typeof n[0] === 'number' ? [n, n, n, n] : n) as P3[];
    for (const i of [0, 1, 2, 0, 2, 3]) this.d.push(...p[i], ...N[i], ...c, k);
  }
  /**
   * 横に寝た筒の輪。x0〜x1、半径 r0〜r1。half なら手前の半分を切り取り、切り口に面を張る。
   * taper は x1 側の半径の差
   */
  ring(
    f: Frame,
    x0: number,
    x1: number,
    r0: number,
    r1: number,
    col: string,
    k: Mat,
    half = true,
    taper = 0,
    cut = col,
  ): void {
    const c = rgb(col);
    const e = rgb(cut);
    const N = half ? 36 : 40;
    const span = half ? Math.PI : Math.PI * 2;
    const at = (a: number): [number, number] => [Math.cos(a), -Math.sin(a)];
    for (let i = 0; i < N; i++) {
      const [a, b] = [at((i / N) * span), at(((i + 1) / N) * span)];
      const [na, nb] = [turn(f, 0, ...a), turn(f, 0, ...b)];
      const q = (x: number, r: number, v: [number, number]): P3 => to(f, x, v[0] * r, v[1] * r);
      this.quad([q(x0, r1, a), q(x1, r1 + taper, a), q(x1, r1 + taper, b), q(x0, r1, b)], [na, na, nb, nb], c, k);
      if (r0 > 0.001)
        this.quad(
          [q(x0, r0, a), q(x1, r0, a), q(x1, r0, b), q(x0, r0, b)],
          [mul(na, -1), mul(na, -1), mul(nb, -1), mul(nb, -1)],
          c,
          k,
        );
      for (const [x, s, t] of [
        [x0, -1, 0],
        [x1, 1, taper],
      ] as const)
        this.quad([q(x, r0, a), q(x, r1 + t, a), q(x, r1 + t, b), q(x, r0, b)], mul(f.x, s), c, k);
    }
    if (half)
      for (const s of [1, -1])
        this.quad(
          [to(f, x0, r0 * s, 0), to(f, x1, r0 * s, 0), to(f, x1, (r1 + taper) * s, 0), to(f, x0, r1 * s, 0)],
          f.n,
          e,
          k === M.shiny ? M.plain : k,
        );
  }
  /** 球。hemi なら上半分だけ */
  ball(c: P3, r: number, col: string, k: Mat, sy = 1): void {
    const C = rgb(col);
    const p = (i: number, j: number): P3 => {
      const [a, b] = [(i / 20) * Math.PI * 2, (j / 12) * Math.PI];
      return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
    };
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < 12; j++) {
        const q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
        this.quad(
          q.map((v) => add(c, [v[0] * r, v[1] * r * sy, v[2] * r])),
          q,
          C,
          k,
        );
      }
  }
  box(f: Frame, c: P3, h: P3, col: string, k: Mat): void {
    const C = rgb(col);
    const ax = [f.x, f.u, f.n];
    const o = to(f, ...c);
    for (let a = 0; a < 3; a++)
      for (const s of [1, -1]) {
        const [b, d] = [(a + 1) % 3, (a + 2) % 3];
        const m = add(o, ax[a], s * h[a]);
        const q = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => add(add(m, ax[b], i * h[b]), ax[d], j * h[d]));
        this.quad(q, mul(ax[a], s), C, k);
      }
  }
  /** 立てた筒 */
  post(c: P3, y0: number, y1: number, r0: number, r1: number, col: string, k: Mat): void {
    const f: Frame = { o: c, x: [0, 1, 0], u: [1, 0, 0], n: [0, 0, 1] };
    this.ring(f, y0, y1, 0, r0, col, k, false, r1 - r0);
  }
  /** 点の列に沿った丸い線 */
  tube(ps: readonly P3[], r: number, col: string, k: Mat): void {
    const C = rgb(col);
    const N = 10;
    let side: P3 = [0, 0, 1];
    const rows = ps.map((p, i) => {
      const t = unit(sub(ps[Math.min(ps.length - 1, i + 1)], ps[Math.max(0, i - 1)]));
      side = unit(sub(side, mul(t, dot(side, t))));
      const up = cross(t, side);
      return Array.from({ length: N + 1 }, (_, j) => {
        const a = (j / N) * Math.PI * 2;
        const n = add(mul(side, Math.cos(a)), up, Math.sin(a));
        return [add(p, n, r), n] as const;
      });
    });
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < N; j++) {
        const q = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]];
        this.quad(
          q.map((v) => v[0]),
          q.map((v) => v[1]),
          C,
          k,
        );
      }
  }
}
/** 通る点をなめらかにつなぐ */
export function smooth(ps: readonly P3[], n = 10): P3[] {
  const out: P3[] = [];
  for (let i = 0; i < ps.length - 1; i++) {
    const [a, b, c, d] = [ps[Math.max(0, i - 1)], ps[i], ps[i + 1], ps[Math.min(ps.length - 1, i + 2)]];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t),
        ) as P3,
      );
    }
  }
  out.push(ps[ps.length - 1]);
  return out;
}
