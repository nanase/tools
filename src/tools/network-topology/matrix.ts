/** 送信元と宛先の組ごとの値の表。縦が送信元、横が宛先 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { mixRgb, parseRgb } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';
import type { PairStats } from './sim';

export type Metric = 'loss' | 'hop';
export type Cell = readonly [s: number, d: number];

/** ノードがこれより多いと番号を出さない */
const NAMED = 30;
const HEAD = 22;

/** 組の値。1 つも送っていない組と、1 つも受領していない組のホップ数は null */
export function cellValue(p: PairStats, i: number, metric: Metric): number | null {
  if (metric === 'loss') return p.sent[i] ? 1 - p.ok[i] / p.sent[i] : null;
  return p.ok[i] ? p.hops[i] / p.ok[i] : null;
}

/** 最も届きにくい組 */
export function worst(p: PairStats, n: number): { cell: Cell; loss: number } {
  let loss = -1,
    at = 0;
  for (let i = 0; i < n * n; i++) {
    const v = cellValue(p, i, 'loss');
    if (v !== null && v > loss) {
      loss = v;
      at = i;
    }
  }
  return { cell: [Math.floor(at / n), at % n], loss };
}

/** 組の半分以上が、計算の誤差の範囲で最も届きにくい組と並ぶか。loss は最も届きにくい組の消失率 */
export function even(p: PairStats, n: number, loss: number): boolean {
  let same = 0;
  for (let i = 0; i < n * n; i++) {
    const v = cellValue(p, i, 'loss');
    if (v !== null && v >= loss - 5 * Math.sqrt((loss * (1 - loss)) / p.sent[i])) same++;
  }
  return same >= (n * (n - 1)) / 2;
}

/** 色の目盛りの上端。きりのよい値へ切り上げる */
export function scaleMax(p: PairStats, metric: Metric): number {
  let m = 0;
  for (let i = 0; i < p.sent.length; i++) m = Math.max(m, cellValue(p, i, metric) ?? 0);
  return metric === 'loss' ? Math.max(0.2, Math.ceil(m * 10 - 1e-9) / 10) : Math.max(1, Math.ceil(m));
}

export class Matrix {
  private n = 1;

  constructor(readonly cv: HTMLCanvasElement) {}

  /** 見出しの幅と 1 マスの大きさ [px] */
  private grid(): [head: number, size: number] {
    const head = this.n > NAMED ? 0 : HEAD;
    return [head, (this.cv.clientWidth - head) / this.n];
  }

  /** 値の割合（0〜1）の色 */
  private colors(): (t: number) => string {
    const css = cssVars(),
      lo = parseRgb(css('--nt-lo')),
      hi = parseRgb(css('--nt-hi'));
    return (t) => mixRgb(lo, hi, clamp(t, 0, 1));
  }
  gradient(): string {
    const col = this.colors();
    return `linear-gradient(90deg,${[0, 0.25, 0.5, 0.75, 1].map(col).join(',')})`;
  }

  clear(): void {
    this.cv.getContext('2d')?.clearRect(0, 0, this.cv.width, this.cv.height);
  }

  draw(p: PairStats, n: number, metric: Metric, max: number, cell: Cell | null): void {
    this.n = n;
    const w = this.cv.clientWidth,
      g = w ? fitContext(this.cv, w, w, pixelRatio(2)) : null;
    if (!g) return;
    const css = cssVars(),
      col = this.colors(),
      [head, z] = this.grid(),
      gap = n > NAMED ? 0.25 : 0.75;
    g.clearRect(0, 0, w, w);
    g.font = `500 ${Math.min(10.5, z * 0.62)}px ${css('--mono')}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = css('--ink-3');
    if (head)
      for (let i = 0; i < n; i++) {
        g.fillText(String(i), head + (i + 0.5) * z, head / 2);
        g.fillText(String(i), head / 2, head + (i + 0.5) * z);
      }
    g.strokeStyle = css('--line');
    g.lineWidth = 1;
    for (let s = 0; s < n; s++)
      for (let d = 0; d < n; d++) {
        if (s === d) continue;
        const v = cellValue(p, s * n + d, metric),
          x = head + d * z,
          y = head + s * z;
        if (v === null) g.strokeRect(x + 1.5, y + 1.5, z - 3, z - 3);
        else {
          g.fillStyle = col(v / max);
          g.fillRect(x + gap, y + gap, z - 2 * gap, z - 2 * gap);
        }
      }
    if (cell) {
      g.strokeStyle = css('--accent');
      g.lineWidth = 2;
      g.strokeRect(head + cell[1] * z, head + cell[0] * z, z, z);
    }
  }

  /** 画面の位置にある組 */
  at(e: MouseEvent): Cell | null {
    const r = this.cv.getBoundingClientRect(),
      [head, z] = this.grid(),
      d = Math.floor((e.clientX - r.left - head) / z),
      s = Math.floor((e.clientY - r.top - head) / z);
    return s >= 0 && d >= 0 && s < this.n && d < this.n && s !== d ? [s, d] : null;
  }
}
