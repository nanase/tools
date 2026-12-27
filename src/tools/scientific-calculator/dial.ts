/** 答えの大きさの目盛り。対数の目盛りが答えに合わせて左右へ滑る。白いマークは 1 つ前の答えの位置 */
import { RM } from '@lib/ui/motion';
import * as B from './big';
import type { Val } from './calc';

/** 画面の半分に入れるけた数 */
const SPAN = 1.55;
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const label = (k: number): string =>
  k >= 0 && k < 7
    ? (10 ** k).toLocaleString('en-US')
    : k < 0 && k > -5
      ? (10 ** k).toFixed(-k)
      : `10${k < 0 ? '⁻' : ''}${[...String(Math.abs(k))].map((c) => SUP[+c]).join('')}`;
/** 絶対値の常用対数。0 なら null */
export const size = (v: Val | null): number | null => {
  if (!v || B.isZero(v.b)) return null;
  const k = B.lead(v.b),
    m = B.round(B.absB(v.b), 15);
  return k + Math.log10(Number(`${m.m}e${m.e - k}`));
};
export class Dial {
  private x = 0;
  private to = 0;
  private a = 0;
  private aTo = 0;
  private v = 0;
  private neg = false;
  private mark: number | null = null;
  private t = 0;
  private id = 0;
  constructor(private el: HTMLCanvasElement) {
    new ResizeObserver(() => this.paint()).observe(el);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.paint());
    new MutationObserver(() => this.paint()).observe(document.documentElement, { attributes: true });
  }
  set(v: Val | null, last: Val | null): void {
    const p = size(v);
    this.neg = !!v && B.sign(v.b) < 0;
    this.mark = size(last);
    this.aTo = p === null ? 0 : 1;
    if (p !== null) {
      this.to = p;
      /* 遠くへ飛ぶときは、手前から滑り込ませる */
      if (this.a < 0.05 || RM.matches) this.x = p - (RM.matches ? 0 : 0.5);
      else if (Math.abs(this.x - p) > 6) this.x = p - 6 * Math.sign(p - this.x);
    }
    if (RM.matches) {
      this.a = this.aTo;
      this.x = this.to;
      this.paint();
      return;
    }
    if (!this.id) {
      this.t = performance.now();
      this.id = requestAnimationFrame((n) => this.step(n));
    }
  }
  private step(n: number): void {
    let d = Math.min(0.05, (n - this.t) / 1000);
    this.t = n;
    for (; d > 0; d -= 0.008) {
      const h = Math.min(d, 0.008);
      this.v += (260 * (this.to - this.x) - 26 * this.v) * h;
      this.x += this.v * h;
    }
    this.a += (this.aTo - this.a) * 0.18;
    this.paint();
    if (Math.abs(this.v) + Math.abs(this.to - this.x) > 1e-3 || Math.abs(this.a - this.aTo) > 0.01)
      this.id = requestAnimationFrame((q) => this.step(q));
    else {
      [this.x, this.a, this.v, this.id] = [this.to, this.aTo, 0, 0];
      this.paint();
    }
  }
  private paint(): void {
    const c = this.el,
      w = c.clientWidth,
      h = c.clientHeight,
      q = Math.min(3, devicePixelRatio || 1);
    if (!w) return;
    if (c.width !== Math.round(w * q) || c.height !== Math.round(h * q))
      [c.width, c.height] = [Math.round(w * q), Math.round(h * q)];
    const g = c.getContext('2d');
    if (!g) return;
    const cs = getComputedStyle(c),
      ink = cs.getPropertyValue('--ink-3'),
      hot = cs.getPropertyValue('--ch1'),
      m = w / 2,
      s = m / SPAN,
      px = (v: number): number => m + (v - this.x) * s * (this.neg ? -1 : 1);
    g.setTransform(q, 0, 0, q, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = `500 11px ${cs.fontFamily}`;
    g.textAlign = 'center';
    g.lineCap = 'round';
    const lo = Math.floor(this.x - SPAN - 0.2),
      hi = Math.ceil(this.x + SPAN + 0.2);
    for (let k = lo; k <= hi; k++)
      for (let n = 10; n < 100; n += k + 1 > this.x - 0.4 && k < this.x + 0.4 ? 2 : 10) {
        const v = k + Math.log10(n / 10),
          x = px(v),
          e = Math.max(0, 1 - Math.abs(x - m) / m);
        if (e <= 0) continue;
        const big = n === 10,
          mid = n === 50 || n === 20;
        g.globalAlpha = this.a * Math.min(1, e * 2.4) * (big ? 1 : n % 10 ? 0.4 : 0.75);
        g.strokeStyle = ink;
        g.lineWidth = big ? 1.6 : 1;
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, big ? 11 : mid ? 8 : n % 10 ? 3.5 : 6);
        g.stroke();
        if (big) {
          g.fillStyle = cs.getPropertyValue('--ink-2');
          g.fillText(`${this.neg ? '−' : ''}${label(k)}`, x, 23);
        }
      }
    if (this.mark !== null) {
      const x = px(this.mark),
        r = Math.max(8, Math.min(w - 8, x));
      g.globalAlpha = this.a * (x === r ? 0.9 : 0.35);
      g.strokeStyle = ink;
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(r, 1.5);
      g.lineTo(r - 4, 8);
      g.lineTo(r + 4, 8);
      g.closePath();
      g.fillStyle = cs.getPropertyValue('--surface');
      g.fill();
      g.stroke();
    }
    g.globalAlpha = this.a;
    g.fillStyle = hot;
    g.beginPath();
    g.moveTo(m, 0);
    g.lineTo(m - 5, 9);
    g.lineTo(m + 5, 9);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }
}
