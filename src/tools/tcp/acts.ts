/** 図の全体でいま起きていることを 1 つの場面にまとめる。短い間に次々と替わらないように、読む時間を取る */
import type { Flow, Sim } from './sim';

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
  /** 場面を替えずに待つ。選んだ場面に着いてから止まるまでの間に立てる */
  pinned = false;
  act: Act = { k: 'none', h: '', say: '' };
  /** 場面が始まった時刻 [画面の秒] と、始まるたびに増える番号 */
  since = -99;
  no = 0;
  /** 場面の当人。キーは場所の番号。途中で替えたり止めたりしても、始まったときの送り手で説明する */
  who = new Map<number, Flow>();
  private lost = new Map<number, number>();
  private cut = new Map<number, number>();
  reset(): void {
    this.lost.clear();
    this.cut.clear();
    this.since = -99;
    this.act = { k: 'none', h: '', say: '' };
    this.late = [];
  }
  private go(k: Kind, clock: number, who: Flow[] = []): void {
    this.who = new Map(who.map((f) => [f.slot, f]));
    this.since = clock;
    this.no++;
    this.act = { k, h: '', say: '' };
  }
  update(sim: Sim, clock: number): void {
    const drops: Flow[] = [],
      cuts: Flow[] = [];
    for (const f of sim.slots) {
      if (!f) continue;
      const l = this.lost.get(f.id) ?? f.lost,
        c = this.cut.get(f.id) ?? f.cutT;
      if (f.lost > l) drops.push(f);
      if (f.cutT > c) cuts.push(f);
      this.lost.set(f.id, f.lost);
      this.cut.set(f.id, f.cutT);
    }
    const age = clock - this.since,
      /* 消えてから減らすまで、あふれる場面を見せる時間 */
      fall = 1.5 * Math.min(1, this.read),
      { k } = this.act,
      flows = sim.slots.filter((f) => !!f),
      q = sim.queue.length / sim.c.cap,
      gone = this.who.size > 0 && [...this.who.values()].every((f) => f.stopped);
    if (this.pinned && flows.length && !gone) {
      if (k === 'cut') for (const f of cuts) this.who.set(f.slot, f);
      else this.late.push(...cuts);
      if (k === 'drop') for (const f of drops) this.who.set(f.slot, f);
    } else if (!flows.length) {
      if (k !== 'none' || !this.act.h) this.go('none', clock);
    } else if (cuts.length) {
      if (k === 'cut' && age < this.read * 1.6) for (const f of cuts) this.who.set(f.slot, f);
      else if (k !== 'drop' || age > fall) this.go('cut', clock, cuts);
      else this.late.push(...cuts);
    } else if (this.late.length && age > fall) {
      this.go('cut', clock, this.late);
      this.late = [];
    } else if (drops.length && k === 'drop') for (const f of drops) this.who.set(f.slot, f);
    else if (drops.length && (k !== 'cut' || age > this.read)) this.go('drop', clock, drops);
    else if (gone) this.go(q >= 0.6 ? 'queue' : 'grow', clock);
    else if (age > this.read && (k !== 'drop' || age > this.read * 6)) {
      if (k === 'queue' ? q < 0.25 : k !== 'grow' && q < 0.55) this.go('grow', clock);
      else if (k !== 'queue' && q >= 0.6 && (k !== 'cut' || age > this.read * 2.5)) this.go('queue', clock);
    }
    Object.assign(this.act, this.words(sim));
  }
  private late: Flow[] = [];
  private words(sim: Sim): { h: string; say: string } {
    const { k } = this.act,
      fs = [...this.who.values()],
      reno = sim.slots.every((f) => !f || f.algo === 'reno');
    if (k === 'none') return { h: '送り手がいません', say: '家の横のメニューで輻輳制御の方式を選んでください。' };
    if (k === 'grow')
      return {
        h: '送れる数を増やす',
        say: reno
          ? '送れる数は確認応答を待たずに送り出せるパケットの数です。確認応答が戻る間は 1 往復ごとに 1 個ずつ増やし、どこまで送れるかを試します。'
          : '送れる数は確認応答を待たずに送り出せるパケットの数です。戻った確認応答をもとに、方式ごとの計算で変えます。',
      };
    if (k === 'queue')
      return {
        h: '待ち行列が伸びる',
        say: '細い回線へ出ていく数より着く数のほうが多くなりました。並んで待つ分だけ確認応答が戻るのも遅くなります。',
      };
    if (k === 'drop')
      return {
        h: '待ち行列があふれる',
        say: `${names(fs.map((f) => f.slot))}のパケットは並びきれずに破棄されました。送り手はまだ気づいていません。`,
      };
    const down = fs.filter((f) => f.algo !== 'bbr');
    if (!down.length)
      return {
        h: 'BBR は送れる数を半分にしない',
        say: `${names(this.who.keys())}はパケットの損失に気づきました。ただし BBR は送れる数を回線速度と往復時間の測定値から決めます。`,
      };
    const rto = down.every((f) => f.cutK === 'rto'),
      a = new Set(down.map((f) => (f.cutK === 'rto' ? '1 個' : f.algo === 'reno' ? '半分' : '7 割'))),
      h = `${names(down.map((f) => f.slot))}が送れる数を減らす`;
    return {
      h,
      say: rto
        ? '待っても確認応答が届かないので、パケットが失われたと判断します。送れる数を 1 個に戻して再送します。'
        : `後から送ったパケットの確認応答が先に戻ったので、前のパケットが途中で失われたと分かります。送れる数を${[...a].join('か')}に減らし、失われた分を再送します。`.replace(
            /([をか])(?=\d)/g,
            '$1 ',
          ),
    };
  }
}
