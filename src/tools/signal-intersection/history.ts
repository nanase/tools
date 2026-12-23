/** 道ごとの、待っている車の台数の折れ線。直近 5 分で、車が進める信号の間を下の線の色で示す */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { ARM_NAMES } from './params';
import type { Scenario } from './scenario';
import { KEEP_S, type Sample } from './traffic';

const LEFT = 34;
const RIGHT = 44;
const FOOT = 24;
const STEP = 10;
const NARROW = 480;

export function drawHistory(cv: HTMLCanvasElement, { traffic, base, changed }: Scenario): void {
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
    ghost = base?.samples ?? [],
    top = Math.max(STEP, Math.ceil(Math.max(0, ...[...samples, ...ghost].flatMap((s) => s.queue)) / STEP) * STEP),
    row = (H - FOOT) / ARM_NAMES.length,
    X = (t: number): number => LEFT + ((t - now + KEEP_S) / KEEP_S) * (W - LEFT - RIGHT);
  g.clearRect(0, 0, W, H);
  g.textBaseline = 'middle';
  ARM_NAMES.forEach((name, i) => {
    const y1 = (i + 1) * row - 5,
      y0 = i * row + 8,
      Y = (v: number): number => y1 - (Math.min(v, top) / top) * (y1 - y0),
      path = (list: readonly Sample[]): void => {
        for (const s of list) g.lineTo(X(s.t), Y(s.queue[i]));
      },
      last = traffic.queue(i);
    g.strokeStyle = css('--line');
    g.lineWidth = 1;
    g.beginPath();
    for (const v of [0, top]) {
      g.moveTo(LEFT, Math.round(Y(v)) + 0.5);
      g.lineTo(W - RIGHT, Math.round(Y(v)) + 0.5);
    }
    g.stroke();
    /* 青の間 */
    g.fillStyle = css('--sig-g');
    for (let k = 0; k < samples.length; ) {
      if (!samples[k].open[i % 2]) {
        k++;
        continue;
      }
      let e = k;
      while (e < samples.length && samples[e].open[i % 2]) e++;
      const a = X(samples[k].t),
        b = X(samples[Math.min(e, samples.length - 1)].t);
      g.fillRect(a, y1 + 1, Math.max(1, b - a), 3);
      g.globalAlpha = 0.1;
      g.fillRect(a, y0, Math.max(1, b - a), y1 - y0);
      g.globalAlpha = 1;
      k = e;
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
    if (samples.length > 1) {
      g.beginPath();
      path(samples);
      g.strokeStyle = css('--ch2');
      g.lineWidth = 2;
      g.lineJoin = 'round';
      g.stroke();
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
  if (changed !== null && changed > now - KEEP_S) {
    const x = X(changed),
      flip = x > W - RIGHT - 60;
    g.strokeStyle = ink;
    g.fillStyle = ink;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, 2);
    g.lineTo(x, H - FOOT);
    g.stroke();
    g.font = `700 12px ${sans}`;
    g.textAlign = flip ? 'right' : 'left';
    g.fillText('変更', x + (flip ? -5 : 5), 8);
  }
  g.font = `11px ${sans}`;
  g.fillStyle = ink3;
  g.textAlign = 'center';
  const min = KEEP_S / 60;
  for (let k = 0; k <= min; k++)
    if (W > NARROW || k % 2 === 0) g.fillText(k ? `${k} 分前` : 'いま', X(now - k * 60) + (k === min ? 16 : 0), H - 8);
}
