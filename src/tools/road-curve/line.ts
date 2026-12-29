/**
 * 道の中心線。曲率が距離に比例して変わる区間（直線・円弧・クロソイド）を並べて表す。
 * 位置はカーブの入口が原点で、x が初めに進む向き、y が右。曲率は右へ曲がるのが正
 */

/** arc 円弧だけ、spiral 円弧の前後に緩和曲線、full 緩和曲線だけ、tight 途中で半径が小さくなる */
export type ShapeId = 'arc' | 'spiral' | 'full' | 'tight';
export type CourseId = 'bend' | 's';
export interface Spec {
  shape: ShapeId;
  course: CourseId;
  /** 円弧の半径 [m] */
  r: number;
  /** 緩和曲線の長さ [m] */
  l: number;
}
export interface Seg {
  len: number;
  /** 初めと終わりの曲率 [1/m] */
  k0: number;
  k1: number;
}
export interface At {
  x: number;
  y: number;
  /** 進む向き [rad] */
  h: number;
  k: number;
}

/** 位置を求めておく間隔 [m] と、その間を積分する分割の数 */
const STEP = 0.25,
  SPLIT = 8;
/** 曲がる角 [rad]。S 字は片側ずつ */
const TURN = { bend: 1.05, s: 0.8 } as const;
/** 円弧の長さの上限 [m]。ゆるいカーブが長くなりすぎないように、曲がる角を減らす */
const LONGEST = 420;

function bend(shape: ShapeId, r: number, l: number, turn: number): Seg[] {
  const k = 1 / r,
    arc = turn * r;
  if (shape === 'arc') return [{ len: arc, k0: k, k1: k }];
  if (shape === 'full')
    return [
      { len: arc, k0: 0, k1: k },
      { len: arc, k0: k, k1: 0 },
    ];
  /* 緩和曲線は 1 本で円弧の半分の角だけ曲がる。前後の 2 本で曲がる角を使い切らない長さまでにする */
  const ease = Math.min(l, arc * 0.94);
  if (shape === 'spiral')
    return [
      { len: ease, k0: 0, k1: k },
      { len: arc - ease, k0: k, k1: k },
      { len: ease, k0: k, k1: 0 },
    ];
  /* 入口では半径が 2 倍で、曲がる角の半分を過ぎた所からきつくなる */
  const soft = k * 0.5,
    len = Math.min(ease, arc * 0.5),
    half = turn * 0.5;
  return [
    { len, k0: 0, k1: soft },
    { len: Math.max(1, (half - (len * soft) / 2) / soft), k0: soft, k1: soft },
    { len: Math.max(1, (half - (len * k) / 2) / k), k0: k, k1: k },
    { len, k0: k, k1: 0 },
  ];
}

export class Line {
  readonly segs: readonly Seg[];
  /** 曲がり終わるまでの長さ [m] */
  readonly len: number;
  /** STEP ごとの x・y・向き */
  private readonly d: Float64Array;
  private readonly n: number;

  constructor(readonly spec: Spec) {
    const { shape, course, r, l } = spec,
      one = bend(shape, r, l, Math.min(TURN[course], LONGEST / r));
    this.segs = course === 's' ? [...one, ...one.map((q) => ({ len: q.len, k0: -q.k0, k1: -q.k1 }))] : one;
    this.len = this.segs.reduce((a, q) => a + q.len, 0);
    this.n = Math.ceil(this.len / STEP) + 1;
    this.d = new Float64Array(this.n * 3);
    const ds = STEP / SPLIT;
    let x = 0,
      y = 0,
      h = 0;
    for (let i = 0; i < this.n; i++) {
      this.d.set([x, y, h], i * 3);
      for (let j = 0; j < SPLIT; j++) {
        const k = this.k(Math.min(i * STEP + (j + 0.5) * ds, this.len - 1e-6)),
          mid = h + (k * ds) / 2;
        x += Math.cos(mid) * ds;
        y += Math.sin(mid) * ds;
        h += k * ds;
      }
    }
  }

  /** 距離 s [m] での曲率 [1/m]。カーブの前後は直線 */
  k(s: number): number {
    if (s < 0 || s >= this.len) return 0;
    let a = s;
    for (const q of this.segs) {
      if (a < q.len) return q.k0 + ((q.k1 - q.k0) * a) / q.len;
      a -= q.len;
    }
    return 0;
  }

  at(s: number): At {
    if (s <= 0) return { x: s, y: 0, h: 0, k: 0 };
    const { d, n } = this,
      f = Math.min(s / STEP, n - 1),
      i = Math.min(Math.floor(f), n - 2),
      mid = (j: number): number => d[i * 3 + j] + (d[i * 3 + 3 + j] - d[i * 3 + j]) * (f - i),
      h = mid(2),
      over = Math.max(0, s - (n - 1) * STEP);
    return { x: mid(0) + Math.cos(h) * over, y: mid(1) + Math.sin(h) * over, h, k: over ? 0 : this.k(s) };
  }

  /** いちばんきつい所の半径 [m] */
  get minR(): number {
    return 1 / Math.max(...this.segs.map((q) => Math.max(Math.abs(q.k0), Math.abs(q.k1))));
  }
}

/** 区間の種類。hard は、途中できつくなるカーブのきついほうの円弧 */
export type ZoneKind = 'ease' | 'arc' | 'hard';
export interface Zone {
  from: number;
  to: number;
  kind: ZoneKind;
}
export function zones(line: Line): Zone[] {
  const arcs = line.segs.filter((q) => q.k0 === q.k1).map((q) => Math.abs(q.k0)),
    soft = Math.min(...arcs) * 1.01;
  let s = 0;
  return line.segs.map((q) => {
    const from = s;
    s += q.len;
    return { from, to: s, kind: q.k0 !== q.k1 ? 'ease' : Math.abs(q.k0) > soft ? 'hard' : 'arc' };
  });
}
