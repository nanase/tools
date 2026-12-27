/**
 * 噴流と管の共鳴でリコーダーの音を作る（DOM に依存しない）。
 * 管は窓から見た共鳴の和、噴流は「窓の空気の揺れで曲がり、W を渡る間に育ってエッジの内外へ振れる」モデル（jet-drive）
 */
import { random } from '@lib/num/rng';
import { C0, type Mode, RHO } from './bore';
import { WINDOW } from './shape';

/** 息の通り道の高さと幅、窓の長さ（出口からエッジまで） [m] */
const H = 0.001,
  WID = 0.01,
  W = WINDOW / 1000;
/** 噴流の中心から見たエッジのずれ [m]。0 だと偶数番目の倍音が出にくい */
const Y0 = 0.00012;
const S0 = Math.PI * 0.007 ** 2;
export const speedOf = (pm: number) => Math.sqrt((2 * Math.max(0, pm)) / RHO);

const MAXM = 8,
  DL = 4096;
export class Flute {
  /** 1 サンプルを OS 回に分けて計算する */
  private static readonly OS = 2;
  /** 噴流の揺れが進む速さ（噴流の平均の速さに対する比）、育つ揺れの上限の周波数（U/W に対する比）、W を渡る間に育つ度合い */
  private static readonly CP = 1.7;
  private static readonly KC = 0.55;
  private static readonly AMP = 1.75;
  private f1 = 0;
  private f2 = 0;
  private readonly fs: number;
  private n = 0;
  private readonly b0 = new Float64Array(MAXM);
  private readonly a1 = new Float64Array(MAXM);
  private readonly a2 = new Float64Array(MAXM);
  private readonly y1 = new Float64Array(MAXM);
  private readonly y2 = new Float64Array(MAXM);
  private p1 = 0;
  private p2 = 0;
  private readonly dl = new Float64Array(DL);
  private w = 0;
  private th = 0;
  private lastV = 0;
  private lpn = 0;
  private uj = 0;
  private readonly noise = 0.5;
  /** 窓の空気の速さ [m/s]、噴流のエッジでのずれ [m] */
  v = 0;
  private eta = 0;
  constructor(rate: number) {
    this.fs = rate * Flute.OS;
  }
  setModes(m: Mode[]): void {
    const g = S0 / (WID * W) / (RHO * C0);
    this.n = Math.min(MAXM, m.length);
    for (let i = 0; i < MAXM; i++) {
      const o = m[i];
      if (!o) {
        this.y1[i] = this.y2[i] = this.b0[i] = 0;
        continue;
      }
      const w0 = (2 * Math.PI * o.f) / this.fs,
        al = Math.sin(w0) / (2 * o.q),
        a0 = 1 + al;
      this.b0[i] = (al / a0) * o.y * g;
      this.a1[i] = (-2 * Math.cos(w0)) / a0;
      this.a2[i] = (1 - al) / a0;
    }
  }
  reset(): void {
    this.y1.fill(0);
    this.y2.fill(0);
    this.dl.fill(0);
    this.f1 = this.f2 = this.p1 = this.p2 = this.v = this.eta = this.lastV = 0;
    this.th = Math.tanh(-Y0 / (0.4 * H));
  }
  /** 狙った共鳴 f [Hz] の揺れから始める（舌で息を立てたとき。前の音の揺れに引かれて下の共鳴で鳴り出すのを防ぐ）。u は揺れの大きさ [m/s] */
  seed(m: Mode[], f: number, u: number): void {
    this.reset();
    const j = m.slice(0, MAXM).reduce((q, x, i) => (Math.abs(x.f - f) < Math.abs(m[q].f - f) ? i : q), 0),
      w0 = (2 * Math.PI * m[j].f) / this.fs;
    this.y2[j] = -u * Math.sin(w0);
    for (let i = 0; i < DL; i++) this.dl[(this.w - i + DL) % DL] = -u * Math.sin(w0 * i);
  }
  /** 口の圧力 pm [Pa] で 1 サンプル進め、離れた所の音圧（目安）を返す */
  step(pm: number): number {
    let out = 0;
    const { fs, dl } = this,
      ut = speedOf(pm);
    for (let k = 0; k < Flute.OS; k++) {
      /* 息の通り道の中の空気の慣性 */
      this.uj += (ut - this.uj) * Math.min(1, (1 / fs) * (60 + (ut + this.uj) * 40));
      const U = Math.max(this.uj, 0.2);
      this.w = (this.w + 1) % DL;
      dl[this.w] = this.v;
      const d = Math.min(DL - 3, (W / (Flute.CP * U)) * fs),
        i = Math.floor(d),
        fr = d - i,
        vd = dl[(this.w - i + DL) % DL] * (1 - fr) + dl[(this.w - i - 1 + DL) % DL] * fr;
      const g = 1 - Math.exp((-2 * Math.PI * Flute.KC * U) / W / fs);
      this.f1 += (vd - this.f1) * g;
      this.f2 += (this.f1 - this.f2) * g;
      const amp = Math.exp(Flute.AMP),
        nz = (random() - 0.5) * this.noise;
      this.lpn += (nz - this.lpn) * 0.25;
      this.eta = (H / U) * amp * (this.f2 + this.lpn * U * 0.012);
      const b = 0.4 * H,
        th = Math.tanh((this.eta - Y0) / b),
        dd = (4 / Math.PI) * Math.sqrt(2 * H * W);
      let p = ((RHO * dd * b * U) / W) * (th - this.th) * fs;
      this.th = th;
      const vl = this.v / 0.6;
      p -= 0.5 * RHO * vl * Math.abs(vl);
      p += this.lpn * U * U * 0.012;
      let v = 0;
      const dp = p - this.p2;
      for (let j = 0; j < this.n; j++) {
        const y = this.b0[j] * dp - this.a1[j] * this.y1[j] - this.a2[j] * this.y2[j];
        this.y2[j] = this.y1[j];
        this.y1[j] = y;
        v += y;
      }
      this.p2 = this.p1;
      this.p1 = p;
      this.v = v;
      out += (v - this.lastV) * fs;
      this.lastV = v;
    }
    /* 窓からの放射 ρ S dv/dt /(4πr)（1 m）に、エッジの乱れの音を少し足す */
    return ((RHO * WID * W) / (4 * Math.PI)) * (out / Flute.OS) + this.lpn * this.uj * this.uj * 2.2e-6 * this.noise;
  }
}
/** 吹き始めの揺れの大きさ [m/s]。ちょうどの息に対する比 k が小さいときは、出だしだけが大きく鳴らないように弱める */
export const kickOf = (k: number) => 2 * Math.min(1, (k / 0.8) ** 2);
/** 吹き始めの音を立ち上げる時間 [s]。急に始めて雑音が出るのを防ぐ */
const RISE = 0.003;
/** 息の圧力の上限 [Pa] */
export const PMAX = 1200;
/** 息の立ち上がりと舌をまとめた笛。音を出す側と確かめる側で共通 */
export class Blower {
  readonly fl: Flute;
  /** 今の息 [Pa] */
  p = 0;
  to = 0;
  private gap = 0;
  private next: { m: Mode[]; f: number; k: number } | null = null;
  /** 吹き始めの音量 0〜1 */
  private rise = 1;
  constructor(private readonly rate: number) {
    this.fl = new Flute(rate);
  }
  /** 吹き替える。tongue なら短く息を切ってから鳴らし直す。k は、ちょうどの息に対する p の比 */
  note(m: Mode[] | null, f: number, p: number, k: number, tongue: boolean): void {
    this.to = p;
    this.next = null;
    if (!m) return;
    if (tongue) {
      this.gap = 0.013 * this.rate;
      this.next = { m, f, k };
    } else {
      this.gap = 0;
      this.fl.setModes(m);
    }
  }
  step(): number {
    const cut = this.gap > 0;
    if (cut && --this.gap <= 0 && this.next) {
      this.fl.setModes(this.next.m);
      this.fl.seed(this.next.m, this.next.f, kickOf(this.next.k));
      this.rise = 0;
      /* 舌を離すと、たまっていた息が一気に出る */
      this.p = Math.min(PMAX, this.to) * 0.7;
      this.next = null;
    }
    const to = cut ? 0 : Math.min(PMAX, this.to);
    this.p += (to - this.p) / ((to > this.p ? 0.006 : cut ? 0.004 : 0.012) * this.rate);
    if (this.rise < 1) this.rise = Math.min(1, this.rise + 1 / (RISE * this.rate));
    if (this.p > 0.5) return this.rise * this.fl.step(this.p);
    if (this.fl.v) this.fl.reset();
    return 0;
  }
}
/** 音に関わる共鳴だけにする */
export const useful = (m: Mode[]) => m.filter((x) => x.q > 1.5 && x.f < 9000).slice(0, MAXM);
