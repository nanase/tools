/** 描くのが遅い機械で、絵の細かさを下げる */

/** 絵の細かさの段。画面の画素の密度に掛ける */
const STEPS = [1, 0.75, 0.5, 0.35] as const;
/** この長さ [s] より遅いコマが続いたら、1 段下げる */
const SLOW = 1 / 24;
/** この長さ [s] のコマが STUCK 回続いたら、平均を待たずに 2 段下げる */
const HEAVY = 0.09;
const STUCK = 3;
/** 平均を取るコマの数と、初めの数えないコマの数。準備の直後は遅い */
const RUN = 12;
const SKIP = 4;

export class Pace {
  private step = 0;
  private sum = 0;
  private n = -SKIP;
  private stuck = 0;

  get scale(): number {
    return STEPS[this.step];
  }
  /** 数え直す。準備で止まるコマを、遅い機械と取り違えないようにする */
  rest(): void {
    this.sum = this.stuck = 0;
    this.n = -SKIP;
  }
  /** by 段下げて、数え直す */
  private drop(by: number): void {
    this.step = Math.min(STEPS.length - 1, this.step + by);
    this.rest();
  }
  /** 前のコマからの時間を記録する */
  note(dt: number): void {
    if (++this.n <= 0) return;
    this.sum += dt;
    this.stuck = dt > HEAVY ? this.stuck + 1 : 0;
    if (this.stuck >= STUCK) this.drop(2);
    else if (this.n >= RUN) this.drop(this.sum / RUN > SLOW ? 1 : 0);
  }
}
