/** テスタの電圧の、直近の記録。横軸は時刻でなく位相で持つ */

const TURN = 2 * Math.PI;
/** 1 周期あたりの点の数（まとめて作り直すとき） */
const PER_CYCLE = 120;

export interface Sample {
  /** 位相 [rad] */
  th: number;
  /** 電圧の瞬時値 [V] */
  v: number;
}
export interface Mark {
  th: number;
  name: string;
}

export class Trace {
  samples: Sample[] = [];
  marks: Mark[] = [];
  /** @param cycles 残す長さ [周期] */
  constructor(readonly cycles: number) {}

  /** 位相 now までの記録を、f の値で作り直す */
  fill(now: number, f: (th: number) => number): void {
    const n = this.cycles * PER_CYCLE,
      from = now - this.cycles * TURN;
    this.marks = [];
    this.samples = Array.from({ length: n + 1 }, (_, i) => {
      const th = from + (i / n) * this.cycles * TURN;
      return { th, v: f(th) };
    });
  }
  /** 位相 now の値を足す。止めている間は、最後の値を書き換える */
  push(now: number, v: number): void {
    const last = this.samples.at(-1);
    if (last && last.th >= now) {
      last.v = v;
      return;
    }
    this.samples.push({ th: now, v });
    const from = now - this.cycles * TURN;
    while (this.samples.length > 2 && this.samples[1].th < from) this.samples.shift();
    this.marks = this.marks.filter((m) => m.th > from);
  }
  mark(now: number, name: string): void {
    this.marks.push({ th: now, name });
  }
}
