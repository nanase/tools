/**
 * ラジオのページで、塔と人を時間をかけて動かす仕組み。場面を選んだときと、景色を押して人を歩かせたときに使う。
 * 進み具合はゆっくり始まりゆっくり止まる形（前半は 2t²）にする
 */

interface Run {
  /** 0〜1 の進み具合の位置へ置く */
  put: (t: number) => void;
  ms: number;
  from: number;
  /** 途中でやめるときに、行き先へ進める。人の歩きは、今いる所で止める */
  finish: boolean;
}

export class Tween {
  private run: Run | null = null;
  /** 途中でやめたので、次の step で画面と受信の計算を位置に合わせる */
  private stopped = false;

  get active(): boolean {
    return this.run !== null;
  }

  /** put を時刻 now [ms] から ms かけて 0 から 1 へ進める。finish なら、途中でやめたときに行き先へ進める */
  start(put: (t: number) => void, ms: number, now: number, finish: boolean): void {
    put(0);
    this.run = { put, ms, from: now, finish };
  }

  /** 動きを捨てる（行き先へも進めない） */
  drop(): void {
    this.run = null;
  }

  /** 途中の動きをやめる。条件を変える前に呼ぶ（あとから呼ぶと、変えた値を行き先の値で上書きする） */
  settle(): void {
    if (!this.run) return;
    if (this.run.finish) this.run.put(1);
    this.run = null;
    this.stopped = true;
  }

  /** 時刻 now [ms] の所まで進める。前に呼んだときから、どこも動いていなければ false */
  step(now: number): boolean {
    const { run, stopped } = this;
    this.stopped = false;
    if (!run) return stopped;
    const t = Math.min(1, Math.max(0, (now - run.from) / run.ms));
    run.put(t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
    if (t >= 1) this.run = null;
    return true;
  }
}
