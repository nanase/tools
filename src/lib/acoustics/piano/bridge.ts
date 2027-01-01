/**
 * 弦の図と計算結果に使う駒のアドミタンス（DOM に依存しない）。約 1 kHz より下の音の計算（low.ts）と条件をそろえる。
 * 響板の損失はモードごとの値を使い、ダンパーの下りた弦は響板への負荷として入れる
 */
import { BOARD_TOP, stringLoad } from './low';
import type { Piano } from './model';
import { KEYS } from './strings';

export class LoadedBridge {
  private readonly M: number;
  /** モードの極（実部・虚部） [1/s] */
  private readonly lr: Float64Array;
  private readonly li: Float64Array;
  /** 鍵ごとの弦の負荷と、いつも掛かる負荷 */
  private readonly load: Float64Array[];
  private readonly load0: Float64Array;
  /** 今の負荷の合計 */
  private readonly total: Float64Array;

  constructor(private readonly P: Piano) {
    const { f, eta, pb } = P.board;
    let M = 0;
    while (M < f.length && f[M] < BOARD_TOP) M++;
    this.M = M;
    this.lr = Float64Array.from({ length: M }, (_, m) => -Math.PI * eta[m] * f[m]);
    this.li = Float64Array.from({ length: M }, (_, m) => Math.sqrt((2 * Math.PI * f[m]) ** 2 - this.lr[m] ** 2));
    this.load0 = new Float64Array(2 * M);
    this.load = P.keys.map((_, k) => stringLoad(P, { li: this.li, pb }, k, this.load0));
    this.total = this.load0.slice();
  }

  /** free(k) が true の鍵（0 から）のほかは、ダンパーが下りているとする */
  damp(free: (k: number) => boolean): void {
    this.total.set(this.load0);
    for (let k = 0; k < KEYS; k++)
      if (!free(k)) for (let i = 0; i < this.total.length; i++) this.total[i] += this.load[k][i];
  }

  /** 鍵 a と b（0 から）の駒の間のアドミタンス [s/kg]（角周波数 w） */
  at(a: number, b: number, w: number): [number, number] {
    const { M, lr, li, total } = this,
      { f, pb } = this.P.board,
      A = pb[a],
      B = pb[b];
    let re = 0,
      im = 0;
    for (let m = 0; m < M; m++) {
      const s = -lr[m] - total[2 * m],
        o = li[m] + total[2 * m + 1],
        p = (A[m] * B[m]) / 2,
        x = w - o,
        y = w + o,
        g = p / (s * s + x * x),
        h = p / (s * s + y * y);
      re += (g + h) * s;
      im -= g * x + h * y;
    }
    /* 上のモードは、たわみやすさだけを足す */
    for (let m = M; m < f.length; m++) im += (w * A[m] * B[m]) / (2 * Math.PI * f[m]) ** 2;
    return [re, im];
  }
}

const made = new WeakMap<Piano, LoadedBridge>();
/** P の駒。1 度作ったものを使い回す */
export function loadedBridge(P: Piano): LoadedBridge {
  const b = made.get(P) ?? new LoadedBridge(P);
  made.set(P, b);
  return b;
}
