/** 車と歩行者の流れ。0.1 秒ずつ進め、入口ごとの待っている車の数と、通り抜けた車を記録する */
import { xorshift32Step } from '@lib/num/rng';
import { accelerate, type Car, type Kind, type Rule, SPEC, tail, V_FAR, type Walker, type World } from './driving';
import { ARMS, ISLAND_HALF, KERB, type Road, WALK_START } from './road';

/** 1 手の長さ [s] */
export const DT = 0.1;
/** 記録を残す長さ [s] */
export const KEEP_S = 300;
/** これより遅い車を、待っている車に数える [m/s] */
const QUEUE_V = 1.4;
/** 歩行者が、縁石の手前で待ち始める所と、前の人との間 [m] */
const KERB_WAIT = 0.25;
const WALKER_GAP = 0.7;
/** 同じ向きに渡る人の上限。渡れないまま流し続けても増え続けないようにする */
const WALKERS_MAX = 20;

export interface Flow {
  /** 腕ごとに入ってくる車 [台/時] */
  cars: number[];
  /** 左折・右折・バス・バイクの割合（0〜1） */
  left: number;
  right: number;
  bus: number;
  bike: number;
  /** 横断歩道 1 本を渡る人 [人/時] */
  walkers: number;
}

/** 1 秒ごとの記録。腕ごとの待っている車の数と、環道の車の速さの合計・台数 */
export interface Sample {
  t: number;
  queue: number[];
  speed: number;
  ring: number;
}

const ids = (): number[] => Array.from({ length: ARMS }, (_, i) => i);

export class Traffic implements World {
  t = 0;
  rule: Rule = 'none';
  cars: Car[] = [];
  walkers: Walker[] = [];
  readonly lastIn: number[];
  /** 通り抜けた車。出た時刻と、かかった時間 */
  done: { t: number; took: number }[] = [];
  samples: Sample[] = [];
  private flow: Flow;
  private rand: number;
  private nextId = 0;
  /** 腕ごとの、次に車・歩行者が来る時刻と、道の外で待っている車の数 */
  private nextCar: number[];
  private nextWalker: number[];
  private readonly outside: number[];
  /** 腕ごとの、次に入る車の車種。空きを待つ間に引き直すと、短い車ばかりが入る */
  private readonly nextKind: (Kind | null)[];

  constructor(
    readonly road: Road,
    flow: Flow,
    seed: number,
  ) {
    this.flow = structuredClone(flow);
    this.rand = (seed * 7919 + 13) >>> 0 || 1;
    this.lastIn = ids().map(() => -9);
    this.outside = ids().map(() => 0);
    this.nextKind = ids().map(() => null);
    this.nextCar = ids().map((i) => this.arrival(flow.cars[i], 0));
    this.nextWalker = ids().map(() => this.arrival(flow.walkers, 0));
  }

  /** 同じ場面の写し。写しと元は、同じ操作をすれば同じように進む */
  clone(): Traffic {
    const { road, ...rest } = this;
    return Object.assign(Object.create(Traffic.prototype) as Traffic, structuredClone(rest), { road });
  }

  /** 交通量を変える。変えた腕だけ、次に来る時刻を決め直す */
  setFlow(flow: Flow): void {
    const old = this.flow;
    this.flow = structuredClone(flow);
    for (const i of ids()) if (flow.cars[i] !== old.cars[i]) this.nextCar[i] = this.arrival(flow.cars[i], this.t);
    if (flow.walkers !== old.walkers) this.nextWalker = ids().map(() => this.arrival(flow.walkers, this.t));
  }

  /** [0, 1) の乱数。写しでも同じ並びが続くよう、状態を持つ */
  private random(): number {
    this.rand = xorshift32Step(this.rand) >>> 0;
    return this.rand / 2 ** 32;
  }

  /** 1 時間に perHour の割合でばらばらに来るときの、t の次に来る時刻 */
  private arrival(perHour: number, t: number): number {
    return perHour > 0 ? t - (Math.log(1 - this.random()) * 3600) / perHour : Number.POSITIVE_INFINITY;
  }

  /** 行き先の腕。左側通行なので、左折の先は番号が 1 つ上 */
  private destination(from: number): number {
    const { left, right } = this.flow,
      x = this.random();
    return (from + (x < left ? 1 : x < left + right ? 3 : 2)) % ARMS;
  }

  private kind(): Kind {
    const { bus, bike } = this.flow,
      x = this.random();
    return x < bus ? 'bus' : x < bus + bike ? 'bike' : 'car';
  }

  private spawn(): void {
    const { flow } = this;
    for (const i of ids()) {
      while (this.nextCar[i] <= this.t) {
        this.outside[i]++;
        this.nextCar[i] = this.arrival(flow.cars[i], this.nextCar[i]);
      }
      if (!this.outside[i]) continue;
      let last: Car | null = null;
      for (const c of this.cars) if (c.from === i && c.s < this.road.entry && (!last || c.s < last.s)) last = c;
      this.nextKind[i] ??= this.kind();
      const kind = this.nextKind[i],
        room = last ? last.s - tail(last) : 99;
      if (room < SPEC[kind].nose + SPEC[kind].s0 + 3) continue;
      this.nextKind[i] = null;
      this.outside[i]--;
      this.add(kind, i, this.destination(i), 0, Math.min(V_FAR, last ? Math.max(last.v, room / 2.5) : V_FAR));
    }
    for (const i of ids())
      while (this.nextWalker[i] <= this.t) {
        this.nextWalker[i] = this.arrival(flow.walkers, this.nextWalker[i]);
        this.addWalker(i, this.random() < 0.5 ? 1 : -1);
      }
  }

  /** 腕 from の道の s に、速さ v の車を置く */
  add(kind: Kind, from: number, to: number, s: number, v: number): Car {
    const route = { from, to, s, lap: this.road.lap(from, to) },
      { x, y, hx, hy } = this.road.at(route, s),
      { base } = SPEC[kind],
      car: Car = {
        ...route,
        id: this.nextId++,
        kind,
        color: Math.floor(this.random() * 6),
        v,
        acc: 0,
        keen: 0.92 + this.random() * 0.16,
        go: false,
        halted: false,
        dead: false,
        why: '',
        blocker: -1,
        wait: 0,
        born: this.t,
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
    return car;
  }

  private addWalker(arm: number, dir: 1 | -1): void {
    if (this.walkers.filter((p) => p.arm === arm && p.dir === dir).length >= WALKERS_MAX) return;
    const { cross0, cross1 } = this.road,
      pace = 1.15 + this.random() * 0.35,
      x = cross0 + 0.6 + this.random() * (cross1 - cross0 - 1.2),
      y = dir * WALK_START;
    this.walkers.push({
      id: this.nextId++,
      arm,
      dir,
      x,
      y,
      py: y,
      pace,
      v: pace,
      wait: 0,
      color: Math.floor(this.random() * 6),
      gait: this.random() * 6,
    });
  }

  /** 環道の車を 1 台、その場で動けなくする。ちょうどよい車がいなければ false */
  breakDown(): boolean {
    const { entry } = this.road,
      car = this.cars
        .filter((c) => c.kind === 'car' && c.s > entry + 5 && c.s < entry + c.lap - 5)
        .sort((a, b) => b.lap - a.lap)[0];
    if (car) car.dead = true;
    return !!car;
  }

  /** 故障した車を動けるようにする */
  repair(): void {
    for (const c of this.cars) c.dead = false;
  }

  step(): void {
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
    if (Math.floor(this.t) !== Math.floor(before)) this.sample();
  }

  /** 車を 1 手進める。道の端から出たら false */
  private move(c: Car): boolean {
    const { road } = this,
      { len, nose, base } = SPEC[c.kind],
      v = Math.max(0, c.v + c.acc * DT),
      front = c.s + nose;
    c.s += ((c.v + v) / 2) * DT;
    c.v = v;
    c.wait = v < 0.3 ? c.wait + DT : 0;
    if (front < road.giveWay && c.s + nose >= road.giveWay) this.lastIn[c.from] = this.t;
    if (c.s - len >= 2 * road.entry + c.lap) {
      this.done.push({ t: this.t, took: this.t - c.born });
      return false;
    }
    /* 前輪が道すじをたどり、後輪はそれに引かれて内側を通る */
    const p = road.at(c, c.s),
      dx = p.x - c.rx,
      dy = p.y - c.ry,
      n = Math.hypot(dx, dy) || 1;
    c.x = p.x;
    c.y = p.y;
    c.hx = dx / n;
    c.hy = dy / n;
    c.rx = p.x - c.hx * base;
    c.ry = p.y - c.hy * base;
    return true;
  }

  /** side の側の車線を渡り始めてよいか。来る車が止まっているか、渡り終えるまで着かないときに渡る */
  private clearToWalk(p: Walker, side: number): boolean {
    const { road, rule } = this,
      need = (KERB - ISLAND_HALF + 0.6) / p.pace + 0.8,
      rude = rule === 'rude';
    return this.cars.every((c) => {
      const back = c.s - tail(c),
        leave = road.entry + c.lap;
      let d: number;
      if (side > 0) {
        if (c.from !== p.arm || back > road.inCross[1] + 0.2) return true;
        d = road.inCross[0];
      } else {
        if (c.to !== p.arm || c.s < road.entry || back > leave + road.outCross[1] + 0.2) return true;
        d = leave + road.outCross[0];
      }
      d -= c.s + SPEC[c.kind].nose;
      if (d < 0) return false;
      const yielding = !rude && c.v < 0.9 && c.acc <= 0.05 && d > 0.3;
      return yielding || d / Math.max(c.v, rude ? 2.5 : 0.1) >= need;
    });
  }

  private walk(): void {
    for (const p of this.walkers) {
      p.py = p.y;
      const y = p.y * p.dir,
        next = y - p.pace * DT;
      let go = true;
      /* 縁石の手前と、分離島の上で車を確かめる */
      if (y > KERB + KERB_WAIT && next <= KERB + 0.45) go = this.clearToWalk(p, p.dir);
      else if (y > -0.4 && y <= 0.3 && next <= -0.3) go = this.clearToWalk(p, -p.dir);
      if (go && y > KERB && y < KERB + 30)
        go = !this.walkers.some((o) => {
          const gap = y - o.y * o.dir;
          return (
            o !== p &&
            o.arm === p.arm &&
            o.dir === p.dir &&
            !o.v &&
            Math.abs(o.x - p.x) < 0.5 &&
            gap > 0 &&
            gap < WALKER_GAP
          );
        });
      p.v = go ? p.pace : 0;
      p.wait = go ? 0 : p.wait + DT;
      if (go) {
        p.y -= p.dir * p.pace * DT;
        p.gait += p.pace * DT * 4.2;
      }
    }
    this.walkers = this.walkers.filter((p) => p.y * p.dir > -WALK_START);
  }

  /** 腕 i で待っている車の数。道の外で待つ分も数える */
  queue(i: number): number {
    const { entry } = this.road;
    return this.outside[i] + this.cars.filter((c) => c.from === i && c.s > 4 && c.s < entry && c.v < QUEUE_V).length;
  }

  private sample(): void {
    const { entry } = this.road,
      ring = this.cars.filter((c) => c.s > entry && c.s < entry + c.lap);
    this.samples.push({
      t: this.t,
      queue: ids().map((i) => this.queue(i)),
      speed: ring.reduce((sum, c) => sum + c.v, 0),
      ring: ring.length,
    });
    if (this.samples.length > KEEP_S) this.samples.shift();
    while (this.done.length && this.done[0].t < this.t - KEEP_S) this.done.shift();
  }
}
