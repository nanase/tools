/** 図の全体でいま起きていることを 1 つの場面にまとめる。短い間に次々と替わらないように、読む時間を取る */
import type { Sim } from './sim';

export type Kind = 'grow' | 'queue' | 'drop' | 'cut' | 'none';
export interface Act {
  k: Kind;
  h: string;
  say: string;
}
const names = (a: Iterable<number>): string => {
  const n = [...a].sort().map((i) => i + 1);
  return `送り手 ${n.join('・')} `;
};
export class Acts {
  /** 1 つの場面を続ける時間の下限 [画面の秒]。選んだ場面まで早送りする間は短くする */
  read = 5;
  act: Act = { k: 'none', h: '', say: '' };
  /** 場面が始まった時刻 [画面の秒] と、始まるたびに増える番号 */
  since = -99;
  no = 0;
  who = new Set<number>();
  private lost = new Map<number, number>();
  private cut = new Map<number, number>();
  reset(): void {
    this.lost.clear();
    this.cut.clear();
    this.since = -99;
    this.act = { k: 'none', h: '', say: '' };
    this.late = [];
  }
  private go(k: Kind, clock: number, who: number[] = []): void {
    this.who = new Set(who);
    this.since = clock;
    this.no++;
    this.act = { k, h: '', say: '' };
  }
  update(sim: Sim, clock: number): void {
    const drops: number[] = [],
      cuts: number[] = [];
    for (const f of sim.slots) {
      if (!f) continue;
      const l = this.lost.get(f.id) ?? f.lost,
        c = this.cut.get(f.id) ?? f.cutT;
      if (f.lost > l) drops.push(f.slot);
      if (f.cutT > c) cuts.push(f.slot);
      this.lost.set(f.id, f.lost);
      this.cut.set(f.id, f.cutT);
    }
    const age = clock - this.since,
      { k } = this.act,
      flows = sim.slots.filter((f) => !!f);
    if (!flows.length) {
      if (k !== 'none' || !this.act.h) this.go('none', clock);
    } else if (cuts.length) {
      if (k === 'cut' && age < this.read * 1.6) for (const c of cuts) this.who.add(c);
      else if (k !== 'drop' || age > 1.5) this.go('cut', clock, cuts);
      else this.late.push(...cuts);
    } else if (this.late.length && age > 1.5) {
      this.go('cut', clock, this.late);
      this.late = [];
    } else if (drops.length && k === 'drop') for (const d of drops) this.who.add(d);
    else if (drops.length && (k !== 'cut' || age > this.read)) this.go('drop', clock, drops);
    else if (age > this.read && (k !== 'drop' || age > this.read * 6)) {
      const q = sim.queue.length / sim.c.cap;
      if (k === 'queue' ? q < 0.25 : k !== 'grow' && q < 0.55) this.go('grow', clock);
      else if (k !== 'queue' && q >= 0.6 && (k !== 'cut' || age > this.read * 2.5)) this.go('queue', clock);
    }
    Object.assign(this.act, this.words(sim));
  }
  private late: number[] = [];
  private words(sim: Sim): { h: string; say: string } {
    const { k } = this.act,
      fs = [...this.who].map((i) => sim.slots[i]).filter((f) => !!f),
      reno = sim.slots.every((f) => !f || f.algo === 'reno');
    if (k === 'none') return { h: '送り手がいません', say: '家の横のメニューで、速度の決め方を選んでください。' };
    if (k === 'grow')
      return {
        h: '送れる数を増やす',
        say: reno
          ? '送れる数は、確認を待たずに送り出せるパケットの数です。確認が戻る間は 1 往復ごとに 1 個ずつ増やし、どこまで送れるかを試します。'
          : '送れる数は、確認を待たずに送り出せるパケットの数です。戻った確認をもとに、それぞれの決め方で変えます。',
      };
    if (k === 'queue')
      return {
        h: '待ち行列が伸びる',
        say: '細い回線へ出ていく数より、着く数のほうが多くなりました。並んで待つ分だけ、確認が戻るのも遅くなります。',
      };
    if (k === 'drop')
      return {
        h: '待ち行列があふれる',
        say: `${names(fs.map((f) => f.slot))}のパケットは並びきれずに消えました。送り手はまだ気づいていません。`,
      };
    const down = fs.filter((f) => f.algo !== 'bbr');
    if (!down.length)
      return {
        h: 'BBR は半分にしない',
        say: `${names(this.who)}は消えたことに気づきました。ただし BBR は、送れる数を回線の速さと往復の時間の測定値から決めます。`,
      };
    const rto = down.every((f) => f.cutK === 'rto'),
      a = new Set(down.map((f) => (f.cutK === 'rto' ? '1 個' : f.algo === 'reno' ? '半分' : '7 割'))),
      h = `${names(down.map((f) => f.slot))}が減らす`;
    return {
      h,
      say: rto
        ? '待っても確認が届かないので、パケットが消えたと判断します。送れる数を 1 個に戻して送り直します。'
        : `後から送った分の確認が先に戻ったので、途中で消えたと分かります。送れる数を${[...a]
            .join('か')
            .replace('か1', 'か 1')}に減らし、消えた分を送り直します。`,
    };
  }
}
