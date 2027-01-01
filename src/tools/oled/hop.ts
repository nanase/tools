/**
 * 分子から分子へ移る電子と正孔。分子を格子の点とみなし、移る割合をミラー・エイブラハムスの式で決める。
 *   割合 = r0·m·exp(−3(d − 1))·min(1, exp(−ΔU/kT))
 * ΔU は、分子の準位の差・かかっている電圧・ほかの電子と正孔から受ける力による位置エネルギーの和。
 * 段 z は陽極（0）から陰極（nz − 1）へ数える
 */
import { mulberry32 } from '@lib/num/rng';

export interface Layer {
  id: 'htl' | 'eml' | 'etl';
  /** 段の数 */
  n: number;
  /** 電子が通る準位（LUMO）と正孔が通る準位（HOMO）の深さ [eV] */
  e: number;
  h: number;
  /** 電子と正孔の移りやすさ */
  me: number;
  mh: number;
}
export interface Setup {
  /** 1 段に並ぶ分子の数 */
  nx: number;
  ny: number;
  layers: readonly Layer[];
  /** 発光層に混ぜる発光材料の準位 [eV] と割合 */
  dope: { e: number; h: number; share: number };
  /** 1 段の厚さ [nm] */
  step: number;
  /** 電子が陰極から、正孔が陽極から入るときの準位の深さ [eV] */
  cathode: number;
  anode: number;
  /** 陽極の側にも金属があるときの、そこまでの透明な電極の厚さ [nm] */
  mirror?: number;
  /** 電子と正孔の、それぞれの数の上限 */
  max: number;
}
/** 電子（q = −1）か正孔（1） */
export interface Carrier {
  q: 1 | -1;
  /** いる分子と、直前にいた分子。電極から入ったばかりなら from は −1 */
  s: number;
  from: number;
  /** from から s までの動きの進み具合 0〜1 と、その時間 [s] */
  t: number;
  dur: number;
}
/** 電子と正孔が結びついた励起子 */
export interface Exciton {
  s: number;
  t: number;
  age: number;
  life: number;
  /** 発光材料の分子にエネルギーが移ったか */
  lit: boolean;
}
/** 励起子が光ったか熱になった（light・loss）、電子か正孔が反対の電極へ抜けた（leak） */
export interface HopEvent {
  k: 'light' | 'loss' | 'leak';
  s: number;
}

const KT = 0.0257;
/** 電荷どうしの力の強さ [eV·nm]。比誘電率は 3.5 */
const KE = 1.44 / 3.5;
/** 準位のばらつき [eV] */
const SPREAD = 0.05;
/** 光らずに金属の電極へ吸収される割合が 1/e になる距離 [nm] */
const QUENCH = 20;
const SEED = 5;

/** 平均 0・標準偏差 1 の正規乱数。table.json はこの式の乱数で計算してある */
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export class Hop {
  readonly nz: number;
  readonly n: number;
  /** 分子の位置（x・y・段の数。格子の点から少しずらしてある） */
  readonly pos: Float32Array;
  /** 分子のある層の番号と、発光材料の分子か */
  readonly lay: Uint8Array;
  readonly dope: Uint8Array;
  readonly rnd = mulberry32(SEED);
  cs: Carrier[] = [];
  xs: Exciton[] = [];
  /** 1 段あたりの電圧による差 [eV] */
  field = 0;
  /** 電極から入る割合 [1/s]。電子と正孔で同じ */
  rate = 0;
  /** 移る速さの基準 [1/s] と、隣の分子まで動く時間 [s] */
  r0 = 16;
  hop = 0.07;
  /** 電子と正孔から見た、分子ごとの準位 [eV] */
  private readonly ue: Float32Array;
  private readonly uh: Float32Array;
  /** 分子にいるもの。電子は −1、正孔は 1 */
  private readonly occ: Int8Array;
  /** 移る先の候補。位置の差と、距離による割合 */
  private readonly nb: readonly (readonly [number, number, number, number])[];

  constructor(readonly o: Setup) {
    this.nz = o.layers.reduce((a, l) => a + l.n, 0);
    this.n = o.nx * o.ny * this.nz;
    this.pos = new Float32Array(this.n * 3);
    this.lay = new Uint8Array(this.n);
    this.dope = new Uint8Array(this.n);
    this.ue = new Float32Array(this.n);
    this.uh = new Float32Array(this.n);
    this.occ = new Int8Array(this.n);
    let z = 0;
    for (const [k, l] of o.layers.entries()) {
      /* 乱れ方は層ごとに決め、ほかの層を外しても同じ分子が同じ位置に並ぶようにする */
      const r = mulberry32(SEED + l.id.charCodeAt(0) * 31 + l.n);
      for (let i = 0; i < l.n; i++, z++)
        for (let y = 0; y < o.ny; y++)
          for (let x = 0; x < o.nx; x++) {
            const s = this.at(x, y, z);
            const dye = l.id === 'eml' && r() < o.dope.share;
            this.pos.set([x + (r() - 0.5) * 0.5, y + (r() - 0.5) * 0.5, z + (r() - 0.5) * 0.36], s * 3);
            this.lay[s] = k;
            this.dope[s] = dye ? 1 : 0;
            this.ue[s] = -(dye ? o.dope.e : l.e) + gauss(r) * SPREAD;
            this.uh[s] = (dye ? o.dope.h : l.h) + gauss(r) * SPREAD;
          }
    }
    const nb: [number, number, number, number][] = [];
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const d = Math.hypot(a, b, c);
          if (d && d < 1.5) nb.push([a, b, c, Math.exp(-3 * (d - 1))]);
        }
    this.nb = nb;
  }
  private at(x: number, y: number, z: number): number {
    return (z * this.o.ny + y) * this.o.nx + x;
  }
  /** 分子 s の格子の位置 */
  private cell(s: number): [number, number, number] {
    const { nx, ny } = this.o;
    return [s % nx, Math.floor(s / nx) % ny, Math.floor(s / (nx * ny))];
  }
  private outside(x: number, y: number, z: number): boolean {
    return x < 0 || y < 0 || z < 0 || x >= this.o.nx || y >= this.o.ny || z >= this.nz;
  }
  /** 分子 s に電荷 q を置いたときの、ほかの電荷による位置エネルギー [eV]。skip は自分 */
  private push(q: number, s: number, skip: Carrier): number {
    let u = 0;
    const p = this.pos;
    const k = KE / this.o.step;
    for (const c of this.cs) {
      if (c === skip) continue;
      const d = Math.hypot(p[s * 3] - p[c.s * 3], p[s * 3 + 1] - p[c.s * 3 + 1], p[s * 3 + 2] - p[c.s * 3 + 2]);
      u += (q * c.q * k) / Math.max(0.8, d);
    }
    return u;
  }

  /** dt [s] だけ進める */
  step(dt: number): HopEvent[] {
    const ev: HopEvent[] = [];
    for (const c of this.cs) c.t = Math.min(1, c.t + dt / c.dur);
    this.enter(-1, this.nz - 1, dt);
    this.enter(1, 0, dt);
    for (const c of [...this.cs]) if (c.t >= 1 && this.cs.includes(c)) this.move(c, dt, ev);
    for (const e of [...this.xs]) this.decay(e, dt, ev);
    return ev;
  }
  /** 電極から段 z へ入る */
  private enter(q: 1 | -1, z: number, dt: number): void {
    const r = this.rnd;
    const { nx, ny, cathode, anode, max } = this.o;
    if (r() > this.rate * dt || this.cs.filter((c) => c.q === q).length >= max) return;
    const s = this.at(Math.floor(r() * nx), Math.floor(r() * ny), z);
    if (this.occ[s]) return;
    const c: Carrier = { q, s, from: -1, t: 0, dur: this.hop * 1.6 };
    const du = (q < 0 ? cathode + this.ue[s] : this.uh[s] - anode) + this.push(q, s, c);
    if (r() > Math.exp(-Math.max(0, du) / KT)) return;
    this.cs.push(c);
    this.occ[s] = q;
  }
  /** 隣の分子へ移る。反対の電荷がいる分子へ移ると励起子になる */
  private move(c: Carrier, dt: number, ev: HopEvent[]): void {
    const r = this.rnd;
    const { layers } = this.o;
    const [x, y, z] = this.cell(c.s);
    const from = layers[this.lay[c.s]];
    const here = this.push(c.q, c.s, c);
    const u = c.q < 0 ? this.ue : this.uh;
    let sum = 0;
    const ways: [number, number][] = [];
    for (const [a, b, d, near] of this.nb) {
      if (this.outside(x + a, y + b, z + d)) continue;
      const s = this.at(x + a, y + b, z + d);
      const o = this.occ[s];
      if (o === c.q) continue;
      const to = layers[this.lay[s]];
      const m = c.q < 0 ? Math.min(from.me, to.me) : Math.min(from.mh, to.mh);
      /* 電子は陽極（z = 0）へ、正孔は陰極へ引かれる */
      const du = o ? -1 : u[s] - u[c.s] - c.q * this.field * d + this.push(c.q, s, c) - here;
      const k = this.r0 * Math.max(m, o ? 0.3 : 0) * near * Math.exp(-Math.max(0, du) / KT);
      sum += k;
      ways.push([s, k]);
    }
    if (z === (c.q < 0 ? 0 : this.nz - 1)) {
      const k = this.r0 * 0.6;
      sum += k;
      ways.push([-1, k]);
    }
    if (r() > 1 - Math.exp(-sum * dt)) return;
    let p = r() * sum;
    let to = ways[0][0];
    for (const [s, k] of ways) {
      p -= k;
      if (p <= 0) {
        to = s;
        break;
      }
    }
    this.occ[c.s] = 0;
    if (to < 0) {
      this.cs.splice(this.cs.indexOf(c), 1);
      ev.push({ k: 'leak', s: c.s });
      return;
    }
    const mate = this.cs.find((q) => q.s === to && q.q !== c.q);
    if (mate) {
      this.cs = this.cs.filter((q) => q !== c && q !== mate);
      this.occ[to] = 0;
      this.xs.push({ s: to, t: 0, age: 0, life: 0.45 + r() * 0.35, lit: !!this.dope[to] });
      return;
    }
    c.from = c.s;
    c.s = to;
    c.t = 0;
    this.occ[to] = c.q;
  }
  private decay(e: Exciton, dt: number, ev: HopEvent[]): void {
    e.age += dt;
    e.t = Math.min(1, e.t + dt / this.hop);
    /* 近くに発光材料の分子があれば、そこへエネルギーを渡す */
    if (!e.lit && e.t >= 1) {
      const g = this.dyeNear(e.s);
      if (g >= 0) {
        e.s = g;
        e.t = 0;
        e.lit = true;
        e.life = e.age + 0.5;
      }
    }
    if (e.age < e.life) return;
    this.xs.splice(this.xs.indexOf(e), 1);
    /* 金属の電極に近いほど、光らずに吸収されやすい */
    const { step, mirror } = this.o;
    const z = this.cell(e.s)[2];
    const near = (d: number): number => Math.exp(-d / QUENCH);
    const a = near((this.nz - z) * step);
    const b = mirror === undefined ? 0 : near((z + 0.5) * step + mirror);
    const eaten = this.rnd() < 1 - (1 - a) * (1 - b);
    ev.push({ k: eaten || !e.lit ? 'loss' : 'light', s: e.s });
  }
  /** 分子 s に近い、空いている発光材料の分子。なければ −1 */
  private dyeNear(s: number): number {
    const [x, y, z] = this.cell(s);
    let [best, near] = [-1, 2.9];
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (let c = -2; c <= 2; c++) {
          if (this.outside(x + a, y + b, z + c)) continue;
          const q = this.at(x + a, y + b, z + c);
          const d = Math.hypot(a, b, c);
          if (this.dope[q] && !this.occ[q] && d < near) [near, best] = [d, q];
        }
    return best;
  }
  /** 電子・正孔・励起子をすべて消す */
  clear(): void {
    this.cs = [];
    this.xs = [];
    this.occ.fill(0);
  }
}
