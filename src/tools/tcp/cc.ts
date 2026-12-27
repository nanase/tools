/** 送れる数（輻輳ウィンドウ）の決め方。Reno・CUBIC・BBR の 3 つ。出典は SOURCES.md */
export type Algo = 'reno' | 'cubic' | 'bbr';

/** 速度の決め方が読む、送り手の状態 */
export interface Host {
  /** 確認を待っている数 */
  inflight: number;
  /** ならした往復の時間 [s] */
  srtt: number;
  /** 届いたと確認できた数 */
  dlv: number;
}
/** 確認応答の届いたパケットの記録 */
export interface Sent {
  sent: number;
  /** 送ったときの、届いた数・最後に届いた時刻・測り始めの時刻 */
  dlv: number;
  dlvT: number;
  first: number;
}
/** 速度の決め方 1 つ分 */
export interface Control {
  /** 送れる数（輻輳ウィンドウ）[個] */
  cwnd: number;
  /** 送る間隔を決める速さ [個/s]。0 なら間隔を決めない */
  pace: number;
  phase: string;
  ack(f: Host, p: Sent, now: number): void;
  /** 消えたと気づいた。flight はその時点で確認を待っていた数 */
  loss(flight: number): void;
  /** 再送タイマが切れた。flight は確認を待っていた数 */
  timeout(flight: number): void;
}

/** 初めの cwnd（RFC 5681 の上限） */
const IW = 3;

/** Reno（RFC 5681）。1 往復ごとに 1 個ずつ増やし、消えたら半分にする */
class Reno implements Control {
  cwnd = IW;
  pace = 0;
  ss = Number.POSITIVE_INFINITY;
  get phase(): string {
    return this.cwnd < this.ss ? 'ss' : 'ca';
  }
  ack(): void {
    this.cwnd += this.cwnd < this.ss ? 1 : 1 / this.cwnd;
  }
  loss(flight: number): void {
    this.ss = Math.max(flight / 2, 2);
    this.cwnd = this.ss;
  }
  timeout(flight: number): void {
    this.ss = Math.max(flight / 2, 2);
    this.cwnd = 1;
  }
}

/** CUBIC（RFC 9438）の定数 */
const C3 = 0.4,
  BETA = 0.7,
  ALPHA = (3 * (1 - BETA)) / (1 + BETA);
/** CUBIC（RFC 9438）。消えたら 7 割にし、前に消えたときの数の近くまで 3 次関数で戻す */
class Cubic implements Control {
  cwnd = IW;
  pace = 0;
  ss = Number.POSITIVE_INFINITY;
  private wmax = 0;
  private prior = 0;
  private k = 0;
  private epoch = -1;
  private est = 0;
  private fresh = false;
  get phase(): string {
    return this.cwnd < this.ss ? 'ss' : 'ca';
  }
  ack(f: Host, _p: Sent, now: number): void {
    if (this.cwnd < this.ss) {
      this.cwnd++;
      return;
    }
    if (this.epoch < 0) {
      this.epoch = now;
      this.est = this.cwnd;
      if (this.fresh) this.wmax = this.cwnd;
      this.k = Math.cbrt(Math.max(0, this.wmax - this.cwnd) / C3);
    }
    const w = (t: number): number => C3 * (t - this.k) ** 3 + this.wmax,
      t = now - this.epoch;
    this.est += (this.est >= this.prior ? 1 : ALPHA) / this.cwnd;
    if (w(t) < this.est) this.cwnd = Math.max(this.cwnd, this.est);
    else {
      const target = Math.min(1.5 * this.cwnd, Math.max(this.cwnd, w(t + f.srtt)));
      this.cwnd += (target - this.cwnd) / this.cwnd;
    }
  }
  private cut(flight: number): void {
    this.prior = this.cwnd;
    this.wmax = this.cwnd < this.wmax ? (this.cwnd * (1 + BETA)) / 2 : this.cwnd;
    this.ss = Math.max(flight * BETA, 2);
    this.epoch = -1;
    this.fresh = false;
  }
  loss(flight: number): void {
    this.cut(flight);
    this.cwnd = this.ss;
  }
  timeout(flight: number): void {
    this.cut(flight);
    this.cwnd = 1;
    this.fresh = true;
  }
}

/** BBR の利得と、往復の時間を測り直す間隔・長さ [s] */
const HIGH = 2 / Math.LN2,
  CYCLE = [1.25, 0.75, 1, 1, 1, 1, 1, 1],
  PROBE_EVERY = 10,
  PROBE_FOR = 0.2,
  MIN_CWND = 4;
/** BBR の初版。届いた速さの最大と往復の時間の最小を測り、その積から送る速さと送れる数を決める */
class Bbr implements Control {
  cwnd = IW;
  pace = 0;
  phase = 'startup';
  bw = 0;
  rtp = Number.POSITIVE_INFINITY;
  private rtpT = 0;
  private bws: [round: number, v: number][] = [];
  private round = 0;
  private nextRound = 0;
  private full = false;
  private fullBw = 0;
  private fullN = 0;
  private gain = HIGH;
  private cg = HIGH;
  private idx = 0;
  private stamp = 0;
  private doneT = 0;
  private saved = 0;
  private lossy = false;
  constructor(private readonly rnd: () => number) {}
  private bdp(g: number): number {
    return Number.isFinite(this.rtp) ? g * this.bw * this.rtp + 3 : IW;
  }
  ack(f: Host, p: Sent, now: number): void {
    const rtt = now - p.sent;
    let start = false;
    if (p.dlv >= this.nextRound) {
      this.nextRound = f.dlv;
      this.round++;
      start = true;
    }
    const dt = Math.max(p.sent - p.first, now - p.dlvT),
      v = dt > 0 ? (f.dlv - p.dlv) / dt : 0,
      limited = this.phase === 'probertt';
    if (v > 0 && (!limited || v >= this.bw)) {
      while (this.bws.length && this.bws[this.bws.length - 1][1] <= v) this.bws.pop();
      this.bws.push([this.round, v]);
    }
    while (this.bws.length > 1 && this.bws[0][0] <= this.round - 10) this.bws.shift();
    this.bw = this.bws.length ? this.bws[0][1] : 0;
    const expired = now > this.rtpT + PROBE_EVERY;
    if (rtt <= this.rtp || expired) {
      this.rtp = rtt;
      this.rtpT = now;
    }
    if (!this.full && start) {
      if (this.bw >= this.fullBw * 1.25) {
        this.fullBw = this.bw;
        this.fullN = 0;
      } else if (++this.fullN >= 3) this.full = true;
    }
    if (this.phase === 'startup' && this.full) {
      this.phase = 'drain';
      this.gain = 1 / HIGH;
    }
    if (this.phase === 'drain' && f.inflight <= this.bdp(1)) this.enterBw(now);
    if (this.phase === 'probebw') {
      const g = CYCLE[this.idx],
        long = now - this.stamp > this.rtp;
      if (
        g === 1 ? long : g > 1 ? long && (this.lossy || f.inflight >= this.bdp(g)) : long || f.inflight <= this.bdp(1)
      )
        this.step(now);
    }
    if (this.phase !== 'probertt' && expired) {
      this.phase = 'probertt';
      this.gain = 1;
      this.saved = this.cwnd;
      this.doneT = 0;
    }
    if (this.phase === 'probertt') {
      if (!this.doneT && f.inflight <= MIN_CWND) this.doneT = now + PROBE_FOR;
      else if (this.doneT && now > this.doneT) {
        this.rtpT = now;
        this.cwnd = Math.max(this.cwnd, this.saved);
        if (this.full) this.enterBw(now);
        else {
          this.phase = 'startup';
          this.gain = this.cg = HIGH;
        }
      }
    }
    const target = this.bdp(this.cg);
    if (this.full) this.cwnd = Math.min(this.cwnd + 1, target);
    else if (this.cwnd < target || f.dlv < IW) this.cwnd++;
    this.cwnd = Math.max(this.cwnd, MIN_CWND);
    if (this.phase === 'probertt') this.cwnd = Math.min(this.cwnd, MIN_CWND);
    const r = this.gain * this.bw;
    if (this.full || r > this.pace) this.pace = r;
  }
  private enterBw(now: number): void {
    this.phase = 'probebw';
    this.cg = 2;
    this.idx = 7 - Math.floor(this.rnd() * 7);
    this.step(now);
  }
  private step(now: number): void {
    this.stamp = now;
    this.lossy = false;
    this.idx = (this.idx + 1) % 8;
    this.gain = CYCLE[this.idx];
  }
  loss(): void {
    this.lossy = true;
  }
  timeout(): void {
    this.lossy = true;
    this.cwnd = MIN_CWND;
  }
}

export const control = (a: Algo, rnd: () => number): Control =>
  a === 'reno' ? new Reno() : a === 'cubic' ? new Cubic() : new Bbr(rnd);
