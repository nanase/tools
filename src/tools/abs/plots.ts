/** 滑りと摩擦の曲線と、速さの移り変わりのグラフ */
import { surface } from '@lib/gfx/wave-canvas';
import { cssVars } from '@lib/ui/theme';
import { grip, type Road } from './road';

export interface Dot {
  s: number;
  mu: number;
  col: string;
  name: string;
  trail: readonly { s: number; mu: number }[];
}
type G = CanvasRenderingContext2D;
const DIGIT = '500 11px "Fira Mono",monospace';
const WORD = '500 11.5px system-ui,"Hiragino Sans",sans-serif';
export const BOLD = '700 12px system-ui,"Hiragino Sans",sans-serif';
export const text = (
  g: G,
  s: string,
  x: number,
  y: number,
  col: string,
  font: string,
  al: CanvasTextAlign = 'left',
  halo?: string,
): void => {
  g.font = font;
  g.textAlign = al;
  if (halo) {
    g.strokeStyle = halo;
    g.lineWidth = 3.5;
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
  }
  g.fillStyle = col;
  g.fillText(s, x, y);
};
export function curve(cv: HTMLCanvasElement, road: Road, dots: readonly Dot[]): void {
  const q = surface(cv);
  if (!q) return;
  const { g, w, h } = q,
    v = cssVars(cv),
    ink = v('--ink'),
    ink2 = v('--ink-2'),
    line = v('--line'),
    bg = v('--surface'),
    L = 34,
    R = 12,
    T = 22,
    B = 34,
    top = Math.max(0.12, road.peak * 1.28),
    X = (s: number): number => L + s * (w - L - R),
    Y = (m: number): number => h - B - (m / top) * (h - T - B),
    /* 摩擦が頂上の 95 % 以上の範囲 */
    good = Array.from({ length: 201 }, (_, i) => i / 200).filter((s) => grip(road, s) >= road.peak * 0.95),
    a = good[0],
    b = good[good.length - 1];
  g.clearRect(0, 0, w, h);
  g.fillStyle = v('--ab-good');
  g.globalAlpha = 0.16;
  g.fillRect(X(a), T - 6, Math.max(3, X(b) - X(a)), h - T - B + 6);
  g.globalAlpha = 1;
  g.strokeStyle = line;
  g.lineWidth = 1;
  g.beginPath();
  for (const s of [0, 0.25, 0.5, 0.75, 1]) {
    g.moveTo(Math.round(X(s)) + 0.5, T - 6);
    g.lineTo(Math.round(X(s)) + 0.5, h - B);
  }
  g.stroke();
  g.strokeStyle = ink2;
  g.beginPath();
  g.moveTo(L, h - B + 0.5);
  g.lineTo(w - R, h - B + 0.5);
  g.moveTo(L + 0.5, T - 6);
  g.lineTo(L + 0.5, h - B);
  g.stroke();
  for (const s of [0, 0.5, 1]) text(g, String(s * 100), X(s), h - B + 14, ink2, DIGIT, s === 1 ? 'right' : 'center');
  text(g, '滑り [%]', X(0.5), h - 5, ink2, WORD, 'center');
  text(g, 'よく効く', Math.min(X(1) - 2, X(a) + 3), h - B - 6, v('--ab-good'), BOLD, 'left', bg);
  text(g, road.peak.toFixed(2), L - 4, Y(road.peak) + 4, ink2, DIGIT, 'right');
  text(g, '摩擦', L - 4, T - 10, ink2, WORD, 'center');
  g.strokeStyle = ink;
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i <= 300; i++) {
    const s = (i / 300) ** 1.6;
    if (i) g.lineTo(X(s), Y(grip(road, s)));
    else g.moveTo(X(0), Y(0));
  }
  g.stroke();
  /* 2 台の点が重なるときは、名前を 1 つにまとめる */
  const [one, two] = dots,
    same = !!two && Math.hypot(X(one.s) - X(two.s), Y(one.mu) - Y(two.mu)) < 12;
  for (const [i, d] of dots.entries()) {
    if (d.trail.length > 1) {
      g.strokeStyle = d.col;
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.globalAlpha = 0.28;
      g.beginPath();
      for (const p of d.trail) g.lineTo(X(p.s), Y(p.mu));
      g.stroke();
      g.globalAlpha = 1;
    }
    g.beginPath();
    g.arc(X(d.s), Y(d.mu), 7, 0, 7);
    g.fillStyle = d.col;
    g.fill();
    g.strokeStyle = bg;
    g.lineWidth = 2;
    g.stroke();
    if (!same || i) {
      const right = d.s < 0.55;
      text(
        g,
        same ? 'なし・あり' : d.name,
        X(d.s) + (right ? 11 : 0),
        Y(d.mu) + (right ? 16 : -13),
        d.col,
        BOLD,
        right ? 'left' : d.s > 0.85 ? 'right' : 'center',
        bg,
      );
    }
  }
}

export interface Trace {
  /** 時刻 [s]・車の速さと車輪の外周の速さ [m/s] の記録 */
  shots: readonly { t: number; v: number; w: number }[];
  col: string;
  name: string;
}
/** グラフの左・右・下の余白と、2 段の間 */
const L = 34;
const R = 26;
const B = 22;
const GAP = 12;
/** 車の速さ（破線）と前輪の外周の速さ（実線）。線は変わったときだけ引き、時刻の線は毎コマ重ねる */
export class SpeedChart {
  private readonly base = document.createElement('canvas');
  private traces: readonly Trace[] = [];
  private end = 1;
  private top = 1;
  private stale = true;

  constructor(private readonly cv: HTMLCanvasElement) {}

  /** end は記録の長さ [s]、top は縦軸の上の端 [m/s] */
  set(traces: readonly Trace[], end: number, top: number): void {
    this.traces = traces;
    this.end = end;
    this.top = top;
    this.stale = true;
  }
  draw(now: number): void {
    const { cv, base, traces } = this,
      q = surface(cv);
    if (!q) return;
    const { g, w, h } = q,
      v = cssVars(cv);
    if (this.stale || base.width !== cv.width || base.height !== cv.height) {
      base.width = cv.width;
      base.height = cv.height;
      const b = base.getContext('2d');
      if (!b) return;
      b.scale(cv.width / w, cv.height / h);
      this.lines(b, w, h, v);
      this.stale = false;
    }
    g.clearRect(0, 0, w, h);
    g.drawImage(base, 0, 0, w, h);
    if (now < 0) return;
    const x = this.x(now, w);
    traces.forEach((_, i) => {
      const [y0, y1] = this.row(i, h);
      g.fillStyle = v('--surface');
      g.globalAlpha = 0.72;
      g.fillRect(x + 1, y0 - 2, w - x, y1 - y0 + 1.5);
      g.globalAlpha = 1;
      g.fillStyle = v('--ink');
      g.fillRect(x - 0.75, y0 - 2, 1.5, y1 - y0 + 2);
    });
  }

  private x(t: number, w: number): number {
    return L + (Math.min(this.end, t) / this.end) * (w - L - R);
  }
  /** i 段目の上の端と下の端 */
  private row(i: number, h: number): readonly [number, number] {
    const n = this.traces.length,
      H = (h - B - GAP * (n - 1)) / n;
    return [i * (H + GAP) + 18, i * (H + GAP) + H];
  }
  private lines(g: G, w: number, h: number, v: (name: string) => string): void {
    const { end, top, traces } = this,
      ink2 = v('--ink-2'),
      step = [0.2, 0.5, 1, 2, 5, 10, 20].find((s) => end / s <= 7) ?? 50,
      X = (t: number): number => this.x(t, w);
    g.lineJoin = 'round';
    traces.forEach((tr, i) => {
      const [y0, y1] = this.row(i, h),
        Y = (k: number): number => y1 - (k / top) * (y1 - y0),
        path = (k: 'v' | 'w'): void => {
          g.beginPath();
          for (const s of tr.shots) g.lineTo(X(s.t), Y(s[k]));
          g.stroke();
        };
      g.strokeStyle = v('--line');
      g.lineWidth = 1;
      g.beginPath();
      for (let t = 0; t <= end; t += step) {
        g.moveTo(Math.round(X(t)) + 0.5, y0);
        g.lineTo(Math.round(X(t)) + 0.5, y1);
      }
      g.stroke();
      g.strokeStyle = ink2;
      g.beginPath();
      g.moveTo(L, Math.round(y1) + 0.5);
      g.lineTo(w - 10, Math.round(y1) + 0.5);
      g.stroke();
      text(g, tr.name, L, y0 - 6, tr.col, BOLD);
      text(g, String(Math.round(top * 3.6)), L - 5, y0 + 8, ink2, DIGIT, 'right');
      text(g, '0', L - 5, y1 + 2, ink2, DIGIT, 'right');
      g.strokeStyle = tr.col;
      g.lineWidth = 2;
      path('w');
      g.strokeStyle = v('--ink');
      g.lineWidth = 1.4;
      g.setLineDash([5, 4]);
      path('v');
      g.setLineDash([]);
    });
    for (let t = 0; t <= end + 1e-6; t += step)
      text(g, `${+t.toFixed(1)}${t + step > end ? ' 秒' : ''}`, X(t), h - 6, ink2, DIGIT, 'center');
  }
}
