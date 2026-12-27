/** ping と traceroute の計算。1 個のパケットの往復を、実際の時間 [ms] の区間の並びにする。値の出典は SOURCES.md */
import { mulberry32 } from '@lib/num/rng';

export interface Node {
  name: string;
  /** 図の中の短い名前 */
  short: string;
  addr: string;
}
/** 0 が自分の PC、最後がサーバ。アドレスは文書用の範囲（RFC 5737）と家の中の範囲 */
export const NODES: readonly Node[] = [
  { name: '自分の PC', short: 'PC', addr: '192.168.1.10' },
  { name: '家のルータ', short: '家', addr: '192.168.1.1' },
  { name: 'プロバイダの入口', short: 'プロバイダ入口', addr: '198.51.100.1' },
  { name: 'プロバイダの中継ルータ', short: 'プロバイダ中継', addr: '198.51.100.9' },
  { name: '東京の接続点', short: '東京', addr: '198.51.100.65' },
  { name: 'ロサンゼルスの接続点', short: 'ロサンゼルス', addr: '192.0.2.5' },
  { name: '米国内の中継ルータ', short: '米国の中継', addr: '192.0.2.33' },
  { name: 'データセンターの入口', short: 'データセンター', addr: '203.0.113.1' },
  { name: 'サーバ', short: 'サーバ', addr: '203.0.113.80' },
];
export const LAST = NODES.length - 1;
export const TARGET = NODES[LAST].addr;
/** 海底ケーブルの区間（4 番目のルータから 5 番目のルータまで） */
export const SEA = 4;
/** 隣へ届くまでの時間 [ms]。海底ケーブルは長さから決める */
const LINK = [0.4, 1.9, 0.7, 0.9, 0, 1.4, 1.8, 0.2];
/** 光ファイバーの中を光が 1 ms に進む距離 [km] */
export const KM_PER_MS = 200;
export const SEA_KM = 9600;

export type Tool = 'ping' | 'trace';
export type Scene = 'normal' | 'silent' | 'slow' | 'jam' | 'loop' | 'down';
export const SCENES: readonly { v: Scene; name: string; note: string }[] = [
  { v: 'normal', name: 'ふだんどおり', note: 'すべてのルータが応答する' },
  { v: 'silent', name: '応答しないルータ', note: '6 番目のルータは中継だけして応答しない' },
  { v: 'slow', name: '応答の遅いルータ', note: '3 番目のルータは応答を後回しにする' },
  { v: 'jam', name: '混み合った海底ケーブル', note: '待ち時間がばらつき、一部のパケットが失われる' },
  { v: 'loop', name: 'ルーティングループ', note: '5 番目と 6 番目のルータが互いに送り返す' },
  { v: 'down', name: '応答しないサーバ', note: 'サーバに届いても応答がない' },
];
/** 応答しないルータと、応答の遅いルータの番号 */
export const SILENT = 6;
export const SLOW = 3;
/** 「もしも」を選んだときに図のそばへ出す 1 行 */
export function hint(tool: Tool, v: Scene): string {
  if (v === 'normal') return '';
  if (tool === 'ping' && (v === 'silent' || v === 'slow'))
    return `${v === 'slow' ? SLOW : SILENT} 番目のルータは中継を通常どおり続けるので、ping の結果は変わらない`;
  return SCENES.find((s) => s.v === v)?.note ?? '';
}

/** 混み合った海底ケーブルで、パケットが消える所 */
const LOST_AT = 0.52;

/** 行きの要求・時間超過メッセージ・ping の応答・traceroute の最後の応答 */
export type Msg = 'req' | 'exc' | 'echo' | 'port';
export interface Step {
  a: number;
  b: number;
  t0: number;
  t1: number;
  /** この区間を進んでいる間の TTL */
  ttl: number;
  m: Msg;
  /** 途中で消えるときの、進んだ割合。t1 は消えた時刻になる */
  cut?: number;
}
export type End = 'reply' | 'silent' | 'lost' | 'dead';
export interface Probe {
  /** 送るときの TTL */
  ttl0: number;
  /** 何個目か（0 から） */
  i: number;
  steps: Step[];
  end: End;
  /** 応答した・消えた所 */
  at: number;
  /** 行きの終わり。応答はここから出る */
  hub: number;
  m: Msg | null;
  rtt: number | null;
  /** 届いた応答に残っている TTL */
  back: number;
  /** 着いた所で応答を作り終えるまで待つ区間 */
  wait: [number, number];
}

export interface Cond {
  scene: Scene;
  km: number;
}
export const linkMs = (i: number, km: number): number => (i === SEA ? km / KM_PER_MS + 0.5 : LINK[i]);

/** 1 個を送る。kind が ping ならエコー要求、trace なら UDP */
export function send(tool: Tool, ttl0: number, i: number, c: Cond, rnd: () => number): Probe {
  const steps: Step[] = [];
  let t = 0,
    at = 0,
    ttl = ttl0,
    dir = 1;
  const done = (end: End, m: Msg | null = null): Probe => {
    if (end !== 'reply' || !m) return { ttl0, i, steps, end, at, hub: at, m: null, rtt: null, back: 0, wait: [t, t] };
    /* 応答を作る時間。ルータは中継を優先するので、着いた所で少し待つ */
    const w0 = t,
      hub = at;
    t += 0.15 + rnd() * 0.35 + (c.scene === 'slow' && at === SLOW ? 38 + rnd() * 16 : 0);
    const w1 = t;
    let back = 64;
    for (let n = at; n > 0; n--) {
      const d = move(n, n - 1, back, m);
      if (!d) return { ttl0, i, steps, end: 'lost', at: n, hub, m: null, rtt: null, back: 0, wait: [w0, w1] };
      if (n > 1) back--;
    }
    return { ttl0, i, steps, end: 'reply', at: hub, hub, m, rtt: t, back, wait: [w0, w1] };
  };
  /** 1 区間進む。途中で消えたら false */
  const move = (a: number, b: number, v: number, m: Msg): boolean => {
    const l = Math.min(a, b),
      jam = c.scene === 'jam' && l === SEA,
      d = linkMs(l, c.km) + rnd() * 0.12 + (jam ? 4 + rnd() ** 2 * 70 : l === SEA ? rnd() * 1.2 : 0),
      lost = jam && rnd() < 0.16;
    const t0 = t;
    t += lost ? d * LOST_AT : d;
    steps.push({ a, b, t0, t1: t, ttl: v, m, ...(lost && { cut: LOST_AT }) });
    return !lost;
  };
  for (;;) {
    const from = at,
      to = at + dir;
    if (!move(from, to, ttl, 'req')) return { ...done('lost'), at: from };
    at = to;
    if (at === LAST) return c.scene === 'down' ? done('dead') : done('reply', tool === 'ping' ? 'echo' : 'port');
    ttl--;
    if (ttl === 0) return c.scene === 'silent' && at === SILENT ? done('silent') : done('reply', 'exc');
    if (c.scene === 'loop') {
      if (at === 6) dir = -1;
      else if (at === 5) dir = 1;
    }
    t += 0.03;
  }
}

/** 帰りに送られたメッセージの種類。行きのうちに終わったら null */
export const backMsg = (p: Probe): Msg | null => {
  const m = p.steps[p.steps.length - 1].m;
  return p.m ?? (m === 'req' ? null : m);
};

export const PINGS = 5;
export const TRIES = 3;
export const MAX_HOPS = 12;

/** コマンド 1 回ぶん。画面に出る順に並べる */
export function run(tool: Tool, c: Cond, seed: number): Probe[] {
  const rnd = mulberry32(seed),
    out: Probe[] = [];
  if (tool === 'ping') {
    for (let i = 0; i < PINGS; i++) out.push(send('ping', 64, i, c, rnd));
    return out;
  }
  for (let ttl = 1; ttl <= MAX_HOPS; ttl++) {
    for (let k = 0; k < TRIES; k++) out.push(send('trace', ttl, (ttl - 1) * TRIES + k, c, rnd));
    if (out.slice(-TRIES).some((p) => p.m === 'port')) break;
  }
  return out;
}

/* ---------- 端末の表示 ---------- */

/** 端末の 1 行。parts は、何個目のパケットの結果が出たら見せるか（コマンドの行は -2 で初めから、見出しの行は -1 で 1 個目を送ったとき、整数でない値はその後のパケットを送ったとき） */
export interface Line {
  /** この行の結果になるパケット。空なら押せない行 */
  p: number[];
  parts: { at: number; s: string }[];
}
const ms = (v: number): string => v.toFixed(3);
export function lines(tool: Tool, ps: readonly Probe[]): Line[] {
  const L: Line[] = [],
    n = ps.length;
  if (tool === 'ping') {
    L.push({ p: [], parts: [{ at: -2, s: `$ ping -c ${PINGS} ${TARGET}` }] });
    L.push({ p: [], parts: [{ at: -1, s: `PING ${TARGET} (${TARGET}): 56 data bytes` }] });
    ps.forEach((p, i) => {
      /* 最後の 1 個は、応答がなくても何も出ずに集計へ進む */
      if (p.m === null && i === n - 1) return;
      const s =
        p.m === 'echo'
          ? `64 bytes from ${TARGET}: icmp_seq=${i} ttl=${p.back} time=${ms(p.rtt as number)} ms`
          : p.m === 'exc'
            ? `36 bytes from ${NODES[p.at].addr}: Time to live exceeded`
            : `Request timeout for icmp_seq ${i}`;
      L.push({ p: [i], parts: [{ at: i, s }] });
      /* エコー応答ではないので、次を送るときに時間切れの行も出る。最後の 1 個では出ない */
      if (p.m === 'exc' && i < n - 1)
        L.push({ p: [i], parts: [{ at: i + 0.5, s: `Request timeout for icmp_seq ${i}` }] });
    });
    const ok = ps.filter((p) => p.m === 'echo').map((p) => p.rtt as number),
      end = n - 1;
    L.push({ p: [], parts: [{ at: end, s: ' ' }] });
    L.push({ p: [], parts: [{ at: end, s: `--- ${TARGET} ping statistics ---` }] });
    L.push({
      p: [],
      parts: [
        {
          at: end,
          s: `${n} packets transmitted, ${ok.length} packets received, ${((1 - ok.length / n) * 100).toFixed(1)}% packet loss`,
        },
      ],
    });
    if (ok.length) {
      const avg = ok.reduce((a, b) => a + b, 0) / ok.length,
        sd = Math.sqrt(ok.reduce((a, b) => a + (b - avg) ** 2, 0) / ok.length);
      L.push({
        p: [],
        parts: [
          {
            at: end,
            s: `round-trip min/avg/max/stddev = ${[Math.min(...ok), avg, Math.max(...ok), sd].map(ms).join('/')} ms`,
          },
        ],
      });
    }
    return L;
  }
  L.push({ p: [], parts: [{ at: -2, s: `$ traceroute -n -m ${MAX_HOPS} ${TARGET}` }] });
  L.push({
    p: [],
    parts: [{ at: -1, s: `traceroute to ${TARGET} (${TARGET}), ${MAX_HOPS} hops max, 40 byte packets` }],
  });
  for (let i = 0; i < n; i += TRIES) {
    const g = ps.slice(i, i + TRIES);
    let who = '';
    const parts: Line['parts'] = [{ at: i - 0.5, s: `${String(g[0].ttl0).padStart(2)} ` }];
    g.forEach((p, k) => {
      let s = '';
      if (p.rtt === null) s = ' *';
      else {
        const a = NODES[p.at].addr;
        if (a !== who) s += ` ${a}`;
        who = a;
        s += `  ${ms(p.rtt)} ms`;
      }
      parts.push({ at: i + k, s });
    });
    L.push({ p: g.map((_, k) => i + k), parts });
  }
  return L;
}
