/**
 * 弦の図と計算結果に使う駒のアドミタンス（DOM に依存しない）。約 1 kHz より下の音の計算（low.ts）と条件をそろえる。
 * 響板の損失はモードごとの値を使い、ダンパーの下りた弦は響板への負荷として入れる
 */
import { BOARD_TOP, STATIC_TOP, stringLoad } from './low';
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
    this.lr = Float64Array.from(f, (v, m) => -Math.PI * eta[m] * v);
    this.li = Float64Array.from(f, (v, m) => 2 * Math.PI * v * Math.sqrt(1 - eta[m] ** 2 / 4));
    let M = 0;
    while (M < f.length && this.li[M] < 2 * Math.PI * BOARD_TOP) M++;
    this.M = M;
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
      { [a]: A, [b]: B } = this.P.board.pb;
    let re = 0,
      im = 0;
    /* 変位は Im z / li なので、速度は 力 × iw (o / li) ÷ ((s + iw)² + o²) */
    for (let m = 0; m < M; m++) {
      const s = -lr[m] - total[2 * m],
        o = li[m] + total[2 * m + 1],
        x = s * s + o * o - w * w,
        y = 2 * s * w,
        g = (A[m] * B[m] * w * o) / (li[m] * (x * x + y * y));
      re += g * y;
      im += g * x;
    }
    /* 上のモードは、たわみやすさだけを足す */
    for (let m = M; m < li.length && li[m] < 2 * Math.PI * STATIC_TOP; m++) im += (w * A[m] * B[m]) / li[m] ** 2;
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
