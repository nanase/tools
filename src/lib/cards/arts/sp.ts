import { fx, mod, P, r1, TAU } from '../draw';

export const loop = 3;

/* 混ざった波を 10 の帯域に分けたバーのメータ。1 周に 3 回、低い帯域と高い帯域が別々の拍で強くなる。
   マークはバーの最大値を 0.35 秒保ってから下がる。左の波は低・中・高の 3 本の正弦波の和で、大きさはバー 2・5・9 の強さに合わせる */
const NB = 10,
  NS = 9;
const BASE = [0.62, 1, 0.8, 0.55, 0.74, 0.5, 0.36, 0.42, 0.3, 0.16];
/** 帯域 j の強さ（0〜1）。打たれた直後に大きく、指数で減る */
const lev = (j: number, t: number): number => {
  const beat = j < 4 ? 1 : j < 7 ? 1.5 : 0.75,
    u = mod(t + 0.13 + (j < 4 ? 0 : j < 7 ? 0.5 : 0.3), beat),
    rise = Math.min(1, u / 0.08);
  return BASE[j] * (0.38 + 0.62 * rise * Math.exp(-u / 0.35));
};
const hold = (j: number, t: number): number => {
  let m = 0;
  for (let s = 0; s <= 1.4; s += 0.05) m = Math.max(m, lev(j, t - s) - Math.max(0, s - 0.35) * 0.6);
  return m;
};
export function art(t: number): string {
  const y = (x: number): number => {
    const p = (TAU * (x - 4)) / 30 - TAU * t;
    return 24 - 13 * lev(1, t) * Math.sin(p) - 7 * lev(4, t) * Math.sin(4 * p + 1) - 7 * lev(8, t) * Math.sin(9 * p);
  };
  let on = '',
    off = '',
    top = '';
  for (let j = 0; j < NB; j++) {
    const x = 47 + j * 7,
      n = Math.max(1, Math.round(lev(j, t) * NS)),
      h = Math.max(n + 1, Math.round(hold(j, t) * NS) + 1);
    for (let i = 0; i < NS; i++) {
      const d = `M${x} ${r1(41 - i * 4.5)}h5.4v3.2h-5.4Z`;
      if (i < n) on += d;
      else if (i === h - 1) top += d;
      else off += d;
    }
  }
  return (
    P('b', fx(y, 4, 35, 72)) +
    P('c', 'M38.5 20.5L42 24L38.5 27.5') +
    `<g opacity=".25">${P('fc', off)}</g>` +
    P('fa', on) +
    P('ka', top)
  );
}
