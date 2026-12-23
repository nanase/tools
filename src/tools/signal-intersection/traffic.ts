/** 車と歩行者の流れ。0.1 秒ずつ進め、腕ごとの待っている車の数と、通り抜けた車・渡った人を記録する */
import { xorshift32Step } from '@lib/num/rng';
import { accelerate, type Car, front, type Kind, rear, SPEC, tail, V_ROAD, type Walker, type World } from './driving';
import { ARMS, CROSSWALK, type Move, type Path, type Road, STOP_GAP } from './road';
import { Plan, type Timing } from './signal';

export const DT = 0.1;
/** 記録を残す長さ [s] */
export const KEEP_S = 300;
/** 通り抜けた車と渡った人の記録を残す長さ [s]。信号の 1 周が一番長い設定でも、1 周ぶんを超える */
const KEEP_DONE_S = 480;
/** これより遅い車を、待っている車に数える [m/s] */
const QUEUE_V = 1.4;
/** 1 本の横断歩道の、同じ向きの人の上限 */
const WALKERS_MAX = 40;
/** 横断歩道に残った車を待つ時間の上限 [s]。過ぎたら、止まっている車の後ろを回る */
const LEFTOVER_S = 5;
/** 残った車をよけて外側へ回る長さの上限 [m] */
const OFF_MAX = 9;
/** スクランブルで、斜めに渡る人の割合 */
const DIAGONAL = 0.4;

export interface Flow {
  /** 腕ごとに入ってくる車 [台/時] */
  cars: number[];
  left: number;
  right: number;
  bus: number;
  bike: number;
  /** 横断歩道 1 本を渡る人 [人/時] */
  walkers: number;
}

/** 1 秒ごとの記録。腕ごとの待っている車の数と、軸ごとに青か（右折矢印を含む） */
export interface Sample {
  t: number;
  queue: number[];
  open: [boolean, boolean];
}

const ids = (): number[] => Array.from({ length: ARMS }, (_, i) => i);
const lists = <T>(): T[][] => Array.from({ length: ARMS * 4 }, () => []);

export class Traffic implements World {
  t = 0;
  /** 信号の 1 周の中の時刻 */
  clock = 0;
  plan: Plan;
  cars: Car[] = [];
  walkers: Walker[] = [];
  groups: Car[][] = lists();
  exits: Car[][] = lists();
  inside: Car[] = [];
  crossing: Walker[] = [];
  /** 通り抜けた車と、渡った人。出た時刻と待った時間 */
  done: { t: number; halt: number; right: boolean }[] = [];
  crossed: { t: number; wait: number }[] = [];
  samples: Sample[] = [];
  private flow: Flow;
  private rand: number;
  private nextId = 0;
  private nextCar: number[];
  private nextWalker: number[];
  /** 車線ごとの、道の外で待っている車 */
  private readonly outside: { kind: Kind; path: Path; born: number }[][] = lists();

  constructor(
    readonly road: Road,
    timing: Timing,
    flow: Flow,
    seed: number,
  ) {
    this.plan = new Plan(road, timing);
    this.flow = structuredClone(flow);
    this.rand = (seed * 7919 + 13) >>> 0 || 1;
    this.nextCar = ids().map((i) => this.arrival(flow.cars[i], 0));
    this.nextWalker = ids().map(() => this.arrival(flow.walkers, 0));
  }

  setFlow(flow: Flow): void {
    const old = this.flow;
    this.flow = structuredClone(flow);
    for (const i of ids()) if (flow.cars[i] !== old.cars[i]) this.nextCar[i] = this.arrival(flow.cars[i], this.t);
    if (flow.walkers !== old.walkers) this.nextWalker = ids().map(() => this.arrival(flow.walkers, this.t));
  }

  /** 信号の切り替わりを変える。今の信号は続きから進める */
  setTiming(timing: Timing): void {
    const next = new Plan(this.road, timing);
    this.clock = next.follow(this.plan, this.clock);
    this.plan = next;
  }

  private random(): number {
    this.rand = xorshift32Step(this.rand) >>> 0;
    return this.rand / 2 ** 32;
  }

  private arrival(perHour: number, t: number): number {
    return perHour > 0 ? t - (Math.log(1 - this.random()) * 3600) / perHour : Number.POSITIVE_INFINITY;
  }

  private kind(): Kind {
    const { bus, bike } = this.flow,
      x = this.random();
    return x < bus ? 'bus' : x < bus + bike ? 'bike' : 'car';
  }

  /** 行き先に合う車線のうち、車が一番少ない所の道すじ */
  private choose(arm: number): Path {
    const { left, right } = this.flow,
      x = this.random(),
      move: Move = x < left ? 'L' : x < left + right ? 'R' : 'S',
      load = (p: Path): number =>
        this.outside[p.group].length +
        this.groups[p.group].filter((c) => c.s < p.stop && c.path.lane === p.lane).length;
    return this.road.paths
      .filter((p) => p.arm === arm && p.move === move)
      .map((p) => ({ p, n: load(p) + this.random() * 0.9 }))
      .sort((a, b) => a.n - b.n)[0].p;
  }

  private spawn(): void {
    for (const i of ids())
      while (this.nextCar[i] <= this.t) {
        const path = this.choose(i);
        this.outside[path.group].push({ kind: this.kind(), path, born: this.t });
        this.nextCar[i] = this.arrival(this.flow.cars[i], this.nextCar[i]);
      }
    this.outside.forEach((line, g) => {
      const next = line[0];
      if (!next) return;
      const last = this.groups[g].at(-1),
        room = last ? rear(last) : 99,
        { nose, s0 } = SPEC[next.kind];
      if (room < nose + s0 + 3) return;
      line.shift();
      this.add(next.kind, next.path, 0, Math.min(V_ROAD, last ? Math.max(last.v, room / 2.5) : V_ROAD), next.born);
    });
    for (const i of ids())
      while (this.nextWalker[i] <= this.t) {
        this.nextWalker[i] = this.arrival(this.flow.walkers, this.nextWalker[i]);
        this.addWalker(i);
      }
  }

  add(kind: Kind, path: Path, s: number, v: number, born = this.t): Car {
    const { x, y, hx, hy } = this.road.at(path, s),
      { base } = SPEC[kind],
      car: Car = {
        id: this.nextId++,
        kind,
        color: Math.floor(this.random() * 6),
        path,
        s,
        v,
        acc: 0,
        keen: 0.92 + this.random() * 0.16,
        why: '',
        stuck: false,
        go: false,
        halt: this.t - born,
        born,
        x,
        y,
        hx,
        hy,
        rx: x - hx * base,
        ry: y - hy * base,
        px: x,
        py: y,
        phx: hx,
        phy: hy,
      };
    this.cars.push(car);
    this.groups[path.group].push(car);
    return car;
  }

  private addWalker(arm: number): void {
    const { cross } = this.road.layout;
    if (cross === 'none') return;
    const dir = this.random() < 0.5 ? 1 : -1,
      diagonal = cross === 'scramble' && this.random() < DIAGONAL,
      u = this.random(),
      v = this.random(),
      route = diagonal ? this.road.walkDiagonal(arm, u, v) : this.road.walkAcross(arm, dir, u, v);
    if (this.walkers.filter((p) => p.route.arm === route.arm && p.s < p.route.k0).length >= WALKERS_MAX) return;
    const pace = 1.2 + this.random() * 0.35;
    this.walkers.push({
      id: this.nextId++,
      route,
      s: 0,
      ps: 0,
      off: 0,
      poff: 0,
      pace,
      v: pace,
      wait: 0,
      color: Math.floor(this.random() * 6),
      gait: this.random() * 6,
    });
  }

  step(): void {
    this.sort();
    this.spawn();
    for (const c of this.cars) {
      c.px = c.x;
      c.py = c.y;
      c.phx = c.hx;
      c.phy = c.hy;
    }
    for (const c of this.cars) c.acc = accelerate(this, c);
    this.cars = this.cars.filter((c) => this.move(c));
    this.walk();
    const before = this.t;
    this.t += DT;
    this.clock += DT;
    if (this.clock >= this.plan.cycle) this.clock -= this.plan.cycle;
    if (Math.floor(this.t) !== Math.floor(before)) this.sample();
  }

  /** 車を車線ごとに、先頭から並べる */
  private sort(): void {
    this.groups = lists();
    this.exits = lists();
    this.inside = [];
    for (const c of this.cars) {
      const { path } = c;
      if (rear(c) < path.arc1) this.groups[path.group].push(c);
      if (front(c) > path.stop + 0.3 && (path.move !== 'R' || c.go)) this.exits[path.to * 4 + path.exit].push(c);
      if (front(c) > path.stop + 0.3 && rear(c) < path.out[1]) this.inside.push(c);
    }
    for (const g of this.groups) g.sort((a, b) => b.s - a.s);
    this.crossing = this.walkers.filter((p) => {
      const { k0, k1, arm } = p.route;
      if (p.s >= k1) return false;
      return p.s > k0 || (p.s > k0 - 0.9 && this.mayWalk(arm));
    });
  }

  private move(c: Car): boolean {
    const { base, len } = SPEC[c.kind],
      v = Math.max(0, c.v + c.acc * DT);
    c.s += ((c.v + v) / 2) * DT;
    c.v = v;
    if (v < 0.5) c.halt += DT;
    if (c.s - len >= c.path.end) {
      this.done.push({ t: this.t, halt: c.halt, right: c.path.move === 'R' });
      return false;
    }
    /* 前輪が道すじをたどり、後輪はそれに引かれて内側を通る。左折するバスは、後輪が縁石に乗らないよう外へふくらむ */
    const p = this.road.at(c.path, c.s),
      { arc0, arc1 } = c.path,
      u = (c.s - arc0 + 3) / (arc1 - arc0 + 4),
      wide = c.kind === 'bus' && c.path.move === 'L' && u > 0 && u < 1 ? 0.9 * Math.sin(Math.PI * u) ** 2 : 0,
      x = p.x - p.hy * wide,
      y = p.y + p.hx * wide,
      dx = x - c.rx,
      dy = y - c.ry,
      n = Math.hypot(dx, dy) || 1;
    c.x = x;
    c.y = y;
    c.hx = dx / n;
    c.hy = dy / n;
    c.rx = x - c.hx * base;
    c.ry = y - c.hy * base;
    return true;
  }

  /** 渡り始めてよいか。横断歩道に残った車が出ていくのを待ち、スクランブルでは交差点の中の車も待つ */
  private mayWalk(arm: number): boolean {
    const { plan, clock, inside, road } = this;
    if (plan.crossing(arm, clock) !== 'G') return false;
    if (road.layout.cross === 'scramble') return !inside.length;
    const early = clock - plan.stage(clock).t0 < LEFTOVER_S;
    return !inside.some(
      (c) => c.path.arm === arm && rear(c) < c.path.stop + STOP_GAP + CROSSWALK && (early || c.v > 0.2),
    );
  }

  /** 腕 arm へ左折しているバス。後輪が縁石のすぐ横を通る */
  private busTurning(arm: number): boolean {
    return this.inside.some(
      ({ kind, path, s, v }) => kind === 'bus' && path.move === 'L' && path.to === arm && v > 0.2 && s > path.arc0,
    );
  }

  /** 進む先のすぐ前にいる車 */
  private carAhead(p: Walker): Car | undefined {
    const q = this.road.walkAt(p.route, p.s + 0.9, p.off);
    return this.inside.find((c) => {
      const dx = q.x - c.x,
        dy = q.y - c.y,
        ahead = dx * c.hx + dy * c.hy,
        side = Math.abs(dy * c.hx - dx * c.hy),
        /* 曲がっているバスは、車体の後ろが内側へ寄ってくる */
        room = c.kind === 'bus' && c.path.radius && c.v > 0.2 ? 1.4 : 0.45;
      return (
        side < SPEC[c.kind].wid / 2 + room && ahead < SPEC[c.kind].nose + 0.5 + c.v * 0.6 && ahead > -tail(c) - 0.4
      );
    });
  }

  private walk(): void {
    const waiting = this.walkers.filter((p) => p.v === 0 && p.s < p.route.k0 + 0.05);
    for (const p of this.walkers) {
      p.ps = p.s;
      p.poff = p.off;
      const { k0, k1, arm } = p.route,
        next = p.s + p.pace * DT;
      let go = true;
      if (p.s < k0) {
        if (next >= k0) go = this.mayWalk(arm) && !this.carAhead(p) && !this.busTurning(arm);
        else if (p.s > k0 - 14) {
          /* 待つ人の後ろに並ぶ */
          const q = this.road.walkAt(p.route, p.s + 0.65),
            here = this.road.walkAt(p.route, p.s);
          go = !waiting.some((o) => {
            if (o === p) return false;
            const w = this.road.walkAt(o.route, o.s);
            return (
              Math.hypot(w.x - q.x, w.y - q.y) < 0.42 && Math.hypot(w.x - here.x, w.y - here.y) > 0.3 && o.s > p.s - 0.2
            );
          });
        }
      } else if (p.s < k1) {
        const car = this.carAhead(p);
        go = !car;
        /* 止まっている車は、後ろを回ってよける */
        if (car && car.v < 0.2 && arm >= 0 && p.off < OFF_MAX) p.off += p.pace * 0.8 * DT;
      } else p.off = Math.max(0, p.off - p.pace * 0.5 * DT);
      p.v = go || p.off > p.poff ? p.pace : 0;
      if (go) {
        const was = p.s;
        p.s = next;
        p.gait += p.pace * DT * 4.2;
        if (was < k0 && next >= k0) this.crossed.push({ t: this.t, wait: p.wait });
      } else if (p.s < k0) p.wait += DT;
    }
    this.walkers = this.walkers.filter((p) => p.s < p.route.at[p.route.at.length - 1]);
  }

  /** 腕 i で待っている車の数。交差点の中で待つ右折車と、道の外で待つ分も数える */
  queue(i: number): number {
    let n = 0;
    for (let g = i * 4; g < i * 4 + 4; g++) n += this.outside[g].length;
    for (const c of this.cars) if (c.path.arm === i && c.s > 4 && c.s < c.path.out[0] && c.v < QUEUE_V) n++;
    return n;
  }

  private sample(): void {
    const { kind, axis } = this.plan.stage(this.clock),
      open = (a: number): boolean => axis === a && (kind === 'green' || kind === 'arrow');
    this.samples.push({ t: this.t, queue: ids().map((i) => this.queue(i)), open: [open(0), open(1)] });
    if (this.samples.length > KEEP_S) this.samples.shift();
    while (this.done.length && this.done[0].t < this.t - KEEP_DONE_S) this.done.shift();
    while (this.crossed.length && this.crossed[0].t < this.t - KEEP_DONE_S) this.crossed.shift();
  }
}
