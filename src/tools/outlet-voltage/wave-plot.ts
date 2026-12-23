/** テスタの 2 本の棒の間の電圧の波形。右端が今で、できごとの縦線を重ねる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import type { System } from './supply';
import type { Trace } from './trace';

/** 余白 [px]: 左に電圧の目盛り、下に時刻 */
const LEFT = 44;
const RIGHT = 12;
const TOP = 12;
const FOOT = 24;
/** できごとの名前が重ならないように段をずらす間隔と、行の高さ [px] */
const NAME_W = 120;
const NAME_H = 17;

/** 縦軸の上端と目盛り [V]。目盛りは、活線と中性線の間・活線どうしの間の波形の山の高さ */
function scaleOf({ nominal, line }: System): { top: number; ticks: number[] } {
  const a = Math.round(nominal * Math.SQRT2),
    b = Math.round(line * Math.SQRT2);
  return { top: b * 1.16, ticks: [-b, -a, 0, a, b] };
}

export function drawWave(cv: HTMLCanvasElement, s: System, trace: Trace, now: number): void {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    g = W && H ? fitContext(cv, W, H, pixelRatio(2)) : null;
  if (!g) return;
  const css = cssVars(cv),
    ink3 = css('--ink-3'),
    color = css('--ov-l1'),
    screen = css('--screen'),
    font = (px: number, w = 400) => `${w} ${px}px ${css('--sans')}`,
    right = W - RIGHT,
    bottom = H - FOOT,
    mid = (TOP + bottom) / 2,
    { top, ticks } = scaleOf(s),
    span = trace.cycles * 2 * Math.PI,
    X = (th: number): number => right - ((now - th) / span) * (right - LEFT),
    Y = (v: number): number => mid - (v / top) * (mid - TOP),
    line = (x0: number, y0: number, x1: number, y1: number) => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
  g.clearRect(0, 0, W, H);
  g.lineWidth = 1;
  g.font = font(11);
  g.fillStyle = ink3;
  g.textAlign = 'right';
  for (const v of ticks) {
    g.strokeStyle = css(v ? '--grid' : '--grid-2');
    line(LEFT, Y(v), right, Y(v));
    g.fillText(`${v < 0 ? '−' : ''}${Math.abs(v)}`, LEFT - 6, Y(v) + 4);
  }
  g.fillText('V', LEFT - 6, TOP + 2);
  /* 半周期ごとの縦線と、1 周期ごとの時刻 */
  g.strokeStyle = css('--grid');
  for (let k = 0; k <= trace.cycles * 2; k++) {
    const x = right - (k / (trace.cycles * 2)) * (right - LEFT);
    line(x, TOP, x, bottom);
    if (k % 2 || x < LEFT + 20) continue;
    g.textAlign = k ? 'center' : 'right';
    g.fillText(k ? `−${Math.round((k / 2 / s.hz) * 1000)} ms` : '今', k ? x : x - 3, bottom + 15);
  }

  const { samples, marks } = trace;
  if (samples.length) {
    const curve = () => {
      for (const q of samples) g.lineTo(X(q.th), Y(q.v));
    };
    g.beginPath();
    g.moveTo(X(samples[0].th), Y(0));
    curve();
    g.lineTo(X(samples[samples.length - 1].th), Y(0));
    g.globalAlpha = 0.12;
    g.fillStyle = color;
    g.fill();
    g.globalAlpha = 1;
    g.beginPath();
    curve();
    g.strokeStyle = color;
    g.lineWidth = 2.4;
    g.lineJoin = 'round';
    g.stroke();
  }

  g.strokeStyle = css('--warn');
  g.lineWidth = 1.5;
  g.setLineDash([4, 3]);
  for (const m of marks) if (X(m.th) > LEFT) line(X(m.th), TOP, X(m.th), bottom);
  g.setLineDash([]);
  g.font = font(12, 700);
  let before = Number.NEGATIVE_INFINITY,
    row = 0;
  for (const m of marks) {
    const x = X(m.th),
      flip = x > right - NAME_W;
    row = x - before < NAME_W + 10 ? row + 1 : 0;
    before = x;
    if (x <= LEFT + 4) continue;
    g.textAlign = flip ? 'right' : 'left';
    const at = [m.name, x + (flip ? -5 : 5), TOP + 13 + (row % 4) * NAME_H] as const;
    g.lineWidth = 4;
    g.strokeStyle = screen;
    g.strokeText(...at);
    g.fillStyle = css('--warn');
    g.fillText(...at);
  }

  const last = samples.at(-1);
  if (!last) return;
  g.beginPath();
  g.arc(right, Y(last.v), 5, 0, 2 * Math.PI);
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = screen;
  g.lineWidth = 2;
  g.stroke();
}
