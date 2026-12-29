/** 図とグラフに使う波形。正弦波は式で、曲と朗読は鳴っている所を短く切り出してゆっくり見せる */
import { clamp } from '@lib/num/clamp';
import { dbToAmp } from '@lib/num/db';
import { bendOf, kind, level, type MicId, taps } from './kinds';
import type { Sound, SrcId } from './sound';

/** 膜に届く音の圧力 p と、空気の動き s（どちらも −1〜1） */
export interface Air {
  p: number;
  s: number;
}
/** 正弦波の 1 周期を見せる時間 [s] */
export const BEAT = 1.8;
/** 曲を見せる速さと、1 回に見せる長さ・切り出しの前に足す長さ [s] */
export const SLOW = 1 / 250;
const LEN = 0.022,
  LEAD = 0.012,
  /** 切り出す範囲を探す長さ [s] */
  SEEK = 0.5,
  /** 特性の応答の長さ [サンプル] */
  SPAN = 1024,
  /** この大きさに届かなければ、言葉の切れ目とみなす */
  FAINT = 0.08;
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

export class MicWave {
  /** 正弦波の時計 [周期] */
  private clock = 0;
  /** 切り出した音の中の、いまの時刻 [s] */
  private at0 = 0;
  /** 圧力・空気の動き・電圧。切り出していなければ null */
  private cut: Record<'p' | 's' | 'v', Float32Array> | null = null;
  private faint = false;
  /** 切り出した曲 */
  private song: SrcId | null = null;
  private readonly irs = new Map<MicId, Float32Array>();

  constructor(
    private readonly sound: Sound,
    private readonly hz: () => number,
    private id: MicId,
  ) {}
  setMic(id: MicId): void {
    this.id = id;
    this.reset();
  }
  /** 切り出しをやり直す */
  reset(): void {
    this.cut = null;
  }
  /** 切り出した波形。切り出し直すと別のものになる */
  get piece(): object | null {
    return this.cut;
  }
  /** 鳴っている曲を見せているか */
  get live(): boolean {
    return this.sound.live && !!this.cut;
  }
  /** 正弦波を見せているときの、膜での位相 [周期] と周波数 [Hz] */
  get pure(): { phase: number; hz: number } | null {
    return this.live ? null : { phase: this.clock, hz: this.hz() };
  }
  /** still は動きを減らす設定。最初に切り出した所で止めておく */
  step(dt: number, still = false): void {
    if (!still) this.clock += dt / BEAT;
    if (!this.sound.live) {
      this.cut = null;
      return;
    }
    /* 曲を替えると、前の曲の切り出しは使えない */
    if (this.sound.playing?.id !== this.song) this.cut = null;
    if (still) {
      if (!this.cut || this.faint) this.take();
      return;
    }
    this.at0 += dt * SLOW;
    /* 言葉の切れ目なら、音が出るまで切り出し直す */
    if (!this.cut || this.at0 > LEN || (this.faint && this.at0 > 0.0006)) this.take();
  }
  /** 直前の音から、いちばん大きい所を切り出す */
  private take(): void {
    const now = this.sound.playing;
    if (!now) return;
    const { data, rate, pos } = now,
      n = Math.round((LEN + LEAD) * rate),
      edge = SPAN + 100,
      end = Math.max(edge, Math.round(pos * rate) - n);
    let from = end,
      best = -1;
    for (let i = Math.max(edge, end - Math.round(SEEK * rate)); i <= end; i += 480) {
      let e = 0;
      for (let k = 0; k < n; k += 4) e += (data[i + k] ?? 0) ** 2;
      if (e > best) {
        best = e;
        from = i;
      }
    }
    this.cut = this.shape(data, from, n, rate);
    this.song = now.id;
    this.at0 = 0;
  }
  private shape(data: Float32Array, from: number, n: number, rate: number): Record<'p' | 's' | 'v', Float32Array> {
    let h = this.irs.get(this.id);
    if (!h) {
      h = taps(kind(this.id).curve, rate, SPAN);
      this.irs.set(this.id, h);
    }
    const p = new Float32Array(n),
      s = new Float32Array(n),
      v = new Float32Array(n);
    let sum = 0,
      top = 0,
      far = 1e-6;
    for (let i = 0; i < n; i++) {
      p[i] = data[from + i] ?? 0;
      sum = sum * 0.996 + p[i];
      s[i] = sum;
      top = Math.max(top, Math.abs(p[i]));
      far = Math.max(far, Math.abs(sum));
      let y = 0;
      for (let k = 0; k < SPAN; k++) y += h[k] * (data[from + i + SPAN / 2 - k] ?? 0);
      v[i] = y;
    }
    this.faint = top < FAINT;
    top = Math.max(top, 0.02);
    for (let i = 0; i < n; i++) {
      p[i] /= top;
      s[i] /= far;
      v[i] = this.id === 'car' ? bendOf((v[i] / top) * 0.8) * 0.8 : v[i] / top;
    }
    return { p, s, v };
  }
  /** late [s] だけ前に膜へ届いた空気の動き */
  air(late: number): Air {
    const { cut } = this;
    if (cut && this.sound.live) {
      const x = Math.max(0, (LEAD + this.at0 - late) * this.sound.rate),
        i = Math.min(cut.p.length - 2, Math.floor(x)),
        k = Math.min(1, x - i);
      return { p: mix(cut.p[i], cut.p[i + 1], k), s: mix(cut.s[i], cut.s[i + 1], k) };
    }
    const a = 2 * Math.PI * (this.clock - this.hz() * late);
    return { p: Math.sin(a), s: -Math.cos(a) };
  }
  /** late [s] だけ前の電圧。1 kHz の感度で割った値 */
  volt(late: number): number {
    const { cut } = this;
    if (cut && this.sound.live)
      return cut.v[clamp(Math.round((LEAD + this.at0 - late) * this.sound.rate), 0, cut.v.length - 1)];
    const a = dbToAmp(level(kind(this.id).curve, this.hz())),
      y = Math.sin(2 * Math.PI * (this.clock - this.hz() * late));
    return this.id === 'car' ? bendOf(y * Math.min(0.9, a * 0.7)) : y * Math.min(1.7, a);
  }
}
