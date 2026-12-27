/** 曲の譜面・波形・倍音の図 */
import { COL, clearedSurface } from '@lib/gfx/wave-canvas';
import { LENGTH, type Song } from './songs';

/** 1 周期の波形 y を、左端 x0・幅 w・中心の高さ cy・振れ幅 a で cyc 周期分たどる。急な飛びは縦の線にする */
function trace(
  g: CanvasRenderingContext2D,
  y: ArrayLike<number>,
  x0: number,
  w: number,
  cy: number,
  a: number,
  cyc: number,
  ph: number,
): void {
  const n = Math.max(24, Math.ceil(w));
  let last = Number.NaN;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const v = y[Math.floor(((ph + (i / n) * cyc) % 1) * y.length)],
      x = x0 + (i / n) * w;
    if (Math.abs(v - last) > 0.42) g.lineTo(x, cy - last * a);
    if (i) g.lineTo(x, cy - v * a);
    else g.moveTo(x, cy - v * a);
    last = v;
  }
  g.stroke();
}
function hline(g: CanvasRenderingContext2D, x0: number, x1: number, y: number): void {
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x0, Math.round(y) + 0.5);
  g.lineTo(x1, Math.round(y) + 0.5);
  g.stroke();
}

export interface ScoreView {
  beat: number;
  playing: boolean;
  /** このパートだけを濃く描く。null なら全部 */
  only: number | null;
  colors: readonly string[];
  /** パート c の、拍 b での波形 */
  waveAt(c: number, b: number): ArrayLike<number>;
  /** 4 拍ごとの見出し。color がなければ薄い字 */
  head(b: number): { text: string; color?: string };
}
/** 見出しの間隔 [拍] */
const HEAD = 4,
  HEAD_H = 24;
/** 曲の音符を、選んだ波形の形で描く */
export function drawScore(cv: HTMLCanvasElement, song: Song, v: ScoreView): void {
  const s = clearedSurface(cv);
  if (!s) return;
  const { g, w, h } = s,
    page = w < 620 ? LENGTH / 4 : LENGTH / 2,
    per = w / page,
    b0 = Math.floor(v.beat / page) * page,
    X = (b: number): number => (b - b0) * per,
    pitch = song.notes.map((n) => n.n),
    lo = Math.min(...pitch),
    hi = Math.max(...pitch),
    Y = (n: number): number => HEAD_H + 10 + ((hi - n) / (hi - lo)) * (h - HEAD_H - 24);
  g.lineJoin = 'round';
  g.font = `600 12px ${COL.sans}`;
  g.textBaseline = 'middle';
  for (let b = b0; b < b0 + page; b += 2) {
    const major = b % HEAD === 0;
    g.fillStyle = major ? COL.grid2 : COL.grid;
    g.fillRect(Math.round(X(b)), major ? 0 : HEAD_H, 1, h);
    if (!major) continue;
    const t = v.head(b);
    g.fillStyle = t.color ?? COL.ink3;
    g.fillText(t.text, X(b) + 9, 12);
  }
  for (const n of song.notes) {
    if (n.t + n.d <= b0 || n.t >= b0 + page) continue;
    const now = v.playing && v.beat >= n.t && v.beat < n.t + n.d,
      nw = Math.max(4, n.d * 0.92 * per - 2),
      /* 高い音ほど細かくする。実際の周期の数では多すぎて見えない */
      cyc = Math.max(1, Math.round(Math.min((nw * n.f) / 4200, nw / 9)));
    g.globalAlpha = v.only !== null && n.c !== v.only ? 0.15 : now ? 1 : 0.62;
    g.strokeStyle = v.colors[n.c];
    g.lineWidth = now ? 3 : 1.6;
    trace(g, v.waveAt(n.c, n.t), X(n.t) + 1, nw, Y(n.n), n.c === 1 ? 4.5 : 7, cyc, 0.999);
  }
  g.globalAlpha = 1;
  g.fillStyle = COL.accent;
  g.fillRect(X(v.beat) - 1, 0, 2, h);
}

/** 1 つの音の波形を 40 ms 分描く */
export function drawTone(cv: HTMLCanvasElement, y: ArrayLike<number>, f: number, color: string, on: boolean): void {
  const s = clearedSurface(cv);
  if (!s) return;
  const { g, w, h } = s;
  g.strokeStyle = COL.grid;
  hline(g, 0, w, h / 2);
  g.lineJoin = 'round';
  g.strokeStyle = color;
  g.globalAlpha = on ? 1 : 0.5;
  g.lineWidth = 2.2;
  trace(g, y, 0, w, h / 2, h * 0.3, Math.max(1, Math.min(w / 12, f * 0.04)), 0.95);
  g.globalAlpha = 1;
}

/** 選んだパートの波形を 3 周期分描く */
export function drawWave(cv: HTMLCanvasElement, y: ArrayLike<number>, color: string): void {
  const s = clearedSurface(cv);
  if (!s) return;
  const { g, w, h } = s,
    a = h * 0.38;
  g.strokeStyle = COL.grid;
  for (const v of [-1, 0, 1]) hline(g, 0, w, h / 2 - v * a);
  g.lineJoin = 'round';
  g.strokeStyle = color;
  g.lineWidth = 3;
  trace(g, y, 0, w, h / 2, a, 3, 0.9);
}

/** 倍音の図の下端 [dB] */
const FLOOR = -48;
/** 倍音ごとの大きさを棒グラフで描く。h は振幅で、最も大きい倍音を 0 dB とする */
export function drawHarmonics(cv: HTMLCanvasElement, h: ArrayLike<number>, color: string): void {
  const s = clearedSurface(cv);
  if (!s) return;
  const { g, w } = s,
    left = 34,
    top = 8,
    base = s.h - 20,
    n = w < 420 ? 16 : 24,
    bw = (w - left - 6) / n,
    Y = (db: number): number => top + (db / FLOOR) * (base - top);
  g.font = `11px ${COL.mono}`;
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  g.fillStyle = COL.ink3;
  for (let db = 0; db >= FLOOR; db -= 12) {
    g.strokeStyle = db === FLOOR ? COL.grid2 : COL.grid;
    hline(g, left, w - 4, Y(db));
    g.fillText(db ? `−${-db}` : '0', left - 6, Y(db));
  }
  let peak = 1e-9;
  for (let k = 1; k <= n; k++) peak = Math.max(peak, h[k]);
  g.textAlign = 'center';
  for (let k = 1; k <= n; k++) {
    const db = 20 * Math.log10(h[k] / peak + 1e-9),
      x = left + (k - 1) * bw;
    if (db > FLOOR) {
      g.fillStyle = color;
      g.fillRect(x + bw * 0.2, Y(db), bw * 0.6, base - Y(db));
    }
    if (k === 1 || k % 4 === 0) {
      g.fillStyle = COL.ink3;
      g.fillText(String(k), x + bw / 2, s.h - 9);
    }
  }
}
