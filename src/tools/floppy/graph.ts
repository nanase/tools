/** ヘッドの位置と時間のグラフ。横が時間、縦がヘッドのあるトラックで、動作の種類ごとに色を分ける */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { TRACKS } from './disk-format';
import { KINDS, type Plan } from './plan';

const PAD = { left: 60, right: 12, top: 10, bottom: 24 } as const;
const COLOR = Object.fromEntries(KINDS.map((k) => [k.id, k.color]));
const TICKS = [0.1, 0.2, 0.5, 1, 2, 5, 10];

type G = CanvasRenderingContext2D;
const css = cssVars();
const xOf = (plan: Plan, w: number, ms: number): number => PAD.left + ((w - PAD.right - PAD.left) * ms) / plan.total;

/** 時刻の線のほかは、大きさ・例・色が変わったときだけ描き直す（ディスク全体の例では 5,900 本の線になる） */
const base = document.createElement('canvas');
let drawn: { key: string; plan: Plan } | null = null;

export function drawGraph(cv: HTMLCanvasElement, plan: Plan, t: number): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    d = pixelRatio(2),
    g = w ? fitContext(cv, w, h, d) : null;
  if (!g) return;
  const key = [w, h, d, css('--screen-ink'), css('--grid')].join();
  if (drawn?.key !== key || drawn.plan !== plan) {
    const b = fitContext(base, w, h, d);
    if (!b) return;
    drawPlan(b, plan, w, h);
    drawn = { key, plan };
  }
  g.clearRect(0, 0, w, h);
  g.drawImage(base, 0, 0, w, h);
  const x = xOf(plan, w, t);
  g.strokeStyle = css('--ink');
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x, PAD.top - 4);
  g.lineTo(x, h - PAD.bottom + 2);
  g.stroke();
}

function drawPlan(g: G, plan: Plan, w: number, h: number): void {
  const right = w - PAD.right,
    bottom = h - PAD.bottom,
    X = (ms: number): number => xOf(plan, w, ms),
    Y = (track: number): number => PAD.top + ((bottom - PAD.top) * track) / (TRACKS - 1),
    line = (x0: number, y0: number, x1: number, y1: number): void => {
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
  g.clearRect(0, 0, w, h);
  g.font = `11px ${css('--mono')}`;
  g.fillStyle = css('--screen-ink');
  g.strokeStyle = css('--grid');
  g.lineWidth = 1;
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  for (const c of [0, 20, 40, 60, TRACKS - 1]) {
    line(PAD.left, Y(c), right, Y(c));
    g.fillText(String(c), PAD.left - 7, Y(c));
  }
  g.textAlign = 'center';
  const secs = plan.total / 1000,
    step = TICKS.find((q) => secs / q <= (w < 420 ? 5 : 9)) ?? 10;
  for (let i = 0; i * step <= secs; i++) {
    const x = X(i * step * 1000);
    line(x, PAD.top, x, bottom);
    if (x < w - 34) g.fillText(i ? `${Number((i * step).toFixed(1))}` : '0 秒', x, h - PAD.bottom / 2);
  }
  g.save();
  g.translate(13, (PAD.top + bottom) / 2);
  g.rotate(-Math.PI / 2);
  g.font = `11.5px ${css('--sans')}`;
  g.fillText('内側 ← トラック → 外側', 0, 0);
  g.restore();
  for (const s of plan.steps) {
    g.strokeStyle = COLOR[s.kind];
    g.lineWidth = s.kind === 'seek' ? 2 : 6;
    line(X(s.t0), Y(s.from), Math.max(X(s.t1), X(s.t0) + 0.4), Y(s.to));
  }
}
