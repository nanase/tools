/**
 * 1 台ずつの運転の判断。規則は 3 つに絞る。
 *   1. 前の車を追う（同じ車線の前の車と、出口の車線に先に入った車）
 *   2. 信号に従い、停止線で止まる
 *   3. 交わる道すじでは譲る（右折車は対向車と歩行者に、左折車は歩行者に。ふさがっている所には誰も入らない）
 * 速さと車間は IDM（Intelligent Driver Model）で決め、止まる所は「そこに止まった車がいる」とみなして同じ式に入れる
 */
import type { Path, Road, WalkRoute } from './road';
import { CROSSWALK, LANE, STOP_GAP } from './road';
import type { Plan } from './signal';

export type Kind = 'car' | 'bike' | 'bus';

/** 車種ごとの寸法 [m]（長さ・幅・前後の車輪の間・前輪から先端まで）と、IDM の値（加速度・減速度・車間時間・止まったときの車間） */
interface Spec {
  len: number;
  wid: number;
  base: number;
  nose: number;
  a: number;
  b: number;
  T: number;
  s0: number;
}
export const SPEC: Readonly<Record<Kind, Spec>> = {
  car: { len: 4.5, wid: 1.75, base: 2.7, nose: 0.9, a: 1.9, b: 2.6, T: 1.1, s0: 1.6 },
  bike: { len: 2.1, wid: 0.75, base: 1.4, nose: 0.35, a: 2.6, b: 3.2, T: 0.9, s0: 1.3 },
  bus: { len: 10.5, wid: 2.5, base: 5.3, nose: 2.4, a: 1.1, b: 2, T: 1.5, s0: 2 },
};
export const tail = (c: { kind: Kind }): number => SPEC[c.kind].len - SPEC[c.kind].nose;

/** 止まっている理由。signal 信号・oncoming 対向車・walker 歩行者・box 交差点の中の車 */
export type Why = '' | 'signal' | 'oncoming' | 'walker' | 'box';

export interface Car {
  id: number;
  kind: Kind;
  color: number;
  path: Path;
  /** 前輪が道すじを進んだ長さ */
  s: number;
  v: number;
  acc: number;
  keen: number;
  why: Why;
  /** 止まった車の後ろで止まっている */
  stuck: boolean;
  /** 右折で、対向の車線へ出ると決めた */
  go: boolean;
  /** 止まっていた時間の合計と、現れた時刻 [s] */
  halt: number;
  born: number;
  /** 前輪の位置と車体の向き、後輪の位置、1 手前の位置と向き */
  x: number;
  y: number;
  hx: number;
  hy: number;
  rx: number;
  ry: number;
  px: number;
  py: number;
  phx: number;
  phy: number;
}

export interface Walker {
  id: number;
  route: WalkRoute;
  s: number;
  ps: number;
  pace: number;
  v: number;
  /** 横断歩道に残った車の後ろを回るために、外側へよけている長さ [m]。poff は 1 手前の値 */
  off: number;
  poff: number;
  /** 縁石で待った時間 [s] */
  wait: number;
  color: number;
  gait: number;
}

export interface World {
  readonly road: Road;
  readonly plan: Plan;
  readonly clock: number;
  /** 同じ車線から来た車を、先頭から順に。番号は Path.group */
  readonly groups: readonly (readonly Car[])[];
  /** 出口の車線にいる車と、交差点の中からそこへ向かう車。番号は 腕 × 4 + 車線 */
  readonly exits: readonly (readonly Car[])[];
  /** 停止線を越えて、交差点を抜けきっていない車 */
  readonly inside: readonly Car[];
  /** 渡っている人と、渡り始める人 */
  readonly crossing: readonly Walker[];
}

/** 道での速さの上限 [m/s] */
export const V_ROAD = 12;
/** 曲がるときの横向きの加速度の上限 [m/s²] */
const SIDE_ACC = 2.5;
/** 黄で止まるかの境目にする減速度と、ほかの所で止まれるとみなす減速度の上限 [m/s²] */
const BRAKE_YELLOW = 3;
const HARD = 4.5;
/** 急に止まったときに、止まる所を行き過ぎてもよい長さ [m] */
const OVERRUN = 1.6;
/** 右折車が、対向車の前に残す時間の余裕 [s] */
const MARGIN = 0.7;
/** 歩行者を見る幅の半分 [m] と、時間の余裕 [s] */
const WALK_HALF = 1.9;
const WALK_MARGIN = 0.4;

export const front = (c: Car): number => c.s + SPEC[c.kind].nose;
export const rear = (c: Car): number => c.s - tail(c);
const canStop = (c: Car, d: number, b = HARD): boolean => d > -0.3 && d >= (c.v * c.v) / (2 * b) - 0.3;

const turnSpeed = (p: Path): number => (p.radius ? Math.sqrt(SIDE_ACC * p.radius) : V_ROAD);

/** 今の速さから加速して、長さ d を進む時間 */
function timeTo(c: Car, d: number, eager = 0.8): number {
  if (d <= 0) return 0;
  const a = SPEC[c.kind].a * eager,
    top = turnSpeed(c.path);
  if (c.v >= top) return d / c.v;
  const ramp = (top * top - c.v * c.v) / (2 * a);
  return d <= ramp ? (Math.sqrt(c.v * c.v + 2 * a * d) - c.v) / a : (top - c.v) / a + (d - ramp) / top;
}

/** 早ければこの時間で着く */
const soonest = (c: Car, d: number): number => timeTo(c, d, 1.15);
/** 遅ければこの時間がかかる */
const latest = (c: Car, d: number): number => Math.max(timeTo(c, d), d / (c.v + 1.2));

/* ---------- 1. 前の車 ---------- */

interface Lead {
  gap: number;
  v: number;
}

function leader({ road, groups, exits }: World, c: Car): Lead | null {
  const { path } = c,
    nose = SPEC[c.kind].nose,
    line = groups[path.group];
  let lead: Lead | null = null;
  for (let i = line.indexOf(c) - 1; i >= 0; i--) {
    const o = line[i];
    if (rear(o) >= road.parts(path, o.path)) continue;
    lead = { gap: rear(o) - c.s - nose, v: o.v };
    break;
  }
  if (c.s > path.stop - 25) {
    const rest = path.end - c.s;
    for (const o of exits[path.to * 4 + path.exit]) {
      const gap = rest - (o.path.end - o.s) - tail(o) - nose;
      if (o === c || gap < -tail(o) || (lead && gap >= lead.gap)) continue;
      if (path.end - c.s <= o.path.end - o.s) continue;
      lead = { gap, v: o.v };
    }
  }
  return lead;
}

/* ---------- 3. 交わる道すじ ---------- */

/** バスは幅が広く、曲がるときに車体が内側と外側へはみ出すので、交わる所を長めに見る [m] */
const bulk = (c: Car): number => (c.kind !== 'bus' ? 0 : c.path.radius ? 3.6 : 1);

/** a の道すじが b と交わる区間 */
const meet = (w: World, a: Car, b: Car) => w.road.meet(a.path, b.path, a.kind === 'bus' && b.kind === 'bus');

/** 道すじの組で、o がまだ通り抜けていないか */
function pending(w: World, c: Car, o: Car): { from: number; to: number } | null {
  const z = meet(w, o, c);
  if (!z) return null;
  /* 合流したバスは、車体の後ろが曲がり終えるまで通り抜けていない */
  const to = z.joined === null ? z.a1 + tail(o) + bulk(o) : z.joined + (o.kind === 'bus' ? tail(o) * 0.7 : 0);
  return o.s >= to ? null : { from: z.a0 - bulk(o) / 2, to };
}

/** c がこれから入る所を、すでに交差点の中にいる車がふさいでいれば、その手前までの長さ */
function blocked(w: World, c: Car): number | null {
  let stop: number | null = null;
  for (const o of w.inside) {
    if (o === c || o.path.arm === c.path.arm) continue;
    const mine = meet(w, c, o),
      p = mine && pending(w, c, o);
    if (!mine || !p) continue;
    /* 交わる所が停止線のすぐ先から始まる組では、停止線で待つ */
    const line = c.path.stop - front(c),
      near = mine.a0 - 0.6 - bulk(c) / 2 - front(c),
      d = line > -0.3 ? Math.max(near, line) : near;
    /* 向かいの右折車が待っている間は、ふさいでいない。ほかの向きの車は、自分が停止線にいれば出ていくまで待つ */
    const cross = (o.path.arm + c.path.arm) % 2 === 1;
    if (!cross && o.path.move === 'R' && !o.go) continue;
    /* 横切っている右折車は、交わる所に着く前でも通す。止まっていれば待たない（互いに待って動けなくなるため） */
    const crossing = !cross && o.path.move === 'R' && o.go && o.v > 1;
    /* 止まり切れずに少し行き過ぎても、横切っている右折車が抜けるまでは待つ */
    if (d < (crossing ? -OVERRUN : -0.3)) continue;
    if (!crossing && (!cross || front(c) > c.path.stop + 0.5) && front(o) < p.from - 0.2) continue;
    if (latest(o, p.to - o.s) + 0.3 < soonest(c, d)) continue;
    const at = Math.max(d, 0);
    if (stop === null || at < stop) stop = at;
  }
  return stop;
}

/** 右折車が、対向の車の前を横切れるか */
function gapInOncoming(w: World, c: Car): boolean {
  const { plan, clock, groups } = w,
    across = (c.path.arm + 2) % 4;
  for (let g = across * 4; g < across * 4 + 4; g++)
    for (const o of groups[g]) {
      if (o.path.move === 'R') continue;
      const p = pending(w, c, o),
        mine = p && meet(w, c, o);
      if (!p || !mine) continue;
      const line = o.path.stop - front(o);
      if (line > 0) {
        const lamp = plan.lamp(across % 2, o.path.move, clock);
        if (lamp === 'R' || (lamp === 'Y' && canStop(o, line, BRAKE_YELLOW))) continue;
      }
      /* 止まった車の後ろの車は、すぐには来ない */
      if (o.stuck) continue;
      const until = mine.joined ?? mine.a1 + tail(c),
        /* 同じ車線に入る車とは、続けて走れるだけ離す */
        margin = mine.joined === null ? MARGIN : MARGIN + 1;
      if (timeTo(c, until - c.s) + margin < soonest(o, p.from - front(o))) continue;
      if (latest(o, p.to - o.s) + 0.5 < soonest(c, mine.a0 - front(c))) continue;
      return false;
    }
  return true;
}

/** 出口の横断歩道を、歩行者に掛からずに通り抜けられるか */
function walkersClear(w: World, c: Car): boolean {
  const { path } = c,
    t0 = timeTo(c, path.out[0] - 0.5 - front(c)),
    t1 = timeTo(c, path.out[1] + 0.3 + tail(c) - c.s);
  return !w.crossing.some((p) => {
    if (p.route.arm !== path.to) return false;
    const y = p.route.y0 + p.route.dir * (p.s - p.route.k0),
      ahead = (path.outY - y) * p.route.dir,
      half = WALK_HALF + (c.kind === 'bus' ? 2 : 0);
    if (ahead < -half) return false;
    const enter = Math.max(0, ahead - half) / p.pace,
      leave = (ahead + half) / p.pace;
    return enter < t1 + WALK_MARGIN && leave > t0 - WALK_MARGIN;
  });
}

/** 停止線の先の横断歩道に、まだ渡っている人がいるか。自分の車線に掛かる人だけを見る */
function walkersLeft(w: World, c: Car): boolean {
  const y = w.road.laneY(c.path.arm, c.path.lane, 0);
  return w.crossing.some((p) => {
    if (p.route.arm < 0) return p.s < p.route.k1 - 1;
    if (p.route.arm !== c.path.arm) return false;
    const ahead = (y - p.route.y0 - p.route.dir * (p.s - p.route.k0)) * p.route.dir;
    return ahead > -LANE * 0.6;
  });
}

/** 交差点の中で止まる見込みの所（先端の位置）。通り抜けられそうなら無限大 */
function halting(w: World, o: Car): number {
  const { path } = o,
    f = front(o),
    clear = path.move === 'S' || f > path.out[0] || walkersClear(w, o);
  let at = clear ? Number.POSITIVE_INFINITY : path.out[0] - 0.7;
  if (path.move === 'R' && !o.go && !(clear && gapInOncoming(w, o))) at = w.road.waitAt(path);
  const halted = o.v < 2 && f > path.stop && (o.stuck || (o.why !== '' && o.why !== 'signal'));
  return halted ? Math.min(at, f) : at;
}

/** 前の車が交差点の中で止まりそうで、進むと横断歩道の上に残るか（道路交通法 50 条 2 項） */
function noRoom(w: World, c: Car): boolean {
  if (w.road.layout.cross === 'none') return false;
  const { s0, len } = SPEC[c.kind];
  /* 先頭の車から順に、後ろの車が進める限りを求める */
  let limit = Number.POSITIVE_INFINITY;
  for (const o of w.groups[c.path.group]) {
    if (o === c) break;
    if (rear(o) < w.road.parts(c.path, o.path)) limit = Math.min(limit, halting(w, o)) - SPEC[o.kind].len - s0;
  }
  return limit - len < c.path.stop + STOP_GAP + CROSSWALK;
}

/* ---------- 止まる所 ---------- */

/** 止まる所までの長さを add へ渡し、止まる理由を書く */
function stops(w: World, c: Car, add: (d: number, why: Why) => void): void {
  const { path } = c,
    f = front(c);
  if (f > path.out[1]) return;
  const line = path.stop - f;
  if (line > -0.3) {
    if (line > 60) return;
    const lamp = w.plan.lamp(path.arm % 2, path.move, w.clock);
    if (lamp === 'R' ? canStop(c, line, 7) : lamp === 'Y' && canStop(c, line, BRAKE_YELLOW)) add(line, 'signal');
    else if (line < 25 && canStop(c, line)) {
      if (walkersLeft(w, c)) add(line, 'walker');
      else if (noRoom(w, c)) add(line, 'box');
      else {
        const box = blocked(w, c);
        if (box !== null && box < 40) add(line, 'box');
      }
    }
  } else {
    const box = blocked(w, c);
    if (box !== null && canStop(c, box, 7)) add(Math.max(0, box), 'box');
  }
  if (line > 20) return;
  /* 右折車は、対向の車線の手前で待つ */
  if (path.move === 'R' && !c.go) {
    const wait = w.road.waitAt(path) - f;
    if (wait > -0.3 && canStop(c, wait)) {
      const gap = gapInOncoming(w, c);
      if (!gap || !walkersClear(w, c)) {
        add(Math.max(0, wait), gap ? 'walker' : 'oncoming');
        return;
      }
      if (wait < 0.6) c.go = true;
    } else c.go = true;
  }
  const zebra = path.out[0] - 0.7 - f;
  if (zebra > -0.3 && canStop(c, zebra) && !walkersClear(w, c)) add(Math.max(0, zebra), 'walker');
}

/* ---------- 速さ ---------- */

function wishSpeed(c: Car): number {
  const { path } = c,
    slow = c.kind === 'bus' ? 0.88 : 1,
    top = V_ROAD * c.keen * slow;
  if (path.move === 'S' || c.s > path.arc1) return top;
  const turn = turnSpeed(path) * slow;
  return c.s > path.arc0 ? turn : Math.min(top, Math.sqrt(turn * turn + 3 * (path.arc0 - c.s)));
}

/** 車 c の加速度を決める。止まる理由（why）と、右折に出るか（go）も書き換える */
export function accelerate(w: World, c: Car): number {
  const { a, b, T, s0 } = SPEC[c.kind],
    wish = wishSpeed(c),
    free = c.v <= wish ? a * (1 - (c.v / wish) ** 4) : -Math.min(b, 2.2 * (c.v - wish)),
    keep = (gap: number, v: number): number =>
      a * ((s0 + Math.max(0, c.v * T + (c.v * (c.v - v)) / (2 * Math.sqrt(a * b)))) / Math.max(gap, 0.15)) ** 2,
    lead = leader(w, c);
  let acc = free;
  if (lead && lead.gap < 70) acc = Math.min(acc, free - keep(lead.gap, lead.v));
  c.stuck = !!lead && c.v < 0.5 && lead.v < 0.5 && lead.gap < 4;
  c.why = '';
  stops(w, c, (d, why) => {
    const v = d < 0.12 ? -c.v / 0.1 : free - keep(d + s0 - 0.1, 0);
    if (v < acc) {
      acc = v;
      c.why = why;
    }
  });
  return Math.max(-7, acc);
}

/** 方向指示器を出しているか。曲がり始める 30 m 手前から、曲がり終えるまで（道路交通法施行令 21 条） */
export const signals = (c: Car): boolean =>
  c.path.move !== 'S' && c.s > c.path.arc0 - 30 - SPEC[c.kind].nose && c.s < c.path.arc1 + 1;

/** 車体の 4 つの角。inset だけ内側に縮める */
export function corners(c: Car, inset = 0): { x: number; y: number }[] {
  const { nose, wid } = SPEC[c.kind],
    half = wid / 2 - inset;
  return [
    [nose - inset, half],
    [nose - inset, -half],
    [-tail(c) + inset, -half],
    [-tail(c) + inset, half],
  ].map(([p, q]) => ({ x: c.x + c.hx * p - c.hy * q, y: c.y + c.hy * p + c.hx * q }));
}
