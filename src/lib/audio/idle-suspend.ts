/**
 * 鳴らさない間は AudioContext を止めて CPU を休ませる。
 * keep() を呼ぶたびに数え直し、ms 経っても busy() が偽なら止める。busy() が真の間は止めずに数え直す。
 * stop() で数えるのをやめる（持ち主が AudioContext を止めたとき）。次の keep() でまた数える
 */

/** 最後に鳴らしてから止めるまでの時間 [ms] */
const IDLE_MS = 30000;

export interface IdleSuspendOptions {
  /** 止める AudioContext（まだ作っていなければ null） */
  ac: () => AudioContext | null;
  /** 止めてはいけない間（吹いている・弾いている・曲の演奏中）か */
  busy: () => boolean;
  /** 止めるまでの時間 [ms] */
  ms?: number;
}

export class IdleSuspend {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly o: IdleSuspendOptions) {}

  /** 止めるまでの時間を数え直す */
  keep(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.o.busy()) this.keep();
      else void this.o.ac()?.suspend();
    }, this.o.ms ?? IDLE_MS);
  }

  /** 数えるのをやめる（busy() が真の間の数え直しもやめる） */
  stop(): void {
    clearTimeout(this.timer);
  }
}
