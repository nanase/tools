/**
 * AudioWorklet の中で使う、時刻つきのイベントの予約キュー（ピアノ・オルガン・ギターのワークレット）。
 * 主スレッドが AudioContext の時刻 at を付けて送ったイベントを、その時刻のサンプルから始める。
 * 処理 1 回（128 サンプル）をイベントのサンプルで区切り、区切りごとに音を作る
 */
export class WorkletQueue<E extends { at: number }> {
  private q: E[] = [];

  /** fs は標本化周波数 [Hz]、fire は時刻の来たイベントを始める */
  constructor(
    private readonly fs: number,
    private readonly fire: (m: E) => void,
  ) {}

  /** 時刻の順に入れる。同じ時刻なら届いた順 */
  push(m: E): void {
    let i = this.q.length;
    while (i > 0 && this.q[i - 1].at > m.at) i--;
    this.q.splice(i, 0, m);
  }

  /** 予約をすべて消す */
  clear(): void {
    this.q = [];
  }

  /**
   * 処理の中のサンプル i までに時刻の来たイベントを始め、次のイベントのサンプル（なければ n）を返す。
   * n は処理のサンプルの数、frame は処理の最初のサンプルの番号（currentFrame）
   */
  next(i: number, n: number, frame: number): number {
    while (this.q.length) {
      const k = Math.round(this.q[0].at * this.fs) - frame;
      if (k > i) return Math.min(n, k);
      this.fire(this.q.shift() as E);
    }
    return n;
  }
}
