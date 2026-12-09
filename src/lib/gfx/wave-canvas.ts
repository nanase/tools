/** 図（canvas）の共通の部品: 色の読み込み・描く面・軸のラベル・波形の全体。PCM・MP3・ADPCM など波形を描くページで共有する。色はサイトの変数から読む */

import { mod } from '@lib/num/mod';
import { cssVars } from '../ui/theme';
import { fitContext, pixelRatio } from './canvas';

export interface Col {
  screen: string;
  grid: string;
  grid2: string;
  ink: string;
  ink2: string;
  ink3: string;
  ch1: string;
  ch2: string;
  err: string;
  accent: string;
  mono: string;
  sans: string;
}
export const COL: Col = {
  screen: '',
  grid: '',
  grid2: '',
  ink: '',
  ink2: '',
  ink3: '',
  ch1: '',
  ch2: '',
  err: '',
  accent: '',
  mono: 'monospace',
  sans: 'sans-serif',
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  COL.screen = v('--screen');
  COL.grid = v('--grid');
  COL.grid2 = v('--grid-2');
  COL.ink = v('--ink');
  COL.ink2 = v('--ink-2');
  COL.ink3 = v('--ink-3');
  COL.ch1 = v('--ch1');
  COL.ch2 = v('--ch2');
  COL.err = v('--pcm-e');
  COL.accent = v('--accent');
  COL.mono = v('--mono');
  COL.sans = v('--sans');
}

/** 描く面を用意する（CSS の大きさに合わせる）。隠れていれば null */
export function surface(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const r = c.getBoundingClientRect(),
    d = pixelRatio(2);
  if (!Math.round(r.width * d) || !Math.round(r.height * d)) return null;
  const g = fitContext(c, r.width, r.height, d);
  return g && { g, w: r.width, h: r.height };
}
/** surface() に続けて全体を消す */
export function clearedSurface(c: HTMLCanvasElement): ReturnType<typeof surface> {
  const a = surface(c);
  a?.g.clearRect(0, 0, a.w, a.h);
  return a;
}

/** 上向きに 0 を横切る時刻 [s]（周期の音で図が止まって見えるように合わせる） */
export function trigger(x: ArrayLike<number>, F: number, t: number): number {
  const n = x.length,
    i = Math.floor(t * F);
  for (let j = 0; j < F / 30; j++) {
    const a = x[(i + j) % n],
      b = x[(i + j + 1) % n];
    if (a <= 0 && b > 0) return ((i + j) % n) / F;
  }
  return i / F;
}
/** 列 x を時刻 t で読む（線形補間、端はくり返す） */
export const readAt = (x: ArrayLike<number>, F: number, t: number): number => {
  const q = t * F,
    j = Math.floor(q),
    f = q - j,
    n = x.length;
  return x[mod(j, n)] * (1 - f) + x[mod(j + 1, n)] * f;
};

export const yAxisLabel = (g: CanvasRenderingContext2D, x: number, y: number, t: string): void => {
  g.save();
  g.translate(x, y);
  g.rotate(-Math.PI / 2);
  g.font = `12px ${COL.sans}`;
  g.fillStyle = COL.ink2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(t, 0, 0);
  g.restore();
};
export const timeLabel = (g: CanvasRenderingContext2D, x: number, y: number, ms: number): void => {
  g.font = `12px ${COL.sans}`;
  g.fillStyle = COL.ink2;
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  g.fillText(`時間 → ${ms} ms`, x, y);
};

/** 波形の全体（再生の位置の欄） */
export function drawOverview(c: HTMLCanvasElement, x: ArrayLike<number>, col: string): void {
  const a = surface(c);
  if (!a) return;
  const { g, w: W, h: H } = a,
    st = x.length / W,
    gain = 0.45 * H,
    hop = Math.max(1, Math.floor(st / 64));
  g.clearRect(0, 0, W, H);
  g.fillStyle = col;
  for (let px = 0; px < W; px++) {
    let lo = 0,
      hi = 0;
    const i1 = Math.floor((px + 1) * st);
    for (let i = Math.floor(px * st); i < i1; i += hop) {
      const v = x[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const y0 = H / 2 - Math.min(1, hi) * gain,
      y1 = H / 2 - Math.max(-1, lo) * gain;
    g.fillRect(px, y0, 1, Math.max(1, y1 - y0));
  }
}
