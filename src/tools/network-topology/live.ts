/** 図の中で動かす計算。1 ホップの時間は、エッジの長さによらず 1 とする */
import { clamp } from '@lib/num/clamp';
import { mulberry32 } from '@lib/num/rng';
import type { Edge, Net, XY } from './net';
import { type Cond, expo, type Loss, lossOf, MTTR, mttf, route, type Why } from './sim';

/** 図に表示するイベント。ok は受領 */
export type Fate = 'ok' | Loss;
export interface Mark {
  k: Fate;
  x: number;
  y: number;
  t: number;
}

/** ノードの処理の記録。ttl: TTL 切れで破棄、none: 送れる隣がない */
export type LogEntry = { t: number } & (
  | { a: Why; d: number; v: number }
  | { a: 'recv'; s: number }
  | { a: 'ttl' | 'none'; d: number }
);
type LogBody = LogEntry extends infer L ? (L extends LogEntry ? Omit<L, 't'> : never) : never;

export interface NodeState {
  up: boolean;
  /** 次に故障・復旧する時刻 */
  t: number;
  gen: number;
  recv: number;
  relay: number;
  lost: number;
  log: LogEntry[];
}

export interface LinkState {
  up: boolean;
  t: number;
  /** a → b と b → a に通った数 */
  count: [number, number];
  /** 最近の通行の多さと、それを数えた時刻 */
  heat: number;
  ht: number;
}

export interface LivePacket {
  from: number;
  to: number;
  /** 送信元と宛先 */
  s: number;
  d: number;
  ttl: number;
  /** 故障をよけて遠回りした */
  detour: boolean;
  e: Edge;
  /** エッジに入った時刻 */
  t0: number;
}

const LOG_MAX = 12;
const MARK_MAX = 200;
/** イベントのマークを残す時間 */
const MARK_T = 1.4;
/** 通行の多さが薄れる時定数 */
const HEAT_T = 12;
/** 1 回の step で処理するイベントの上限 */
const EVENTS_MAX = 20000;

export class Live {
  t = 0;
  packets: LivePacket[] = [];
  marks: Mark[] = [];
  readonly nodes: NodeState[];
  readonly links = new Map<Edge, LinkState>();
  /** 手で故障させたノードとエッジ */
  readonly downN = new Set<number>();
  readonly downE = new Set<Edge>();
  private readonly rGen: () => number;
  private readonly rRoute: () => number;
  private readonly rLink: () => number;
  /** 故障の乱数はノードごとに分け、条件を変えてもほかのノードの故障の順を変えない */
  private readonly rNode: (() => number)[];
  /** 次にパケットが発生する時刻と、次に故障か復旧が起きる時刻 */
  private nextGen: number;
  private nextFault = Number.POSITIVE_INFINITY;

  constructor(
    readonly net: Net,
    readonly c: Cond,
    seed: number,
  ) {
    this.rGen = mulberry32(seed);
    this.rRoute = mulberry32(seed + 77);
    this.rLink = mulberry32(seed + 5);
    this.rNode = net.pos.map((_, i) => mulberry32(seed * 1000 + i));
    this.nodes = net.pos.map(() => ({ up: true, t: 0, gen: 0, recv: 0, relay: 0, lost: 0, log: [] }));
    for (const e of net.edges) this.links.set(e, this.newLink());
    this.faults();
    this.nextGen = this.wait();
  }

  private newLink(): LinkState {
    return { up: true, t: Number.POSITIVE_INFINITY, count: [0, 0], heat: 0, ht: 0 };
  }
  private link(e: Edge): LinkState {
    let l = this.links.get(e);
    if (!l) {
      l = this.newLink();
      this.links.set(e, l);
    }
    return l;
  }
  private wait(): number {
    return this.t + expo(this.rGen) / (this.c.rate * this.net.n);
  }
  /** 状態 up が終わる時刻。p は故障している時間の割合 */
  private until(up: boolean, p: number, r: () => number): number {
    return p > 0 ? this.t + expo(r) * (up ? mttf(p) : MTTR) : Number.POSITIVE_INFINITY;
  }
  private plan(): void {
    let m = Number.POSITIVE_INFINITY;
    for (const s of this.nodes) m = Math.min(m, s.t);
    for (const l of this.links.values()) m = Math.min(m, l.t);
    this.nextFault = m;
  }

  /** 故障率が変わったとき、すべての部品の稼働と故障を決め直す */
  faults(): void {
    const { pn, pe } = this.c;
    this.nodes.forEach((s, i) => {
      const r = this.rNode[i];
      s.up = !(pn > 0 && r() < pn);
      s.t = this.until(s.up, pn, r);
    });
    for (const l of this.links.values()) {
      l.up = !(pe > 0 && this.rLink() < pe);
      l.t = this.until(l.up, pe, this.rLink);
    }
    this.plan();
    this.dropCut();
  }

  /** 発生率が変わったとき、次の発生を決め直す */
  rerate(): void {
    this.nextGen = this.wait();
  }

  upN(i: number): boolean {
    return this.nodes[i].up && !this.downN.has(i);
  }
  upE(e: Edge): boolean {
    return this.link(e).up && !this.downE.has(e);
  }
  get forced(): boolean {
    return this.downN.size + this.downE.size > 0;
  }

  /** 稼働中なら故障させ、故障中なら復旧させる */
  toggleNode(i: number): void {
    if (this.upN(i)) this.downN.add(i);
    else {
      this.downN.delete(i);
      const s = this.nodes[i];
      s.up = true;
      s.t = this.until(true, this.c.pn, this.rNode[i]);
      this.plan();
    }
  }
  toggleEdge(e: Edge): void {
    if (this.upE(e)) this.downE.add(e);
    else {
      this.downE.delete(e);
      const l = this.link(e);
      l.up = true;
      l.t = this.until(true, this.c.pe, this.rLink);
      this.plan();
    }
    this.dropCut();
  }

  /** 手で故障させたものをすべて復旧させる */
  restore(): void {
    for (const i of [...this.downN]) this.toggleNode(i);
    for (const e of [...this.downE]) this.toggleEdge(e);
  }

  /** エッジを編集した後に呼ぶ。なくなったエッジの上のパケットは消す */
  edited(): void {
    const now = new Set(this.net.edges);
    for (const e of now)
      if (!this.links.has(e)) this.links.set(e, { ...this.newLink(), t: this.until(true, this.c.pe, this.rLink) });
    for (const e of this.links.keys())
      if (!now.has(e)) {
        this.links.delete(e);
        this.downE.delete(e);
      }
    this.packets = this.packets.filter((p) => now.has(p.e));
    this.plan();
  }

  /** パケットの時刻 t の位置 */
  at(p: LivePacket, t: number): XY {
    const s = clamp(t - p.t0, 0, 1);
    return this.net.on(p.e, p.from === p.e.a ? s : 1 - s);
  }

  /** エッジの今の通行の多さ */
  heat(e: Edge): number {
    const l = this.link(e);
    return l.heat * Math.exp(-(this.t - l.ht) / HEAT_T);
  }

  private log(u: number, o: LogBody): void {
    const l = this.nodes[u].log;
    l.unshift({ t: this.t, ...o });
    if (l.length > LOG_MAX) l.pop();
  }
  private mark(k: Fate, [x, y]: XY): void {
    this.marks.push({ k, x, y, t: this.t });
    if (this.marks.length > MARK_MAX) this.marks.shift();
  }
  /** 故障したエッジの上のパケットを消す */
  private dropCut(): void {
    this.packets = this.packets.filter((p) => {
      if (this.upE(p.e)) return true;
      this.mark('lf', this.at(p, this.t));
      return false;
    });
  }

  private send(u: number, from: number, { s, d, ttl, detour }: Pick<LivePacket, 's' | 'd' | 'ttl' | 'detour'>): void {
    const { net, c } = this,
      x = route(net, c, u, from, d, (v, e) => this.upN(v) && this.upE(e), this.rRoute);
    if (!x) {
      this.log(u, { a: 'none', d });
      this.nodes[u].lost++;
      this.mark(lossOf(net, s, d, true), net.pos[u]);
      return;
    }
    this.log(u, { a: x.why, d, v: x.v });
    const p: LivePacket = { from: u, to: x.v, s, d, ttl, detour: detour || x.why === 'detour', e: x.e, t0: this.t },
      l = this.link(x.e);
    l.count[u === x.e.a ? 0 : 1]++;
    l.heat = this.heat(x.e) + 1;
    l.ht = this.t;
    /* 故障を検知できないと、故障したエッジへも送り出す */
    if (this.upE(x.e)) this.packets.push(p);
    else this.mark('lf', this.at(p, this.t + 0.12));
  }

  private generate(): void {
    const n = this.net.n,
      s = Math.floor(this.rGen() * n);
    let d = Math.floor(this.rGen() * (n - 1));
    if (d >= s) d++;
    this.nextGen = this.wait();
    if (!this.upN(s)) return;
    this.nodes[s].gen++;
    this.send(s, -1, { s, d, ttl: this.c.ttl, detour: false });
  }

  private arrive(p: LivePacket): void {
    const u = p.to,
      s = this.nodes[u],
      at = this.net.pos[u];
    if (!this.upN(u)) {
      s.lost++;
      this.mark('lf', at);
    } else if (u === p.d) {
      s.recv++;
      this.log(u, { a: 'recv', s: p.s });
      this.mark('ok', at);
    } else if (p.ttl === 0) {
      s.lost++;
      this.log(u, { a: 'ttl', d: p.d });
      this.mark(lossOf(this.net, p.s, p.d, p.detour), at);
    } else {
      s.relay++;
      this.send(u, p.from, { ...p, ttl: p.ttl - 1 });
    }
  }

  private flip(): void {
    const { pn, pe } = this.c;
    this.nodes.forEach((s, i) => {
      if (s.t > this.t) return;
      s.up = !s.up;
      s.t = this.until(s.up, pn, this.rNode[i]);
    });
    for (const l of this.links.values()) {
      if (l.t > this.t) continue;
      l.up = !l.up;
      l.t = this.until(l.up, pe, this.rLink);
    }
    this.plan();
    this.dropCut();
  }

  /** dt だけ進める */
  step(dt: number): void {
    const end = this.t + dt;
    for (let i = 0; i < EVENTS_MAX; i++) {
      const first = this.packets[0],
        arrival = first ? first.t0 + 1 : Number.POSITIVE_INFINITY,
        t = Math.min(arrival, this.nextGen, this.nextFault);
      if (t > end) break;
      this.t = t;
      if (t === this.nextFault) this.flip();
      else if (t === this.nextGen) this.generate();
      else {
        this.packets.shift();
        this.arrive(first);
      }
    }
    this.t = end;
    while (this.marks.length && end - this.marks[0].t > MARK_T) this.marks.shift();
  }
}
