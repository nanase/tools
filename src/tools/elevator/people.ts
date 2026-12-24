/** 図の中の人の居場所。並ぶ所・箱の中・出ていく所を目標にして、少しずつ歩かせる */
import { carAt, H, type Size, shaftX, W } from './building';
import type { Lift, Person } from './lift';

/** 歩く速さ [m/s]。並ぶ・乗り込む・出ていく */
const WALK = 6;
const BOARD = 9;
const LEAVE = 5;
/** 降りた人を描く時間 [s] */
const OUT = 9;
/** 来たばかりとみなす時間 [s]。過ぎた人は、歩かせずに目標の場所へ置く */
const FRESH = 2;
/** 並ぶ列の奥行きの人数と、左右の間隔 */
const ROWS = 4;
const GAP = 0.95;

interface Goal {
  p: Person;
  x: number;
  y: number;
  z: number;
  /** 乗っている箱。なければ −1 */
  car: number;
  out: boolean;
}
export interface Body {
  p: Person;
  x: number;
  y: number;
  z: number;
  car: number;
  /** 箱の中の立つ場所 */
  slot: number;
}

/** 1 階の列の数。行き先でまとめるときは箱ごと、階を分担するときは低い階と高い階に分ける */
export const lanesAt = (l: Lift, floor: number): number =>
  floor ? 1 : l.method === 'dest' ? l.b.cars : l.method === 'zone' ? 2 : 1;
/** 列 1 つの幅 */
export const laneWidth = (wait: number, lanes: number): number => (wait - 1.4) / lanes;

/** 列 lane の i 番目に並ぶ場所。many 人が収まるように詰める */
export function spot(i: number, many: number, lane: number, lanes: number, wait: number): [x: number, y: number] {
  const w = laneWidth(wait, lanes),
    right = -1.2 - w * (lanes - 1 - lane) - (lanes > 1 ? 0.5 : 0),
    gap = Math.min(GAP, (w - 0.8) / Math.ceil(many / ROWS));
  return [right - Math.floor(i / ROWS) * gap - (i % 2) * 0.22, -2.3 + (i % ROWS) * 1.25];
}

export class People {
  private readonly bodies = new Map<number, Body>();

  clear(): void {
    this.bodies.clear();
  }

  /** 箱の中の立つ場所を、空いている所から選ぶ */
  private slots(l: Lift): Map<number, number> {
    const out = new Map<number, number>(),
      many = Math.max(9, l.b.room);
    for (const car of l.cars) {
      const used = new Set<number>(),
        fresh: Person[] = [];
      for (const p of car.riders) {
        const b = this.bodies.get(p.id);
        if (b?.car === car.id && b.slot >= 0) {
          used.add(b.slot);
          out.set(p.id, b.slot);
        } else fresh.push(p);
      }
      for (const p of fresh) {
        let s = p.id % many;
        while (used.has(s)) s = (s + 1) % many;
        used.add(s);
        out.set(p.id, s);
      }
    }
    return out;
  }

  private goals(l: Lift, over: number, { wait, exit }: Size, slots: ReadonlyMap<number, number>): Map<number, Goal> {
    const out = new Map<number, Goal>();
    for (let f = 0; f <= l.b.floors; f++) {
      const lanes = lanesAt(l, f),
        lines: Person[][] = Array.from({ length: lanes }, () => []);
      for (const q of l.calls)
        if (q.floor === f) lines[lanes === 1 ? 0 : l.method === 'zone' ? q.lane - 1 : q.car].push(...q.people);
      lines.forEach((line, lane) => {
        line.sort((a, b) => a.t - b.t);
        line.forEach((p, i) => {
          const [x, y] = spot(i, line.length, lane, lanes, wait);
          out.set(p.id, { p, x, y, z: f * H, car: -1, out: false });
        });
      });
    }
    const across = Math.max(3, Math.ceil(l.b.room / 3));
    for (const car of l.cars)
      for (const p of car.riders) {
        const s = slots.get(p.id) ?? 0;
        out.set(p.id, {
          p,
          x: shaftX(car.id) + 0.5 + ((s % across) * (W - 1)) / (across - 1),
          y: 0.55 + Math.floor(s / across) * 0.72,
          z: carAt(car, over) * H,
          car: car.id,
          out: false,
        });
      }
    const right = l.b.cars * W + exit - 0.6;
    for (let i = l.gone.length - 1; i >= 0 && l.t - l.gone[i].off < OUT; i--) {
      const p = l.gone[i];
      out.set(p.id, { p, x: right, y: -2.4 + (p.id % 4) * 0.5, z: p.to * H, car: -1, out: true });
    }
    return out;
  }

  /** dt 秒歩かせて、描く人を返す */
  walk(l: Lift, dt: number, over: number, size: Size): Body[] {
    const { bodies } = this,
      slots = this.slots(l),
      goals = this.goals(l, over, size, slots),
      out: Body[] = [];
    for (const [id, g] of goals) {
      let b = bodies.get(id);
      if (!b) {
        const old = !dt || l.t - g.p.t > FRESH;
        /* 途中から見始めたときは、降りた後の人を出さない */
        if (g.out && old) continue;
        b = { p: g.p, x: old ? g.x : -size.wait + 0.4, y: old ? g.y : -2.6, z: g.z, car: g.car, slot: -1 };
        bodies.set(id, b);
      }
      const dx = g.x - b.x,
        dy = g.y - b.y,
        d = Math.hypot(dx, dy),
        inside = g.car >= 0,
        /* 箱が動き出したら、乗り込む途中の人も箱の中へ移す */
        go = inside && l.cars[g.car].door < 1 ? d : Math.min(d, (inside ? BOARD : g.out ? LEAVE : WALK) * dt);
      if (d > 1e-3) {
        b.x += (dx / d) * go;
        b.y += (dy / d) * go;
      }
      b.z = g.z;
      b.car = g.car;
      b.slot = slots.get(id) ?? -1;
      if (!g.out || d - go > 0.3) out.push(b);
    }
    for (const id of bodies.keys()) if (!goals.has(id)) bodies.delete(id);
    return out;
  }
}
