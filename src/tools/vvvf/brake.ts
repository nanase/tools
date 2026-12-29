/**
 * 止まるまでのブレーキの音。電気ブレーキの音を弱めながら、車輪の「キーー」という鳴きへつなぐ。
 * 鳴きは揺れる正弦波で計算し、高さ・幅・揺れ・強まり方は実車の録音の解析に合わせた（Theory.astro の出典）。録音の音は使わない
 */

import { lcgNrStep } from '@lib/num/rng';
import { type Car, type Run, WHEEL } from './cars';

const TAU = 2 * Math.PI;

/** 電気ブレーキを絞り始めてから切れるまでの速度の幅 [km/h]。録音でインバータの音が小さくなる 0.6〜1 秒に合わせた */
const FADE_V = 3;
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** 電気ブレーキの力の割合 0〜1。切れる速度へ近づくほど弱まる */
export const elecShare = (c: Car, v: number): number => (c.vEnd > 0 ? clamp01((v - c.vEnd) / FADE_V) : 1);
/** スイッチングの音の倍率。加速では絞らない */
export const elecGain = (c: Car, r: Run): number => (r.power ? 1 : elecShare(c, r.v) ** 1.6);

/** 鳴き始める速度 [km/h]（3 段のとき）と、いちばん強くなる速度 [km/h] */
const SQUEAL_V = 12,
  FULL_V = 3;
/** 鳴き始めの小ささ [dB]。録音では、鳴き始めから停車の 2 秒前までに 10〜12 dB 強まる */
const START_DB = -12;
/** 鳴き始めに 0 から立ち上げる速度の幅 [km/h] */
const RISE_V = 1.5;
/** 停止まで電気ブレーキが働く車種の鳴きの倍率（仮定） */
const ALL_ELEC = 0.6;

/** 鳴き始める速度 [km/h]。force は段の強さ 0〜1 で、弱いブレーキほど遅くから鳴る */
export const squealFrom = (force: number): number => SQUEAL_V * (0.7 + 0.3 * force);
/** 鳴きの大きさ 0〜1。鳴き始めは小さく、遅くなるほど強まる */
export const squealLevel = (c: Car, v: number, force: number): number => {
  if (v <= 0 || force <= 0) return 0;
  const db = START_DB * clamp01((v - FULL_V) / (SQUEAL_V - FULL_V)),
    /* 止まる直前まで続き、止まると同時に消える */
    end = v / (v + 0.15);
  return force ** 0.4 * 10 ** (db / 20) * clamp01((squealFrom(force) - v) / RISE_V) * end * (c.vEnd > 0 ? 1 : ALL_ELEC);
};

/** ブレーキの力が指令に追い付く時間 [s] */
const FORCE_TIME = 0.06;
/** 鳴きの大きさ */
const SQUEAL_GAIN = 0.1;

/** 一様乱数 −1〜1 */
class Noise {
  constructor(private seed: number) {}
  next(): number {
    this.seed = lcgNrStep(this.seed);
    return (this.seed / 4294967296) * 2 - 1;
  }
}
/** 平均 0・標準偏差 1 へ戻りながらゆっくり揺れる値。t は揺れの速さ [s] */
const wander = (x: number, dt: number, t: number, rnd: Noise): number =>
  x - x * (dt / t) + rnd.next() * Math.sqrt((6 * dt) / t);

/** 車輪の当たりのむら: 1 回転ごとに同じ形で強弱が付く。scale は車輪ごとの直径のわずかな違い */
class Wheel {
  private th: number;
  private readonly parts: { g: number; ph: number }[];
  constructor(
    private readonly scale: number,
    rnd: Noise,
  ) {
    this.th = rnd.next() * Math.PI;
    this.parts = Array.from({ length: 6 }, (_, i) => ({
      g: ((1 + 0.45 * rnd.next()) / (i + 1) ** 0.6) * 0.75,
      ph: rnd.next() * Math.PI,
    }));
  }
  /** m [m] 進めて、平均 0・標準偏差がおよそ 1 の値を返す */
  go(m: number): number {
    this.th = (this.th + (m * this.scale * 2) / WHEEL) % TAU;
    let s = 0;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      s += p.g * Math.cos((i + 1) * this.th + p.ph);
    }
    return s;
  }
}

/** 鳴きの 1 本。車輪と制輪子の組ごとに高さが少しずつ違う */
interface Voice {
  /** 高さ [Hz] */
  f: number;
  /** 左右の位置 0〜1 */
  pan: number;
  /** 強さ */
  g: number;
  /** 鳴り始める速度（全体の値に対する比） */
  on: number;
  /** 止まる直前の高さの上がり方 */
  rise: number;
  /** 高さの速い揺れの大きさの比 */
  wob: number;
}
/** 鳴きの高さと数。車内の録音では 4.9〜5.4 kHz に幅を持ち、最後の約 1 秒に 6.1 kHz が加わる */
const VOICES: readonly Voice[] = [
  { f: 5085, pan: 0.38, g: 1, on: 1, rise: 0.03, wob: 1 },
  { f: 5150, pan: 0.66, g: 0.9, on: 0.9, rise: 0.014, wob: 1 },
  { f: 5010, pan: 0.22, g: 0.75, on: 0.74, rise: 0.02, wob: 1 },
  { f: 5205, pan: 0.8, g: 0.7, on: 0.82, rise: 0.006, wob: 1 },
  { f: 5365, pan: 0.55, g: 0.35, on: 0.16, rise: -0.008, wob: 0.7 },
  { f: 6095, pan: 0.3, g: 0.2, on: 0.12, rise: 0, wob: 0.25 },
];
/** 振動が育つ速さと収まる速さ [1/s] */
const GROW = 34,
  DECAY = 22;
/** 倍音の大きさ（2 倍・3 倍。強いときほど増える） */
const H2 = 0.15,
  H3 = 0.016;
const C6 = Math.cos(0.6),
  S6 = Math.sin(0.6);

/** 鳴き: 小さい振動が一気に育って一定の強さに落ち着く。遅くなるほど揺れが減り、止まる直前は細い線に分かれる */
class Squeal {
  private readonly rnd = new Noise(5100);
  private readonly vs = VOICES.map((v) => ({
    ...v,
    pl: Math.cos((v.pan * Math.PI) / 2) * v.g * SQUEAL_GAIN,
    pr: Math.sin((v.pan * Math.PI) / 2) * v.g * SQUEAL_GAIN,
    wheel: new Wheel(1 + this.rnd.next() * 0.01, this.rnd),
    /** 振動の強さ・位相・高さの速い揺れ・強さの速い揺れ・ゆっくりした揺れ */
    a: 0,
    ph: this.rnd.next() * Math.PI,
    nf: 0,
    na: 0,
    slow: 0,
  }));
  private lv = 0;
  constructor(private readonly fs: number) {}
  /** 次は鳴き始めから鳴らす */
  clear(): void {
    this.lv = 0;
    for (const q of this.vs) q.a = 0;
  }
  /** 大きさ lv の音を n サンプル足す。v は速度 [km/h]、m は進んだ距離 [m]、v0 は鳴き始める速度 [km/h]（0 なら鳴きやむ） */
  add(lv: number, v: number, m: number, v0: number, L: Float32Array, R: Float32Array, n: number): void {
    const { fs, rnd } = this,
      dt = n / fs,
      from = this.lv,
      dl = (lv - from) / n,
      /* 面のあらさをなぞる速さ: 遅いほど揺れが遅く小さくなる */
      rough = Math.min(1, v / 2.6) ** 0.8,
      kf = 1 - Math.exp((-TAU * (18 + 75 * rough)) / fs),
      dev = (28 + 200 * rough) / Math.sqrt(kf),
      ka = 1 - Math.exp((-TAU * (12 + 60 * rough)) / fs),
      am = (0.15 + 0.4 * rough) / Math.sqrt(ka),
      late = Math.max(0, 1 - v / 0.5) ** 1.5;
    for (const q of this.vs) {
      q.slow = wander(q.slow, dt, 0.6, rnd);
      const w = q.wheel.go(m),
        want = v > 0 && v < v0 * q.on ? Math.exp(0.2 * w + 0.17 * q.slow) : 0;
      if (want === 0 && q.a < 1e-4) {
        q.a = 0;
        continue;
      }
      /* サンプリング周波数が低くて折り返す倍音は足さない */
      const h2 = q.f * 2.2 < fs / 2 ? H2 : 0,
        h3 = q.f * 3.3 < fs / 2 ? H3 : 0,
        f = q.f * (1 + q.rise * late) * (1 + 0.0022 * q.slow);
      let { a, ph, nf, na } = q,
        l = from;
      for (let i = 0; i < n; i++) {
        l += dl;
        /* 小さいうちは指数で育ち、want に落ち着く。0.004 は育ち始めの種 */
        a += (want > 0 ? (a * (1 - a / want) + 0.004) * GROW : -a * DECAY) / fs;
        nf += (rnd.next() - nf) * kf;
        na += (rnd.next() - na) * ka;
        ph += (TAU * (f + nf * dev * q.wob)) / fs;
        if (ph > TAU) ph -= TAU;
        const s = Math.sin(ph),
          c = Math.cos(ph),
          e = a * l * Math.max(0, 1 + na * am),
          y = e * (s + h2 * e * (2 * s * c * C6 + (1 - 2 * s * s) * S6) + h3 * e * e * s * (3 - 4 * s * s));
        L[i] += y * q.pl;
        R[i] += y * q.pr;
      }
      q.a = a;
      q.ph = ph;
      q.nf = nf;
      q.na = na;
    }
    this.lv = from + dl * n;
  }
}

/** 緊急停止や車種の切り替えで、鳴きの大きさが変わるときの時間 [s] */
const LEVEL_TIME = 0.008;
/** 音量を変えたときに追い付く時間 [s] */
const GAIN_TIME = 0.02;

/** ブレーキの音の全体。鳴っていない間は計算しない */
export class Brake {
  /** 音量の倍率 */
  gain = 1;
  /** render が書く左右の音 */
  readonly L = new Float32Array(1024);
  readonly R = new Float32Array(1024);
  private gainNow = 1;
  private force = 0;
  private level = 0;
  private sounding = false;
  private readonly squeal: Squeal;
  constructor(private readonly fs: number) {
    this.squeal = new Squeal(fs);
  }
  /** 鳴っているか。止まった後も、消し終えるまでは true */
  get active(): boolean {
    return this.sounding;
  }
  /** n サンプル（1024 まで）を L と R に書く。音がなければ書かずに false を返す */
  render(c: Car, r: Run, n: number): boolean {
    const dt = n / this.fs,
      to = r.brake ? clamp01(-(r.notch ?? 0) / 3) : 0;
    this.force += (to - this.force) * Math.min(1, dt / FORCE_TIME);
    if (r.v <= 0 || (to === 0 && this.force < 1e-6)) this.force = 0;
    this.level += (squealLevel(c, r.v, this.force) - this.level) * Math.min(1, dt / LEVEL_TIME);
    if (this.level < 1e-5) this.level = 0;
    const lv = this.level;
    if (!this.sounding) {
      this.gainNow = this.gain;
      if (lv === 0) return false;
    }
    const { L, R } = this,
      g0 = this.gainNow,
      dg = ((this.gain - g0) * Math.min(1, dt / GAIN_TIME)) / n;
    L.fill(0, 0, n);
    R.fill(0, 0, n);
    this.squeal.add(lv, r.v, (r.v / 3.6) * dt, to > 0 ? squealFrom(this.force) : 0, L, R, n);
    for (let i = 0; i < n; i++) {
      const g = g0 + dg * (i + 1);
      L[i] *= g;
      R[i] *= g;
    }
    this.gainNow = g0 + dg * n;
    this.sounding = lv > 0;
    if (!this.sounding) this.squeal.clear();
    return true;
  }
}
