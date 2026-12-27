/** 母音の地図: 横に 2 番目、縦に 1 番目の共鳴の高さを取り、口で作れる範囲に母音の色を塗る。位置と形の対応は map.ts */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { $ } from '@lib/ui/dom';
import { cssVars } from '@lib/ui/theme';
import { isDark } from './dark';
import { cell, cover, freq, inside } from './map';
import { kanaOf } from './rows';
import { MEAN, VOWELS, type Vowel, WHO, type Who } from './vowels';

export type Spot = readonly [number, number];
/** 地図の端 [Hz]（縦と横） */
const A = [200, 1250],
  B = [620, 3750];
/** 母音の色（塗り）と、丸の線の色 */
const HUE: Record<Vowel, readonly [number, number, number]> = {
    a: [226, 92, 70],
    i: [58, 122, 214],
    u: [128, 98, 196],
    e: [58, 160, 98],
    o: [222, 150, 40],
  },
  LINE: Record<Vowel, string> = { a: '#c8432e', i: '#2a63bd', u: '#7450b8', e: '#2a8650', o: '#b06f0c' };
/** 通った跡が消えるまで [秒] */
const TRAIL = 3.2;
/** 母音の、格子の中の位置 */
export const spot = (v: Vowel): Spot => cell(MEAN.m[v][0], MEAN.m[v][1]);
/** 格子の中の位置にいちばん近い母音 */
export const nearest = (q: Spot): Vowel => {
  const d = (v: Vowel): number => Math.hypot(spot(v)[0] - q[0], (spot(v)[1] - q[1]) * 1.2);
  return VOWELS.reduce((a, b) => (d(b.v) < d(a.v) ? b : a)).v;
};

export class VowelMap {
  readonly box = $('#vo-map');
  private readonly base = $<HTMLCanvasElement>('#vo-land');
  private readonly top = $<HTMLCanvasElement>('#vo-top');
  private w = 0;
  private h = 0;
  private m = { l: 0, r: 0, t: 0, b: 0 };
  /** 声道の長さによる、高さの倍率 */
  private k = 1;
  private trail: { x: number; y: number; t: number }[] = [];
  private readonly css = cssVars();
  /** 画面に出ているか */
  get shown(): boolean {
    return this.w > 60;
  }
  get narrow(): boolean {
    return this.w < 520;
  }
  /** 通った跡が残っているか */
  get live(): boolean {
    return this.trail.length > 0;
  }
  fit(): void {
    const { box } = this;
    if (box.clientWidth !== this.w) this.trail = [];
    this.w = box.clientWidth;
    this.h = box.clientHeight;
    this.m = this.narrow ? { l: 58, r: 10, t: 34, b: 44 } : { l: 62, r: 16, t: 44, b: 46 };
  }
  private x(f: number): number {
    return this.m.l + ((this.w - this.m.l - this.m.r) * Math.log(f / B[0])) / Math.log(B[1] / B[0]);
  }
  private y(f: number): number {
    return this.m.t + ((this.h - this.m.t - this.m.b) * Math.log(f / A[0])) / Math.log(A[1] / A[0]);
  }
  /** 画面の位置から、男性の声道に直した共鳴の高さ（1 番目と 2 番目） */
  private pitch(x: number, y: number): [number, number] {
    const { m, w, h, k } = this;
    return [
      (A[0] * (A[1] / A[0]) ** ((y - m.t) / (h - m.t - m.b))) / k,
      (B[0] * (B[1] / B[0]) ** ((x - m.l) / (w - m.l - m.r))) / k,
    ];
  }
  /** 格子の中の位置を、画面の位置へ */
  private at(p: Spot): [number, number] {
    const [a, b] = freq(p[0], p[1]);
    return [this.x(b * this.k), this.y(a * this.k)];
  }
  /** ポインタの位置を、格子の中の位置へ（作れる範囲に寄せる） */
  pick(e: PointerEvent): Spot {
    const r = this.box.getBoundingClientRect();
    return inside(...cell(...this.pitch(e.clientX - r.left, e.clientY - r.top)));
  }
  /** 地図の地（範囲の色・目盛り・母音の丸）を描く */
  paint({ row, who, len }: { row: string; who: Who; len: number }): void {
    const { w, h, m, css, narrow } = this;
    this.k = 16.8 / len;
    this.trail = [];
    if (!this.shown) return;
    const g = fitContext(this.base, w, h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, w, h);
    g.imageSmoothingQuality = 'high';
    this.wash(g);
    g.font = '12px system-ui, sans-serif';
    g.fillStyle = css('--screen-ink');
    g.strokeStyle = css('--grid');
    g.lineWidth = 1;
    for (const f of [1000, 2000, 3000]) {
      const x = Math.round(this.x(f)) + 0.5;
      g.beginPath();
      g.moveTo(x, m.t);
      g.lineTo(x, h - m.b);
      g.stroke();
      g.textAlign = 'center';
      g.fillText(`${f}`, x, h - m.b + 16);
    }
    for (const f of [300, 500, 1000]) {
      const y = Math.round(this.y(f)) + 0.5;
      g.beginPath();
      g.moveTo(m.l, y);
      g.lineTo(w - m.r, y);
      g.stroke();
      g.textAlign = 'right';
      g.fillText(`${f}`, m.l - 6, y + 4);
    }
    for (const { v } of VOWELS) {
      const [x, y] = this.at(spot(v));
      g.beginPath();
      g.arc(x, y, narrow ? 17 : 22, 0, 7);
      g.fillStyle = css('--surface');
      g.fill();
      g.strokeStyle = LINE[v];
      g.lineWidth = 2.5;
      g.stroke();
      g.fillStyle = css('--ink');
      g.font = `700 ${narrow ? 18 : 24}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillText(kanaOf(row, v) || '–', x, y + (narrow ? 6.5 : 8.5));
      if (real(who, len)) this.cross(g, v, [this.x(MEAN[who][v][1]), this.y(MEAN[who][v][0])], [x, y]);
    }
  }
  /** 実測の平均のマーク。母音の丸に重なるときは字を隠すので付けない */
  private cross(g: CanvasRenderingContext2D, v: Vowel, [a, b]: Spot, [x, y]: Spot): void {
    if (Math.hypot(a - x, b - y) < 14) return;
    g.beginPath();
    g.moveTo(a - 6, b - 6);
    g.lineTo(a + 6, b + 6);
    g.moveTo(a + 6, b - 6);
    g.lineTo(a - 6, b + 6);
    for (const [c, t] of [
      [this.css('--surface'), 6],
      [LINE[v], 2.8],
    ] as const) {
      g.strokeStyle = c;
      g.lineWidth = t;
      g.stroke();
    }
  }
  /** 作れる範囲を、近い母音の色を混ぜて塗る */
  private wash(g: CanvasRenderingContext2D): void {
    const S = 4,
      w = Math.ceil(this.w / S),
      h = Math.ceil(this.h / S),
      im = new ImageData(w, h),
      deep = isDark() ? 0.62 : 0.5;
    for (let y = 0; y < h; y++)
      for (let x = Math.ceil(this.m.l / S); x < w; x++) {
        const [f1, f2] = this.pitch(x * S, y * S),
          [a, b] = cell(f1, f2),
          /* 格子の角が見えないように、まわりの 4 点と合わせてならす */
          near =
            [
              [0, 0],
              [-0.6, -0.6],
              [0.6, 0.6],
              [-0.6, 0.6],
              [0.6, -0.6],
            ].reduce((s, d) => s + cover(a + d[0], b + d[1]), 0) / 5,
          on = Math.min(1, Math.max(0, (near - 0.3) / 0.35));
        if (!on) continue;
        const c = [0, 0, 0];
        let sum = 0,
          best = 9;
        for (const { v } of VOWELS) {
          const p = MEAN.m[v],
            d = Math.hypot(Math.log(f1 / p[0]) / 0.42, Math.log(f2 / p[1]) / 0.36),
            q = Math.exp(-3.4 * d * d);
          best = Math.min(best, d);
          sum += q;
          for (let i = 0; i < 3; i++) c[i] += q * HUE[v][i];
        }
        im.data.set(
          [c[0] / sum, c[1] / sum, c[2] / sum, 255 * on * deep * (0.28 + 0.72 * Math.exp(-2.2 * best * best))],
          4 * (y * w + x),
        );
      }
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    off.getContext('2d')?.putImageData(im, 0, 0);
    g.drawImage(off, 0, 0, w * S, h * S);
  }
  /** 今の位置と、通った跡を重ねる。mark なら跡を足す。now は経過した時間 [秒] */
  over(p: Spot, now: number, o: { on: boolean; mark: boolean; calm: boolean }): void {
    if (!this.shown) {
      this.trail = [];
      return;
    }
    const [x, y] = this.at(p),
      last = this.trail.at(-1);
    if (o.mark && (!last || Math.hypot(last.x - x, last.y - y) > 2)) this.trail.push({ x, y, t: now });
    this.trail = this.trail.filter((q) => now - q.t < TRAIL);
    const g = fitContext(this.top, this.w, this.h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, this.w, this.h);
    this.path(g, now);
    this.ring(g, x, y, (this.narrow ? 22 : 28) * (o.on && !o.calm ? 1 + 0.18 * Math.sin(now * 14) : 1), o.on);
  }
  private path(g: CanvasRenderingContext2D, now: number): void {
    /* 母音の丸の上には線を引かない */
    const off = new Path2D(),
      r = this.narrow ? 18 : 23;
    off.rect(0, 0, this.w, this.h);
    for (const { v } of VOWELS) {
      const [a, b] = this.at(spot(v));
      off.moveTo(a + r, b);
      off.arc(a, b, r, 0, 7);
    }
    g.save();
    g.clip(off, 'evenodd');
    g.lineCap = 'round';
    g.lineWidth = 3.5;
    g.strokeStyle = this.css('--ink');
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1],
        b = this.trail[i];
      g.globalAlpha = Math.max(0, 0.7 - (now - b.t) / 4.5);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    g.restore();
  }
  /** 動かすマーク: 母音の字を隠さない輪と、4 方向の矢じり */
  private ring(g: CanvasRenderingContext2D, x: number, y: number, r: number, on: boolean): void {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    if (on) {
      g.fillStyle = 'rgb(255 120 20 / .22)';
      g.fill();
    }
    g.lineWidth = 7;
    g.strokeStyle = '#fff';
    g.stroke();
    g.lineWidth = 4;
    g.strokeStyle = '#15191c';
    g.stroke();
    for (let k = 0; k < 4; k++) {
      g.save();
      g.translate(x, y);
      g.rotate((k * Math.PI) / 2);
      g.beginPath();
      g.moveTo(r + 13, 0);
      g.lineTo(r + 5, -6);
      g.lineTo(r + 5, 6);
      g.closePath();
      g.lineWidth = 3;
      g.strokeStyle = '#fff';
      g.stroke();
      g.fillStyle = '#15191c';
      g.fill();
      g.restore();
    }
  }
}
/** 実測の平均のマークを出すか。男性は母音の丸が平均そのものなので出さず、声道の長さを変えたら比べられないので消す */
export const real = (who: Who, len: number): boolean => who !== 'm' && Math.abs(len - WHO[who].len) < 0.05;
