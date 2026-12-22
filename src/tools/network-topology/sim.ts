/** パケットの転送の規則と、まとめて流す計算（batch）。図の中で動かす計算は live.ts */
import { mulberry32 } from '@lib/num/rng';
import type { Edge, Net } from './net';

/** 条件 */
export interface Cond {
  /** 知っている範囲 [ホップ]。0 なら宛先を知らず、ALL なら全体を知っている */
  k: number;
  /** TTL の初期値 */
  ttl: number;
  /** 1 ノードが単位時間に送り出すパケットの平均の数 */
  rate: number;
  /** ノード・エッジが故障している時間の割合 */
  pn: number;
  pe: number;
  /** 隣のノードとエッジの故障がわかるか */
  detect: boolean;
}

export const ALL = 99;
export const DEF: Readonly<Cond> = { k: 2, ttl: 12, rate: 0.2, pn: 0.05, pe: 0, detect: true };

/** 故障から復旧までの平均の時間 [ホップの時間] */
export const MTTR = 20;
/** 故障している時間の割合が p になる、復旧から故障までの平均の時間 */
export const mttf = (p: number): number => (MTTR * (1 - p)) / p;
/** 平均 1 の指数分布 */
export const expo = (r: () => number): number => -Math.log(1 - r());

/** near: 近づく隣へ、far: 宛先を知らずランダムな隣へ、detour: 近づく隣が故障して別の隣へ */
export type Why = 'near' | 'far' | 'detour';
export interface Hop {
  v: number;
  e: Edge;
  why: Why;
}

/** ノード u にある、宛先 d のパケットの送り先を選ぶ。from は直前のノード（なければ −1）。送れる隣がなければ null */
export function route(
  net: Net,
  c: Cond,
  u: number,
  from: number,
  d: number,
  up: (v: number, e: Edge) => boolean,
  rnd: () => number,
): Hop | null {
  let to = net.adj[u];
  if (c.detect) to = to.filter(([v, e]) => up(v, e));
  if (!to.length) return null;
  const du = net.dist[u][d];
  let why: Why = 'far';
  if (du > 0 && du <= c.k) {
    const near = to.filter(([v]) => net.dist[v][d] === du - 1);
    why = near.length ? 'near' : 'detour';
    if (near.length) to = near;
  }
  /* ほかに隣があるなら、直前のノードへは戻さない */
  if (why !== 'near' && to.length > 1) to = to.filter(([v]) => v !== from);
  const [v, e] = to[Math.floor(rnd() * to.length)];
  return { v, e, why };
}

/** 消失の内訳。lt: TTL 切れ、lf: 故障、ld: 経路なし */
export type Loss = 'lt' | 'lf' | 'ld';
/** TTL を使い切ったか、送れる隣がないパケットの内訳。detour は故障をよけて遠回りしたか、送れる隣がなかったとき true */
export function lossOf(net: Net, s: number, d: number, detour: boolean): Loss {
  if (net.dist[s][d] < 0) return 'ld';
  return detour ? 'lf' : 'lt';
}

/** 計算の間ずっと故障させておくノードとエッジの番号 */
export interface Forced {
  n: readonly number[];
  e: readonly number[];
}

/** 送信元と宛先の組ごとの数。番号は 送信元 × ノードの数 + 宛先 */
export interface PairStats {
  sent: Float64Array;
  ok: Float64Array;
  /** 受領したパケットのホップ数の合計 */
  hops: Float64Array;
}
export const pairStats = (n: number): PairStats => ({
  sent: new Float64Array(n * n),
  ok: new Float64Array(n * n),
  hops: new Float64Array(n * n),
});

export interface Stats {
  sent: number;
  /** 消失率（0〜1）と、その内訳。lt: TTL 切れ、lf: 故障、ld: 経路なし */
  loss: number;
  lt: number;
  lf: number;
  ld: number;
  /** 受領までの平均ホップ数 */
  hops: number;
  /** 受領 1 件あたりの、エッジを通った回数 */
  per: number;
  /** 1 ノードが知っている相手の平均の数 */
  know: number;
  /** 最も多く中継したノードの、平均に対する倍率 */
  peak: number;
  /** エッジの数 */
  m: number;
}

interface Packet {
  /** 今向かっているか、着いたノード */
  at: number;
  from: number;
  s: number;
  d: number;
  ttl: number;
  h: number;
  /** 次のノードに着く時刻 */
  t: number;
  /** 通っている途中でエッジが故障する */
  bad: boolean;
  /** 故障をよけて遠回りした */
  detour: boolean;
}

/** 稼働と故障を交互に繰り返す部品。t は次に入れ替わる時刻 */
interface Part {
  up: boolean;
  t: number;
}

/** 待ち行列の先頭の、使い終わった分を捨てる長さ */
const TRIM = 1 << 16;

/** 図の動きと同じ規則で packets 個のパケットを流す。同じ引数なら同じ結果になる */
export function batch(net: Net, c: Cond, packets: number, seed: number, forced?: Forced, pair?: PairStats): Stats {
  const r = mulberry32(seed),
    n = net.n;
  /* 発生の間隔は結果に関わらないので、条件の発生率によらず一定にする。故障の間に十分な数が流れる大きさ */
  const gap = 1 / (n * 0.02);
  const parts = (count: number, p: number): Part[] =>
    Array.from({ length: count }, () => {
      if (p <= 0) return { up: true, t: Number.POSITIVE_INFINITY };
      const up = r() >= p;
      return { up, t: expo(r) * (up ? mttf(p) : MTTR) };
    });
  const nodes = parts(n, c.pn),
    edges = parts(net.edges.length, c.pe);
  for (const i of forced?.n ?? []) nodes[i] = { up: false, t: Number.POSITIVE_INFINITY };
  for (const i of forced?.e ?? []) edges[i] = { up: false, t: Number.POSITIVE_INFINITY };
  /** 時刻 t に稼働しているか。t は減らない順に渡す */
  const upAt = (x: Part, p: number, t: number): boolean => {
    while (x.t <= t) {
      x.up = !x.up;
      x.t += expo(r) * (x.up ? mttf(p) : MTTR);
    }
    return x.up;
  };

  let queue: Packet[] = [],
    head = 0,
    next = expo(r) * gap;
  let sent = 0,
    ok = 0,
    hops = 0,
    moves = 0;
  const lost: Record<Loss, number> = { lt: 0, lf: 0, ld: 0 };
  const relay = new Float64Array(n);

  const send = (p: Packet, t: number): void => {
    const x = route(net, c, p.at, p.from, p.d, (v, e) => upAt(nodes[v], c.pn, t) && upAt(edges[e.i], c.pe, t), r);
    if (!x) {
      lost[lossOf(net, p.s, p.d, true)]++;
      return;
    }
    if (x.why === 'detour') p.detour = true;
    const e = edges[x.e.i];
    p.bad = !upAt(e, c.pe, t) || e.t <= t + 1;
    moves++;
    p.from = p.at;
    p.at = x.v;
    p.h++;
    p.t = t + 1;
    queue.push(p);
  };

  if ((forced?.n.length ?? 0) < n)
    for (;;) {
      /* どのホップも時間は 1 なので、行列は着く時刻の順に並ぶ */
      const p = queue[head];
      if (sent < packets && (!p || next < p.t)) {
        const t = next,
          s = Math.floor(r() * n);
        let d = Math.floor(r() * (n - 1));
        if (d >= s) d++;
        next += expo(r) * gap;
        if (!upAt(nodes[s], c.pn, t)) continue;
        sent++;
        if (pair) pair.sent[s * n + d]++;
        send({ at: s, s, d, from: -1, ttl: c.ttl, h: 0, t, bad: false, detour: false }, t);
        continue;
      }
      if (!p) break;
      if (++head === TRIM) {
        queue = queue.slice(head);
        head = 0;
      }
      if (!upAt(nodes[p.at], c.pn, p.t) || p.bad) lost.lf++;
      else if (p.at === p.d) {
        ok++;
        hops += p.h;
        if (pair) {
          pair.ok[p.s * n + p.d]++;
          pair.hops[p.s * n + p.d] += p.h;
        }
      } else if (p.ttl === 0) lost[lossOf(net, p.s, p.d, p.detour)]++;
      else {
        p.ttl--;
        relay[p.at]++;
        send(p, p.t);
      }
    }

  const relays = relay.reduce((a, b) => a + b, 0),
    known = net.dist.reduce((a, l) => a + l.filter((d) => d > 0 && d <= c.k).length, 0);
  const share = (x: number): number => (sent ? x / sent : 0);
  return {
    sent,
    loss: sent ? 1 - ok / sent : 0,
    lt: share(lost.lt),
    lf: share(lost.lf),
    ld: share(lost.ld),
    hops: ok ? hops / ok : Number.NaN,
    per: ok ? moves / ok : Number.NaN,
    know: known / n,
    peak: relays ? Math.max(...relay) / (relays / n) : 1,
    m: net.edges.length,
  };
}
