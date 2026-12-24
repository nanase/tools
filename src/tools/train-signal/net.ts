/** 例ごとの線路の配置と、列車の経路。区間は「1 本だけが使える線路の部品」の並びで表す */
import { type Aspect, chain, LENGTH, STOPS, TURNOUT } from './line';

export type Dir = 1 | -1;
type Off = (m: number) => number;
export type SceneId = 'rush' | 'single' | 'double' | 'pass' | 'turn';

/** 線路の部品。offs は線路の中心から左（西浜行きから見て）へのずれで、分岐では 2 本。group は、向きを固定する単線の番号 */
export interface Res {
  id: string;
  lo: number;
  hi: number;
  offs: readonly ((m: number) => number)[];
  dir: 0 | Dir;
  group: number;
}
/** 進路を取る信号。claims をすべて取れたときだけ開く */
export interface Gate {
  claims: readonly number[];
  /** 向きごとに取る単線の番号 */
  group: number;
}
export interface Stop {
  station: number;
  s: number;
}
/** 片道の経路。s は進む向きに増える位置で、dir × m */
export interface Leg {
  dir: Dir;
  at: readonly number[];
  shown: readonly (readonly Aspect[])[];
  /** 区間ごとの部品 */
  secs: readonly (readonly number[])[];
  gates: ReadonlyMap<number, Gate>;
  /** 区間ごとの、進路を取る信号があるか */
  gated: readonly boolean[];
  /** 部品ごとの、この経路が通るか */
  uses: readonly boolean[];
  stops: readonly Stop[];
  off: (m: number) => number;
  slow: readonly (readonly [from: number, to: number])[];
  /** 区間の始まりにある信号の番号。なければ -1 */
  sig: readonly number[];
}
export interface Post {
  dir: Dir;
  m: number;
  off: number;
  gate: boolean;
}
/** 線路の中心線。off を from から to までなぞる */
export interface Rail {
  from: number;
  to: number;
  off: (m: number) => number;
}
export interface Platform {
  station: number;
  /** 左へのずれの範囲 */
  lo: number;
  hi: number;
}
export interface Net {
  id: SceneId;
  res: Res[];
  posts: Post[];
  rails: Rail[];
  platforms: Platform[];
  legs: Record<string, Leg>;
  groups: number;
}

const GAP = 15;
const BACK = 215;
/** 分岐の長さ */
const POINTS = 110;
const X_LEN = 180;
/** 2 本の線路の、中心からのずれ */
export const SIDE = 1.45;
/** 待避線のずれ */
export const LOOP = 5.1;
const HEAD = -1600;
const TAIL = 7000;

const ease = (k: number): number => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};
/** m が a から b へ動く間に、p から q へ移る */
const shift = (m: number, a: number, b: number, p: number, q: number): number => p + (q - p) * ease((m - a) / (b - a));

class Builder {
  res: Res[] = [];
  posts: Post[] = [];
  private readonly ids = new Map<string, number>();
  add(id: string, lo: number, hi: number, off: Off | readonly Off[], dir: 0 | Dir = 0, group = -1): string {
    this.ids.set(id, this.res.length);
    this.res.push({ id, lo, hi, offs: typeof off === 'function' ? [off] : off, dir, group });
    return id;
  }
  id(name: string): number {
    const i = this.ids.get(name);
    if (i === undefined) throw new Error(name);
    return i;
  }
  /** 部品の並びから経路を作る。secs は、信号から次の信号までの部品 */
  leg(
    dir: Dir,
    secs: readonly (readonly string[])[],
    stops: readonly number[],
    off: (m: number) => number,
    gates: Record<number, { claims?: string[]; group?: number }> = {},
    slow: readonly (readonly [number, number])[] = [],
  ): Leg {
    const list = secs.map((q) => q.map((n) => this.id(n))),
      start = (i: number): number => (dir > 0 ? this.res[i].lo : -this.res[i].hi),
      end = (i: number): number => (dir > 0 ? this.res[i].hi : -this.res[i].lo),
      at = list.map((q) => start(q[0])),
      last = list[list.length - 1];
    at.push(end(last[last.length - 1]));
    const map = new Map<number, Gate>();
    for (const [k, g] of Object.entries(gates))
      map.set(Number(k), { claims: (g.claims ?? []).map((n) => this.id(n)), group: g.group ?? -1 });
    const sig = at.map((s, k) => {
      if (k === 0 || k === at.length - 1) return -1;
      const m = dir * s,
        o = off(m),
        has = this.posts.findIndex((p) => p.dir === dir && p.m === m && Math.abs(p.off - o) < 0.5);
      if (has >= 0) return has;
      this.posts.push({ dir, m, off: o, gate: map.has(k) });
      return this.posts.length - 1;
    });
    return {
      dir,
      at,
      shown: chain(at),
      secs: list,
      gates: map,
      gated: list.map((_, k) => map.has(k)),
      uses: this.res.map((_, r) => list.some((q) => q.includes(r))),
      stops: stops.map((i) => ({ station: i, s: dir > 0 ? STOPS[i] : -(STOPS[i] - 200) })),
      off,
      slow,
      sig,
    };
  }
}

/** 駅の間を n 区間に分けたときの、1 区間のおよその長さ */
const sizeOf = (n: number): number => {
  const gaps = STOPS.slice(1).map((s, i) => s - BACK - (STOPS[i] + GAP));
  return gaps.reduce((a, b) => a + b) / gaps.length / n;
};
const count = (d: number, n: number): number => Math.max(1, Math.min(Math.floor(d / 195), Math.round(d / sizeOf(n))));

/** 1 方向の線路。駅の区間と、その間の区間を作り、西浜行きの順に名前を返す */
function lane(
  b: Builder,
  tag: string,
  n: number,
  off: (m: number) => number,
  dir: Dir,
  from = HEAD,
  to = TAIL,
  cut: Record<number, [number, number]> = {},
): string[][] {
  const out: string[][] = [];
  const split = (name: string, a: number, z: number, k: number): void => {
    for (let i = 0; i < k; i++)
      out.push([b.add(`${tag}${name}.${i}`, a + ((z - a) * i) / k, a + ((z - a) * (i + 1)) / k, off, dir)]);
  };
  split('h', from, STOPS[0] - BACK, 7);
  STOPS.forEach((s, i) => {
    const after = cut[i]?.[1] ?? 0;
    if (!cut[i]) out.push([b.add(`${tag}s${i}`, s - BACK, s + GAP, off, dir)]);
    if (i === STOPS.length - 1) {
      if (to > s + GAP) split('t', s + GAP, to, 9);
      return;
    }
    const a = s + GAP + after,
      z = STOPS[i + 1] - BACK - (cut[i + 1]?.[0] ?? 0);
    split(`l${i}`, a, z, count(z - a, n));
  });
  return out;
}

const flat = (d: number) => (): number => d;
const ALL = [0, 1, 2, 3];
const BACKWARD = [3, 2, 1, 0];
const both: Platform[] = ALL.flatMap((i) => [
  { station: i, lo: SIDE + 1.45, hi: SIDE + 4 },
  { station: i, lo: -SIDE - 4, hi: -SIDE - 1.45 },
]);

export function makeNet(id: SceneId, n: number): Net {
  const b = new Builder(),
    done = (rails: Rail[], platforms: Platform[], legs: Record<string, Leg>, groups = 0): Net => ({
      id,
      res: b.res,
      posts: b.posts,
      rails,
      platforms,
      legs,
      groups,
    });
  const line = (d: number, from = -900, to = LENGTH + 900): Rail => ({ from, to, off: flat(d) });
  const one: Platform[] = ALL.map((i) => ({ station: i, lo: 1.5, hi: 4.3 }));

  if (id === 'rush') {
    const a = lane(b, 'a', n, flat(0), 1);
    return done([line(0)], one, { a: b.leg(1, a, ALL, flat(0)) });
  }
  if (id === 'double') {
    const a = lane(b, 'a', n, flat(SIDE), 1),
      z = lane(b, 'z', n, flat(-SIDE), -1);
    return done([line(SIDE), line(-SIDE)], both, {
      a: b.leg(1, a, ALL, flat(SIDE)),
      z: b.leg(-1, z.reverse(), BACKWARD, flat(-SIDE)),
    });
  }
  if (id === 'pass') {
    /* 中町に待避線を付ける */
    const S = STOPS[2],
      p0 = S - BACK - POINTS,
      p1 = S + GAP + POINTS,
      loop = (m: number): number => (m < S ? shift(m, p0, S - BACK, 0, LOOP) : shift(m, S + GAP, p1, LOOP, 0));
    const a = lane(b, 'a', n, flat(0), 1, HEAD, TAIL, { 2: [POINTS, POINTS] });
    b.add('pi', p0, S - BACK, [flat(0), loop], 1);
    b.add('po', S + GAP, p1, [flat(0), loop], 1);
    b.add('sm', S - BACK, S + GAP, flat(0), 1);
    b.add('sl', S - BACK, S + GAP, flat(LOOP), 1);
    const cut = a.findIndex(([q]) => q.startsWith('al2')),
      head = a.slice(0, cut),
      [first, ...rest] = a.slice(cut),
      k = head.length + 1,
      by = (st: string): string[][] => [...head, ['pi', st], ['po', ...first], ...rest];
    return done(
      [line(0), { from: p0, to: p1, off: loop }],
      [...one.filter((p) => p.station !== 2), { station: 2, lo: 1.45, hi: LOOP - 1.45 }],
      {
        local: b.leg(1, by('sl'), ALL, (m) => (m > p0 && m < p1 ? loop(m) : 0), { [k]: { claims: ['po'] } }, [
          [p0, S - BACK],
          [S + GAP, p1],
        ]),
        fast: b.leg(1, by('sm'), [0, 3], flat(0), { [k]: { claims: ['po'] } }),
      },
    );
  }
  if (id === 'turn') {
    /* 西浜を終点にし、駅の手前に交差する渡り線を置く */
    const S = STOPS[3],
      x1 = S - BACK,
      x0 = x1 - X_LEN;
    const cut = (off: (m: number) => number, tag: string, dir: Dir): string[][] => {
      const q = lane(b, tag, n, off, dir, HEAD, S + GAP, { 3: [X_LEN, 0] });
      return q;
    };
    const a = cut(flat(SIDE), 'a', 1),
      z = cut(flat(-SIDE), 'z', -1).reverse();
    b.add('xa', x0, x1, flat(SIDE));
    b.add('xz', x0, x1, flat(-SIDE));
    b.add('t1', x1, S + GAP, flat(SIDE));
    b.add('t2', x1, S + GAP, flat(-SIDE));
    const down = (m: number): number => shift(m, x0, x1, SIDE, -SIDE),
      up = (m: number): number => shift(m, x0, x1, -SIDE, SIDE),
      slow = [[x0, x1]] as const,
      back = [[-x1, -x0]] as const,
      k = a.length;
    return done(
      [
        line(SIDE, -900, S + 40),
        line(-SIDE, -900, S + 40),
        { from: x0, to: x1, off: down },
        { from: x0, to: x1, off: up },
      ],
      both,
      {
        in1: b.leg(1, [...a, ['xa', 't1']], ALL, flat(SIDE), { [k]: { claims: ['xa', 't1'] } }, slow),
        in2: b.leg(1, [...a, ['xa', 'xz', 't2']], ALL, down, { [k]: { claims: ['xa', 'xz', 't2'] } }, slow),
        out1: b.leg(
          -1,
          [['t1'], ['xa', 'xz', ...z[0]], ...z.slice(1)],
          [2, 1, 0],
          up,
          { 1: { claims: ['xa', 'xz'] } },
          back,
        ),
        out2: b.leg(-1, [['t2'], ['xz', ...z[0]], ...z.slice(1)], [2, 1, 0], flat(-SIDE), { 1: { claims: ['xz'] } }),
      },
    );
  }
  /* 単線。図の外の両端にも、すれ違える場所を置く */
  const S = [STOPS[0] - 1350, ...STOPS, STOPS[3] + 1350],
    off = (side: number) => (m: number) => {
      const i = S.findIndex((s) => m < s + GAP + POINTS);
      if (i < 0) return side * SIDE;
      const s = S[i];
      return m < s - BACK
        ? shift(m, s - BACK - POINTS, s - BACK, 0, side * SIDE)
        : shift(m, s + GAP, s + GAP + POINTS, side * SIDE, 0);
    };
  const oa = off(1),
    oz = off(-1);
  const a: string[][] = [],
    z: string[][] = [],
    ga: Record<number, { claims: string[]; group: number }> = {},
    gz: Record<number, { claims: string[]; group: number }> = {};
  S.forEach((s, i) => {
    b.add(`s${i}a`, s - BACK, s + GAP, flat(SIDE), 1);
    b.add(`s${i}z`, s - BACK, s + GAP, flat(-SIDE), -1);
    if (i === S.length - 1) return;
    const from = s + GAP,
      to = S[i + 1] - BACK,
      k = count(to - from - 2 * POINTS, n),
      g = (q: number): number => from + POINTS + ((to - from - 2 * POINTS) * q) / k;
    b.add(`l${i}<`, from, from + POINTS, [oa, oz], 0, i);
    for (let q = 0; q < k; q++) b.add(`l${i}.${q}`, g(q), g(q + 1), flat(0), 0, i);
    b.add(`l${i}>`, to - POINTS, to, [oa, oz], 0, i);
  });
  const mids = (i: number): string[] => b.res.filter((r) => r.id.startsWith(`l${i}.`)).map((r) => r.id);
  a.push(['s0a']);
  for (let i = 0; i < S.length - 1; i++) {
    const q = mids(i);
    ga[a.length] = { claims: [`s${i + 1}a`], group: i };
    a.push([`l${i}<`, q[0]], ...q.slice(1).map((x) => [x]), [`l${i}>`, `s${i + 1}a`]);
  }
  z.push([`s${S.length - 1}z`]);
  for (let i = S.length - 2; i >= 0; i--) {
    const q = mids(i).reverse();
    gz[z.length] = { claims: [`s${i}z`], group: i };
    z.push([`l${i}>`, q[0]], ...q.slice(1).map((x) => [x]), [`l${i}<`, `s${i}z`]);
  }
  const rails = S.flatMap((s, i): Rail[] => [
    { from: s - BACK - POINTS, to: s + GAP + POINTS, off: oa },
    { from: s - BACK - POINTS, to: s + GAP + POINTS, off: oz },
    ...(i < S.length - 1 ? [{ from: s + GAP + POINTS, to: S[i + 1] - BACK - POINTS, off: flat(0) }] : []),
  ]);
  const la = b.leg(1, a, ALL, oa, ga),
    lz = b.leg(-1, z, BACKWARD, oz, gz);
  return done(
    rails,
    both,
    {
      a: { ...la, stops: [{ station: -1, s: S[0] }, ...la.stops] },
      z: { ...lz, stops: [{ station: -1, s: 200 - S[S.length - 1] }, ...lz.stops] },
    },
    S.length - 1,
  );
}

export const slowTo = TURNOUT;
