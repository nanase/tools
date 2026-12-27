/** 「刻んだ音と針が読んだ音」のグラフ。針の下の溝を、図に見えている長さより少し広く切り出す */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { VREF } from './cut';
import { FS, radiusAt, speedAt } from './disc';
import type { Groove, Wall } from './groove';
import { riaa } from './riaa';

/** 再生の補正が落ち着くまで、手前から計算しておくサンプル数 */
const RUN_UP = 1500;
/** 補間のために、グラフの両側に余分に計算するサンプル数 */
const PAD = 12;
/** グラフの時間の幅の上限 [s] */
const WIDEST = 0.006;
/** グラフの左端から針の位置までの割合 */
const AT = 0.25;
const WALLS: readonly Wall[] = [0, 1];

/** 針が拾う音: 針の動きを微分して、再生の補正を掛ける。clean なら、丸みのない針で傷もほこりもない溝を読んだ音 */
export function heard(g: Groove, wall: Wall, t0: number, n: number, clean = false): Float32Array {
  const q = riaa(true),
    out = new Float32Array(n),
    sign = wall ? -1 : 1;
  let last = g.trace(wall, t0 - (RUN_UP + 1) / FS, clean),
    x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = -RUN_UP; i < n; i++) {
    const h = g.trace(wall, t0 + i / FS, clean),
      x = (sign * (h - last) * FS) / VREF,
      y = q[0] * x + q[1] * x1 + q[2] * x2 - q[3] * y1 - q[4] * y2;
    last = h;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    if (i >= 0) out[i] = y;
  }
  return out;
}
/** 刻んだ音に対する、針が読んだ音のずれ（実効値の比） */
export function gapOf(cut: readonly Float32Array[], read: readonly Float32Array[]): number {
  let e = 0,
    p = 0;
  cut.forEach((c, k) => {
    for (let i = PAD; i < c.length - PAD; i++) {
      e += (read[k][i] - c[i]) ** 2;
      p += c[i] * c[i];
    }
  });
  return Math.sqrt(e / Math.max(p, 1e-6));
}
/** サンプルの間の値（窓付きの sinc）。山の高さを正しく出す */
function between(a: Float32Array, x: number): number {
  const i = Math.floor(x),
    f = x - i,
    at = (k: number): number => a[Math.max(0, Math.min(a.length - 1, k))];
  if (f < 1e-6) return at(i);
  let s = 0;
  for (let k = -9; k <= 10; k++) {
    const d = f - k;
    s += (at(i + k) * Math.sin(Math.PI * d) * Math.cos((Math.PI * d) / 21)) / (Math.PI * d);
  }
  return s;
}

export interface WaveShot {
  /** 針の下の溝の時刻 [s] */
  t: number;
  /** 溝の図で、溝に沿って見えている長さ [µm] */
  span: number;
  /** 盤の速さ（33 1/3 回転で 1） */
  rate: number;
}
/** グラフを描き、ずれを返す。shot が null なら案内だけを出す */
export function drawWaves(cv: HTMLCanvasElement, g: Groove, shot: WaveShot | null): number | null {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    c = W && H ? fitContext(cv, W, H, pixelRatio(2)) : null;
  if (!c) return null;
  const css = getComputedStyle(cv),
    col = (k: string): string => css.getPropertyValue(k),
    font = (px: number, bold = false): string => `${bold ? '700 ' : ''}${px}px ${col('--sans')}`;
  c.clearRect(0, 0, W, H);
  if (!shot) {
    c.fillStyle = col('--ink-3');
    c.font = font(13);
    c.textAlign = 'center';
    c.fillText('針を下ろすと波形を表示します', W / 2, H / 2);
    return null;
  }
  const { t } = shot,
    x0 = 34,
    w = W - x0 - 14,
    width = Math.min(WIDEST, (shot.span * 3.2) / speedAt(radiusAt(t))),
    t0 = Math.floor((t - width * AT) * FS) / FS,
    n = Math.ceil(width * FS) + 2,
    cut = WALLS.map((k) => heard(g, k, t0 - PAD / FS, n + 2 * PAD, true)),
    read = WALLS.map((k) => heard(g, k, t0 - PAD / FS, n + 2 * PAD)),
    top = cut.reduce((m, a) => a.reduce((q, v) => Math.max(q, Math.abs(v)), m), 0.02),
    off = (t - t0) * FS,
    line = (a: Float32Array, cy: number, color: string, px: number): void => {
      c.strokeStyle = color;
      c.lineWidth = px;
      c.beginPath();
      for (let i = 0; i < (n + 2) * 6; i++)
        c.lineTo(x0 + ((i / 6 - off) / (width * FS)) * w + w * AT, cy - (between(a, PAD + i / 6) / top) * H * 0.2);
      c.stroke();
    };
  c.lineJoin = 'round';
  for (const k of WALLS) {
    const cy = H * (k ? 0.73 : 0.27),
      color = col(k ? '--ch2' : '--ch1');
    c.strokeStyle = col('--grid');
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x0, cy);
    c.lineTo(x0 + w, cy);
    c.stroke();
    c.fillStyle = color;
    c.font = font(14, true);
    c.fillText(k ? 'R' : 'L', 13, cy + 5);
    c.save();
    c.beginPath();
    c.rect(x0, k ? H / 2 : 0, w, H / 2);
    c.clip();
    c.globalAlpha = 0.5;
    line(cut[k], cy, col('--ink-3'), 5);
    c.globalAlpha = 1;
    line(read[k], cy, color, 2);
    c.restore();
  }
  const nx = x0 + w * AT,
    speed = Math.abs(shot.rate) > 0.2 ? Math.abs(shot.rate) : 1;
  c.strokeStyle = col('--ink-3');
  c.lineWidth = 1;
  c.setLineDash([4, 4]);
  c.beginPath();
  c.moveTo(nx, 20);
  c.lineTo(nx, H - 6);
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = col('--ink-2');
  c.font = font(12);
  c.textAlign = 'center';
  c.fillText('針', nx, 14);
  c.textAlign = 'right';
  c.fillText(`横幅 ${((width * 1000) / speed).toFixed(1)} ms`, W - 14, 14);
  return gapOf(cut, read);
}
