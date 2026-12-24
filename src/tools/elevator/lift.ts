/** エレベーターの群の計算。箱の動き・扉・乗り降り・呼び出しの割り当てを DT 秒ずつ進める。階は 0 が 1 階 */
import type { Arrival, Crowd } from './crowd';
import {
  ACC,
  type Building,
  CLOSE,
  DELAY,
  DWELL,
  flightFrom,
  lowCars,
  MOVE,
  OPEN,
  RISE,
  STOP,
  splitAt,
} from './motion';
import { nextFloor, pickFor } from './route';

export type Method = 'near' | 'eta' | 'zone' | 'dest';
export const METHODS: readonly Method[] = ['near', 'eta', 'zone', 'dest'];

export const DT = 0.1;
/** 割り当てを見直す間隔 [s] */
const REASSIGN = 1;
/** 着けない見積もりに足す時間 [s] */
const NEVER = 200;
const NONE: ReadonlySet<number> = new Set();

export interface Person extends Arrival {
  /** 乗った時刻・着いた時刻 */
  on: number;
  off: number;
  /** 乗った箱 */
  car: number;
  call: Call | null;
}
export interface Call {
  floor: number;
  dir: 1 | -1;
  /** 階を分担するときの 1 階の列（1 が低い階、2 が高い階）。行き先でまとめるときは箱の番号 */
  lane: number;
  car: number;
  since: number;
  people: Person[];
}
export type Mode = 'idle' | 'start' | 'move' | 'open' | 'stay' | 'close';
export interface Car {
  id: number;
  /** 床の高さ [階] と速さ [階/s]（上が正） */
  pos: number;
  v: number;
  dir: -1 | 0 | 1;
  mode: Mode;
  timer: number;
  /** 扉の開き具合 0〜1 */
  door: number;
  riders: Person[];
  /** 向かっている階 */
  goal: number;
  /** 1 階へ戻る途中 */
  home: boolean;
  zone: number;
}

export class Lift {
  t = 0;
  readonly cars: Car[];
  readonly calls: Call[] = [];
  /** 来た人すべて */
  readonly people: Person[] = [];
  /** 着いた人。着いた順 */
  readonly gone: Person[] = [];
  readonly split: number;
  private next = 0;
  private again = 0;

  constructor(
    readonly b: Building,
    readonly method: Method,
    private readonly crowd: Crowd,
    /** 空いた箱を 1 階へ戻す */
    private readonly returning: boolean,
  ) {
    this.split = splitAt(b);
    const low = lowCars(b.cars);
    this.cars = Array.from({ length: b.cars }, (_, id) => ({
      id,
      pos: 0,
      v: 0,
      dir: 0,
      mode: 'idle',
      timer: 0,
      door: 0,
      riders: [],
      goal: 0,
      home: false,
      zone: id < low ? 1 : 2,
    }));
  }

  zoneOf(floor: number): number {
    return floor <= this.split ? 1 : 2;
  }

  /* ---------- 呼び出し ---------- */
  private laneOf(p: Arrival): number {
    if (this.method === 'zone' && p.from === 0) return this.zoneOf(p.to);
    return 0;
  }
  /** 箱 c が、向き dir で開いているとき、呼び出し q の人を乗せるか */
  private takes(c: Car, q: Call, dir = c.dir): boolean {
    if (q.dir !== dir || Math.abs(q.floor - c.pos) > 0.01) return false;
    if (this.method === 'dest') return q.car === c.id;
    return !(this.method === 'zone' && q.floor === 0 && q.lane !== c.zone);
  }
  private press(p: Person): void {
    const dir = p.to > p.from ? 1 : -1;
    if (this.method === 'dest') {
      const car = this.bestFor(p),
        q = this.calls.find((x) => x.floor === p.from && x.dir === dir && x.car === car);
      if (q) {
        q.people.push(p);
        p.call = q;
      } else {
        p.call = { floor: p.from, dir, lane: car, car, since: p.t, people: [p] };
        this.calls.push(p.call);
      }
      return;
    }
    const lane = this.laneOf(p),
      q = this.calls.find((x) => x.floor === p.from && x.dir === dir && x.lane === lane);
    if (q) {
      q.people.push(p);
      p.call = q;
      return;
    }
    p.call = { floor: p.from, dir, lane, car: -1, since: this.t, people: [p] };
    this.calls.push(p.call);
    const here = this.cars.find((c) => this.opened(c, p.call as Call));
    if (here) p.call.car = here.id;
    else this.assign(p.call);
  }

  /** 箱 c が呼び出し q の階で同じ向きに開いているか開きかけで、降りる人が降りれば乗れる */
  private opened(c: Car, q: Call): boolean {
    return (
      (c.mode === 'open' || c.mode === 'stay') &&
      this.takes(c, q) &&
      c.riders.filter((p) => p.to !== q.floor).length < this.b.room
    );
  }
  /** 満員の箱 c が、呼び出し q の階を通り過ぎたか、そこから離れていく */
  private passed(c: Car, q: Call): boolean {
    return c.riders.length >= this.b.room && c.v * (q.floor - c.pos) < 0;
  }

  private pool(q: Call): Car[] {
    if (this.method !== 'zone') return this.cars;
    const z = q.floor === 0 ? q.lane : this.zoneOf(q.floor);
    return this.cars.filter((c) => c.zone === z);
  }
  private assign(q: Call): void {
    const pool = this.pool(q);
    if (this.method === 'near') {
      const n = this.b.floors;
      let best = -1,
        fs = -1,
        near = Infinity;
      for (const c of pool) {
        if (c.riders.length >= this.b.room) continue;
        if (c.mode !== 'idle' && !c.home && this.atDoor(c, q.floor)) continue;
        const d = Math.abs(c.pos - q.floor),
          idle = c.dir === 0 || c.home,
          to = c.dir > 0 ? c.pos < q.floor : c.pos > q.floor,
          s = idle ? n + 1 - d : !to ? 1 : c.dir === q.dir ? n + 2 - d : n + 1 - d;
        if (s > fs + 1e-6 || (s > fs - 1e-6 && d < near)) {
          fs = s;
          near = d;
          best = c.id;
        }
      }
      q.car = best;
      return;
    }
    let best = q.car,
      t = Infinity;
    const eta = pool.map((c) => this.eta(c, q));
    pool.forEach((c, i) => {
      if (eta[i] < t) {
        t = eta[i];
        best = c.id;
      }
    });
    if (q.car >= 0) {
      const i = pool.findIndex((c) => c.id === q.car);
      if (i >= 0 && eta[i] < t + 2) best = q.car;
    }
    q.car = best;
  }
  /** 箱がその階で扉を閉めているか、その階を出た所 */
  private atDoor(c: Car, floor: number): boolean {
    return Math.abs(c.pos - floor) < 0.05 && (c.mode === 'close' || c.mode === 'start');
  }

  /* ---------- 先の見積もり ---------- */
  /** 箱 c が、いまの約束に q を足して回るとき、q の階で扉が開くまでの時間 */
  private eta(c: Car, q: Call): number {
    const mine = this.calls.filter((x) => x.car === c.id && x !== q);
    let load = c.riders.length;
    const { t, at, dir } = this.now(c);
    let time = t,
      pos = at,
      d = dir;
    const rid = c.riders.map((p) => p.to),
      ups = new Set(mine.filter((x) => x.dir > 0).map((x) => x.floor)),
      downs = new Set(mine.filter((x) => x.dir < 0).map((x) => x.floor));
    (q.dir > 0 ? ups : downs).add(q.floor);
    if (this.opened(c, q)) return 0;
    for (let i = 0; i < 60; i++) {
      const full = load >= this.b.room,
        f = nextFloor(
          pos,
          d,
          rid,
          full ? NONE : ups,
          full ? NONE : downs,
          i === 0 && (c.v !== 0 || c.mode === 'start'),
        );
      if (f === null) return time + NEVER;
      if (f.floor !== pos)
        time += flightFrom(Math.abs(f.floor - pos), this.b.speed, i === 0 ? Math.abs(c.v) * RISE : 0);
      const down = rid.filter((x) => x === f.floor).length;
      load -= down;
      pos = f.floor;
      d = f.dir;
      if (q.floor === pos && q.dir === d && load < this.b.room) return time;
      const board = (d > 0 ? ups : downs).delete(pos);
      for (let j = rid.length - 1; j >= 0; j--) if (rid[j] === pos) rid.splice(j, 1);
      time += STOP + (down + (board ? 1 : 0)) * MOVE;
      if (!down && !board) return time + NEVER;
      if (q.floor === pos && q.dir === d) (d > 0 ? ups : downs).add(pos);
    }
    return time + NEVER;
  }
  /** 見積もりの初めの状態。扉が開いていれば閉まるまでの時間 */
  private now(c: Car): { t: number; at: number; dir: -1 | 0 | 1 } {
    const dir = c.home ? 0 : c.dir;
    if (c.mode === 'open') return { t: OPEN * (1 - c.door) + DWELL + CLOSE, at: c.pos, dir };
    if (c.mode === 'stay') return { t: c.timer + CLOSE, at: c.pos, dir };
    if (c.mode === 'close') return { t: CLOSE * c.door, at: c.pos, dir };
    return { t: 0, at: c.pos, dir };
  }
  /** 箱 c が、乗っている人・割り当てた人・extra を全員送り届けるまでの、1 人ずつの残り時間の和 */
  private tour(c: Car, extra: Person | null): number {
    interface P {
      from: number;
      to: number;
      in: boolean;
    }
    const all: P[] = c.riders.map((p) => ({ from: -1, to: p.to, in: true }));
    for (const q of this.calls)
      if (q.car === c.id) for (const p of q.people) all.push({ from: p.from, to: p.to, in: false });
    const me: P | null = extra ? { from: extra.from, to: extra.to, in: false } : null;
    if (me) all.push(me);
    const { t, at, dir } = this.now(c);
    let time = t,
      pos = at,
      d = dir,
      sum = 0,
      load = c.riders.length,
      left = all;
    const board = (first: boolean): number => {
      const line = left.filter((p) => !p.in && p.from === pos && Math.sign(p.to - p.from) === d),
        aboard = left.filter((p) => p.in);
      let n = 0;
      for (; line.length && load < this.b.room; n++, load++) {
        const p = line.splice(pickFor(line, aboard), 1)[0];
        p.in = true;
        aboard.push(p);
      }
      return first ? n * MOVE : n;
    };
    if (c.mode === 'open' || c.mode === 'stay') time += board(true);
    for (let i = 0; i < 80 && left.length; i++) {
      const rid: number[] = [],
        ups = new Set<number>(),
        downs = new Set<number>();
      for (const p of left) {
        if (!p.in && load >= this.b.room) continue;
        if (p.in) rid.push(p.to);
        else (p.to > p.from ? ups : downs).add(p.from);
      }
      const f = nextFloor(pos, d, rid, ups, downs, i === 0 && (c.v !== 0 || c.mode === 'start'));
      if (!f) break;
      if (f.floor !== pos)
        time += flightFrom(Math.abs(f.floor - pos), this.b.speed, i === 0 ? Math.abs(c.v) * RISE : 0);
      pos = f.floor;
      d = f.dir;
      time += OPEN;
      let k = 0;
      const rest: P[] = [];
      for (const p of left)
        if (p.in && p.to === pos) {
          sum += time + ++k * MOVE;
          load--;
        } else rest.push(p);
      left = rest;
      k += board(false);
      time += k * MOVE + DWELL + CLOSE;
      if (!k) break;
    }
    return sum + left.length * (time + 300);
  }
  /** 行き先が分かっているとき、全員の着くまでの時間の増え方がいちばん小さい箱 */
  private bestFor(p: Person): number {
    let best = 0,
      cost = Infinity;
    for (const c of this.cars) {
      const v = this.tour(c, p) - this.tour(c, null);
      if (v < cost - 1e-6) {
        cost = v;
        best = c.id;
      }
    }
    return best;
  }

  /* ---------- 進行 ---------- */
  step(): void {
    this.t += DT;
    this.crowd.upto(this.t);
    const { list } = this.crowd;
    while (this.next < list.length && list[this.next].t <= this.t) {
      const p: Person = { ...list[this.next++], on: -1, off: -1, car: -1, call: null };
      this.people.push(p);
      this.press(p);
    }
    if (this.method !== 'dest' && this.t >= this.again) {
      this.again = this.t + REASSIGN;
      for (const q of this.calls) {
        const c = this.cars[q.car];
        if (q.car < 0) this.assign(q);
        else if (this.method === 'near') {
          if (this.passed(c, q)) this.assign(q);
        } else if (!(Math.abs(c.pos - q.floor) < 0.05 && (c.mode === 'open' || c.mode === 'stay'))) this.assign(q);
      }
    }
    for (const c of this.cars) this.run(c);
  }
  /** 先に t 秒進める */
  skip(t: number): void {
    for (const end = this.t + t; this.t < end; ) this.step();
  }

  private mine(c: Car): { rid: number[]; ups: Set<number>; downs: Set<number> } {
    const ups = new Set<number>(),
      downs = new Set<number>();
    /* 満員の箱は、誰かが降りるまで呼び出しに応えない */
    if (c.riders.length < this.b.room)
      for (const q of this.calls) if (q.car === c.id) (q.dir > 0 ? ups : downs).add(q.floor);
    return { rid: c.riders.map((p) => p.to), ups, downs };
  }

  private run(c: Car): void {
    switch (c.mode) {
      case 'idle':
        this.depart(c);
        return;
      case 'start':
        c.timer -= DT;
        if (c.timer <= 0) c.mode = 'move';
        return;
      case 'move':
        this.move(c);
        return;
      case 'open':
        c.door = Math.min(1, c.door + DT / OPEN);
        if (c.door >= 1) {
          c.mode = 'stay';
          c.timer = 0;
        }
        return;
      case 'stay':
        this.transfer(c);
        return;
      case 'close':
        c.door = Math.max(0, c.door - DT / CLOSE);
        if (c.door <= 0) {
          c.mode = 'idle';
          this.depart(c);
        }
    }
  }

  /** 次の行き先を決めて動き出す */
  private depart(c: Car): void {
    const { rid, ups, downs } = this.mine(c),
      f = nextFloor(c.pos, c.home ? 0 : c.dir, rid, ups, downs, false);
    c.home = false;
    if (!f) {
      c.dir = 0;
      if (this.returning && c.pos > 0) {
        c.home = true;
        c.goal = 0;
        c.dir = -1;
        c.mode = 'start';
        c.timer = DELAY;
      }
      return;
    }
    if (f.floor === c.pos) {
      this.arrive(c, f.floor, f.dir);
      return;
    }
    c.goal = f.floor;
    c.dir = f.floor > c.pos ? 1 : -1;
    c.mode = 'start';
    c.timer = DELAY;
  }

  private move(c: Car): void {
    const { rid, ups, downs } = this.mine(c),
      up = c.goal > c.pos || (c.goal === c.pos && c.dir > 0) ? 1 : -1,
      brake = (c.v * c.v * RISE) / (2 * ACC),
      from = c.pos + up * brake;
    /* 走っている間に入った呼び出しで、止まれる所にあれば行き先を変える。いまの行き先が生きていれば、それより手前だけ */
    const f = nextFloor(from - up * 1e-6, up, rid, ups, downs, true),
      near = f && (f.floor - from) * up > -1e-3 ? f.floor : null,
      live = rid.includes(c.goal) || ups.has(c.goal) || downs.has(c.goal);
    if (live) {
      c.home = false;
      if (near !== null && (c.goal - near) * up > 0) c.goal = near;
    } else if (near !== null) {
      c.goal = near;
      c.home = false;
    } else if (f || !c.home) {
      /* 約束がなくなったか、逆向きだけが残った。次に止まれる階で止まる */
      const g = up > 0 ? Math.ceil(from - 0.01) : Math.floor(from + 0.01);
      if ((c.goal - g) * up > 0) c.goal = g;
      c.home = false;
    }
    const left = Math.abs(c.goal - c.pos) * RISE,
      v0 = Math.abs(c.v) * RISE,
      v1 = Math.min(v0 + ACC * DT, this.b.speed, Math.sqrt(2 * ACC * left)),
      dx = Math.min(left, ((v0 + v1) / 2) * DT);
    if (left - dx < 0.012) {
      c.pos = c.goal;
      c.v = 0;
      const g = this.mine(c),
        h = nextFloor(c.pos, c.home ? 0 : c.dir, g.rid, g.ups, g.downs, false);
      if (h && h.floor === c.pos) this.arrive(c, h.floor, h.dir);
      else {
        c.mode = 'idle';
        if (c.home) {
          c.home = false;
          c.dir = 0;
        }
      }
      return;
    }
    c.pos += (up * dx) / RISE;
    c.v = (up * v1) / RISE;
  }

  private arrive(c: Car, floor: number, dir: -1 | 0 | 1): void {
    c.pos = floor;
    c.v = 0;
    c.dir = floor === 0 ? 1 : floor === this.b.floors ? -1 : dir;
    c.mode = 'open';
    c.door = 0;
  }

  private transfer(c: Car): void {
    c.timer -= DT;
    if (c.timer > DWELL + 1e-9) return;
    const out = c.riders.findIndex((p) => p.to === c.pos);
    if (out >= 0) {
      const [p] = c.riders.splice(out, 1);
      p.off = this.t;
      this.gone.push(p);
      c.timer = DWELL + MOVE;
      return;
    }
    /* 乗っている人がなく、同じ向きの呼び出しもなければ、逆向きの人を乗せる */
    if (!c.riders.length && !this.calls.some((q) => this.takes(c, q))) {
      const { rid, ups, downs } = this.mine(c),
        ahead = c.dir > 0 ? [...ups, ...downs].some((f) => f > c.pos) : [...ups, ...downs].some((f) => f < c.pos);
      const back = c.dir > 0 ? -1 : 1;
      if (!ahead && !rid.length && this.calls.some((q) => this.takes(c, q, back))) c.dir = back;
    }
    if (c.riders.length < this.b.room) {
      const q = this.calls.find((x) => this.takes(c, x));
      if (q) {
        const p = q.people.splice(this.method === 'dest' ? pickFor(q.people, c.riders) : 0, 1)[0];
        p.on = this.t;
        p.car = c.id;
        p.call = null;
        c.riders.push(p);
        if (!q.people.length) this.calls.splice(this.calls.indexOf(q), 1);
        c.timer = DWELL + MOVE;
        return;
      }
    }
    if (c.timer <= 0) {
      c.mode = 'close';
      /* 乗れなかった人は、もう一度呼ぶ */
      for (const q of this.calls.filter((x) => this.takes(c, x))) {
        if (this.method === 'dest') {
          /* 長い列は、同じ箱を待つ */
          if (q.people.length > this.b.room) continue;
          this.calls.splice(this.calls.indexOf(q), 1);
          for (const p of q.people) this.press(p);
        } else this.assign(q);
      }
    }
  }
}
