/** 入口ごとの、待っている車の台数の折れ線。直近 5 分で、「もしも」がないときの続きを点線で重ねる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { ARM_NAMES } from './params';
import type { Scenario } from './scenario';
import { KEEP_S, type Sample } from './traffic';

/** 余白 [px]: 左に入口の名前と目盛り、右に今の台数、下に時刻 */
const LEFT = 34;
const RIGHT = 52;
const FOOT = 26;
/** 縦の目盛りの刻み [台] */
const STEP = 20;
/** これより狭ければ、時刻の目盛りを 1 つおきにする [px] */
const NARROW = 480;

export function drawHistory(cv: HTMLCanvasElement, { traffic, twin, since }: Scenario): void {
  const W = cv.clientWidth,
    H = cv.clientHeight;
  if (!W || !H) return;
  const g = fitContext(cv, W, H, pixelRatio(2));
  if (!g) return;
  const css = cssVars(),
    ink = css('--ink'),
    ink3 = css('--ink-3'),
    sans = css('--sans'),
    mono = css('--mono'),
    now = traffic.t,
    { samples } = traffic,
    ghost = twin && since !== null ? twin.samples.filter((s) => s.t >= since) : [],
    top = Math.max(STEP, Math.ceil(Math.max(0, ...[...samples, ...ghost].flatMap((s) => s.queue)) / STEP) * STEP),
    row = (H - FOOT) / ARM_NAMES.length,
    X = (t: number): number => LEFT + ((t - now + KEEP_S) / KEEP_S) * (W - LEFT - RIGHT);
  g.clearRect(0, 0, W, H);
  g.textBaseline = 'middle';
  ARM_NAMES.forEach((name, i) => {
    const y1 = (i + 1) * row,
      y0 = i * row + 12,
      Y = (v: number): number => y1 - (Math.min(v, top) / top) * (y1 - y0),
      path = (list: readonly Sample[]): void => {
        for (const s of list) g.lineTo(X(s.t), Y(s.queue[i]));
      },
      last = samples.at(-1)?.queue[i] ?? 0;
    g.strokeStyle = css('--line');
    g.lineWidth = 1;
    g.beginPath();
    for (const v of [0, top]) {
      g.moveTo(LEFT, Math.round(Y(v)) + 0.5);
      g.lineTo(W - RIGHT, Math.round(Y(v)) + 0.5);
    }
    g.stroke();
    if (samples.length > 1) {
      g.beginPath();
      g.moveTo(X(samples[0].t), Y(0));
      path(samples);
      g.lineTo(X(samples[samples.length - 1].t), Y(0));
      g.globalAlpha = 0.12;
      g.fillStyle = css('--ch2');
      g.fill();
      g.globalAlpha = 1;
      g.beginPath();
      path(samples);
      g.strokeStyle = css('--ch2');
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.stroke();
    }
    if (ghost.length > 1) {
      g.beginPath();
      path(ghost);
      g.strokeStyle = ink3;
      g.lineWidth = 1.5;
      g.setLineDash([3, 3]);
      g.stroke();
      g.setLineDash([]);
    }
    g.fillStyle = ink;
    g.textAlign = 'left';
    g.font = `700 13px ${sans}`;
    g.fillText(name, 4, (y0 + y1) / 2);
    g.font = `700 15px ${mono}`;
    g.fillText(String(last), W - RIGHT + 8, Y(last));
    g.fillStyle = ink3;
    g.textAlign = 'right';
    g.font = `10px ${mono}`;
    g.fillText(String(top), LEFT - 4, Y(top));
  });
  if (since !== null && since > now - KEEP_S) {
    const x = X(since),
      flip = x > W - RIGHT - 60;
    g.strokeStyle = css('--warn');
    g.fillStyle = css('--warn');
    g.lineWidth = 1.5;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(x, 4);
    g.lineTo(x, H - FOOT);
    g.stroke();
    g.setLineDash([]);
    g.font = `700 12px ${sans}`;
    g.textAlign = flip ? 'right' : 'left';
    g.fillText('もしも', x + (flip ? -5 : 5), 6);
  }
  g.font = `11px ${sans}`;
  g.fillStyle = ink3;
  g.textAlign = 'center';
  const min = KEEP_S / 60;
  for (let k = 0; k <= min; k++)
    if (W > NARROW || k % 2 === 0) g.fillText(k ? `${k} 分前` : 'いま', X(now - k * 60) + (k === min ? 16 : 0), H - 9);
}
