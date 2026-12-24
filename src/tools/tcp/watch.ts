/** 計算の進みを見て、いまの場面・減らした数・消えたパケットの置き場・再生の速さと止める時を決める。DOM には触れない */
import { Acts, type Kind } from './acts';
import type { Flow, Pkt, Sim } from './sim';

/** あふれた箱が置き場に落ちるまでの時間 [画面の秒] */
export const FALL = 1.1;
/** 気づかれた箱が消えていく時間 [画面の秒] */
export const FADE = 1.6;
/** 場面に着くまでの早送りと、出来事を読む間の倍率 */
const FAST = 5;
const SLOW = 0.5;
/** 出来事を遅く見せる時間 [画面の秒] */
const HOLD = 5;

/** 減らしたとき。at は画面の時刻、from は減らす前の数 */
export interface Cut {
  t: number;
  at: number;
  from: number;
}
/** 置き場の箱。i は置く場所、at は落ち始め、end は送り手が気づいた時刻 [画面の秒]。まだなら 0 */
export interface Lost {
  i: number;
  at: number;
  end: number;
}

export class Watch {
  readonly acts = new Acts();
  readonly cuts = new Map<Flow, Cut>();
  readonly lost = new Map<Pkt, Lost>();
  /** 再生の速さの倍率。目標へなめらかに近づける */
  factor = 1;
  private readonly was = new Map<Flow, number>();
  /** 見終えた、消えたパケット。開く前に消えていた分は置き場に出さない */
  private readonly old = new WeakSet<Pkt>();
  private seen: Sim | undefined;
  /** 押したときの場面の番号。待っていなければ -1 */
  private from = -1;
  /** 止まる場面。空なら次に替わった場面で止まる */
  private want: Kind | '' = '';
  private stopAt = 0;

  /** 場面 k（空なら次の場面）まで進めて止める */
  go(k: Kind | ''): void {
    this.want = k;
    this.from = this.acts.no;
    this.stopAt = 0;
  }
  cancel(): void {
    this.from = -1;
    this.stopAt = 0;
  }
  /** 画面の時刻 clock までの進みを見る。選んだ場面に着いて止めるときに true を返す */
  follow(sim: Sim, clock: number): boolean {
    const first = sim !== this.seen;
    if (first) {
      this.seen = sim;
      this.acts.reset();
      this.cuts.clear();
      this.was.clear();
      this.lost.clear();
    }
    this.drops(sim, clock, first);
    for (const f of sim.slots) {
      if (!f) continue;
      const c = this.cuts.get(f);
      if (!c) this.cuts.set(f, { t: f.cutT, at: -99, from: 0 });
      else if (c.t !== f.cutT)
        this.cuts.set(f, { t: f.cutT, at: f.algo === 'bbr' ? -99 : clock, from: this.was.get(f) ?? 0 });
      this.was.set(f, Math.floor(f.cc.cwnd));
    }
    const { acts } = this,
      far = this.from >= 0 && !this.stopAt;
    acts.read = far ? 1 : HOLD;
    acts.update(sim, clock);
    const { k } = acts.act,
      moved = acts.no !== this.from,
      there = this.want ? k === this.want : moved,
      event = k === 'drop' || k === 'cut',
      goal = far && !there ? FAST : event && clock - acts.since < HOLD ? SLOW : 1;
    this.factor += (goal - this.factor) * 0.12;
    /* 落ちる箱が置き場に着いてから止める */
    if (far && moved && there) this.stopAt = clock + (k === 'drop' ? 2 : 1.6);
    if (!this.stopAt || clock < this.stopAt) return false;
    this.cancel();
    return true;
  }
  private drops(sim: Sim, clock: number, first: boolean): void {
    const { lost, old } = this;
    for (const p of sim.live) {
      if (!p.drop || old.has(p)) continue;
      old.add(p);
      if (first || p.done) continue;
      const used = new Set([...lost.values()].map((v) => v.i));
      let i = 0;
      while (used.has(i)) i++;
      lost.set(p, { i, at: clock, end: 0 });
    }
    for (const [p, v] of lost) {
      if (!v.end && (p.done || sim.flow(p).stopped)) v.end = Math.max(clock, v.at + FALL + 0.8);
      if (v.end && clock > v.end + FADE) lost.delete(p);
    }
  }
}
