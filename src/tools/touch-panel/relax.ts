/** 1 回に動かす量の倍率 */
const OVER = 1.9;

/**
 * 差分法で電位を解く格子。誘電率 e と、電位を固定する点 fix を書いてから link を呼び、solve で繰り返す。
 * 格子の外へは電束が出ないとする。下の端（j = 0）の行はすべて固定すること
 */
export class Relax {
  /** 電位。上の端の外を読んでもよいように、1 行多く取る */
  readonly p: Float32Array;
  /** 比誘電率 */
  readonly e: Float32Array;
  /** 電位を固定する点は 1 */
  readonly fix: Uint8Array;
  /** 右隣・上隣との間の通しやすさ */
  readonly right: Float32Array;
  readonly up: Float32Array;
  /** 隣の 4 点の電位に掛ける割合（左・右・下・上の順）。足すと OVER になる */
  private readonly share: Float32Array;
  /** 固定しない点が続く範囲の、始まりと終わり */
  private readonly runs: Int32Array;
  private count = 0;

  constructor(
    readonly nx: number,
    readonly ny: number,
  ) {
    const n = nx * ny;
    this.p = new Float32Array(n + nx);
    this.e = new Float32Array(n);
    this.fix = new Uint8Array(n);
    this.right = new Float32Array(n);
    this.up = new Float32Array(n);
    this.share = new Float32Array(n * 4);
    this.runs = new Int32Array(n + 2);
  }

  /** e と fix から、繰り返しに使う割合を作り直す */
  link(): void {
    const { nx, ny, e, fix, right, up, share, runs } = this;
    let n = 0;
    for (let j = 0, k = 0; j < ny; j++) {
      let open = false;
      for (let i = 0; i < nx; i++, k++) {
        const a = e[k];
        right[k] = i < nx - 1 ? (2 * a * e[k + 1]) / (a + e[k + 1]) : 0;
        up[k] = j < ny - 1 ? (2 * a * e[k + nx]) / (a + e[k + nx]) : 0;
        if (!fix[k] !== open) {
          open = !open;
          runs[n++] = k;
        }
        if (!open) continue;
        const l = i ? right[k - 1] : 0,
          d = up[k - nx],
          s = OVER / (l + right[k] + d + up[k]),
          q = k * 4;
        share[q] = l * s;
        share[q + 1] = right[k] * s;
        share[q + 2] = d * s;
        share[q + 3] = up[k] * s;
      }
      if (open) runs[n++] = k;
    }
    this.count = n;
  }

  /** n 回繰り返す（SOR 法）。最後の回に、電位とつり合う値との差が最も大きかった点の差を返す */
  solve(n: number): number {
    const { p, nx, share, runs, count } = this;
    let big = 0;
    for (let s = 0; s < n; s++) {
      big = 0;
      for (let r = 0; r < count; r += 2) {
        const end = runs[r + 1];
        let k = runs[r],
          left = p[k - 1];
        for (let q = k * 4; k < end; k++, q += 4) {
          /* 直前の点の値を使う項を最後に足すと、前の点の計算を待つ時間が短くなる */
          const v = p[k],
            d =
              share[q + 1] * p[k + 1] +
              share[q + 2] * p[k - nx] +
              share[q + 3] * p[k + nx] -
              OVER * v +
              share[q] * left;
          left = v + d;
          p[k] = left;
          const a = d < 0 ? -d : d;
          if (a > big) big = a;
        }
      }
    }
    return big / OVER;
  }
}
