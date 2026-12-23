/** LED の電圧と電流のグラフ。選んだ種類の曲線を濃く、ほかの見える光の曲線を薄く引き、今の点を打つ */
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';
import { currentAt, type Point, voltsAt } from './circuit';
import { disc, label, line, open } from './draw';
import { css, hue, KINDS, type Kind, kindOf } from './kinds';

const V_MAX = 5,
  MA_MAX = 40;
/** 曲線を引く電圧の刻み [V] */
const STEP = 0.02;
/** 線の名前を書く高さ [mA] */
const NAME_MA = 34;
export const milliamps = (i: number): string =>
  i < 1e-6
    ? '0 mA'
    : i < 1e-3
      ? `${Number((i * 1e6).toPrecision(2))} µA`
      : `${Number((i * 1e3).toPrecision(3)).toLocaleString('en-US')} mA`;

/** now が null なら、今の点を打たない */
export function drawIv(cv: HTMLCanvasElement, kind: Kind, now: Point | null): void {
  const o = open(cv);
  if (!o) return;
  const { g, w, h } = o,
    c = cssVars(),
    ink = c('--screen-ink'),
    back = c('--screen'),
    left = 40,
    right = w - 14,
    top = 26,
    bottom = h - 38,
    X = (v: number): number => left + (v / V_MAX) * (right - left),
    Y = (mA: number): number => bottom - (mA / MA_MAX) * (bottom - top);
  g.clearRect(0, 0, w, h);
  g.lineWidth = 1;
  g.strokeStyle = c('--grid');
  for (let v = 0; v <= V_MAX; v++) {
    line(g, [X(v), top], [X(v), bottom]);
    label(g, String(v), X(v), bottom + 16, { size: 12, color: ink, align: 'center' });
  }
  for (let m = 0; m <= MA_MAX; m += 10) {
    line(g, [left, Y(m)], [right, Y(m)]);
    label(g, String(m), left - 7, Y(m) + 4, { size: 12, color: ink, align: 'right' });
  }
  label(g, '電圧（V）', (left + right) / 2, h - 6, { size: 12, color: ink, align: 'center' });
  label(g, '電流（mA）', 8, 15, { size: 12, color: ink });
  /* 色は、文字の色を混ぜて地の上で見えるようにする（明るいテーマでは暗く、暗いテーマでは明るくなる） */
  const tint = (k: Kind): string => `color-mix(in srgb, ${css(hue(k))} ${k.nm < 490 ? 60 : 76}%, ${c('--ink')})`;
  g.save();
  g.beginPath();
  g.rect(left, top, right - left, bottom - top);
  g.clip();
  for (const k of [...KINDS.filter((q) => q !== kind && q.visible), kind]) {
    g.globalAlpha = k === kind ? 1 : 0.35;
    g.strokeStyle = tint(k);
    g.lineWidth = k === kind ? 3.5 : 1.6;
    g.beginPath();
    for (let v = 0; v <= V_MAX; v += STEP) {
      const y = currentAt(k, v) * 1000;
      g.lineTo(X(v), Y(y));
      if (y > MA_MAX * 1.5) break;
    }
    g.stroke();
  }
  g.restore();
  /* 線の名前。緑と青はほぼ同じ線、赤と黄も近いので、まとめて書く */
  for (const [name, id, side] of [
    ['赤・黄', 'r', 1],
    ['緑・青', 'g', kind.id === 'uv' ? -1 : 1],
    ...(kind.visible ? [] : [[kind.name, kind.id, 1] as const]),
  ] as const)
    label(g, name, X(voltsAt(kindOf(id), NAME_MA / 1000)) + side * 12, Y(NAME_MA) + 4, {
      size: 12,
      bold: name.includes(kind.name),
      color: ink,
      align: side > 0 ? 'left' : 'right',
      halo: back,
    });
  if (!now) return;
  const mA = now.i * 1000,
    x = X(Math.min(now.v, V_MAX));
  disc(g, x, Y(Math.min(mA, MA_MAX)), 7);
  g.fillStyle = c('--ink');
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = back;
  g.stroke();
  if (mA > MA_MAX)
    label(g, `↑ ${milliamps(now.i)}`, clamp(x, 120, w - 50), 15, {
      size: 13,
      bold: true,
      color: c('--ink'),
      align: 'center',
      halo: back,
    });
}
