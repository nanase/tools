/**
 * 間欠泉のモデル。縦穴の下の部分（NECK より深い所）の水を、深さの格子で表す。
 * - 静かな間は、流れ込む水・底からの熱・かき混ぜ・沸騰・横の空洞の泡を解く
 * - しぶきで狭い所の上の水（重し）が減り、下の水が一斉に沸くところまで来たら、噴出（eruption.ts）へ移る
 * 格子の番号は 0 が底、質量は kg、温度は °C、圧力は Pa
 */
import { clamp } from '@lib/num/clamp';
import { lcgNr } from '@lib/num/rng';
import { areaAt, DEPTH, NECK, NECK_AREA, SIDE_TOP, sideAreaAt } from './conduit';
import { ERUPT_DT, Eruption } from './eruption';
import { CP, GRAVITY, latentHeat, steamDensity, tsat, waterDensity } from './steam';

export interface Conditions {
  /** 地下の熱 [W] */
  heat: number;
  /** 流れ込む水 [kg/s] と温度 [°C] */
  inflow: number;
  tin: number;
  /** 気圧 [Pa] */
  patm: number;
  /** 狭い所の断面積 [m²] */
  neck: number;
  /** 横の空洞があるか */
  side: boolean;
}
/** オールドフェイスフルを手本にした条件。気圧は標高 2,245 m の値 */
export const USUAL: Readonly<Conditions> = {
  heat: 0.5e6,
  inflow: 6,
  tin: 84,
  patm: 77000,
  neck: NECK_AREA,
  side: true,
};

/** fill: 水が溜まる、heat: 温まる、pre: しぶき、erupt: 噴出、steam: 噴出の後の蒸気 */
export type Phase = 'fill' | 'heat' | 'pre' | 'erupt' | 'steam';

/** 噴き上がる水面 */
export interface Need {
  /** 重しがなくなったときのふくらみを、噴出に要るふくらみで割った値。1 以上なら噴出できる */
  ready: number;
  /** 飛ぶ必要のある重しの割合。2 なら、すべて飛んでも噴かない */
  share: number;
  /** そのときの水面の深さ [m] */
  level: number;
}

/** 噴き始める瞬間の記録。沸点は、しぶきの前・しぶきの後・重しがなくなったときの 3 通り */
export interface Onset {
  temp: Float32Array;
  fill: Float32Array;
  boilBefore: Float32Array;
  boil: Float32Array;
  boilBare: Float32Array;
  levelBefore: number;
  level: number;
  need: Need;
}

export interface EruptionRecord {
  /** 始まった時刻 [s]・前の噴出からの間隔 [s]・続いた長さ [s] */
  at: number;
  gap: number;
  length: number;
  /** 出た水と蒸気の合計 [kg] と、最も高い水の柱 [m] */
  out: number;
  height: number;
  onset: Onset;
}

/** 図とグラフが描く、ある瞬間の縦穴の中 */
export interface Moment {
  readonly c: Readonly<Conditions>;
  /** 格子の数・厚さ [m]・中心の深さ [m] */
  readonly n: number;
  readonly dz: number;
  readonly depth: Float64Array;
  /** 水温・沸点・蒸気の体積の割合・水の入っている割合 */
  readonly temp: ArrayLike<number>;
  readonly boil: ArrayLike<number>;
  readonly bubbles: ArrayLike<number>;
  readonly fill: ArrayLike<number>;
  readonly phase: Phase;
  /** 水面の深さ [m] */
  readonly level: number;
  /** 狭い所より上の水の温度と、蒸気で押し上げられた割合 */
  readonly upperTemp: number;
  readonly lift: number;
  /** 口から出る蒸気 [kg/s]・流れ込む水 [kg/s]・水の柱の高さ [m] */
  readonly steam: number;
  readonly inflow: number;
  readonly height: number;
  /** 経過と、最後のしぶき・横の空洞の泡の時刻 [s]。まだなら負の大きな値 */
  readonly t: number;
  readonly splashAt: number;
  readonly slugAt: number;
}

/** 流れ込む水が止まる水面の深さ [m] */
export const HEAD = 5.8;
/** 溜まった湯が周りの地下水と入れ替わる量（流れ込む水に対する割合） */
const LEAK = 0.3;
/** かき混ぜの強さ [m²/s] */
const MIXING = 0.022;
/** 横の空洞が泡を放す間隔 [s] と、1 回の蒸気 [kg] */
const SLUG_S = 55,
  SLUG_KG = 1.2;
/** 泡が上がる間に、格子 1 つの水が受け取れる熱の割合 */
const ABSORB = 0.002;
/** 水の重さのうち、溶けた二酸化炭素が受けもつ割合。沸点がその分だけ下がる */
const GAS = 0.25;
/** 噴出に要るふくらみ [m³]。push で残りの重しが口から押し出され、burst で沸騰が続く */
const PUSH = 2,
  BURST = 8;
/** 底からの熱を受ける厚さと、流れ込む水が混ざる厚さ [m] */
const HEATED = 2,
  MIXED = 3;
/** 噴出の後に蒸気が出る時間 [s] */
const STEAM_S = 240;
/** 水の密度を一定とみなす計算で使う値 [kg/m³] */
const RHO = 955;
const NEVER = -1e9;

/** steps は格子の数、warm は、この温度の水で満ちた状態から始める */
export interface ModelOptions {
  steps?: number;
  warm?: number;
}

export class Geyser implements Moment {
  readonly c: Readonly<Conditions>;
  readonly n: number;
  readonly dz: number;
  readonly depth: Float64Array;
  readonly temp: Float64Array;
  readonly boil: Float64Array;
  readonly bubbles: Float64Array;
  readonly fill: Float64Array;
  t = 0;
  level = DEPTH;
  upperTemp: number;
  lift = 0;
  steam = 0;
  inflow = 0;
  height = 0;
  splashAt = NEVER;
  slugAt = NEVER;
  /** 今の周期の最初のしぶきの時刻。まだなら 0 */
  firstSplashAt = 0;
  /** 最後のしぶきの時刻と、その直前に求めた噴き上がる水面 */
  tried: { at: number; need: Need } | null = null;
  readonly eruptions: EruptionRecord[] = [];

  /** 格子の体積と、その合計 [m³] */
  private readonly volume: Float64Array;
  private readonly total: number;
  private readonly pressure: Float64Array;
  /** 狭い所より下の水と、上の水（重し） */
  private lower: number;
  private upper = 0;
  /** 横の空洞に溜まった泡（1 で放す） */
  private trap = 0;
  /** 水面から抜ける蒸気 [kg/s]。狭い所まで水がないとき */
  private vent = 0;
  private endAt = NEVER;
  private eruption: Eruption | null = null;
  private readonly rnd = lcgNr(7);
  /** 狭い所より上の縦穴の体積 [m³] */
  private readonly throat: number;

  constructor(c: Readonly<Conditions>, { steps = 31, warm }: ModelOptions = {}) {
    this.c = c;
    this.n = steps;
    this.dz = (DEPTH - NECK) / steps;
    const { dz } = this;
    this.depth = Float64Array.from({ length: steps }, (_, k) => DEPTH - (k + 0.5) * dz);
    this.volume = this.depth.map((d) => {
      let a = 0;
      for (let j = 0; j < 4; j++) {
        const x = d + ((j + 0.5) / 4 - 0.5) * dz;
        a += (areaAt(x) + (c.side ? sideAreaAt(x) : 0)) / 4;
      }
      return a * dz;
    });
    this.total = this.volume.reduce((a, b) => a + b, 0);
    let throat = 0;
    for (let i = 0; i < 67; i++) throat += this.throatArea(i * 0.1 + 0.05) * 0.1;
    this.throat = throat;
    this.temp = new Float64Array(steps).fill(warm ?? c.tin);
    this.boil = new Float64Array(steps);
    this.bubbles = new Float64Array(steps);
    this.fill = new Float64Array(steps);
    this.pressure = new Float64Array(steps);
    this.upperTemp = c.tin;
    this.lower = warm ? this.total * RHO : this.total * 0.05 * 960;
  }

  get erupting(): boolean {
    return this.eruption !== null;
  }

  get phase(): Phase {
    if (this.eruption) return 'erupt';
    if (this.firstSplashAt) return 'pre';
    if (this.t - this.endAt < STEAM_S) return 'steam';
    return this.level > NECK ? 'fill' : 'heat';
  }

  /* ---------- 水の入り方 ---------- */
  private throatArea(d: number): number {
    return Math.max(areaAt(Math.max(0, d)), this.c.neck);
  }
  /** 狭い所の上の水面の深さ */
  private upperLevel(): number {
    let v = this.upper / waterDensity(this.upperTemp),
      d = NECK;
    while (v > 0 && d > 0) {
      const a = this.throatArea(d - 0.05) * 0.1;
      if (v < a) return d - 0.1 * (v / a);
      v -= a;
      d -= 0.1;
    }
    return d;
  }
  /** 水面が HEAD にあるときの、狭い所の上の水 */
  private upperMax(): number {
    let v = 0;
    for (let x = NECK; x > HEAD + 1e-9; x -= 0.05) v += this.throatArea(x - 0.025) * 0.05;
    return v * waterDensity(this.upperTemp);
  }
  private boilAt(p: number): number {
    const { patm } = this.c;
    return tsat(Math.max(patm, patm + (p - patm) * (1 - GAS)));
  }
  /** 下の部分が狭い所まで満ちているか */
  private get full(): boolean {
    return this.fill[this.n - 1] > 0.999;
  }

  /** 水の入った格子・圧力・沸点・水面を、今の水の量から求める。返すのは水のある一番上の格子 */
  private settle(): number {
    const { n, dz, temp, fill, volume } = this;
    let v = this.lower,
      top = 0;
    for (let k = 0; k < n; k++) {
      const m = volume[k] * waterDensity(temp[k]);
      fill[k] = clamp(v / m, 0, 1);
      v -= m;
      if (fill[k] > 0) top = k;
    }
    const upper = this.upperLevel();
    let p = this.c.patm + (this.full ? GRAVITY * RHO * (NECK - upper) : 0);
    for (let k = n - 1; k >= 0; k--) {
      const h = fill[k] * dz * waterDensity(temp[k]) * GRAVITY * (1 - 0.5 * this.bubbles[k]);
      this.pressure[k] = p + h / 2;
      p += h;
      this.boil[k] = this.boilAt(this.pressure[k]);
    }
    this.level = this.full ? upper : this.depth[top] + dz / 2 - fill[top] * dz;
    return top;
  }

  /* ---------- 静かな間 ---------- */
  private quiet(dt: number): void {
    const { c, n, temp } = this;
    let top = this.settle();
    const full = this.full,
      room = full ? Math.max(0, this.upperMax() - this.upper) : 1e9,
      /* 水面が HEAD に近づくと、流れ込む水が細る */
      into = Math.min(c.inflow, room / 40);
    this.inflow = into;
    if (full) {
      this.pourUpper(Math.min(into * dt, room), dt);
      this.exchange(top, c.inflow - into, dt);
    } else {
      this.pourLower(top, into * dt);
      top = this.settle();
    }
    this.warm(top, dt);
    this.mix(top, dt);
    let steam = this.boilOff(top, dt);
    for (let k = top + 1; k < n; k++) {
      temp[k] = temp[top];
      this.bubbles[k] = 0;
    }
    this.vent = full ? 0 : steam / dt;
    /* 落ちてくる冷たい水に触れた蒸気は、水に戻る */
    if (!full) steam = Math.max(0, steam - (into * dt * CP * Math.max(0, 92 - c.tin)) / latentHeat(95));
    if (c.side && top > n * 0.5) this.slug(top, dt);
    if (full && steam > 0) steam -= this.warmUpper(steam, Math.max(this.upper, 5));
    this.steam += (steam / dt - this.steam) * Math.min(1, dt / 4);
    /* 狭い所を通る蒸気が、上の水を押し上げる */
    const j = this.steam / steamDensity(c.patm + 8000, 95) / c.neck;
    this.lift = full ? j / (1.2 * j + 0.9) : 0;
    if (full && this.upper > 10 && this.upper / 960 / (1 - Math.min(0.85, this.lift)) > this.throat)
      this.splash(1 + this.steam * 2);
  }

  /** 狭い所の上へ注ぐ。上の水は下の部分の一番上とも混ざる */
  private pourUpper(mass: number, dt: number): void {
    const { c } = this,
      mix = Math.min(1, (0.02 + 0.1 * this.lift) * dt);
    this.upper += mass;
    this.upperTemp +=
      (this.temp[this.n - 1] - this.upperTemp) * mix + (mass * (c.tin - this.upperTemp)) / Math.max(this.upper, 20);
    this.upperTemp = Math.min(this.upperTemp, tsat(c.patm + 5000));
  }
  /** 水面から MIXED m の間へ注ぐ。水面から上がる蒸気が、落ちてくる水を温める */
  private pourLower(top: number, mass: number): void {
    const { c, temp, depth } = this,
      t = Math.min(tsat(c.patm) - 0.5, c.tin + (this.vent * latentHeat(95)) / (c.inflow * CP));
    let ms = 0,
      low = top;
    for (; low >= 0 && depth[low] - depth[top] < MIXED; low--) ms += this.volume[low] * this.fill[low] * RHO;
    for (let k = top; k > low; k--) temp[k] += ((t - temp[k]) * mass) / (ms + mass);
    this.lower += mass;
  }
  /** 溜まり終わった後も、隙間を通って周りの地下水と入れ替わる */
  private exchange(top: number, spare: number, dt: number): void {
    const { temp, depth } = this;
    let ms = 0,
      low = top;
    for (; low >= 0 && depth[low] - depth[top] < MIXED; low--) ms += this.volume[low] * RHO;
    const f = Math.min(0.5, (LEAK * spare * dt) / ms);
    for (let k = top; k > low; k--) temp[k] += (this.c.tin - temp[k]) * f;
  }
  private warm(top: number, dt: number): void {
    let ms = 0,
      end = 0;
    for (; end <= top && (end + 0.5) * this.dz < HEATED; end++) ms += this.volume[end] * this.fill[end] * RHO;
    for (let k = 0; k < end; k++) this.temp[k] += (this.c.heat * dt) / (Math.max(ms, 40) * CP);
  }
  /** 格子の水の質量 */
  private massAt(k: number): number {
    return this.volume[k] * Math.max(this.fill[k], 0.02) * RHO;
  }
  /** かき混ぜによる熱の広がり。刻みが長くても安定するよう、陰的に解く */
  private mix(top: number, dt: number): void {
    const { temp, volume, dz } = this,
      link = (k: number): number =>
        k < 0 || k >= top ? 0 : ((RHO * MIXING * Math.min(volume[k], volume[k + 1])) / dz / dz) * dt,
      up = new Float64Array(top + 1),
      mid = new Float64Array(top + 1);
    for (let k = 0; k <= top; k++) {
      const a = -link(k - 1),
        c = link(k),
        w = this.massAt(k),
        m = w - a + c - (k ? a * up[k - 1] : 0);
      up[k] = -c / m;
      mid[k] = (w * temp[k] - (k ? a * mid[k - 1] : 0)) / m;
    }
    for (let k = top; k >= 0; k--) temp[k] = mid[k] - (k < top ? up[k] * temp[k + 1] : 0);
  }
  /** 沸点を超えた分を蒸気にして上へ渡し、冷たい格子で水に戻す。水面まで届いた蒸気 [kg] を返す */
  private boilOff(top: number, dt: number): number {
    const { temp, boil, bubbles } = this;
    let steam = 0;
    for (let k = 0; k <= top; k++) {
      const m = this.massAt(k),
        heat = latentHeat(boil[k]),
        cap = (m * CP * (boil[k] - temp[k])) / heat;
      if (cap < 0) {
        steam -= cap;
        this.lower += cap;
        temp[k] = boil[k];
      } else if (steam > 0) {
        const s = Math.min(steam, cap);
        temp[k] += (s * heat) / (m * CP);
        this.lower += s;
        steam -= s;
      }
      const j = steam / dt / steamDensity(this.pressure[k], boil[k]) / (this.volume[k] / this.dz),
        share = Math.min(0.6, j / (1.2 * j + 0.35));
      bubbles[k] += (share - bubbles[k]) * Math.min(1, dt / 2);
    }
    return steam;
  }
  /** 蒸気で狭い所の上の水を温め、使った蒸気を返す */
  private warmUpper(steam: number, mass: number): number {
    const room = (mass * CP * Math.max(0, tsat(this.c.patm + 4000) - this.upperTemp)) / latentHeat(95),
      used = Math.min(steam, room);
    this.upperTemp += (used * latentHeat(95)) / (mass * CP);
    return used;
  }
  /** 横の空洞に溜まった泡を、ときどきまとめて放す。上まで届けばしぶきになる */
  private slug(top: number, dt: number): void {
    const { temp, boil, depth } = this,
      full = this.full;
    this.trap += (dt / Math.max(15, (SLUG_S * USUAL.heat) / this.c.heat)) * (0.7 + 0.6 * this.rnd());
    if (this.trap < 1) return;
    this.trap = 0;
    this.slugAt = this.t;
    let s = SLUG_KG;
    for (let k = depth.findIndex((d) => d < SIDE_TOP + 0.6); k <= top && s > 0; k++) {
      const m = this.massAt(k),
        heat = latentHeat(boil[k]),
        u = Math.min(s, (ABSORB * m * CP * Math.max(0, boil[k] - temp[k])) / heat);
      temp[k] += (u * heat) / (m * CP);
      s -= u;
    }
    if (full) s -= this.warmUpper(s, Math.max(this.upper, 20));
    const near = full || (this.firstSplashAt > 0 && this.level < NECK + 3);
    if (s > 0.25 && near && this.upperTemp > tsat(this.c.patm + 4000) - 2.5) this.splash(s);
  }

  /* ---------- しぶきと噴出 ---------- */
  /** 狭い所の上の水を一部飛ばす。strength が大きいほど多く飛ぶ */
  private splash(strength: number): void {
    const share = Math.min(0.85, 0.12 + 0.25 * strength + 0.25 * this.rnd()),
      out = this.upper * share;
    if (out < 15 && this.level > NECK + 3) return;
    const before = Float32Array.from(this.boil),
      levelBefore = this.level,
      need = this.need();
    this.upper -= out;
    this.splashAt = this.t;
    if (!this.firstSplashAt) this.firstSplashAt = this.t;
    this.settle();
    this.tried = { at: this.t, need };
    if (need.share > share) return;
    const kept = this.upper;
    this.upper = 0;
    this.settle();
    const bare = Float32Array.from(this.boil);
    this.upper = kept;
    this.settle();
    this.begin({
      temp: Float32Array.from(this.temp),
      fill: Float32Array.from(this.fill),
      boilBefore: before,
      boil: Float32Array.from(this.boil),
      boilBare: bare,
      levelBefore,
      level: this.level,
      need,
    });
  }
  /** 水温はそのままで、今の圧力だけがかかるときに、下の水が沸いてふくらむ体積 [m³] */
  private swelling(): number {
    let v = 0;
    for (let k = 0; k < this.n; k++) {
      const t = this.temp[k],
        m = this.volume[k] * this.fill[k] * waterDensity(t),
        p = this.pressure[k],
        ts = this.boilAt(p),
        x = Math.max(0, (CP * (t - ts)) / latentHeat(ts));
      v += m * ((1 - x) / waterDensity(Math.min(t, ts)) + x / steamDensity(p, ts));
    }
    return v - this.total;
  }
  /**
   * 噴き上がる水面。ふくらみが PUSH に届くと、残りの重しも口から押し出され、沸騰が下へ連鎖する。
   * 重しがすべてなくなってもふくらみが BURST に届かなければ、連鎖は続かない
   */
  need(): Need {
    const { upper, level } = this;
    if (this.eruption || upper < 1) return { ready: 0, share: 2, level: NECK };
    const boil = Float64Array.from(this.boil),
      without = (share: number): number => {
        this.upper = upper * (1 - share);
        this.settle();
        return this.swelling();
      },
      ready = Math.max(0, without(1)) / BURST;
    let share = 2,
      line = NECK;
    if (ready >= 1) {
      let lo = 0,
        hi = 1;
      if (without(0) >= PUSH) hi = 0;
      else
        for (let i = 0; i < 9; i++) {
          const m = (lo + hi) / 2;
          if (without(m) >= PUSH) hi = m;
          else lo = m;
        }
      share = hi;
      this.upper = upper * (1 - share);
      line = this.upperLevel();
    }
    this.upper = upper;
    this.settle();
    this.boil.set(boil);
    this.level = level;
    return { ready, share, level: line };
  }

  private begin(onset: Onset): void {
    const { c, temp, fill, volume } = this,
      parcels = [];
    for (let k = 0; k < this.n; k++)
      if (fill[k] > 0) parcels.push({ mass: volume[k] * fill[k] * waterDensity(temp[k]), temp: temp[k] });
    this.eruption = new Eruption(
      { volume: this.total, neck: c.neck, patm: c.patm, heat: c.heat },
      parcels,
      this.upper,
      this.steam,
    );
    const last = this.eruptions.at(-1);
    this.eruptions.push({ at: this.t, gap: last ? this.t - last.at : 0, length: 0, out: 0, height: 0, onset });
  }
  private erupt(e: Eruption, dt: number): void {
    e.step(dt);
    this.height = e.height;
    this.steam = e.steam;
    this.inflow = this.c.inflow * 0.3;
    const r = this.eruptions[this.eruptions.length - 1];
    r.length = e.t;
    r.out = e.out;
    r.height = Math.max(r.height, e.height);
    this.show(e);
    if (e.done) this.end(e);
  }
  /** 噴出の間の、図に出す分布。沸いて混ざっているので、どの深さも同じ圧力の沸点になる */
  private show(e: Eruption): void {
    const { n, volume, total } = this,
      boil = tsat(this.c.patm + Math.max(0, e.pressure)),
      water = e.mass / RHO / total;
    let v = 0;
    for (let k = 0; k < n; k++) {
      v += volume[k];
      const u = v / total,
        q = e.parcels[Math.min(e.parcels.length - 1, Math.floor(u * e.parcels.length))];
      if (q) this.temp[k] = Math.min(q.temp, boil);
      this.bubbles[k] = q ? Math.min(0.98, 1 - water * (1.15 - 0.3 * u)) : 0.97;
      this.boil[k] = boil;
      this.fill[k] = 1;
    }
    this.level = 0;
  }
  private end(e: Eruption): void {
    const { mass, temp } = e.rest();
    this.eruption = null;
    this.lower = mass;
    this.temp.fill(temp);
    this.upper = 0;
    this.upperTemp = this.c.tin;
    this.height = 0;
    this.firstSplashAt = 0;
    this.endAt = this.t;
    this.bubbles.fill(0);
    this.settle();
  }

  /** 時間を dt 秒進める */
  step(dt: number): void {
    let left = dt;
    while (left > 1e-9) {
      const e = this.eruption,
        /* しぶきが近いときは細かく刻む */
        h = Math.min(e ? ERUPT_DT : this.firstSplashAt || this.steam > 0.005 ? 0.5 : 2, left);
      this.t += h;
      if (e) this.erupt(e, h);
      else this.quiet(h);
      left -= h;
    }
  }
}
