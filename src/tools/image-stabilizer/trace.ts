/** センサーの上で光の点が動いた跡。補正なしと補正ありを同じ縮尺で重ねる。向きは写真に合わせる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { type Axis2, image, PIXEL_UM } from './shake';
import type { Shoot } from './shoot';

export const OFF = '#ff9646',
  ON = '#5fd2ea';
/** 目盛りの長さ [µm] */
const BARS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
/** 跡を折れ線にする点の数 */
const N = 160;

export function drawTrace(cv: HTMLCanvasElement, s: Shoot, t: number, sans: string): void {
  const [w, h] = [cv.clientWidth, cv.clientHeight],
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  const path = (on: boolean): Axis2[] => Array.from({ length: N + 1 }, (_, i) => image(s.run, s.f, (s.te * i) / N, on)),
    off = path(false),
    fix = path(true),
    [xs, ys] = [0, 1].map((k) => [...off, ...fix].map((p) => p[k])),
    [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)],
    /** 1 mm の画面での長さ */
    k = Math.min((w - 44) / Math.max(0.03, x1 - x0), (h - 58) / Math.max(0.03, y1 - y0)),
    [cx, cy] = [w / 2 + ((x0 + x1) / 2) * k, h / 2 - 4 - ((y0 + y1) / 2) * k];
  g.fillStyle = '#0a0d11';
  g.fillRect(0, 0, w, h);
  /* 画素の格子。細かすぎるときは 10 画素・100 画素ごと */
  const pixel = (PIXEL_UM / 1000) * k,
    gap = ([1, 10, 100].find((n) => n * pixel >= 5) ?? 1000) * pixel;
  g.strokeStyle = 'rgb(255 255 255/.09)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = cx % gap; x < w; x += gap) {
    g.moveTo(x, 0);
    g.lineTo(x, h);
  }
  for (let y = cy % gap; y < h; y += gap) {
    g.moveTo(0, y);
    g.lineTo(w, y);
  }
  g.stroke();
  const n = Math.round(clamp(t / s.te, 0, 1) * N),
    line = (ps: readonly Axis2[], color: string, lw: number): void => {
      const at = ([x, y]: Axis2): Axis2 => [cx - x * k, cy + y * k],
        [ex, ey] = at(ps[n]);
      g.strokeStyle = g.fillStyle = color;
      g.lineWidth = lw;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      for (const p of ps.slice(0, n + 1)) g.lineTo(...at(p));
      g.stroke();
      g.beginPath();
      g.arc(ex, ey, lw * 1.25, 0, 7);
      g.fill();
    };
  g.globalCompositeOperation = 'lighter';
  line(off, s.on ? 'rgb(255 150 70/.5)' : OFF, 3);
  if (s.on) line(fix, ON, 4);
  g.globalCompositeOperation = 'source-over';
  /* 右下の凡例（約 165 px）と目盛りの数値に重ならない長さまで */
  const bar = BARS.findLast((v) => (v / 1000) * k <= Math.min(w * 0.3, w - 232)) ?? BARS[0],
    len = (bar / 1000) * k,
    y = h - 12;
  g.strokeStyle = g.fillStyle = '#e8eef4';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(12, y - 4);
  g.lineTo(12, y);
  g.lineTo(12 + len, y);
  g.lineTo(12 + len, y - 4);
  g.stroke();
  g.font = `500 11.5px ${sans}`;
  g.textBaseline = 'alphabetic';
  g.fillText(bar >= 1000 ? `${bar / 1000} mm` : `${bar} µm`, 18 + len, y + 1);
}
