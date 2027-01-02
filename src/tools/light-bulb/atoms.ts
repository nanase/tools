/**
 * フィラメントの表面の原子。タングステンの原子が飛び出し、アルゴンの原子に当たって向きを変える。
 * 長さの単位は、タングステンの原子の間隔が 1.28 になるように決めてある。数と速さは見やすさで決めた
 */
import { random } from '@lib/num/rng';
import { type Kind, LAMPS } from './lamp';

/** 原子の間隔と、図の幅。1 単位の実際の長さ [mm] */
export const GAP = 1.28;
export const WIDTH = 46;
export const UNIT = 0.274e-6 / GAP;
const ARGON = 46;
/** 原子の半径と、質量（原子量） */
const R = 0.62;
const MASS = { w: 184, ar: 40 };
/** 飛び出した後の穴が残る時間 [s] */
const HOLE = 1.6;
/** 表面から離れて、飛んでいるとみなす高さ */
const CLEAR = 3;
/** 1 秒あたりに飛び出す数がこれより少なければ、止めて見せる図に飛び出した原子を入れない */
const RARE = 0.05;

export interface Atom {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** タングステンか */
  w: boolean;
  /** 生まれてからの時間 [s] */
  age: number;
}

/** 表面の高さ。わずかに波打たせる */
export const surface = (x: number): number => 0.2 * Math.sin(x * 0.3);
/** 飛び出す頻度の目安。温度の 11 乗に比例させ、標準の温度の 3.3 倍ほどで止める */
export const flux = (kind: Kind, T: number): number => Math.min(5, 1.5 * (T / LAMPS[kind].usual.T) ** 11);

export class Atoms {
  list: Atom[] = [];
  /** 図の高さ */
  height = 30;
  /** 表面の原子の揺れに使う時刻 [s] */
  time = 0;
  /** 原子が抜けた位置の番号 → 埋まるまでの時間 [s] */
  readonly holes = new Map<number, number>();
  private wait = 0.3;

  constructor(gas: boolean) {
    this.reset(gas);
  }
  reset(gas: boolean): void {
    this.holes.clear();
    this.list = Array.from({ length: gas ? ARGON : 0 }, () => {
      const a = random() * 2 * Math.PI;
      const [x, y] = [random() * WIDTH, 2 + random() * (this.height - 3)];
      return { x, y, vx: Math.cos(a), vy: Math.sin(a), w: false, age: 1 };
    });
  }

  /** 飛んでいるタングステンの原子 */
  flying(): Atom | undefined {
    return this.list.find((p) => p.w && p.y > CLEAR);
  }

  private launch(T: number): void {
    const i = 3 + Math.floor(random() * 30);
    if (this.holes.has(i)) return;
    const x = i * GAP;
    const a = Math.PI / 2 + (random() - 0.5) * 1.5;
    const v = 5.2 * Math.sqrt(Math.max(300, T) / 2772) * (0.8 + random() * 0.5);
    this.holes.set(i, HOLE);
    this.list.push({ x, y: surface(x) + 1.3, vx: v * Math.cos(a), vy: v * Math.sin(a), w: true, age: 0 });
  }
  /** アルゴンを動かす。v は落ち着く速さ */
  private drift(p: Atom, h: number, v: number): void {
    if (p.x < 0) p.x += WIDTH;
    else if (p.x > WIDTH) p.x -= WIDTH;
    const k = 1 + (v / (Math.hypot(p.vx, p.vy) || 1) - 1) * h * 1.5;
    p.vx *= k;
    p.vy *= k;
    const floor = surface(p.x) + 1.7;
    if (p.y < floor) {
      p.y = floor;
      p.vy = Math.abs(p.vy);
    }
    if (p.y > this.height + 1) p.vy = -Math.abs(p.vy);
  }
  /** タングステンの原子が、表面に戻ったか図の外へ出たか */
  private gone(p: Atom): boolean {
    if (!p.w) return false;
    const back = p.age > 0.25 && p.y < surface(p.x) + 1.1 && p.vy < 0;
    return back || p.y > this.height + 2 || p.x < -2 || p.x > WIDTH + 2;
  }
  /** 近づいた 2 つの原子をはね返らせる。タングステンどうしは当たらないことにする */
  private bounce(p: Atom, q: Atom): void {
    if (p.w && q.w) return;
    const [dx, dy] = [q.x - p.x, q.y - p.y];
    const d2 = dx * dx + dy * dy;
    if (!d2 || d2 > 4 * R * R) return;
    const d = Math.sqrt(d2);
    const [nx, ny] = [dx / d, dy / d];
    const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
    if (rel > 0) return;
    const [mp, mq] = [p, q].map((a) => (a.w ? MASS.w : MASS.ar));
    const j = (-2 * rel) / (1 / mp + 1 / mq);
    p.vx -= (j * nx) / mp;
    p.vy -= (j * ny) / mp;
    q.vx += (j * nx) / mq;
    q.vy += (j * ny) / mq;
  }

  /** dt 秒だけ進める。T は温度 [K]、rate は飛び出す頻度 */
  step(dt: number, T: number, rate: number): void {
    this.time += dt;
    this.wait -= dt * rate;
    while (this.wait < 0) {
      this.wait += 0.35 + random() * 0.8;
      this.launch(T);
    }
    for (const [k, v] of this.holes)
      if (v <= dt) this.holes.delete(k);
      else this.holes.set(k, v - dt);
    const { list } = this;
    const v = 9 * Math.sqrt(Math.max(300, T * 0.8) / 2300);
    const h = dt / 3;
    for (let s = 0; s < 3; s++) {
      for (const p of list) {
        p.x += p.vx * h;
        p.y += p.vy * h;
        p.age += h;
        if (!p.w) this.drift(p, h, v);
      }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) this.bounce(list[i], list[j]);
    }
    this.list = list.filter((p) => !this.gone(p));
  }

  /** 動きを止めて見せる状態にする。原子が飛び出す温度なら、1 個が表面から離れるまで先に進めておく */
  still(T: number, rate: number): void {
    if (rate < RARE) {
      this.list = this.list.filter((p) => !p.w);
      this.holes.clear();
      return;
    }
    for (let k = 0; k < 2400 && !this.flying(); k++) this.step(1 / 60, T, rate);
  }
}
