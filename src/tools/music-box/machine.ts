/** 機械の動き: ぜんまい・円筒の回転・歯の振れ。DOM に触れない */
import { noteHz } from '@lib/music/note';
import { BAR_RATIO, CYL, LIFT, REL, type ToothState } from './shapes';
import { modes, toothFor } from './tooth';
import { COUNT, dead, type Pin, type Work } from './work';

const TAU = Math.PI * 2;
/** ぜんまいを巻ける回数と、ゆるんで遅くなり始める残り */
export const FULL = 5;
const WEAK = 0.7;
/** ぜんまいを巻く速さ [回/秒] */
const WIND = 1.4;
/** ピンが歯に触れてから離すまでに、円筒が回る量 [周] と、ダンパーが先に歯へ触れる位置 */
const REACH = REL / TAU,
  DAMP = REACH * 1.12;
/** 鳴り終わった歯の、はじいてからの時間 */
const OFF = 99;
/** 鳴っている歯を見せる振れの速さ [Hz]。実際の振動は目に見えないので、ゆっくり描く */
const SHOW_HZ = 12.7;
export const frac = (x: number): number => x - Math.floor(x);

/** 音を鳴らす側。late は、その音が今の時刻より何秒前に起きたか */
export interface Hear {
  pluck(k: number, late: number, a: number): void;
  damp(k: number, late: number): void;
}

export class Machine {
  /** 円筒の回った数と、回る速さ [周/秒] */
  u = 0;
  om = 0;
  /** ぜんまいの残り [回] と、かぎの回った数 */
  spring = 3.6;
  key = 0;
  /** 1 周の時間 [秒] */
  rev = 24;
  playing = false;
  /** 余韻の長さの倍率 */
  slow = 1;
  /** かぎを押している間は真 */
  winding = false;
  teeth: ToothState[] = Array.from({ length: COUNT }, () => ({ y: 0, lit: 0 }));
  bad: ReadonlySet<Pin> = new Set();
  /** 1 回押したときに巻く分の残り */
  private turn = 0;
  private by: number[][] = [];
  /** 歯ごとの、はじいてからの時間 [s]・弱まる速さ・強さ */
  private readonly ring = Array.from({ length: COUNT }, () => ({ t: OFF, tau: 0.6, a: 0 }));

  constructor(private readonly hear: Hear) {}

  /** 円筒を替える。comb は歯の音も変わったとき */
  load(w: Work, comb: boolean): void {
    this.bad = dead(w.pins);
    this.by = w.teeth.map((_, k) => w.pins.filter((p) => p.k === k && !this.bad.has(p)).map((p) => p.u));
    if (!comb) return;
    this.ring.forEach((r, k) => {
      if (r.t < OFF) this.hear.damp(k, 0);
      r.t = OFF;
      r.tau = modes(toothFor(noteHz(w.teeth[k])), 1)[0].tau * 0.6;
    });
  }
  /** 動いているか（止まっていれば、描き直さなくてよい） */
  moving(): boolean {
    return this.playing || this.om > 0 || this.winding || this.turn > 0 || this.ring.some((r) => r.t < OFF);
  }
  /** かぎを巻き始める。短く押しても半回転は巻く */
  wind(): void {
    this.winding = true;
    this.turn = 0.5;
  }
  /** 動き出せるように、ゆるみきったぜんまいを少し巻く */
  play(on: boolean): void {
    if (on && this.spring <= 0.02) this.turn = Math.max(this.turn, 1);
    this.playing = on;
  }
  pluck(k: number, late = 0, a = 1): void {
    const r = this.ring[k];
    r.t = late;
    r.a = a;
    this.hear.pluck(k, late, a);
  }
  advance(dt: number): void {
    if (this.winding || this.turn > 0) {
      const add = Math.min(FULL - this.spring, dt * WIND);
      this.turn = add > 0 ? this.turn - dt * WIND : 0;
      this.spring += add;
      this.key += add;
    }
    const { spring } = this,
      power = spring <= 0 ? 0 : spring < WEAK ? 0.25 + 0.75 * (spring / WEAK) ** 0.6 : 1 + (0.05 * spring) / FULL,
      want = this.playing ? power / this.rev : 0;
    this.om += (want - this.om) * (1 - Math.exp(-dt / (this.playing ? 0.35 : 0.06)));
    if (this.om < 1e-5) this.om = 0;
    if (this.playing && spring <= 0 && this.turn <= 0) this.playing = false;
    if (this.om > 0) this.turnDrum(this.om * dt, dt);
    this.swing(dt);
  }
  private turnDrum(du: number, dt: number): void {
    this.spring = Math.max(0, this.spring - du / BAR_RATIO);
    this.by.forEach((us, k) => {
      for (const p of us) {
        const x = frac(p - this.u),
          y = x - DAMP;
        if (x > 0 && x <= du) {
          const late = (dt * (du - x)) / du;
          this.pluck(k, late);
          /* このあと swing で dt だけ進む */
          this.ring[k].t = late - dt;
        }
        if (y > 0 && y <= du && this.ring[k].t < OFF) {
          this.hear.damp(k, (dt * (du - y)) / du);
          this.ring[k].t = OFF;
        }
      }
    });
    this.u += du;
  }
  private swing(dt: number): void {
    this.teeth.forEach((s, k) => {
      const r = this.ring[k],
        tau = r.tau * this.slow;
      let y = 0;
      for (const p of this.by[k] ?? []) {
        const x = frac(p - this.u);
        if (x < REACH) y = Math.max(y, CYL.tip * Math.sin(REL - TAU * x));
      }
      s.lit = 0;
      if (r.t < OFF) {
        r.t += dt;
        s.lit = r.a * Math.exp(-r.t / tau);
        if (!y) y = LIFT * 0.8 * s.lit * Math.cos(TAU * SHOW_HZ * r.t);
        if (r.t > tau * 7) r.t = OFF;
      }
      s.y = y;
    });
  }
}
