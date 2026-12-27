/**
 * IEEE 802.11g（ERP-OFDM だけ）の端末が電波を譲り合う手順（DCF）を、イベントの順に進める計算。時刻の単位は 1 µs で、画面には触れない。
 * 端末は、ほかの電波が止まってから ifs だけ待ち、くじで引いた数を 1 スロットごとに 1 減らし、0 になったら送る。
 * 値の出典は SOURCES.md
 */
export interface Timing {
  slot: number;
  sifs: number;
  difs: number;
  eifs: number;
  cwMin: number;
  cwMax: number;
  /** 送り直しの上限。超えたらそのパケットを捨てる */
  retry: number;
  data(rate: number): number;
  ack(rate: number): number;
}
/** 中身 bits を OFDM のシンボル（4 µs）に詰めたときの長さ [µs]。16 と 6 は前後に付くビットの数 */
const sym = (bits: number, rate: number): number => 4 * Math.ceil((16 + 6 + bits) / (rate * 4));
/** 確認応答の伝送速度。データの伝送速度以下の 6・12・24 Mbps のうち一番速いもの */
export const ackRate = (r: number): number => (r >= 24 ? 24 : r >= 12 ? 12 : 6);
/** 1 個のパケットの中身 [B] と、MAC 層で付くヘッダなど（24 + 4 + LLC 8）[B] */
export const BODY = 1500;
const HEAD = 36;
export const G: Timing = {
  slot: 9,
  sifs: 10,
  difs: 28,
  eifs: 10 + 26 + sym(112, 6) + 28,
  cwMin: 15,
  cwMax: 1023,
  retry: 7,
  /* 20 µs のプリアンブルと信号部、末尾の 6 µs（信号の延長） */
  data: (r) => 26 + sym((BODY + HEAD) * 8, r),
  ack: (r) => 26 + sym(112, ackRate(r)),
};

export interface World {
  /** 端末ごとの速さ [Mbps]。0 なら圏外で送らない */
  rate: number[];
  /** 端末のつながる親機の番号 */
  ap: number[];
  /** hear[i][j]: 端末 i に端末 j の電波が聞こえるか */
  hear: boolean[][];
  /** hearAp[i][a]: 端末 i に親機 a の確認応答が聞こえるか */
  hearAp: boolean[][];
  /** hit[a][j]: 親機 a が受けている間に端末 j が送ると壊れるか */
  hit: ((from: number) => boolean)[][];
}
export interface Frame {
  id: number;
  src: number;
  ack: boolean;
  t0: number;
  t1: number;
  /** 壊れ始めた時刻。無事なら -1 */
  bad: number;
  rate: number;
  /** 何回目の送信か（0 が初回） */
  tries: number;
  /** 相手。壊した端末 */
  by: number;
}
/** 端末が待っている区間。t0 から空き、ifs の後に 1 スロットごとに b を 1 減らす */
export interface Wait {
  t0: number;
  ifs: number;
  b: number;
  t1: number;
}
export interface Sta {
  /** 残りの数 */
  b: number;
  /** くじの上限 */
  cw: number;
  /** 続けてぶつかった回数 */
  tries: number;
  /** 電波が止まった時刻と、数え始めるまでの間 */
  idle: number;
  ifs: number;
  /** いま聞こえている電波の数 */
  busy: number;
  /** 聞こえた電波に書いてあった、確認応答が終わる時刻 */
  nav: number;
  /** 重なって読めない電波を聞いた */
  dirty: boolean;
  tx: Frame | null;
  /** 確認応答を待っている */
  hold: boolean;
  /** 届いた送信と、ぶつかった送信の数 */
  ok: number;
  bad: number;
}
const INF = Number.POSITIVE_INFINITY;

export class Mac {
  t = 0;
  readonly st: Sta[];
  /** いま出ている電波 */
  live: Frame[] = [];
  /** 予定された確認応答 */
  private acks: { at: number; f: Frame }[] = [];
  private id = 0;
  /** 記録に残した電波 */
  frames: Frame[] = [];
  /** 端末ごとの、終わった待ち */
  readonly waits: Wait[][];
  constructor(
    public w: World,
    private readonly rnd: () => number,
    readonly T: Timing = G,
    /** 記録を残す長さ [µs] */
    private readonly keep = 0,
  ) {
    this.waits = w.rate.map(() => []);
    this.st = w.rate.map(() => {
      const s: Sta = {
        b: 0,
        cw: T.cwMin,
        tries: 0,
        idle: 0,
        ifs: T.difs,
        busy: 0,
        nav: 0,
        dirty: false,
        tx: null,
        hold: false,
        ok: 0,
        bad: 0,
      };
      s.b = this.draw(s);
      return s;
    });
  }
  private draw(s: Sta): number {
    return Math.floor(this.rnd() * (s.cw + 1));
  }
  /** 条件を差し替える（端末の数は変えない）。いま出ている電波から、聞こえている数を数え直す */
  setWorld(w: World): void {
    const back = w.rate.map((r, i) => r > 0 && !this.w.rate[i]);
    this.w = w;
    this.st.forEach((s, i) => {
      const was = s.busy,
        now = this.live.filter((f) => (f.ack || f.src !== i) && this.hears(i, f)).length;
      if (!was && now) this.freeze(s, i, this.t);
      s.busy = now;
      /* 圏外から戻った端末は、いまから待ち始める */
      if (!now && (was || back[i])) this.free(s, i, this.t);
    });
  }
  private hears(i: number, f: Frame): boolean {
    return f.ack ? this.w.hearAp[i][this.w.ap[f.src]] : this.w.hear[i][f.src];
  }
  private fire(s: Sta, i: number): number {
    if (s.tx || s.hold || s.busy || !this.w.rate[i]) return INF;
    return Math.max(this.t, s.idle + s.ifs + s.b * this.T.slot);
  }
  private freeze(s: Sta, i: number, t: number): void {
    if (s.tx || s.hold || !this.w.rate[i]) return;
    const k = Math.max(0, Math.min(s.b, Math.floor((t - s.idle - s.ifs) / this.T.slot)));
    if (this.keep && t > s.idle) this.waits[i].push({ t0: s.idle, ifs: s.ifs, b: s.b, t1: t });
    s.b -= k;
  }
  private free(s: Sta, i: number, t: number): void {
    s.idle = Math.max(t, s.nav);
    const q = this.waits[i],
      z = q.at(-1);
    if (z && z.t0 === z.t1 && z.t1 === s.idle) q.pop();
    s.ifs = s.dirty ? this.T.eifs : this.T.difs;
    s.dirty = false;
  }
  private start(f: Frame): void {
    const { w } = this;
    this.frames.push(f);
    this.st.forEach((s, i) => {
      if (i === f.src && !f.ack) return;
      if (!this.hears(i, f)) return;
      if (!s.busy) this.freeze(s, i, f.t0);
      else s.dirty = true;
      s.busy++;
    });
    /* 同じ親機で重なったら壊れる */
    for (const g of this.live) {
      if (!f.ack && !g.ack) {
        const a = w.ap[f.src],
          b = w.ap[g.src];
        if (g.bad < 0 && w.hit[b][f.src](g.src)) [g.bad, g.by] = [f.t0, f.src];
        if (f.bad < 0 && w.hit[a][g.src](f.src)) [f.bad, f.by] = [f.t0, g.src];
      } else if (!f.ack && g.ack) {
        /* 確認応答を送っている親機は受けられない */
        if (w.ap[g.src] === w.ap[f.src]) [f.bad, f.by] = [f.t0, g.src];
      } else if (f.ack && !g.ack && w.ap[g.src] === w.ap[f.src] && g.bad < 0) [g.bad, g.by] = [f.t0, f.src];
    }
    this.live.push(f);
  }
  private end(f: Frame): void {
    const { T } = this,
      s = this.st[f.src];
    this.live.splice(this.live.indexOf(f), 1);
    const nav = f.t1 + T.sifs + T.ack(f.rate);
    this.st.forEach((x, i) => {
      if (i === f.src && !f.ack) return;
      if (!this.hears(i, f)) return;
      if (!f.ack && !x.dirty) x.nav = Math.max(x.nav, nav);
      x.busy = Math.max(0, x.busy - 1);
      if (!x.busy && !(f.ack && i === f.src)) this.free(x, i, f.t1);
    });
    if (f.ack) {
      s.hold = false;
      s.ok++;
      this.next(s, f.src, f.t1, T.difs);
      return;
    }
    s.tx = null;
    if (f.bad < 0) {
      s.hold = true;
      this.acks.push({ at: f.t1 + T.sifs, f });
      return;
    }
    s.bad++;
    s.tries++;
    if (s.tries > T.retry) {
      this.next(s, f.src, f.t1, T.eifs);
      return;
    }
    s.cw = Math.min(T.cwMax, 2 * s.cw + 1);
    s.b = this.draw(s);
    if (!s.busy) {
      s.idle = f.t1;
      s.ifs = T.eifs;
      s.dirty = false;
    } else {
      s.dirty = true;
      this.stuck(s, f.src, f.t1);
    }
  }
  /** 電波が出ている間に引いた数を、長さ 0 の待ちとして記録する。止まるまでの中断を図に出すため */
  private stuck(s: Sta, i: number, t: number): void {
    if (this.keep) this.waits[i].push({ t0: t, ifs: 0, b: s.b, t1: t });
  }
  private next(s: Sta, i: number, t: number, ifs: number): void {
    s.cw = this.T.cwMin;
    s.tries = 0;
    s.b = this.draw(s);
    if (!s.busy) {
      s.idle = Math.max(t, 0);
      s.ifs = ifs;
      s.dirty = false;
    } else {
      if (ifs === this.T.eifs) s.dirty = true;
      this.stuck(s, i, t);
    }
  }
  /** 時刻 to までのイベントを進める */
  run(to: number): void {
    const { T, w } = this;
    for (;;) {
      let t = INF;
      for (const f of this.live) t = Math.min(t, f.t1);
      for (const a of this.acks) t = Math.min(t, a.at);
      const ends = t;
      let fires = INF;
      for (let i = 0; i < this.st.length; i++) fires = Math.min(fires, this.fire(this.st[i], i));
      t = Math.min(t, fires);
      if (t > to) break;
      this.t = t;
      if (ends === t) {
        for (const f of this.live.filter((x) => x.t1 === t)) this.end(f);
        for (const a of this.acks.filter((x) => x.at === t)) {
          this.acks.splice(this.acks.indexOf(a), 1);
          this.start({
            id: this.id++,
            src: a.f.src,
            ack: true,
            t0: t,
            t1: t + T.ack(a.f.rate),
            bad: -1,
            rate: ackRate(a.f.rate),
            tries: 0,
            by: -1,
          });
        }
      }
      /* 同じ時刻に待ち終わった端末は、互いに気付かず同時に送る */
      const go = this.st.map((s, i) => (this.fire(s, i) === t ? i : -1)).filter((i) => i >= 0);
      const fs = go.map((i) => {
        const s = this.st[i],
          rate = w.rate[i];
        this.freeze(s, i, t);
        s.b = 0;
        s.nav = 0;
        const f: Frame = {
          id: this.id++,
          src: i,
          ack: false,
          t0: t,
          t1: t + T.data(rate),
          bad: -1,
          rate,
          tries: s.tries,
          by: -1,
        };
        s.tx = f;
        return f;
      });
      for (const f of fs) this.start(f);
      if (this.keep) this.trim();
      else if (this.frames.length > 64) this.frames.length = 0;
    }
    this.t = Math.max(this.t, to);
  }
  private trim(): void {
    const old = this.t - this.keep;
    while (this.frames.length && this.frames[0].t1 < old) this.frames.shift();
    for (const q of this.waits) while (q.length && q[0].t1 < old) q.shift();
  }
  /** 端末 i が時刻 t に待っている残りの数。待っていなければ null。idle は、電波も確認応答の予定もなく数えられる状態 */
  count(i: number, t: number): { b: number; idle: boolean } | null {
    const s = this.st[i];
    if (!s || s.tx || s.hold || !this.w.rate[i]) return null;
    if (s.busy || t < s.idle) return { b: s.b, idle: false };
    const k = Math.floor((t - s.idle - s.ifs) / this.T.slot);
    return { b: Math.max(0, s.b - Math.max(0, k)), idle: true };
  }
}

export interface Result {
  /** 端末ごとの速さ [Mbps] */
  mbps: number[];
  /** 端末ごとの、送信のうち壊れた割合 */
  loss: number[];
  /** 端末ごとの、1 秒に届いた送信とぶつかった送信の数 */
  ok: number[];
  bad: number[];
}
/** 初めの 0.2 秒を捨てて sec 秒の平均をとる */
export function average(w: World, rnd: () => number, sec = 3, T: Timing = G): Result {
  const m = new Mac(w, rnd, T);
  m.run(2e5);
  for (const s of m.st) s.ok = s.bad = 0;
  m.run(2e5 + sec * 1e6);
  return {
    mbps: m.st.map((s) => (s.ok * BODY * 8) / (sec * 1e6)),
    loss: m.st.map((s) => s.bad / Math.max(1, s.ok + s.bad)),
    bad: m.st.map((s) => s.bad / sec),
    ok: m.st.map((s) => s.ok / sec),
  };
}
/** 全員が互いに聞こえる条件 */
export function allHear(rates: number[]): World {
  const n = rates.length;
  return {
    rate: rates,
    ap: rates.map(() => 0),
    hear: rates.map(() => Array(n).fill(true)),
    hearAp: rates.map(() => [true]),
    hit: [rates.map(() => () => true)],
  };
}
