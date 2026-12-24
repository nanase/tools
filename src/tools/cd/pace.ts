/** 立体の図を描くのが間に合わない端末で、画素を減らす割合を決める */

/** 1 回の判定に使うコマの間隔の合計 [ms] と最小の数 */
const SPAN_MS = 600,
  LEAST = 5;
/** 間に合っていないとみなす間隔 [ms] と、続けてそうなったら減らす回数。一時の遅れでは減らさない */
const SLOW_MS = 26,
  TIMES = 2;
/** 減らす割合の下限と、1 回で減らす割合 */
const FLOOR = 0.5,
  CUT = 0.8;

export class Pace {
  /** 画素の密度に掛ける割合 */
  scale = 1;
  private gaps: number[] = [];
  private slow = 0;
  private last: number | null = null;

  /** 次の間隔を数えない。止めていた後と、図のほかに重い計算をしたコマの後に呼ぶ */
  skip(): void {
    this.last = null;
  }
  /** コマの時刻 now [ms] を受ける */
  tick(now: number): void {
    const gap = this.last === null ? null : now - this.last;
    this.last = now;
    if (gap === null || this.scale <= FLOOR) return;
    this.gaps.push(gap);
    if (this.gaps.length < LEAST || this.gaps.reduce((a, b) => a + b) < SPAN_MS) return;
    /* 1 コマだけの大きな遅れに引きずられないよう、中央の値で決める */
    const mid = this.gaps.sort((a, b) => a - b)[this.gaps.length >> 1];
    this.gaps = [];
    this.slow = mid > SLOW_MS ? this.slow + 1 : 0;
    if (this.slow < TIMES) return;
    this.slow = 0;
    this.scale = Math.max(FLOOR, this.scale * Math.min(CUT, Math.sqrt(SLOW_MS / mid)));
  }
}
