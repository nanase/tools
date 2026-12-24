/** 波形の絵: 段を選ぶ 6 つの小さな波形と、選んだ段の大きなグラフ */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { FSW, HZ } from './model';
import { CYCLES, cursor, type Wave } from './waves';
import { STAGES } from './words';

export const SANS = 'system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
const MONO = '"Fira Mono",ui-monospace,Menlo,monospace';
type Css = ReturnType<typeof cssVars>;
/** 100 V 側の段は橙、5 V 側の段は水色 */
const colorOf = (css: Css, i: number): string => css(i < 4 ? '--ac-hot' : '--ac-cold');

export interface Pen {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
}
/** canvas を今の大きさに合わせて消し、CSS の px で描ける文脈を返す。隠れていて大きさがなければ null */
export function open(cv: HTMLCanvasElement): Pen | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    d = pixelRatio(2),
    g = cv.getContext('2d');
  if (!g || !w || !h) return null;
  resizeCanvas(cv, w, h, d);
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}
interface Box {
  x0: number;
  x1: number;
  /** 上の端と下の端 */
  y0: number;
  y1: number;
}
/** 波を box に引き、電圧から縦の位置を求める式を返す */
function curve(g: CanvasRenderingContext2D, w: Wave, b: Box, color: string, width: number): (v: number) => number {
  const Y = (v: number): number => b.y1 - ((v - w.lo) / (w.hi - w.lo)) * (b.y1 - b.y0),
    n = Math.round((b.x1 - b.x0) * 1.5);
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = Math.min(i / n, 0.9999);
    g.lineTo(b.x0 + (b.x1 - b.x0) * x, Y(w.y(x)));
  }
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.stroke();
  return Y;
}

/** 段 i の小さな波形。u・h は今の時点 */
export function drawTile(cv: HTMLCanvasElement, i: number, q: Wave, u: number, h: number): void {
  const o = open(cv);
  if (!o) return;
  const { g, w } = o,
    css = cssVars(),
    b: Box = { x0: 0, x1: w, y0: 5, y1: o.h - 5 },
    zero = b.y1 + (q.lo / (q.hi - q.lo)) * (b.y1 - b.y0),
    p = cursor(q, u, h);
  g.strokeStyle = css('--grid-2');
  g.lineWidth = 1;
  line(g, 0, zero, w, zero);
  const Y = curve(g, q, b, colorOf(css, i), 1.9);
  g.fillStyle = css('--surface');
  g.lineWidth = 2;
  g.beginPath();
  g.arc(p * w, Y(q.y(p)), 3.6, 0, 7);
  g.fill();
  g.stroke();
}

/** グラフの右上に書く、波の名前 */
const nameOf = (i: number, vac: number): string =>
  ['コンセント', '整流後', '平滑後', `トランスの ${vac} V 側`, 'トランスの 5 V 側', STAGES[5].name][i];
/** 選んだ段の大きなグラフ。整流と平滑では、前の段の波を破線で重ねる */
export function drawBig(
  cv: HTMLCanvasElement,
  i: number,
  all: readonly Wave[],
  vac: number,
  u: number,
  h: number,
): void {
  const o = open(cv);
  if (!o) return;
  const { g, w } = o,
    css = cssVars(),
    q = all[i],
    b: Box = { x0: 46, x1: w - 2, y0: 30, y1: o.h - 26 },
    Y = (v: number): number => b.y1 - ((v - q.lo) / (q.hi - q.lo)) * (b.y1 - b.y0),
    step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => (q.hi - q.lo) / s <= 6) ?? 200,
    ink = css('--ink-3'),
    color = colorOf(css, i);
  g.font = `500 11.5px ${MONO}`;
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  g.lineWidth = 1;
  g.fillStyle = ink;
  for (let v = Math.ceil(q.lo / step) * step; v <= q.hi; v += step) {
    g.strokeStyle = css(v === 0 ? '--grid-2' : '--grid');
    line(g, b.x0, Y(v), w, Y(v));
    g.fillText(String(v).replace('-', '−'), b.x0 - 6, Y(v));
  }
  g.textAlign = 'left';
  g.fillText('V', 6, 12);
  for (let k = 0; k <= 4; k++) {
    const v = q.fast ? ((CYCLES / FSW) * 1e6 * k) / 4 : (1000 / HZ) * (k / 4),
      unit = k === 4 ? (q.fast ? ' µs' : ' ms') : '';
    g.textAlign = k === 0 ? 'left' : k === 4 ? 'right' : 'center';
    g.fillText(`${Math.round(v)}${unit}`, b.x0 + ((b.x1 - 2 - b.x0) * k) / 4, o.h - 9);
  }

  const before = i === 1 || i === 2 ? all[i - 1] : null;
  if (before) {
    g.save();
    g.beginPath();
    g.rect(b.x0, 0, w - b.x0, o.h);
    g.clip();
    g.setLineDash([4, 4]);
    curve(g, { ...before, lo: q.lo, hi: q.hi }, b, ink, 1.4);
    g.restore();
  }
  curve(g, q, b, color, 2.4);
  const p = cursor(q, u, h);
  g.fillStyle = color;
  g.beginPath();
  g.arc(b.x0 + p * (b.x1 - b.x0), Y(q.y(p)), 4.5, 0, 7);
  g.fill();
  g.font = `600 12px ${SANS}`;
  g.textAlign = 'right';
  g.fillText(nameOf(i, vac), w - 8, 12);
  if (before) {
    g.fillStyle = ink;
    g.fillText(`- -  ${nameOf(i - 1, vac)}`, w - 24 - g.measureText(nameOf(i, vac)).width, 12);
  }
}
