/** 噴出の記録。水の柱の高さと水面を時刻ごとに記録し、折れ線と柱で描く */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { gapWords } from './cases';
import { DEPTH } from './conduit';
import type { Geyser } from './model';

/** 表示する長さの下限 [s] */
const SPAN = 4 * 3600;
/** しぶきの柱の高さ [m] と、しぶきとみなす時間 [s] */
const SPLASH = 4,
  SPLASH_S = 6;
/** 縦軸の上の端 [m] と、間隔を書く高さ [m] */
const TOP = 60,
  GAP_AT = 34;
const TICKS = [1800, 3600, 7200, 14400, 21600, 43200, 86400] as const;

interface Sample {
  t: number;
  /** 地表より上に出た水の高さ [m] */
  height: number;
  level: number;
}

export class EruptionLog {
  private samples: Sample[] = [];
  span = SPAN;

  /** every は記録する間隔 [s] */
  constructor(private readonly every: number) {}

  /** 噴出の間隔 gap [s] に合わせて、表示する長さを決める */
  fit(gap: number): void {
    this.span = Math.max(SPAN, Math.ceil((gap * 2.4) / 3600) * 3600);
  }

  push(g: Geyser): void {
    const height = g.phase === 'erupt' ? g.height : g.t - g.splashAt < SPLASH_S ? SPLASH : 0,
      last = this.samples.at(-1);
    if (last && g.t - last.t < this.every) {
      last.height = Math.max(last.height, height);
      return;
    }
    this.samples.push({ t: g.t, height, level: Math.min(DEPTH, g.level) });
    if (this.samples.length > 4000) this.samples.splice(0, 1000);
  }

  draw(canvas: HTMLCanvasElement, g: Geyser): void {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      c = fitContext(canvas, w, h, pixelRatio(2));
    if (!c || w < 80) return;
    const css = cssVars(),
      sans = css('--sans'),
      L = 40,
      R = w - 10,
      T = 8,
      B = h - 20,
      { span } = this,
      t1 = Math.max(span, g.t),
      t0 = t1 - span,
      x = (t: number): number => L + ((t - t0) / span) * (R - L),
      y = (v: number): number => T + ((TOP - v) / (TOP + DEPTH)) * (B - T),
      line = (x0: number, y0: number, x1: number, y1: number): void => {
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
      };
    c.clearRect(0, 0, w, h);
    c.fillStyle = css('--inset');
    c.fillRect(L, T, R - L, B - T);
    c.font = `11px ${css('--mono')}`;
    c.strokeStyle = css('--line');
    c.fillStyle = css('--ink-3');
    c.textBaseline = 'middle';
    c.textAlign = 'right';
    for (const v of [50, 25, 0, -DEPTH]) {
      line(L, y(v), R, y(v));
      c.fillText(String(v).replace('-', '−'), L - 6, y(v));
    }
    c.textAlign = 'center';
    c.textBaseline = 'top';
    const tick = TICKS.find((k) => (span / k) * 58 < R - L) ?? 86400;
    for (let m = Math.ceil(t0 / tick) * tick; m <= t1; m += tick)
      c.fillText(`${Math.floor(m / 3600)}:${m % 3600 ? '30' : '00'}`, Math.min(R - 12, x(m)), B + 5);

    const list = this.samples.filter((s) => s.t >= t0 - 60);
    c.save();
    c.beginPath();
    c.rect(L, T, R - L, B - T);
    c.clip();
    if (list.length) {
      const surface = new Path2D();
      list.forEach((s, i) => {
        if (i) surface.lineTo(x(s.t), y(-s.level));
        else surface.moveTo(x(s.t), y(-s.level));
      });
      const water = new Path2D(surface);
      water.lineTo(x(list[list.length - 1].t), y(-DEPTH));
      water.lineTo(x(list[0].t), y(-DEPTH));
      c.fillStyle = css('--fill');
      c.fill(water);
      c.strokeStyle = css('--ch2');
      c.lineWidth = 1.5;
      c.stroke(surface);
    }
    c.fillStyle = css('--accent');
    const wide = Math.max(1.5, (9 / span) * (R - L));
    for (const s of list) if (s.height > 0) c.fillRect(x(s.t), y(s.height), wide, y(0) - y(s.height));
    c.restore();

    c.font = `700 11px ${sans}`;
    c.textBaseline = 'bottom';
    c.fillStyle = css('--ink-2');
    c.strokeStyle = css('--line-2');
    c.lineWidth = 1;
    g.eruptions.forEach((e, i) => {
      const last = g.eruptions[i - 1];
      if (!last || last.at <= t0) return;
      const a = x(last.at + last.length),
        b = x(e.at);
      line(a + 4, y(GAP_AT), b - 4, y(GAP_AT));
      if (b - a > 44) c.fillText(gapWords(e.gap / 60), (a + b) / 2, y(GAP_AT + 1));
    });
  }
}
