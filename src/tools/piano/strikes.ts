/** 打った鍵と時刻の記録（DOM に依存しない）。曲の先の打鍵も、予約したときに入れる。時刻は AudioContext の時刻 [s] */
import { DAMPER_WAIT } from '@lib/acoustics/piano/strings';

export class Strikes {
  private list: { key: number; t: number }[] = [];

  /** 鍵 key を時刻 t に打つ。now は今の時刻（それまでに待ち終えた打鍵を捨てる） */
  add(key: number, t: number, now: number): void {
    this.list = this.list.filter((x) => now - x.t < DAMPER_WAIT);
    this.list.push({ key, t });
  }
  /** 時刻 at に、打ってから DAMPER_WAIT たっていない鍵（離していても、ダンパーはまだ下りない） */
  waiting(at: number): Set<number> {
    return new Set(this.list.filter((x) => at >= x.t && at - x.t < DAMPER_WAIT).map((x) => x.key));
  }
  /** 時刻 now より後の予約を取り消す */
  cancel(now: number): void {
    this.list = this.list.filter((x) => x.t <= now);
  }
  /** すべての音を止めたとき */
  clear(): void {
    this.list = [];
  }
}
