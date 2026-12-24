/** 回数を重ねたときの勝率の推移。横軸は回数の対数 */
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { grid, ink2, mono, side } from './colors';
import type { Tally } from './game';
import type { Odds } from './rule';

/** 点を足す間隔。回数がこの倍率だけ増えるごとに 1 つ */
const STEP = 1.015;
/** 目盛りの数がこの幅より詰まるときは、右端の 1 つ手前の数を省く [px] */
const TICK_PX = 76;

export class Trail {
  private pts: { n: number; swap: number; stay: number }[] = [];
  private next = 1;

  clear(): void {
    this.pts = [];
    this.next = 1;
  }
  take(t: Tally): void {
    if (t.n < this.next) return;
    this.pts.push({ n: t.n, swap: t.swap / t.n, stay: t.stay / t.n });
    this.next = Math.max(t.n + 1, t.n * STEP);
  }
  draw(cv: HTMLCanvasElement, o: Odds): void {
    const a = clearedSurface(cv);
    if (!a) return;
    const { g, w, h } = a,
      L = 40,
      R = w - 12,
      T = 10,
      B = h - 26,
      end = this.pts.at(-1),
      top = Math.max(2, Math.ceil(Math.log10(end?.n ?? 1) + 0.15)),
      X = (n: number): number => L + (Math.log10(n) / top) * (R - L),
      Y = (p: number): number => B - p * (B - T);
    g.font = mono(11);
    g.fillStyle = ink2();
    g.strokeStyle = grid();
    g.lineWidth = 1;
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    g.beginPath();
    for (let i = 0; i <= 4; i++) {
      g.moveTo(L, Y(i / 4));
      g.lineTo(R, Y(i / 4));
      g.fillText(`${i * 25}%`, L - 6, Y(i / 4));
    }
    g.textBaseline = 'alphabetic';
    for (let e = 0; e <= top; e++) {
      g.moveTo(X(10 ** e), T);
      g.lineTo(X(10 ** e), B);
      if (e === top - 1 && e > 2 && (R - L) / top < TICK_PX) continue;
      g.textAlign = e === top ? 'right' : e ? 'center' : 'left';
      g.fillText(`${(10 ** e).toLocaleString('en-US')}${e === top ? ' 回' : ''}`, X(10 ** e), h - 8);
    }
    g.stroke();
    for (const k of ['stay', 'swap'] as const) {
      g.strokeStyle = g.fillStyle = side(k);
      if (Number.isFinite(o[k])) {
        /* 2 本が重なるときも両方の色が見えるよう、破線を半分ずらす */
        g.lineWidth = 1.5;
        g.setLineDash([6, 6]);
        g.lineDashOffset = k === 'swap' ? 6 : 0;
        g.beginPath();
        g.moveTo(L, Y(o[k]));
        g.lineTo(R, Y(o[k]));
        g.stroke();
        g.setLineDash([]);
      }
      if (!end) continue;
      g.lineWidth = 2.5;
      g.lineJoin = 'round';
      g.beginPath();
      for (const p of this.pts) g.lineTo(X(p.n), Y(p[k]));
      g.stroke();
      g.beginPath();
      g.arc(X(end.n), Y(end[k]), 4, 0, 7);
      g.fill();
    }
  }
}
