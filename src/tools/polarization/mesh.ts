/** 立体の図の部品の形を三角形で集める。1 頂点は位置 3・法線 3・色 3・材質 2 */
import { add, cross, mul, type P3, TAU, unit } from './vec';

export const STRIDE = 11;
/** 色 3・金属の度合い・粗さ。粗さ GLOW は光る面、TABLE は台の面 */
export type Mat = readonly [number, number, number, number, number];
export const GLOW = 2;
export const TABLE = 3;

export class Mesh {
  readonly d: number[] = [];
  get count(): number {
    return this.d.length / STRIDE;
  }
  private v(p: P3, n: P3, m: Mat): void {
    this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], m[0], m[1], m[2], m[3], m[4]);
  }
  /** 断面 [半径, 高さ] の列を、軸 ax のまわりに回した形。c が高さ 0 の点 */
  lathe(c: P3, ax: P3, prof: readonly (readonly [number, number])[], m: Mat, n = 40): void {
    const x = unit(Math.abs(ax[1]) > 0.9 ? cross(ax, [0, 0, 1]) : cross([0, 1, 0], ax));
    const y = cross(ax, x);
    const turn = Array.from({ length: n + 1 }, (_, k) => {
      const a = (k / n) * TAU;
      return add(mul(x, Math.cos(a)), y, Math.sin(a));
    });
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, h0] = prof[i];
      const [r1, h1] = prof[i + 1];
      const l = Math.hypot(r1 - r0, h1 - h0) || 1;
      const side = (h1 - h0) / l;
      const rise = -(r1 - r0) / l;
      const [c0, c1] = [add(c, ax, h0), add(c, ax, h1)];
      for (let k = 0; k < n; k++) {
        const [a, b] = [turn[k], turn[k + 1]];
        const [na, nb] = [add(mul(a, side), ax, rise), add(mul(b, side), ax, rise)];
        const [p, q, s, t] = [add(c0, a, r0), add(c0, b, r0), add(c1, b, r1), add(c1, a, r1)];
        this.v(p, na, m);
        this.v(q, nb, m);
        this.v(s, nb, m);
        this.v(p, na, m);
        this.v(s, nb, m);
        this.v(t, na, m);
      }
    }
  }
  /** 直方体。c は中心、ex・ey・ez は半分の長さの向き。角を b だけ落とす */
  box(c: P3, ex: P3, ey: P3, ez: P3, m: Mat, b = 0.02): void {
    const E = [ex, ey, ez];
    const L = E.map((e) => Math.hypot(...e));
    const U = E.map(unit);
    for (let i = 0; i < 3; i++)
      for (const s of [1, -1]) {
        const j = (i + 1) % 3;
        const k = (i + 2) % 3;
        const at = (h: number, u: number, v: number): P3 => add(add(add(c, U[i], h), U[j], u), U[k], v);
        const [u, v] = [L[j] - b, L[k] - b];
        const h = s * L[i];
        this.quad(at(h, -u, -v), at(h, u, -v), at(h, u, v), at(h, -u, v), mul(U[i], s), m);
        /* 辺の面取り */
        const g = s * (L[i] - b);
        for (const t of [1, -1])
          this.quad(
            at(h, t * u, -v),
            at(g, t * L[j], -v),
            at(g, t * L[j], v),
            at(h, t * u, v),
            unit(add(mul(U[i], s), U[j], t)),
            m,
          );
      }
  }
  quad(a: P3, b: P3, c: P3, d: P3, n: P3, m: Mat): void {
    for (const p of [a, b, c, a, c, d]) this.v(p, n, m);
  }
  ball(c: P3, r: number, m: Mat, flat = 1, n = 18): void {
    const prof = Array.from({ length: 11 }, (_, i) => {
      const a = (i / 10 - 0.5) * Math.PI;
      return [r * Math.cos(a), r * flat * Math.sin(a)] as const;
    });
    this.lathe(c, [0, 1, 0], prof, m, n);
  }
}
