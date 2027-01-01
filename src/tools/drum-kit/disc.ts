/** 太鼓の膜とシンバルの面。円を半径 NR × 周 NT に刻み、揺れに合わせて形を書き替える */
import { isPlate, type Piece, profile } from './pieces';

/** 半径と周の刻み */
export const NR = 22,
  NT = 72;
/** シンバルの中央の穴の半径の割合 */
export const HOLE = 0.02;
/** 1 頂点の数の個数: 位置 3・法線 3・揺れ 1 */
export const STRIDE = 7;

/** 三角形の頂点の番号 */
export const INDEX = Uint32Array.from(
  Array.from({ length: NR * NT }, (_, q) => {
    const k = q % NT,
      a = q,
      b = q - k + ((k + 1) % NT);
    return [a, b + NT, a + NT, a, b, b + NT];
  }).flat(),
);

export class Disc {
  readonly data = new Float32Array((NR + 1) * NT * STRIDE);
  private readonly base: Float64Array;
  private readonly hole: number;
  private readonly R: number;
  constructor(p: Piece) {
    const plate = isPlate(p),
      at = profile(p);
    this.hole = plate ? HOLE : 0;
    this.R = plate ? p.R : p.R - 2;
    this.base = Float64Array.from({ length: NR + 1 }, (_, i) => at(this.u(i)));
    this.shape(null);
  }
  /** 半径の刻み i の、中心からの割合 */
  private u(i: number): number {
    return this.hole + (1 - this.hole) * (i / NR);
  }
  /** f は (NR + 1) × NT の、面からの盛り上がり [mm]。色にも使う */
  shape(f: Float32Array | null): void {
    const { data, base, R } = this,
      h = (i: number, k: number) => base[i] + (f ? f[i * NT + ((k + NT) % NT)] : 0);
    for (let i = 0; i <= NR; i++) {
      const r = this.u(i) * R,
        i0 = Math.max(0, i - 1),
        i1 = Math.min(NR, i + 1),
        run = (this.u(i1) - this.u(i0)) * R;
      for (let k = 0; k < NT; k++) {
        const t = (k / NT) * Math.PI * 2,
          c = Math.cos(t),
          s = Math.sin(t),
          dr = (h(i1, k) - h(i0, k)) / run,
          dt = r > 1 ? (h(i, k + 1) - h(i, k - 1)) / ((4 * Math.PI * r) / NT) : 0,
          nx = -(dr * c - dt * s),
          nz = -(dr * s + dt * c),
          l = 1 / Math.hypot(nx, 1, nz);
        data.set([r * c, h(i, k), r * s, nx * l, l, nz * l, f ? f[i * NT + k] : 0], (i * NT + k) * STRIDE);
      }
    }
  }
}
