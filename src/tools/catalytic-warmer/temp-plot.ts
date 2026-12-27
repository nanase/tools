/** 温度の時間変化のグラフ（SVG）。操作した時刻を破線で書き込む */
import { clamp } from '@lib/num/clamp';
import type { Kind } from './balance';
import { f1, label } from './paint';
import type { Mark, Sample, Session } from './session';

const PAD = { l: 40, r: 12, t: 26, b: 24 };
const STEPS = [10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 14400, 21600];
/** 操作の名前を置く段の数 */
const ROWS = 3;
/** 描く点の数の上限 */
const POINTS = 900;

/** 時間の目盛りの間隔 [s] と単位 */
export function timeStep(span: number, W: number): { step: number; unit: number; name: string } {
  const step = STEPS.find((s) => span / s <= Math.max(3, W / 95)) ?? 43200;
  return step < 60
    ? { step, unit: 1, name: '秒' }
    : step < 3600
      ? { step, unit: 60, name: '分' }
      : { step, unit: 3600, name: '時間' };
}

/** 12 px の文字列のおよその幅 [px] */
const textW = (t: string): number => [...t].reduce((w, c) => w + (c > '\u00ff' ? 12 : 7), 0);

/** 続けて行った同じ操作のまとまり。from・to は初めと終わりの時刻 [s]、n は回数 */
export interface MarkGroup {
  name: string;
  from: number;
  to: number;
  n: number;
}
/** 名前が重なるほど近い同じ操作を 1 つにまとめる。scale は 1 秒の幅 [px]、fe は使い捨てカイロか */
export function markGroups(marks: readonly Mark[], scale: number, fe: boolean): MarkGroup[] {
  const out: MarkGroup[] = [];
  for (const m of marks) {
    if (fe && m.only) continue;
    const g = out.at(-1);
    if (g?.name === m.name && (m.t - g.to) * scale < textW(`${m.name} 99 回`) + 8) {
      g.to = m.t;
      g.n++;
    } else out.push({ name: m.name, from: m.t, to: m.t, n: 1 });
  }
  return out;
}

/** 幅 W・高さ H のグラフの中身 */
export function tempSvg(s: Session, kind: Kind, W: number, H: number): string {
  const fe = kind === 'fe',
    max = fe ? 80 : 450,
    t1 = Math.max(300, s.w.t),
    t0 = Math.max(0, t1 - s.window),
    right = W - PAD.r,
    bottom = H - PAD.b,
    X = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (right - PAD.l),
    Y = (T: number) => PAD.t + (1 - (T + 10) / (max + 10)) * (bottom - PAD.t),
    { step, unit, name } = timeStep(t1 - t0, W);
  let o = '';
  for (let T = 0; T <= max; T += fe ? 20 : 100)
    o +=
      `<path d="M${PAD.l} ${f1(Y(T))}H${right}" stroke="var(--line)"/>` +
      label(PAD.l - 6, Y(T) + 4, String(T), { cls: 'cw-tick', anchor: 'end' });
  for (let t = Math.ceil(t0 / step) * step; t <= t1 + 0.1; t += step)
    o +=
      `<path d="M${f1(X(t))} ${PAD.t}V${bottom}" stroke="var(--line)"/>` +
      label(clamp(X(t), PAD.l + 8, right - 16), H - 7, String(Number((t / unit).toFixed(1))), {
        cls: 'cw-tick',
        anchor: 'middle',
      });
  o += label(4, 13, '℃', { cls: 'cw-tick' });
  o += label(right, 13, `横軸 ${name}`, { cls: 'cw-tick', anchor: 'end' });

  /* 操作のマーク。新しい方から置き、名前を置く段が空いていない古いマークは線ごと省く */
  const rows: [number, number][][] = Array.from({ length: ROWS }, () => []);
  for (const g of markGroups(s.marks, (right - PAD.l) / (t1 - t0), fe).reverse()) {
    if (g.to < t0 || g.from > t1) continue;
    const x = X(Math.max(t0, g.from)),
      x2 = X(g.to),
      name = g.n > 1 ? `${g.name} ${g.n} 回` : g.name,
      w = textW(name) + 8,
      end = x + w > right,
      [lo, hi] = end ? [x - w, x] : [x, x + w],
      row = rows.findIndex((r) => r.every(([l, h]) => hi <= l || lo >= h));
    if (row < 0) continue;
    rows[row].push([lo, hi]);
    if (x2 - x > 2)
      o += `<rect x="${f1(x)}" y="${PAD.t}" width="${f1(x2 - x)}" height="${bottom - PAD.t}" fill="var(--ink-3)" opacity=".14"/>`;
    if (g.from >= t0) o += `<path d="M${f1(x)} ${PAD.t}V${bottom}" stroke="var(--ink-3)" stroke-dasharray="3 3"/>`;
    o += label(end ? x - 4 : x + 4, PAD.t + 12 + row * 15, name, { anchor: end ? 'end' : 'start' });
  }

  const every = Math.max(1, Math.floor(s.hist.length / POINTS)),
    /* 左端の手前の 1 点を残し、線を端から始める */
    from = Math.max(0, s.hist.findIndex((h) => h.t >= t0) - 1),
    shown = s.hist.filter((h, i) => i >= from && h.t <= t1 && (i % every === 0 || i === s.hist.length - 1)),
    line = (pick: (h: Sample) => number, c: string) =>
      `<path d="${shown.map((h, i) => `${i ? 'L' : 'M'}${f1(X(Math.max(t0, h.t)))} ${f1(Y(Math.min(max, pick(h))))}`).join('')}" fill="none" stroke="var(--cw-${c})" stroke-width="2.2" stroke-linejoin="round"/>`;
  return o + (fe ? line((h) => h.D, 'metal2') : line((h) => h.Tb, 'metal2') + line((h) => h.T, 'hot'));
}
