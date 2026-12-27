/** 計算の進みを見て、いまの場面・減らした数・破棄されたパケットの置き場所・再生速度と止める時を決める。DOM には触れない */
import { Acts, type Kind } from './acts';
import type { Flow, Pkt, Sim } from './sim';

/** あふれた箱が置き場所に落ちるまでの時間 [画面の秒] */
export const FALL = 1.1;
/** 気づかれた箱が消えていく時間 [画面の秒] */
export const FADE = 1.6;
/** 場面に着くまでの早送りと、場面を読む間の倍率 */
const FAST = 5;
/** なかなか着かないときは、PATIENT 秒 [画面の秒] を過ぎてから 1 秒ごとに HASTE 倍にし、画面の 1 秒に LIMIT 秒まで速める */
const PATIENT = 5;
const HASTE = 1.8;
const LIMIT = 6;
/** 着かないとあきらめる時間 [画面の秒] */
const GIVE_UP = 25;
/** 倍率が目標へ近づく速さ [1/秒] */
const EASE = 7.7;
const SLOW = 0.5;
/** 場面を遅く見せる時間 [画面の秒] */
const HOLD = 5;

/** 減らしたとき。at は画面の時刻、from は減らす前の数 */
export interface Cut {
  t: number;
  at: number;
  from: number;
}
/** 置き場所にある箱。i は置く場所、at は落ち始め、end は送り手が気づいた時刻 [画面の秒]。まだなら 0 */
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
  /** 画面の 1 秒に進む時間 [s] */
  speed = 1 / 30;
  /** 選んだ場面に着かずにあきらめた */
  missed = false;
  private readonly was = new Map<Flow, number>();
  /** 見終えた、消えたパケット。開く前に消えていた分は置き場所に表示しない */
  private readonly old = new WeakSet<Pkt>();
  private seen: Sim | undefined;
  /** 押したときの場面の番号。待っていなければ -1 */
  private from = -1;
  /** 止まる場面。空なら次に替わった場面で止まる */
  private want: Kind | '' = '';
  private stopAt = 0;
  /** 選んだ時刻と、前に見た時刻 [画面の秒] */
  private pressed = 0;
  private last = 0;

  /** 場面 k（空なら次の場面）まで進めて止める */
  go(k: Kind | ''): void {
    this.cancel();
    this.want = k;
    this.from = this.acts.no;
    this.pressed = this.last;
  }
  cancel(): void {
    this.from = -1;
    this.stopAt = 0;
    this.missed = false;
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
    acts.read = far ? Math.min(1, FAST / this.factor) : HOLD;
    acts.pinned = this.stopAt > 0;
    acts.update(sim, clock);
    const { k } = acts.act,
      moved = acts.no !== this.from,
      there = this.want ? k === this.want : moved,
      event = k === 'drop' || k === 'cut',
      wait = clock - this.pressed,
      rush = Math.max(FAST, Math.min(LIMIT / this.speed, FAST * HASTE ** (wait - PATIENT))),
      goal = far && !there ? rush : event && clock - acts.since < HOLD ? SLOW : 1;
    /* 大きく速めていたときは、着いたらすぐに戻して場面を通り過ぎないようにする */
    if (goal < FAST && this.factor > FAST) this.factor = goal;
    else this.factor += (goal - this.factor) * (1 - Math.exp(-EASE * Math.max(0, clock - this.last)));
    this.last = clock;
    if (far && !(moved && there) && (wait > GIVE_UP || k === 'none')) {
      this.cancel();
      this.missed = !there && k !== 'none';
      return true;
    }
    /* 落ちる箱が置き場所に着いてから止める */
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
