/**
 * 選んだ副画素の素子の状態。電子と正孔の動き・層を外す途中・明るさを持つ。描くための位置は space.ts が決める。
 * 分子の番号は 2 種類ある。hop の番号は今ある層だけで数え、full の番号は全部の層がそろった素子で数える。
 * 層を外しても分子の並びが変わらないよう、描くときは full の番号を使う
 */
import { mulberry32 } from '@lib/num/rng';
import { device, drive, EML, ETL, HTL, type Solved, solve } from './device';
import { Hop } from './hop';
import { FAINT, type Kind, type Lamp, LIGHT, type RGB } from './pixel';

/** 輸送層。外せるのはこの 2 つ */
export type Carry = 'htl' | 'etl';
const CARRY = ['htl', 'etl'] as const;
/** 光る分子の色。y は黄色に光る分子 */
export type Dye = Lamp | 'y';
/** 黄色に光る分子の色 */
export const YELLOW: RGB = [1, 0.62, 0.06];
export const inkOf = (d: Dye): RGB => (d === 'y' ? YELLOW : LIGHT[d]);

/** 飛んでいく光。s は光った分子（full の番号）、a は画面の中での向き [rad]、t は光ってからの時間 [s] */
export interface Beam {
  s: number;
  a: number;
  t: number;
  dye: Dye;
}
/** 光った瞬間。準位の図で使う。s は full の番号、t は 0〜1 */
export interface Flash {
  s: number;
  t: number;
}

/** 動きを止めて見せるときに、先に進めておくコマの数 */
const STILL = 1200;
const WARM = 420;
/** 発光層の段の始まりと終わり */
const [E0, E1] = [HTL.n, HTL.n + EML.n];

export class Cell {
  kind: Kind = 'phone';
  lamp: Lamp = 'r';
  /** 電流（いちばん明るいときを 1 とする） */
  amp = 0;
  out: Solved = { v: 0, share: 0 };
  /** 今の明るさと、輸送層を外したことによる画面全体の明るさの比。どちらも少しずつ変わる */
  bright = 0;
  health = 1;
  /** 輸送層があるか */
  readonly have: Record<Carry, boolean> = { htl: true, etl: true };
  /** 輸送層を入れた度合い 0〜1。外したり戻したりする途中で変わる */
  readonly open: Record<Carry, number> = { htl: 1, etl: 1 };
  hop: Hop;
  beams: Beam[] = [];
  flash: Flash[] = [];

  /** 全部の層がそろった素子。分子の位置と層だけを使う */
  readonly full = new Hop(device('phone', true, true));
  /** 分子の向きと、見た目だけのずれ（−0.5〜0.5） */
  readonly dirs: Float32Array;
  readonly jit: Float32Array;
  /** 電子か正孔がいる分子の、色の付き具合 0〜1 と、いるもの（電子 −1・正孔 1・励起子 2） */
  readonly heat: Float32Array;
  readonly who: Int8Array;
  private readonly rnd = mulberry32(4);
  private readonly floor: number;

  constructor() {
    const { full, rnd } = this;
    this.floor = full.o.nx * full.o.ny;
    this.dirs = new Float32Array(full.n * 3);
    for (let s = 0; s < full.n; s++) {
      const q = rnd() * 2 - 1;
      const a = rnd() * 2 * Math.PI;
      const k = Math.sqrt(1 - q * q);
      this.dirs.set([k * Math.cos(a), k * Math.sin(a), q], s * 3);
    }
    this.jit = new Float32Array(full.n * 3).map(() => rnd() - 0.5);
    this.heat = new Float32Array(full.n);
    this.who = new Int8Array(full.n);
    this.hop = this.fresh();
  }
  private fresh(): Hop {
    return new Hop(device(this.kind, this.have.htl, this.have.etl));
  }
  /** hop の番号を full の番号にする */
  toFull(s: number): number {
    return s + (this.have.htl ? 0 : HTL.n * this.floor);
  }
  /** 分子のある層 */
  layerOf(f: number): 'htl' | 'eml' | 'etl' {
    return this.full.o.layers[this.full.lay[f]].id;
  }
  /** 分子のある層を入れた度合い */
  openOf(f: number): number {
    const l = this.layerOf(f);
    return l === 'eml' ? 1 : this.open[l];
  }
  /** 発光材料の分子の色。テレビは、発光層の陽極の側の半分が青、陰極の側の半分が黄色に光る */
  dyeOf(f: number): Dye {
    if (this.kind === 'phone') return this.lamp;
    return Math.floor(f / this.floor) < (E0 + E1) / 2 ? 'b' : 'y';
  }
  /** 段 q の位置。陽極から陰極へ数え、外した層は詰める。0 は素子の真ん中 */
  deep(q: number): number {
    const a = HTL.n * this.open.htl;
    const b = ETL.n * this.open.etl;
    const at = q < E0 ? q * this.open.htl : q < E1 ? a + q - E0 : a + EML.n + (q - E1) * this.open.etl;
    return at - (a + EML.n + b) / 2;
  }
  /** 陽極の側の端・発光層の両端・陰極の側の端の段 */
  static readonly EDGE = { lo: 0, e0: E0, e1: E1, hi: E1 + ETL.n } as const;

  /** 電流を変える。電子と正孔はそのまま続ける */
  feed(amp: number): void {
    this.amp = amp < FAINT ? 0 : amp;
    this.out = solve(this.kind, this.have.htl, this.have.etl, this.amp);
    drive(this.hop, this.out.v);
    if (!this.amp) this.hop.clear();
  }
  /** 素子を作り直し、電子と正孔が行き渡るまで進める。still は動きを止めて見せるとき */
  build(amp: number, still: boolean): void {
    this.hop = this.fresh();
    this.beams = [];
    this.flash = [];
    this.feed(amp);
    if (this.amp) for (let i = 0; i < (still ? STILL : WARM); i++) this.hop.step(1 / 60);
  }

  /** 輸送層の出し入れを進める。動いている間は true */
  slide(k: number): boolean {
    let busy = false;
    for (const id of CARRY) {
      const to = this.have[id] ? 1 : 0;
      this.open[id] += (to - this.open[id]) * k;
      if (Math.abs(to - this.open[id]) < 0.006) this.open[id] = to;
      else busy = true;
    }
    return busy;
  }
  /** 明るさを目標へ近づける。画面全体の明るさが変わっている間は true */
  glowTo(k: number): boolean {
    const { htl, etl } = this.have;
    const good = htl && etl ? 1 : solve(this.kind, htl, etl, 1).share / solve(this.kind, true, true, 1).share;
    this.bright += (this.amp * this.out.share - this.bright) * k;
    this.health += (good - this.health) * k;
    if (Math.abs(good - this.health) < 0.003) this.health = good;
    return this.health !== good;
  }
  /** 電子と正孔を dt [s] 進め、光った分子から光を出す */
  step(dt: number): void {
    for (const v of this.hop.step(dt)) {
      if (v.k !== 'light') continue;
      const s = this.toFull(v.s);
      this.flash.push({ s, t: 0 });
      this.beams.push({ s, a: (this.rnd() - 0.5) * 1.1, t: 0, dye: this.dyeOf(s) });
    }
  }
  /** 飛んでいる光を進め、遠くへ行ったものを消す */
  fly(dt: number): void {
    for (const b of this.beams) b.t += dt;
    for (const f of this.flash) f.t += dt * 1.3;
    this.beams = this.beams.filter((b) => b.t <= 1.4);
    this.flash = this.flash.filter((f) => f.t <= 1);
  }
  /** 電子・正孔・励起子がいる分子の色を、付けたり消したりする */
  warm(dt: number): void {
    const { hop, who, heat } = this;
    const hot = new Map<number, number>();
    for (const c of hop.cs) hot.set(this.toFull(c.s), c.q);
    for (const x of hop.xs) hot.set(this.toFull(x.s), 2);
    for (let s = 0; s < heat.length; s++) {
      const q = hot.get(s);
      if (q) {
        who[s] = q;
        heat[s] = Math.min(1, heat[s] + dt * 14);
      } else heat[s] = Math.max(0, heat[s] - dt * 6);
    }
  }
}
