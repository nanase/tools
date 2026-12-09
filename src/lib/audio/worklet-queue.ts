/**
 * AudioWorklet の中で使う、時刻つきの出来事の予約キュー（ピアノ・オルガン・ギターのワークレット）。
 * 主スレッドが AudioContext の時刻 at を付けて送った出来事を、その時刻の標本から始める。
 * 処理 1 回（128 標本）を出来事の標本で区切り、区切りごとに音を作る
 */
export class WorkletQueue<E extends { at: number }> {
  private q: E[] = [];

  /** fs は標本化周波数 [Hz]、fire は時刻の来た出来事を始める */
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
   * 処理の中の標本 i までに時刻の来た出来事を始め、次の出来事の標本（なければ n）を返す。
   * n は処理の標本の数、frame は処理の最初の標本の番号（currentFrame）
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
