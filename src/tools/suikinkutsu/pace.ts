/** 描くのが間に合わない端末で、画素を減らす */

/** 画素の細かさの下限。SLOW_N コマの平均の間隔が SLOW_MS を超えたら減らす */
const MIN = 0.7,
  SLOW_MS = 26,
  SLOW_N = 40;
/** 減らしても間隔が縮まらないときに、あきらめるまでの回数 */
const TRIES = 2;

/**
 * 画面の更新が 30 fps に制限された端末では、画素を減らしてもコマの間隔は縮まらない。
 * 描画の遅れと区別するために、減らしても縮まらなければ元の細かさに戻す
 */
export class Pace {
  private sum = 0;
  private count = 0;
  /** 減らす前の細かさと間隔 */
  private from: { dpr: number; ms: number } | null = null;
  private tries = 0;
  /** 画素を減らしても縮まらなかった間隔 [ms] */
  private fixed = 0;
  constructor(public dpr: number) {}

  /** 1 コマごとに、前のコマからの間隔 [ms] を渡す */
  tick(ms: number): void {
    this.sum += ms;
    if (++this.count < SLOW_N) return;
    const avg = this.sum / this.count;
    this.sum = this.count = 0;
    if (avg < this.fixed * 0.85) this.fixed = 0;
    if (this.from) {
      if (avg < this.from.ms * 0.85) this.from = null;
      else if (this.tries >= TRIES || this.dpr <= MIN) {
        this.dpr = this.from.dpr;
        this.fixed = this.from.ms;
        this.from = null;
      }
    }
    if (avg <= Math.max(SLOW_MS, this.fixed * 1.3) || this.dpr <= MIN) return;
    if (!this.from) {
      this.from = { dpr: this.dpr, ms: avg };
      this.tries = 0;
    }
    this.tries++;
    this.dpr = Math.max(MIN, this.dpr * 0.8);
  }
}
