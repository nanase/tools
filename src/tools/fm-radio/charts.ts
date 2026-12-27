/** 「受信した電波と音」の 3 つの図: 電波のスペクトル・検波した信号・アンテナの前後の CNR */
import { clamp } from '@lib/num/clamp';
import { minus } from '@lib/num/format';
import { type Ctx, fitCanvas } from '@lib/radio/canvas';
import { TAU } from './dsp';
import type { Snap, Still } from './measure';
import type { Palette } from './palette';
import { cnrAt, type Reading } from './reception';
import type { Setup } from './scenes';
import { mpxSpectrum, RF_POINTS, rfSpectrum } from './spectrum';

/** 縦軸の値の幅 [px] */
const LEFT = 30;
/** 横軸の値の高さ [px] */
const FOOT = 18;
/** 電波のスペクトルの横の範囲 [±kHz] */
export const RF_SPAN = 230;
/** 検波した信号の横の範囲 [kHz] */
const MPX_SPAN = 75;
/** 前後の CNR の横の範囲 [±m] */
export const FINE_SPAN = 6;
/** スペクトルの時間平均。新しい断片を混ぜる割合 */
const SMOOTH = 0.32;

const signed = (v: number) => `${v > 0 ? '+' : ''}${minus(String(v))}`;

interface Plot {
  q: Ctx;
  w: number;
  h: number;
}

/** a〜z の点のうち、いちばん高い値 [dB] */
function peak(v: Float32Array, a: number, z: number): number {
  let m = -200;
  for (let k = a; k < z; k++) if (v[k] > m) m = v[k];
  return m;
}
const smooth = (to: Float32Array, v: Float32Array): void => {
  for (let i = 0; i < to.length; i++) to[i] += (v[i] - to[i]) * SMOOTH;
};
/** 図の中の横の位置 [px]（縦軸の値の右から）と、図の幅 */
export function chartX(c: HTMLCanvasElement, e: PointerEvent): { x: number; w: number } {
  const r = c.getBoundingClientRect();
  return { x: e.clientX - r.left - LEFT, w: r.width - LEFT };
}

export type ChartKey = 'rf' | 'mpx' | 'fine';

export class Charts {
  private readonly rf = new Float32Array(RF_POINTS).fill(-110);
  private readonly mpx = new Float32Array(RF_POINTS).fill(-110);
  private readonly sent = new Float32Array(RF_POINTS).fill(-110);
  /** 電波のスペクトルの縦軸の上端 [dB]。強い局が入ると 20 dB ずつ上げる */
  private top = 14;
  /** 計算の標本化周波数 [kHz]。AudioContext の 10 倍 */
  rate = 480;

  constructor(
    private readonly el: Record<ChartKey, HTMLCanvasElement>,
    private c: Palette,
  ) {}

  /** 図の大きさが変わったときに呼ぶ。閉じたパネルの中では大きさが 0 なので、パネルを開いたときにも呼ばれる */
  watch(onSize: (k: ChartKey) => void): void {
    const o = new ResizeObserver((list) => {
      for (const k of ['rf', 'mpx', 'fine'] as const) if (list.some((e) => e.target === this.el[k])) onSize(k);
    });
    for (const c of Object.values(this.el)) o.observe(c);
  }
  setPalette(c: Palette): void {
    this.c = c;
  }
  takeRf(s: Snap): void {
    smooth(this.rf, rfSpectrum(s.I, s.Q));
  }
  takeMpx(s: Snap): void {
    smooth(this.mpx, mpxSpectrum(s.M));
    smooth(this.sent, mpxSpectrum(s.T));
  }
  takeStill(s: Still): void {
    this.rf.set(s.rf);
    this.mpx.set(s.mpx);
    this.sent.set(s.sent);
  }

  /** 縦軸と横の線。描く座標の左端を、縦軸の値の右にそろえて返す */
  private frame(canvas: HTMLCanvasElement, ys: readonly number[], y: (v: number, h: number) => number): Plot {
    const { c } = this,
      { q, w, h: full } = fitCanvas(canvas),
      h = full - FOOT;
    q.clearRect(0, 0, w, full);
    q.font = `500 11px ${c.mono}`;
    q.textAlign = 'right';
    q.lineWidth = 1;
    for (const v of ys) {
      const p = Math.round(y(v, h)) + 0.5;
      if (p < 8 || p > h - 4) continue;
      q.strokeStyle = c.grid;
      q.beginPath();
      q.moveTo(LEFT, p);
      q.lineTo(w, p);
      q.stroke();
      q.fillStyle = c.screenInk;
      q.fillText(minus(String(v)), LEFT - 4, p + 4);
    }
    q.textAlign = 'center';
    q.translate(LEFT, 0);
    return { q, w: w - LEFT, h };
  }
  /** 横軸の値と縦の線 */
  private columns({ q, w, h }: Plot, xs: readonly number[], x: (v: number) => number, text: (v: number) => string) {
    const { c } = this;
    for (const v of xs) {
      const p = Math.round(x(v)) + 0.5;
      q.strokeStyle = c.grid;
      q.beginPath();
      q.moveTo(p, 0);
      q.lineTo(p, h);
      q.stroke();
      q.fillStyle = c.screenInk;
      q.fillText(text(v), p, h + 13);
    }
    q.strokeStyle = c.grid2;
    q.beginPath();
    q.moveTo(0, h + 0.5);
    q.lineTo(w, h + 0.5);
    q.moveTo(0.5, 0);
    q.lineTo(0.5, h);
    q.stroke();
  }

  drawRf(s: Setup): void {
    const { rf, c, rate } = this,
      /* 両端は受信機の手前のフィルタの外なので、縦軸の上端を決めるのには使わない */
      most = peak(rf, 43, 2005);
    while (most > this.top - 8) this.top += 20;
    while (this.top > 14 && most < this.top - 32) this.top -= 20;
    const y = (d: number, h: number) => clamp(((this.top - d) / 99) * h, 2, h),
      base = this.top - 14,
      plot = this.frame(this.el.rf, [base, base - 20, base - 40, base - 60], y),
      { q, w, h } = plot,
      x = (khz: number) => w / 2 + (khz / RF_SPAN) * (w / 2),
      n = Math.floor(w),
      at = (i: number) => Math.floor((((i / n) * 2 * RF_SPAN - RF_SPAN) / rate + 0.5) * RF_POINTS),
      tune = s.tune / 1000,
      half = s.ifbw / 2000,
      left = Math.max(0, x(tune - half));
    q.fillStyle = c.dark ? 'rgb(255 255 255 / .055)' : 'rgb(21 25 28 / .055)';
    q.fillRect(left, 0, Math.min(w, x(tune + half)) - left, h);
    this.columns(plot, w > 260 ? [-200, -100, 0, 100, 200] : [-100, 0, 100], x, signed);
    q.beginPath();
    q.moveTo(0, h);
    for (let i = 0; i < n; i++) q.lineTo(i, y(peak(rf, at(i), Math.max(at(i) + 1, at(i + 1))), h));
    q.lineTo(w, h);
    q.fillStyle = `rgb(${c.a.join(' ')} / .22)`;
    q.fill();
    q.strokeStyle = c.ch2;
    q.lineWidth = 1.3;
    q.stroke();
    q.fillStyle = c.screenInk;
    q.textAlign = 'left';
    q.font = `500 11px ${c.sans}`;
    q.fillText('受信する帯域', clamp(left + 4, 2, w - 70), 12);
    if (!s.tx2.on) return;
    /* B 局のマーク。横にドラッグすると周波数の差が変わる */
    const b = x(s.tx2.off / 1000);
    q.strokeStyle = c.accent;
    q.lineWidth = 1.5;
    q.beginPath();
    q.moveTo(b, 16);
    q.lineTo(b, h);
    q.stroke();
    q.fillStyle = c.surface;
    q.lineWidth = 2;
    q.beginPath();
    q.arc(b, 29, 8, 0, TAU);
    q.fill();
    q.stroke();
    q.fillStyle = c.accent;
    q.font = `700 11px ${c.sans}`;
    q.textAlign = 'center';
    q.fillText('B', b, 33);
  }

  drawMpx(): void {
    const { c, rate } = this,
      y = (d: number, h: number) => clamp(((-4 - d) / 80) * h, 2, h),
      plot = this.frame(this.el.mpx, [-20, -40, -60], y),
      { q, w, h } = plot,
      x = (khz: number) => (khz / MPX_SPAN) * w,
      bin = rate / (2 * RF_POINTS),
      n = Math.floor(w),
      at = (i: number) => Math.floor(((i / n) * MPX_SPAN) / bin),
      value = (v: Float32Array, i: number) => y(peak(v, at(i), Math.max(at(i) + 1, at(i + 1))), h);
    this.columns(plot, [19, 38, 53], x, String);
    for (const [a, b, color] of [
      [0, 15.5, c.sum],
      [15.5, 22, c.ink],
      [22, 54, c.diff],
      [54, MPX_SPAN, c.ink3],
    ] as const) {
      q.save();
      q.beginPath();
      q.rect(x(a), 0, x(b) - x(a), h + 1);
      q.clip();
      q.beginPath();
      q.moveTo(0, h);
      for (let i = 0; i < n; i++) q.lineTo(i, value(this.mpx, i));
      q.lineTo(w, h);
      q.globalAlpha = 0.24;
      q.fillStyle = color;
      q.fill();
      q.globalAlpha = 1;
      q.strokeStyle = color;
      q.lineWidth = 1.3;
      q.stroke();
      q.restore();
    }
    q.strokeStyle = c.screenInk;
    q.globalAlpha = 0.6;
    q.lineWidth = 1;
    q.beginPath();
    for (let i = 0; i < n; i++) q.lineTo(i, value(this.sent, i));
    q.stroke();
    q.globalAlpha = 1;
    q.font = `600 11px ${c.sans}`;
    q.textAlign = 'center';
    q.lineWidth = 3;
    q.lineJoin = 'round';
    q.strokeStyle = c.screen;
    for (const [t, khz, color, ty] of [
      ['左 + 右', 8.5, c.sum, 12],
      ['パイロット', 19, c.ink, 26],
      ['左 − 右', 38, c.diff, 12],
      ['雑音', 65, c.screenInk, 12],
    ] as const) {
      q.strokeText(t, x(khz), ty);
      q.fillStyle = color;
      q.fillText(t, x(khz), ty);
    }
  }

  /** B 局を受けている間は、前後の CNR を求めていないので、今の値の線にする */
  drawFine(s: Setup, o: Reading, planePh: number): void {
    const { c } = this,
      color = o.own ? c.accent : c.ch1,
      value = (m: number) => (o.own ? o.shownCnr : cnrAt(o, m, planePh)),
      top = Math.ceil(((o.own ? o.shownCnr : o.ref) + 8) / 10) * 10,
      y = (d: number, h: number) => clamp(((top - d) / 40) * h, 2, h),
      plot = this.frame(this.el.fine, [top - 10, top - 20, top - 30], y),
      { q, w, h } = plot,
      x = (m: number) => w / 2 + (m / FINE_SPAN) * (w / 2);
    this.columns(plot, [-4, -2, 0, 2, 4], x, signed);
    q.beginPath();
    q.moveTo(0, h);
    for (let i = 0; i <= w; i += 1.5) q.lineTo(i, y(value(((i - w / 2) / (w / 2)) * FINE_SPAN), h));
    q.lineTo(w, h);
    q.fillStyle = color;
    q.globalAlpha = 0.16;
    q.fill();
    q.globalAlpha = 1;
    q.strokeStyle = color;
    q.lineWidth = 1.5;
    q.stroke();
    const px = x(s.fine);
    q.strokeStyle = c.ink;
    q.beginPath();
    q.moveTo(px, 0);
    q.lineTo(px, h);
    q.stroke();
    q.fillStyle = c.surface;
    q.lineWidth = 2;
    q.beginPath();
    q.arc(px, y(value(s.fine), h), 6, 0, TAU);
    q.fill();
    q.stroke();
  }
}
