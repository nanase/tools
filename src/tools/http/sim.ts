/** 1 ページを開くまでの通信のモデル。パケットを 1 個ずつ、起きる順に進める。決めた値と省いたことは SOURCES.md にある */
import { mulberry32 } from '@lib/num/rng';

export type Ver = '1.1' | '2' | '3';
export type Kind = 'html' | 'css' | 'js' | 'img';
export type Cache = 'none' | 'check' | 'fresh';
export interface Res {
  i: number;
  name: string;
  kind: Kind;
  /** 大きさ [byte] */
  size: number;
}
export interface Cond {
  ver: Ver;
  /** 往復時間 [s] */
  rtt: number;
  mbps: number;
  /** 損失の割合 0〜1 */
  loss: number;
  seed: number;
  cache: Cache;
}
/** パケットに入る本文 [byte] */
export const MSS = 1200;
/** HTTP/1.1 で同時に使う接続の数 */
export const CONNS = 6;
/** サーバが応答を作る時間 [s] */
export const THINK = 0.01;
const HEAD = 200;

export interface Pkt {
  id: number;
  conn: number;
  /** 接続の中の順番と、ファイルの中の順番 */
  seq: number;
  off: number;
  res: number;
  bytes: number;
  sent: number;
  /** 細い回線に入る・出る時刻と、着く予定の時刻 */
  t0: number;
  t1: number;
  at: number;
  lost: boolean;
  /** 着いた時刻・ブラウザが使えるようになった時刻 */
  got: number;
  use: number;
  /** 何回目の送信か */
  re: number;
  acked: boolean;
  /** 同じ接続で後から送り、先に届いたパケットの数 */
  over: number;
  known: boolean;
}
export interface Flow {
  id: number;
  open: number;
  /** 要求を送れるようになる時刻 */
  up: number;
  cwnd: number;
  max: number;
  fly: number;
  seq: number;
  next: number;
  hold: Map<number, Pkt>;
  resend: Pkt[];
  /** 送っている応答 */
  q: Out[];
  rr: number;
  cut: number;
  high: number;
  busy: number;
}
interface Out {
  res: number;
  left: number;
  off: number;
}
export interface Track {
  /** 見つかった・要求を送った・要求がサーバに着いた・最初のデータが届いた・使えるようになった時刻 */
  found: number;
  asked: number;
  served: number;
  first: number;
  done: number;
  /** ブラウザが使える分 [byte] と、届いたが前を待っている分 */
  use: number;
  held: number;
  size: number;
  conn: number;
  /** 'cache' は要求なし、'304' は本文なし */
  via: 'net' | '304' | 'cache';
  /** 表の色分けに使う: 使える分が増えた時刻 */
  log: [t: number, use: number][];
}
type Ev = [t: number, n: number, f: () => void];

export class Load {
  now = 0;
  pkts: Pkt[] = [];
  flows: Flow[] = [];
  tr: Track[];
  /** 要求（図に出す） */
  reqs: { res: number; conn: number; t0: number; t1: number }[] = [];
  /** すべてそろった時刻・画面が出始める時刻（HTML と CSS がそろう） */
  end = 0;
  paint = 0;
  losses = 0;
  bytes = 0;
  private ev: Ev[] = [];
  private n = 0;
  private free = 0;
  private wait: number[] = [];
  private rnd: () => number;
  constructor(
    readonly res: Res[],
    readonly c: Cond,
  ) {
    this.rnd = mulberry32(c.seed * 7919 + 13);
    this.tr = res.map((r) => ({
      found: -1,
      asked: -1,
      served: -1,
      first: -1,
      done: -1,
      use: 0,
      held: 0,
      size: r.size,
      conn: -1,
      via: 'net',
      log: [],
    }));
    this.open();
    this.find(0);
  }
  get over(): boolean {
    return this.end > 0;
  }
  get next(): number {
    return this.ev.length ? this.ev[0][0] : Number.POSITIVE_INFINITY;
  }
  /** t まで進める */
  to(t: number): void {
    while (this.ev.length && this.ev[0][0] <= t) {
      const e = this.ev.shift() as Ev;
      this.now = e[0];
      e[2]();
    }
    this.now = Math.max(this.now, t);
  }
  run(): this {
    for (let i = 0; i < 4e5 && this.ev.length && !this.over; i++) {
      const e = this.ev.shift() as Ev;
      this.now = e[0];
      e[2]();
    }
    return this;
  }
  /** 送っている途中のパケットを落とす */
  drop(p: Pkt): boolean {
    if (p.lost || p.got || this.now >= p.at) return false;
    p.lost = true;
    this.losses++;
    return true;
  }
  private on(t: number, f: () => void): void {
    const e: Ev = [t, this.n++, f];
    let lo = 0,
      hi = this.ev.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.ev[m][0] <= t) lo = m + 1;
      else hi = m;
    }
    this.ev.splice(lo, 0, e);
  }
  private open(): Flow {
    const { ver, rtt, mbps } = this.c,
      /* TCP と TLS 1.3 で 2 往復、QUIC は 1 往復 */
      up = this.now + (ver === '3' ? 1 : 2) * rtt,
      bdp = (mbps * 1e6 * rtt) / 8 / (MSS + 60),
      f: Flow = {
        id: this.flows.length,
        open: this.now,
        up,
        cwnd: 10,
        max: Math.max(10, bdp * 2),
        fly: 0,
        seq: 0,
        next: 0,
        hold: new Map(),
        resend: [],
        q: [],
        rr: 0,
        cut: -1,
        high: -1,
        busy: -1,
      };
    this.flows.push(f);
    this.on(up, () => this.ask());
    return f;
  }
  private find(i: number): void {
    const t = this.tr[i],
      k = this.res[i].kind;
    t.found = this.now;
    if (this.c.cache === 'fresh' && k !== 'html') {
      t.via = 'cache';
      t.use = t.size;
      t.done = this.now;
      t.log.push([this.now, t.size]);
      this.mark();
      return;
    }
    if (this.c.cache !== 'none') t.via = '304';
    this.wait.push(i);
    this.ask();
  }
  /** 待っている要求を、使える接続で送る */
  private ask(): void {
    if (!this.wait.length) return;
    const { ver, rtt } = this.c;
    /* CSS・JS を画像より先に */
    const rank = (i: number): number => ({ html: 0, css: 1, js: 2, img: 3 })[this.res[i].kind] * 1000 + i;
    this.wait.sort((a, b) => rank(a) - rank(b));
    const send = (f: Flow, i: number): void => {
      const t = this.tr[i];
      t.asked = this.now;
      t.conn = f.id;
      f.busy = i;
      this.reqs.push({ res: i, conn: f.id, t0: this.now, t1: this.now + rtt / 2 });
      this.on(this.now + rtt / 2, () => {
        t.served = this.now;
        this.on(this.now + THINK, () => {
          f.q.push({ res: i, left: HEAD + (t.via === '304' ? 0 : t.size), off: 0 });
          this.push(f);
        });
      });
    };
    if (ver !== '1.1') {
      const f = this.flows[0];
      if (this.now < f.up) return;
      for (const i of this.wait) send(f, i);
      this.wait = [];
      return;
    }
    for (const f of this.flows) {
      if (!this.wait.length) return;
      if (this.now >= f.up && f.busy < 0) send(f, this.wait.shift() as number);
    }
    /* 足りなければ接続を増やす。上限は 6 本 */
    const soon = this.flows.filter((f) => this.now < f.up).length;
    for (let k = soon; k < this.wait.length && this.flows.length < CONNS; k++) this.open();
  }
  /** cwnd の空きの分だけ送り出す */
  private push(f: Flow): void {
    while (f.fly < f.cwnd) {
      const r = f.resend.shift();
      if (r) {
        this.emit(f, {
          ...r,
          id: this.pkts.length,
          seq: r.seq,
          re: r.re + 1,
          lost: false,
          got: 0,
          use: 0,
          acked: false,
          over: 0,
          known: false,
        });
        continue;
      }
      if (!f.q.length) return;
      /* HTML・CSS・JS を先に、画像は 1 個ずつ順番に混ぜる */
      let q = f.q.find((o) => this.res[o.res].kind !== 'img');
      if (!q) {
        f.rr = (f.rr + 1) % f.q.length;
        q = f.q[f.rr];
      }
      const bytes = Math.min(MSS, q.left);
      this.emit(f, {
        id: this.pkts.length,
        conn: f.id,
        seq: f.seq++,
        off: q.off,
        res: q.res,
        bytes,
        re: 0,
        sent: 0,
        t0: 0,
        t1: 0,
        at: 0,
        lost: false,
        got: 0,
        use: 0,
        acked: false,
        over: 0,
        known: false,
      });
      q.off++;
      q.left -= bytes;
      if (q.left <= 0) {
        const at = f.q.indexOf(q);
        f.q.splice(at, 1);
        if (at <= f.rr) f.rr--;
      }
    }
  }
  private emit(f: Flow, p: Pkt): void {
    const { rtt, mbps, loss } = this.c;
    p.sent = this.now;
    p.t0 = Math.max(this.now, this.free);
    p.t1 = this.free = p.t0 + ((p.bytes + 60) * 8) / (mbps * 1e6);
    p.at = p.t1 + rtt / 2;
    p.lost = this.rnd() < loss;
    if (p.lost) this.losses++;
    this.bytes += p.bytes;
    this.pkts.push(p);
    f.fly++;
    this.on(p.at, () => !p.lost && this.recv(f, p));
    this.on(p.at + rtt / 2, () => !p.lost && this.ack(f, p));
    /* 後のパケットの確認応答がないときの再送 */
    this.on(p.at + rtt / 2 + rtt, () => p.lost && !p.known && this.miss(f, p));
  }
  private recv(f: Flow, p: Pkt): void {
    p.got = this.now;
    const t = this.tr[p.res];
    if (t.first < 0) t.first = this.now;
    t.held += p.bytes;
    if (this.c.ver === '3') {
      /* ファイルごとに順番をそろえる */
      const key = (o: number): number => p.res * 1e5 + o;
      f.hold.set(key(p.off), p);
      let o = this.sNext[p.res] ?? 0;
      for (let q = f.hold.get(key(o)); q; q = f.hold.get(key(o))) {
        f.hold.delete(key(o++));
        this.give(q);
      }
      this.sNext[p.res] = o;
    } else {
      /* 接続の全体で順番をそろえる */
      f.hold.set(p.seq, p);
      for (let q = f.hold.get(f.next); q; q = f.hold.get(f.next)) {
        f.hold.delete(f.next++);
        this.give(q);
      }
    }
  }
  private sNext: number[] = [];
  /** ブラウザに渡す */
  private give(p: Pkt): void {
    const t = this.tr[p.res];
    p.use = this.now;
    t.held -= p.bytes;
    t.use += p.bytes;
    t.log.push([this.now, t.use]);
    if (t.use >= HEAD + (t.via === '304' ? 0 : t.size)) {
      t.done = this.now;
      if (this.c.ver === '1.1') this.flows[p.conn].busy = -1;
      /* HTML の中から、ほかのファイルを見つける */
      if (this.res[p.res].kind === 'html') for (let i = 1; i < this.res.length; i++) this.find(i);
      this.mark();
      this.ask();
    }
  }
  private mark(): void {
    const ok = (k: Kind): boolean => this.res.every((r, i) => r.kind !== k || this.tr[i].done >= 0);
    if (!this.paint && ok('html') && ok('css')) this.paint = this.now;
    if (!this.end && this.tr.every((t) => t.done >= 0)) this.end = this.now;
  }
  private ack(f: Flow, p: Pkt): void {
    p.acked = true;
    f.fly--;
    if (p.seq > f.high) f.high = p.seq;
    f.cwnd = Math.min(f.max, f.cwnd + (f.cut >= 0 ? 1 / f.cwnd : 1));
    /* 同じ接続で後から送ったパケットが 3 個届いたら、失われたとみなす */
    for (const q of this.pkts)
      if (q.conn === f.id && q.lost && !q.known && q.id < p.id && ++q.over >= 3) this.miss(f, q);
    this.push(f);
  }
  private miss(f: Flow, p: Pkt): void {
    p.known = true;
    f.fly--;
    if (p.sent > f.cut) {
      f.cwnd = Math.max(2, f.cwnd / 2);
      f.cut = this.now;
    }
    f.resend.push(p);
    this.push(f);
  }
}
/** 図鑑のページのファイル */
export function pageOf(n: number, img = 24, k = 1): Res[] {
  const r: Res[] = [
    { i: 0, name: 'index.html', kind: 'html', size: 9000 * k },
    { i: 1, name: 'style.css', kind: 'css', size: 14000 * k },
    { i: 2, name: 'app.js', kind: 'js', size: 22000 * k },
  ];
  for (let i = 0; i < n; i++)
    r.push({ i: i + 3, name: '', kind: 'img', size: Math.round(img * 1000 * (0.75 + 0.5 * (((i * 7) % 12) / 11))) });
  return r;
}
