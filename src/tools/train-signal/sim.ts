/** すべての列車を同時に進める計算。条件を与えると、はじめから終わりまでを 1 度に求める */
import { ACC, type Aspect, DEC, LAG, LIMIT, MARGIN, SIGHT, SIGNAL_LAG, TRAIN, TURNOUT, VMAX } from './line';
import type { Leg, Net } from './net';

export type Mode = 'fixed' | 'moving';
export interface Setup {
  mode: Mode;
  /** 発車の間隔 [s] */
  headway: number;
  /** 停車時間 [s] */
  dwell: number;
  /** 駅の間の区間の数 */
  blocks: number;
  /** 駅ごとの余裕 [s] */
  slack: number;
}
/** 列車の予定。legs を順に走り、駅では停車時間のほかに wait の分だけ止まる */
export interface Service {
  /** 線路に入る時刻 [s] */
  start: number;
  legs: readonly string[];
  /** 行き先の番号。凡例と集計に使う */
  way: 0 | 1;
  fast?: boolean;
  /** 停車駅ごとの、停車時間に足す分 [s] */
  more?: Readonly<Record<number, number>>;
  /** 予定を作るときだけ足す分 [s] */
  pad?: Readonly<Record<number, number>>;
}
/** 発車の遅延。train 番目の列車の、stop 番目の停車駅からの発車を sec 秒遅らせる */
export interface Hold {
  train: number;
  stop: number;
  sec: number;
}

export const DT = 0.25;
/** 記録の間隔 [s] */
export const REC = 1;
const EVERY = REC / DT;

export interface Track {
  t0: number;
  /** REC ごとの、走った距離（経路をつないだ位置）・速さ・発車を待っているか */
  p: Float32Array;
  v: Float32Array;
  held: Uint8Array;
  /** 停車駅ごとの到着・発車 [s]。まだなら undefined */
  arr: number[];
  dep: number[];
  /** 駅の間で止まっていた時間 [始め, 終わり, 走った距離] */
  halts: [number, number, number][];
}
/** 停車駅を、経路をつないだ位置で並べたもの */
export interface Path {
  legs: { leg: Leg; base: number; end: number }[];
  stops: { station: number; p: number }[];
}
/** 部品の色。0〜4 は信号の現示、5 は進路が開いていない */
export type Tone = Aspect | 5;
export interface Run {
  net: Net;
  setup: Setup;
  services: readonly Service[];
  paths: Path[];
  tracks: Track[];
  /** 秒ごとの、部品の色と信号の現示。信号の 5 は、今使っていない向き */
  tones: Uint8Array;
  lamps: Uint8Array;
  /** 秒ごとの、単線の向き。0 なし、1 西浜行き、2 東山行き */
  ways: Uint8Array;
  order: number[][];
  end: number;
}

export function pathOf(net: Net, s: Service): Path {
  const legs: Path['legs'] = [],
    stops: Path['stops'] = [];
  let base = 0;
  s.legs.forEach((name, i) => {
    const leg = net.legs[name];
    if (i) {
      /* 折り返し。前の経路の最後の停車位置で、最後尾が前頭になる */
      const prev = legs[i - 1],
        stop = prev.leg.stops[prev.leg.stops.length - 1].s;
      base = prev.base + stop - (-stop + TRAIN);
      prev.end = prev.base + stop;
    }
    legs.push({ leg, base, end: Number.POSITIVE_INFINITY });
    for (const q of leg.stops) stops.push({ station: q.station, p: base + q.s });
  });
  return { legs, stops };
}

/** 目標（位置 p で速さ u 以下）を守れる、DT 後の速さの上限 */
const cap = (x: number, v: number, p: number, u: number): number =>
  Math.sqrt(Math.max(0, u * u + 2 * DEC * (p - x - v * DT)));

/** 進路を取りにいく、信号までの距離 */
const ASK = 1000;

class Body {
  on = false;
  gone = false;
  leg = 0;
  s = 0;
  v = 0;
  block = 0;
  limit = VMAX;
  stop = 0;
  /** 停車を始めた時刻。走っていれば -1 */
  since = -1;
  halted = -1;
  /** 開けてもらった信号の区間 */
  granted = -1;
  /** 取っている部品と単線 */
  mine: number[] = [];
  ways: number[] = [];
  held = false;
  readonly past: number[] = [];
  readonly track: Track = {
    t0: 0,
    p: new Float32Array(0),
    v: new Float32Array(0),
    held: new Uint8Array(0),
    arr: [],
    dep: [],
    halts: [],
  };
  readonly ps: number[] = [];
  readonly vs: number[] = [];
  readonly hs: number[] = [];
  constructor(
    readonly id: number,
    readonly path: Path,
  ) {}
  get line(): Leg {
    return this.path.legs[this.leg].leg;
  }
  get base(): number {
    return this.path.legs[this.leg].base;
  }
  /** lag 歩前の最後尾 */
  tail(lag: number): number {
    return (this.past[Math.max(0, this.past.length - 1 - lag)] ?? this.s) - TRAIN;
  }
}

export interface Options {
  holds?: readonly Hold[];
  /** 列車ごと・停車駅ごとの、これより早くは発車しない時刻 */
  due?: readonly (readonly number[])[];
  /** 部品と単線ごとの、使う順番 */
  order?: readonly (readonly number[])[];
  /** 予定を作る計算では、停車時間に余裕を足す */
  plan?: boolean;
  /** 色の記録を省く */
  bare?: boolean;
  /** 色を記録し始める時刻 */
  from?: number;
}

export function simulate(net: Net, setup: Setup, services: readonly Service[], end: number, o: Options = {}): Run {
  const { holds = [], due, order, plan = false, bare = false, from = 0 } = o,
    steps = Math.round(end / DT),
    lag = Math.round(LAG / DT),
    blink = Math.round(SIGNAL_LAG / DT),
    paths = services.map((s) => pathOf(net, s)),
    bodies = paths.map((p, i) => new Body(i, p)),
    n = net.res.length,
    rows = Math.floor(end / REC) + 1,
    tones = new Uint8Array(bare ? 0 : rows * n).fill(4),
    lamps = new Uint8Array(bare ? 0 : rows * net.posts.length).fill(4),
    ways = new Uint8Array(rows * net.groups),
    /** 部品を使っている列車。-1 なし */
    busy = new Int32Array(n),
    /** 部品に掛かっている列車のすべて。移動閉そくでは 1 つの部品に 2 本以上いる */
    who: number[][] = Array.from({ length: n }, () => []),
    /** 進路として取っている列車 */
    owner = new Int32Array(n).fill(-1),
    groups = Array.from({ length: net.groups }, () => ({ dir: 0, by: new Set<number>() })),
    used: number[][] = Array.from({ length: n + net.groups }, () => []),
    moving = setup.mode === 'moving',
    active: Body[] = [];

  const lo = (l: Leg, r: number): number => (l.dir > 0 ? net.res[r].lo : -net.res[r].hi),
    hi = (l: Leg, r: number): number => (l.dir > 0 ? net.res[r].hi : -net.res[r].lo);
  /** 列車が掛かっている部品に印を付ける */
  const occupy = (late: number): void => {
    busy.fill(-1);
    for (const q of who) q.length = 0;
    for (const b of active) {
      const l = b.line,
        z = b.tail(late);
      for (let k = b.block; k >= 0; k--) {
        const q = l.secs[k];
        for (const r of q)
          if (lo(l, r) < b.s && hi(l, r) > z) {
            busy[r] = b.id;
            who[r].push(b.id);
          }
        if (l.at[k] <= z) break;
      }
    }
  };
  /** 列車 b が区間 k に入れないか */
  const shut = (l: Leg, k: number, id: number, granted: number): boolean => {
    if (l.gated[k] && k > granted) return true;
    for (const r of l.secs[k]) if (busy[r] >= 0 && busy[r] !== id) return true;
    return false;
  };
  const look = (l: Leg, k: number, id: number, granted: number): Aspect => {
    const last = l.secs.length;
    for (let j = k; j < last && j < k + 9; j++) if (shut(l, j, id, granted)) return l.shown[j][j - k] ?? 4;
    return 4;
  };
  const mine = (key: number, id: number): boolean => {
    const q = order?.[key];
    return !q?.length || q[used[key].length] === id || !q.includes(id);
  };
  const own = (b: Body, r: number): void => {
    owner[r] = b.id;
    if (!b.mine.includes(r)) b.mine.push(r);
  };
  /** 単線 g の、進む向きの終わり */
  const span = groups.map((_, g) => net.res.filter((r) => r.group === g)),
    ends = span.map((q) => [Math.max(...q.map((r) => r.hi)), -Math.min(...q.map((r) => r.lo))]),
    far = (l: Leg, g: number): number => ends[g][l.dir > 0 ? 0 : 1];
  /** 信号 k の進路を取る。取れなければ false */
  const claim = (b: Body, k: number): boolean => {
    const g = b.line.gates.get(k);
    if (!g) return true;
    for (const r of g.claims)
      if ((owner[r] >= 0 && owner[r] !== b.id) || who[r].some((c) => c !== b.id) || !mine(r, b.id)) return false;
    if (g.group >= 0) {
      const q = groups[g.group];
      if ((q.by.size && q.dir !== b.line.dir) || !mine(n + g.group, b.id)) return false;
    }
    for (const r of g.claims) {
      own(b, r);
      used[r].push(b.id);
    }
    if (g.group >= 0) {
      groups[g.group].dir = b.line.dir;
      groups[g.group].by.add(b.id);
      b.ways.push(g.group);
      used[n + g.group].push(b.id);
    }
    b.granted = k;
    return true;
  };
  /** 通り過ぎた部品を返す */
  const release = (b: Body): void => {
    const l = b.line,
      z = b.tail(lag);
    if (b.mine.some((r) => !l.uses[r] || hi(l, r) <= z))
      b.mine = b.mine.filter((r) => {
        if (l.uses[r] && hi(l, r) > z) return true;
        owner[r] = -1;
        return false;
      });
    if (b.ways.some((g) => far(l, g) <= z))
      b.ways = b.ways.filter((g) => {
        if (far(l, g) > z) return true;
        groups[g].by.delete(b.id);
        return false;
      });
  };
  /** 信号 k までの間に、ほかの列車がいないか */
  const first = (b: Body, k: number): boolean => {
    for (let j = b.block; j < k; j++)
      for (const r of b.line.secs[j]) if (who[r].some((c) => c !== b.id && bodies[c].s > b.s)) return false;
    return true;
  };
  const enter = (b: Body, t: number): boolean => {
    const l = b.line,
      top = l.stops[0],
      stand = top.station < 0,
      s = stand ? top.s : l.at[0] + 200;
    if (l.secs[0].some((r) => busy[r] >= 0 || owner[r] >= 0)) return false;
    if (!stand) {
      if (moving) {
        for (const c of active) if (c.line === l && c.tail(lag) < s + 700) return false;
      } else if (look(l, 1, b.id, -1) < 4) return false;
    }
    b.s = s;
    b.v = stand ? 0 : VMAX;
    b.on = true;
    b.track.t0 = t;
    if (stand) {
      b.since = t;
      b.track.arr.push(t);
    }
    active.push(b);
    return true;
  };

  for (let i = 0; i <= steps; i++) {
    const t = i * DT;
    occupy(lag);
    for (const b of bodies) if (!b.on && i % EVERY === 0 && services[b.id].start <= t && enter(b, t)) occupy(lag);
    if (i % EVERY === 0) {
      const row = i / EVERY;
      for (let g = 0; g < net.groups; g++)
        if (groups[g].by.size) ways[row * net.groups + g] = groups[g].dir > 0 ? 1 : 2;
      if (!bare && t >= from) {
        occupy(blink);
        paint(row);
        occupy(lag);
      }
    }
    for (const b of active) {
      let l = b.line;
      if (i % EVERY === 0) {
        b.ps.push(b.base + b.s);
        b.vs.push(b.v);
        b.hs.push(b.held ? 1 : 0);
      }
      b.past.push(b.s);
      if (b.past.length > lag + 2) b.past.shift();
      if (b.mine.length || b.ways.length) release(b);
      if (b.since >= 0) {
        const s = services[b.id],
          extra = holds.reduce((a, h) => (h.train === b.id && h.stop === b.stop ? a + h.sec : a), 0),
          outside = b.path.stops[b.stop].station < 0,
          rest = outside
            ? 0
            : setup.dwell + (plan ? setup.slack + (s.pad?.[b.stop] ?? 0) : 0) + (s.more?.[b.stop] ?? 0),
          go = Math.max(b.since + rest, due?.[b.id]?.[b.stop] ?? 0) + extra,
          turn = b.stop === l.stops.length - 1 && b.leg < b.path.legs.length - 1 && b.leg === 0;
        if (turn && t >= go - 2) {
          /* 折り返し。前後を入れ替える */
          b.leg++;
          l = b.line;
          b.s = -b.s + TRAIN;
          b.past.fill(b.s);
          b.block = 0;
          b.granted = -1;
          for (const r of l.secs[0]) own(b, r);
        }
        const k = b.block + 1,
          gate = l.gated[k] && b.granted < k;
        if (gate && t >= go - 2 && !turn) claim(b, k);
        else if (gate && b.leg > 0 && t >= go - 2) claim(b, k);
        const open = !(l.gated[k] && b.granted < k);
        b.held = !open && t >= go;
        if (t < go || !open) continue;
        if (moving ? room(b) < 20 : look(l, k, b.id, b.granted) === 0) continue;
        b.track.dep.push(t);
        b.since = -1;
        b.held = false;
        b.stop++;
      }
      /* 前方の信号の進路を取る */
      for (const [k] of l.gates)
        if (k > b.granted && k > b.block) {
          const at = l.at[k],
            stop = b.path.stops[b.stop];
          if (at - b.s < ASK && !(stop && stop.p < b.base + at) && first(b, k)) claim(b, k);
          break;
        }
      let v = Math.min(b.v + ACC * DT, VMAX);
      for (const [from, to] of l.slow)
        if (b.s < to + TRAIN && b.s > from - 700)
          v = Math.min(v, b.s < from ? cap(b.s, b.v, from, TURNOUT) : Math.max(TURNOUT, b.v - DEC * DT));
      if (!moving) {
        const k = b.block + 1,
          p = l.at[k];
        v = Math.min(v, Math.max(b.limit, b.v - DEC * DT));
        if (k < l.secs.length && p - b.s < SIGHT) {
          const a = look(l, k, b.id, b.granted);
          if (a < 4) v = Math.min(v, a ? cap(b.s, b.v, p, LIMIT[a]) : cap(b.s, b.v, p - halt(l, p), 0));
        }
      } else {
        const d = room(b);
        if (d < 1e5) v = Math.min(v, cap(b.s, b.v, b.s + d, 0));
      }
      const goal = b.path.stops[b.stop],
        to = goal ? goal.p - b.base : 0;
      if (goal) v = Math.min(v, cap(b.s, b.v, to, 0));
      v = Math.max(v, b.v - 1.6 * DEC * DT, 0);
      if (v < 0.12) v = 0;
      b.s += ((b.v + v) / 2) * DT;
      b.v = v;
      if (goal && to - b.s < 0.6 && v < 0.8) {
        b.s = to;
        b.v = 0;
        b.since = t;
        b.track.arr.push(t);
      }
      while (b.block + 1 < l.secs.length && b.s >= l.at[b.block + 1]) {
        b.block++;
        b.limit = Math.max(LIMIT[look(l, b.block, b.id, b.granted)], LIMIT[1]);
      }
      if (b.v === 0 && b.since < 0) {
        if (b.halted < 0) b.halted = t;
        /* 進路の開くのを、信号の手前で待っている */
        b.held = l.gated[b.block + 1] && b.granted <= b.block;
      } else if (b.halted >= 0) {
        b.track.halts.push([b.halted, t, b.base + b.s]);
        b.halted = -1;
        b.held = false;
      }
      if (b.s - TRAIN > l.at[l.at.length - 1]) {
        b.gone = true;
        for (const r of b.mine) owner[r] = -1;
        for (const g of b.ways) groups[g].by.delete(b.id);
      }
    }
    for (let k = active.length - 1; k >= 0; k--) if (active[k].gone) active.splice(k, 1);
  }

  /** 停止信号の手前に残す距離。駅の停車位置の先なら、停車位置まで */
  function halt(l: Leg, p: number): number {
    return l.stops.some((q) => Math.abs(p - q.s - 15) < 1) ? 15 : MARGIN;
  }
  /** 移動閉そくで、進んでよい距離 */
  function room(b: Body): number {
    const l = b.line;
    let d = Number.POSITIVE_INFINITY,
      last = l.secs.length;
    for (const [k] of l.gates)
      if (k > b.granted && k > b.block) {
        d = l.at[k] - halt(l, l.at[k]) - b.s;
        last = k;
        break;
      }
    for (let k = b.block; k < last && l.at[k] < b.s + 2500; k++)
      for (const r of l.secs[k]) {
        /* もう通り過ぎた部品には、向かいの列車が入ってくる */
        if (hi(l, r) <= b.s) continue;
        for (const c of who[r]) {
          if (c === b.id) continue;
          const o = bodies[c],
            same = o.line.dir === l.dir,
            z = same ? Math.max(o.tail(lag), lo(l, r)) : lo(l, r);
          /* 後ろの列車は相手にしない */
          if (same && o.s < b.s) continue;
          d = Math.min(d, z - MARGIN - b.s);
        }
      }
    return d;
  }
  /** 今の部品の色と信号の現示を、記録に書く */
  function paint(row: number): void {
    const near = new Float32Array(n).fill(1e9),
      seen = new Float32Array(net.posts.length).fill(1e9),
      T = row * n,
      L = row * net.posts.length;
    /* 近づく列車がない所は、次に来る向きの列車が見る現示にする */
    for (const l of Object.values(net.legs))
      l.secs.forEach((q, k) => {
        const g = Math.max(...q.map((r) => net.res[r].group)),
          shutWay = g >= 0 && (!groups[g].by.size || groups[g].dir !== l.dir),
          a = look(l, k, -1, l.gated[k] ? -1 : k);
        if (l.sig[k] >= 0) lamps[L + l.sig[k]] = shutWay ? 5 : l.gated[k] ? 0 : a;
        for (const r of q) {
          const h = net.res[r].group;
          if (h >= 0 && (!groups[h].by.size || groups[h].dir !== l.dir)) {
            if (!groups[h].by.size) tones[T + r] = 5;
          } else tones[T + r] = l.gated[k] || shutWay ? 5 : a;
        }
      });
    for (const b of active) {
      const l = b.line;
      for (let k = b.block + 1; k < l.secs.length && k < b.block + 14; k++) {
        const d = l.at[k] - b.s,
          closed = l.gated[k] && k > b.granted,
          a = look(l, k, b.id, b.granted),
          i = l.sig[k];
        if (i >= 0 && d < seen[i]) {
          seen[i] = d;
          lamps[L + i] = a;
        }
        if (closed) break;
        for (const r of l.secs[k])
          if (d < near[r]) {
            near[r] = d;
            tones[T + r] = a;
          }
      }
    }
    for (let r = 0; r < n; r++) if (busy[r] >= 0) tones[T + r] = 0;
    /* 列車が入った区間は、まだ通っていない先の部品も含めて停止にする */
    for (const b of active) for (const r of b.line.secs[b.block]) if (hi(b.line, r) > b.s) tones[T + r] = 0;
  }

  for (const b of bodies) {
    if (b.halted >= 0) b.track.halts.push([b.halted, end, b.base + b.s]);
    b.track.p = Float32Array.from(b.ps);
    b.track.v = Float32Array.from(b.vs);
    b.track.held = Uint8Array.from(b.hs);
  }
  return { net, setup, services, paths, tracks: bodies.map((b) => b.track), tones, lamps, ways, order: used, end };
}

/* ---------- 読み取り ---------- */

export interface State {
  /** 走った距離と、今の経路・その上の位置 */
  p: number;
  leg: Leg;
  s: number;
  v: number;
  held: boolean;
  /** 前頭と最後尾の、線路の上の位置 */
  head: number;
  tail: number;
}
/** 走った距離から、経路と位置を求める */
export function placeOf(path: Path, p: number): { leg: Leg; s: number } {
  const q = path.legs.length > 1 && p > path.legs[0].end + 1e-3 ? path.legs[1] : path.legs[0];
  return { leg: q.leg, s: p - q.base };
}
/** 時刻 t の列車。線路の外なら null */
export function stateAt(run: Run, k: number, t: number): State | null {
  const tr = run.tracks[k],
    q = (t - tr.t0) / REC,
    i = Math.floor(q);
  if (i < 0 || i >= tr.p.length - 1) return null;
  const f = q - i,
    p = tr.p[i] + (tr.p[i + 1] - tr.p[i]) * f,
    { leg, s } = placeOf(run.paths[k], p);
  return {
    p,
    leg,
    s,
    v: tr.v[i] + (tr.v[i + 1] - tr.v[i]) * f,
    held: !!tr.held[i],
    head: leg.dir * s,
    tail: leg.dir * (s - TRAIN),
  };
}
/** 走った距離が p になる時刻 */
export function timeAt(tr: Track, p: number): number {
  let lo = 0,
    hi = tr.p.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (tr.p[m] < p) lo = m;
    else hi = m;
  }
  const d = tr.p[hi] - tr.p[lo];
  return tr.t0 + (lo + (d > 0 ? Math.min(1, Math.max(0, (p - tr.p[lo]) / d)) : 0)) * REC;
}
/** これより大きいずれを遅れとする [s] */
export const LATE = 10;
