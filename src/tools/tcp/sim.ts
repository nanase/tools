/**
 * 1 本の細い回線を分け合う TCP の計算。パケットを 1 個ずつ、イベントの起きる順に進める。DOM には触れない。
 * 時間は秒、量はパケットの個数（1 個は 1,500 バイト）。同じ条件と操作なら同じ結果になる
 */
import { mulberry32 } from '@lib/num/rng';
import { type Algo, type Control, control } from './cc';

/** パケット 1 個のビット数 */
export const BITS = 12000;
/** 片道の時間 [s]: 送り手→ルータ、細い回線、回線→受け手、確認の戻り。合わせて往復 100 ms */
export const D_IN = 0.012;
export const D_LINK = 0.03;
export const D_OUT = 0.008;
export const D_ACK = 0.05;
export const RTT0 = D_IN + D_LINK + D_OUT + D_ACK;
/** 送り手の回線の速さ [個/s]（40 Mbps） */
const ACCESS = 40e6 / BITS;

export interface Pkt {
  f: number;
  /** その送り手が送った順。届いた順もこのとおりになる */
  n: number;
  seq: number;
  re: boolean;
  sent: number;
  /** ルータに着く時刻 */
  atQ: number;
  /** 回線に出始める時刻と、出終わる時刻 */
  t0: number;
  t1: number;
  /** 受け手に着く時刻 */
  got: number;
  drop: number;
  /** 送り手が消えたと見なした、または確認が届いた */
  done: boolean;
  /** 後から送った分の確認が先に届いた数 */
  dup: number;
  /* 配送レートを測るための記録（BBR） */
  dlv: number;
  dlvT: number;
  first: number;
}

export class Flow {
  readonly cc: Control;
  inflight = 0;
  srtt = RTT0;
  private rttvar = 0;
  private seen = false;
  rto = 1;
  dlv = 0;
  dlvT = 0;
  first = 0;
  /** 送った回数・消えた数 */
  n = 0;
  lost = 0;
  seq = 0;
  /** 送り直しを待つデータ */
  redo: number[] = [];
  /** 確認を待つパケット。送った順 */
  out: Pkt[] = [];
  recover = -1;
  lastAcc = 0;
  nextSend = 0;
  wake = -1;
  timer = 0;
  /** 予約してある再送タイマの時刻。早めたときは前の予約を無視する */
  armed = Number.POSITIVE_INFINITY;
  /** 直前に消失を知った時刻。表示に使う */
  cutT = -9;
  cutK: 'loss' | 'rto' = 'loss';
  stopped = false;
  constructor(
    readonly id: number,
    readonly slot: number,
    readonly algo: Algo,
    readonly born: number,
    rnd: () => number,
  ) {
    this.cc = control(algo, rnd);
    this.dlvT = this.first = this.timer = born;
  }
  rtt(r: number): void {
    if (this.seen) {
      this.rttvar = 0.75 * this.rttvar + 0.25 * Math.abs(this.srtt - r);
      this.srtt = 0.875 * this.srtt + 0.125 * r;
    } else {
      this.seen = true;
      this.srtt = r;
      this.rttvar = r / 2;
    }
    this.rto = Math.max(RTO_MIN, this.srtt + 4 * this.rttvar);
  }
}
/** 後から送った分の確認がこの数だけ先に届いたら、消えたと見なす。重複した確認 3 個（RFC 5681）にあたる */
const DUP = 3;
/** 再送タイマの下限 [s]。Linux と同じ 200 ms */
const RTO_MIN = 0.2;

type Ev = [t: number, o: number, kind: 'q' | 'svc' | 'ack' | 'wake' | 'rto', p: Pkt | null, f: Flow | null];

export interface Cond {
  /** 細い回線の速さ [Mbps] */
  mbps: number;
  /** 待ち行列に並べる数 */
  cap: number;
}

/** 送れる数の推移の記録 1 点 */
export interface Sample {
  t: number;
  /** 送り手の場所ごとの、届いた速さ [Mbps] と cwnd。いなければ -1 */
  rate: number[];
  cwnd: number[];
  q: number;
  /** 回線が送り出していた時間の割合 */
  use: number;
  drops: number[];
}
/** 送り手の場所の数 */
export const SLOTS = 4;
/** 記録の間隔 [s] と、速さをならす時間 [s] */
export const STEP = 0.1;
export const AVG = 0.8;

export class Sim {
  now = 0;
  readonly c: Cond;
  readonly slots: (Flow | null)[] = Array.from({ length: SLOTS }, () => null);
  /** 図に出すパケット。受け手に着いて確認が戻り終えたら外す */
  live: Pkt[] = [];
  queue: Pkt[] = [];
  /** 回線に出ているところのパケット */
  busy: Pkt | null = null;
  hist: Sample[] = [];
  got: number[][] = Array.from({ length: SLOTS }, () => []);
  private dropN: number[] = Array(SLOTS).fill(0);
  private evs: Ev[] = [];
  private order = 0;
  private ids = 0;
  private readonly flows = new Map<number, Flow>();
  private readonly rnd: () => number;
  private nextSample = STEP;
  /** 前の記録から後に回線が送り出していた時間と、いま数え始めた時刻 */
  private worked = 0;
  private mark = 0;

  constructor(c: Cond, seed = 5) {
    this.c = { ...c };
    this.rnd = mulberry32(seed);
  }
  get rate(): number {
    return (this.c.mbps * 1e6) / BITS;
  }
  set(slot: number, algo: Algo | null): void {
    const old = this.slots[slot];
    if (old) old.stopped = true;
    if (!algo) {
      this.slots[slot] = null;
      return;
    }
    const f = new Flow(this.ids++, slot, algo, this.now, this.rnd);
    this.slots[slot] = f;
    this.flows.set(f.id, f);
    this.got[slot] = [];
    this.push(this.now, 'wake', null, f);
    this.arm(f, this.now + f.rto);
  }
  private arm(f: Flow, t: number): void {
    f.armed = t;
    this.push(t, 'rto', null, f);
  }
  /** 期限が予約より早まったら、予約し直す */
  private rearm(f: Flow): void {
    const due = f.timer + f.rto;
    if (due < f.armed) this.arm(f, Math.max(this.now, due));
  }
  private push(t: number, k: Ev[2], p: Pkt | null, f: Flow | null): void {
    const a = this.evs,
      e: Ev = [t, this.order++, k, p, f];
    let i = a.length;
    a.push(e);
    while (i) {
      const j = (i - 1) >> 1;
      if (a[j][0] < t || (a[j][0] === t && a[j][1] < e[1])) break;
      a[i] = a[j];
      i = j;
    }
    a[i] = e;
  }
  private pop(): Ev {
    const a = this.evs,
      top = a[0],
      e = a.pop() as Ev;
    if (!a.length) return top;
    const less = (x: Ev, y: Ev): boolean => x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
    let i = 0;
    for (;;) {
      let j = 2 * i + 1;
      if (j >= a.length) break;
      if (j + 1 < a.length && less(a[j + 1], a[j])) j++;
      if (!less(a[j], e)) break;
      a[i] = a[j];
      i = j;
    }
    a[i] = e;
    return top;
  }
  run(t: number): void {
    while (this.evs.length && this.evs[0][0] <= t) {
      while (this.nextSample <= this.evs[0][0]) this.sample();
      const [at, , k, p, f] = this.pop();
      this.now = at;
      if (k === 'q') this.arrive(p as Pkt);
      else if (k === 'svc') this.depart();
      else if (k === 'ack') this.acked(p as Pkt);
      else if (k === 'wake') this.woke(f as Flow);
      else this.timer(f as Flow);
    }
    while (this.nextSample <= t) this.sample();
    this.now = t;
    this.live = this.live.filter((p) => (p.drop ? t < p.drop + 1.2 : !p.got || t < p.got + D_ACK));
  }
  private sample(): void {
    const t = this.nextSample;
    this.nextSample += STEP;
    if (this.busy) {
      this.worked += t - this.mark;
      this.mark = t;
    }
    this.hist.push({
      t,
      rate: this.slots.map((f, i) => {
        const g = this.got[i];
        while (g.length && g[0] <= t - AVG) g.shift();
        return f ? (g.length / Math.min(AVG, Math.max(STEP, t - f.born))) * (BITS / 1e6) : -1;
      }),
      cwnd: this.slots.map((f) => (f ? f.cc.cwnd : -1)),
      q: this.queue.length,
      use: this.worked / STEP,
      drops: this.dropN,
    });
    this.dropN = Array(SLOTS).fill(0);
    this.worked = 0;
    if (this.hist.length > 1200) this.hist.shift();
  }
  private woke(f: Flow): void {
    if (f.wake > this.now) return;
    f.wake = -1;
    this.send(f);
  }
  private send(f: Flow): void {
    const t = this.now;
    if (f.stopped) return;
    while (f.inflight < Math.max(1, Math.floor(f.cc.cwnd))) {
      if (f.cc.pace && t < f.nextSend) {
        if (f.wake < 0) {
          f.wake = f.nextSend;
          this.push(f.nextSend, 'wake', null, f);
        }
        return;
      }
      if (f.cc.pace) f.nextSend = Math.max(t, f.nextSend) + 1 / f.cc.pace;
      if (!f.inflight) {
        f.first = f.dlvT = t;
        f.timer = t;
        this.rearm(f);
      }
      const re = f.redo.length > 0;
      f.lastAcc = Math.max(f.lastAcc + 1 / ACCESS, t + D_IN + this.rnd() * 0.001);
      const p: Pkt = {
        f: f.id,
        n: f.n++,
        seq: re ? (f.redo.shift() as number) : f.seq++,
        re,
        sent: t,
        atQ: f.lastAcc,
        t0: 0,
        t1: 0,
        got: 0,
        drop: 0,
        done: false,
        dup: 0,
        dlv: f.dlv,
        dlvT: f.dlvT,
        first: f.first,
      };
      f.out.push(p);
      f.inflight++;
      this.live.push(p);
      this.push(p.atQ, 'q', p, null);
    }
  }
  private arrive(p: Pkt): void {
    if (this.queue.length >= this.c.cap) {
      p.drop = this.now;
      const f = this.flow(p);
      f.lost++;
      this.dropN[f.slot]++;
      return;
    }
    this.queue.push(p);
    if (!this.busy) this.serve();
  }
  private serve(): void {
    const p = this.queue.shift();
    this.busy = p ?? null;
    if (!p) return;
    p.t0 = this.mark = this.now;
    p.t1 = this.now + 1 / this.rate;
    this.push(p.t1, 'svc', null, null);
  }
  private depart(): void {
    const p = this.busy as Pkt;
    this.worked += this.now - this.mark;
    p.got = this.now + D_LINK + D_OUT;
    this.push(p.got + D_ACK, 'ack', p, null);
    this.serve();
  }
  flow(p: Pkt): Flow {
    return this.flows.get(p.f) as Flow;
  }
  private acked(p: Pkt): void {
    const f = this.flow(p),
      t = this.now;
    if (p.done) return;
    p.done = true;
    if (!f.stopped) this.got[f.slot].push(t);
    f.inflight--;
    f.dlv++;
    f.dlvT = t;
    f.first = p.sent;
    f.timer = t;
    f.rtt(t - p.sent);
    this.rearm(f);
    const flight = f.inflight + 1;
    let cut = false;
    for (const q of f.out) {
      if (q.n >= p.n) break;
      if (q.done || ++q.dup < DUP) continue;
      q.done = true;
      f.redo.push(q.seq);
      if (q.n > f.recover) cut = true;
      f.inflight--;
    }
    while (f.out[0]?.done) f.out.shift();
    if (cut) {
      f.recover = f.n - 1;
      f.cutT = t;
      f.cutK = 'loss';
      f.cc.loss(flight);
    }
    if (f.algo === 'bbr' || (!cut && (p.n > f.recover || f.cc.phase === 'ss'))) f.cc.ack(f, p, t);
    this.send(f);
  }
  private timer(f: Flow): void {
    if (f.stopped || f.armed !== this.now) return;
    const due = f.timer + f.rto;
    if (f.inflight && this.now >= due - 1e-9) {
      f.cc.timeout(f.inflight);
      f.cutT = this.now;
      f.cutK = 'rto';
      for (const q of f.out)
        if (!q.done) {
          q.done = true;
          f.redo.push(q.seq);
        }
      f.out = [];
      f.inflight = 0;
      f.recover = f.n - 1;
      f.rto = Math.min(60, f.rto * 2);
      f.timer = this.now;
      this.send(f);
      this.arm(f, this.now + f.rto);
    } else this.arm(f, Math.max(this.now + 0.01, due));
  }
}

/** 送り手がそろう間隔 [s] と、開くまでに進めておく時間 [s]。待ち行列がほぼ空の、増やし始めの所から見せる */
const JOIN = 0.35;
export const WARM = 12.6;
/** who の送り手を 1 人ずつ加え、WARM まで進めた計算 */
export function warmed(c: Cond, who: readonly (Algo | 'off')[], seed = 5): Sim {
  const s = new Sim(c, seed);
  for (const [i, w] of who.entries()) {
    if (w === 'off') continue;
    s.run(i * JOIN);
    s.set(i, w);
  }
  s.run(Math.max(s.now, WARM));
  return s;
}
