/** 波長ごとの強さの棒グラフ */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';

/** 縦の倍率。いちばん長い棒が上端を越えない、きりのよい倍率 */
export function zoom(v: readonly number[]): number {
  const m = Math.max(...v, 1e-9);
  return [1000, 500, 200, 100, 50, 20, 10, 5, 2].find((z) => z * m <= 1) ?? 1;
}
/** v は 0〜1。ref は比べる相手で、灰色で後ろに描く。目盛りは波長 [nm] */
export function drawBars(
  cv: HTMLCanvasElement,
  v: readonly number[],
  ref: readonly number[],
  lam: readonly number[],
  colors: readonly string[],
): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  const ink = getComputedStyle(cv).color,
    base = h - 15,
    bw = w / lam.length,
    last = lam.length - 1;
  g.clearRect(0, 0, w, h);
  g.font = '500 11px "Fira Mono",ui-monospace,monospace';
  lam.forEach((l, i) => {
    const x = i * bw,
      y = Math.max(0, Math.min(1, v[i])) * (base - 4),
      z = Math.min(1, ref[i]) * (base - 4);
    g.globalAlpha = 0.18;
    g.fillStyle = ink;
    g.fillRect(x + 1, base - z, bw - 2, z);
    g.globalAlpha = 1;
    g.fillStyle = colors[i];
    g.fillRect(x + 1, base - y, bw - 2, y);
    if (i && i !== last && l !== 550) return;
    g.fillStyle = ink;
    g.textAlign = i ? (i === last ? 'right' : 'center') : 'left';
    g.fillText(i === last && w > 150 ? `${l} nm` : String(l), i ? (i === last ? x + bw : x + bw / 2) : x, h - 2);
  });
  g.globalAlpha = 0.5;
  g.fillStyle = ink;
  g.fillRect(0, base, w, 1);
  g.globalAlpha = 1;
}
