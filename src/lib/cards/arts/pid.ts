import { gbDot, mod, P, pl, r1 } from '../draw';

export const loop = 5;

const N = 250,
  DT = loop / N / 10;
const target = (t: number): number => (mod(t, loop) < loop / 2 ? 1 : -1);
/** 質量と抵抗のある物を PID で動かした定常の 1 周期。[位置, P, I, D] */
const TAB: number[][] = (() => {
  let x = 0,
    v = 0,
    q = 0;
  const out: number[][] = [];
  for (let i = 0; i < N * 10 * 6; i++) {
    const e = target(i * DT) - x;
    q += e * DT;
    const p = 9 * e,
      f = 7 * q,
      d = -2.1 * v;
    if (i >= N * 50 && i % 10 === 0) out.push([x, p, f, d]);
    v += (p + f + d - 2 * v - 3 * x) * DT;
    x += v * DT;
  }
  return out;
})();
const MAX = [1, 2, 3].map((j) => Math.max(...TAB.map((r) => Math.abs(r[j]))));
const GL = [
  'M5 13.5V4.5H9Q12 4.5 12 7.2T9 10H5',
  'M6 19.5H11M8.5 19.5V28.5M6 28.5H11',
  'M5 34.5V43.5H8Q12 43.5 12 39T8 34.5Z',
];

/* PID 制御: 目標が上下に切り替わるたび、P（偏差）・I（偏差の積分）・D（速さへのブレーキ）のバーが伸び縮みし、
   足した力で右の位置が目標へ寄る。バーは縦線が 0、右が正で、長いほうは詰めて描く */
export function art(t: number): string {
  const at = (s: number): number[] => TAB[mod(Math.round((s / loop) * N), N)],
    now = t + 0.5,
    r = at(now),
    XE = 111,
    X0 = 65,
    V = 11;
  let bar = '';
  [9, 24, 39].forEach((y, i) => {
    const w = r1(13 * Math.tanh((1.7 * r[i + 1]) / Math.max(MAX[i], MAX[0] * 0.55)));
    bar += `M31 ${y - 4}h${w}v8h${-w}Z`;
  });
  const p: [number, number][] = [],
    g: [number, number][] = [];
  for (let i = 0; i <= 80; i++) {
    const x = X0 + ((XE - X0) * i) / 80;
    p.push([x, 24 - 11.5 * at(now - (XE - x) / V)[0]]);
  }
  let last = 0;
  for (let i = 0; i <= 204; i++) {
    const x = X0 + i / 4,
      v = target(now - (XE - x) / V);
    if (v !== last || i === 204) {
      if (last) g.push([x, 24 - 11.5 * last]);
      if (i < 204) g.push([x, 24 - 11.5 * v]);
      last = v;
    }
  }
  return (
    P('c', GL.join('')) +
    P('c t', 'M16 9H52M16 24H52M16 39H52') +
    P('c', 'M52 9V39M52 24H61') +
    P('fb', bar) +
    P('c', 'M31 4V14M31 19V29M31 34V44') +
    '<circle class="fs" cx="52" cy="24" r="4.6"/>' +
    P('c', 'M49.8 24h4.4M52 21.8v4.4') +
    P('c d', pl(g)) +
    P('a', pl(p)) +
    gbDot('fa', XE, p[80][1], 2.8)
  );
}
