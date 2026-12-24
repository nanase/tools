/* アナログテレビ: ブラウン管の画面に、光の点が走査線を上から 1 本ずつ引いていく */
import { gbDot, mod, P, r1 } from '../draw';

export const loop = 5;
/** 走査線の数と、画面の左端・幅・1 本目の高さ・間隔 */
const N = 10;
const X = 34;
const W = 41;
const Y = 13.4;
const H = 2.9;

/** 夕日と帆の絵。u・v は 0〜1。線の色の class と濃さを返す */
function pic(u: number, v: number): readonly [string, number] {
  if (v > 0.74) return u > 0.55 && u < 0.86 && v < 0.84 ? ['c', 0.75] : ['s4', 0.42];
  const k = (v - 0.16) / 0.52;
  if (k > 0 && k < 1 && Math.abs(u - 0.7) < 0.13 * k) return ['s0', 0.95];
  return Math.hypot((u - 0.3) * 1.5, v - 0.42) < 0.25 ? ['s2', 1] : ['b', 0.3];
}
/** 1 行を同じ色の区間に分ける */
function runs(v: number, n = 60): [string, number, number][] {
  const o: [string, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [c] = pic((i + 0.5) / n, v);
    const last = o.at(-1);
    if (last?.[0] === c) last[2] = (i + 1) / n;
    else o.push([c, i / n, (i + 1) / n]);
  }
  return o;
}
const ROWS = Array.from({ length: N }, (_, i) => runs((i + 0.5) / N));
/** 区間の線。まだ引いていない所は薄くする */
const seg = (c: string, a: number, b: number, y: number, on: boolean): string =>
  b - a < 0.4 ? '' : P(`${c} w`, `M${r1(a)} ${r1(y)}H${r1(b)}`, on ? '' : ' opacity="0.3"');

export function art(t: number): string {
  const q = mod(t / loop + 0.64, 1) * N;
  const row = Math.floor(q);
  const x = X + W * (q - row);
  let lines = '';
  for (const [i, r] of ROWS.entries())
    for (const [c, u0, u1] of r) {
      const y = Y + i * H;
      const a = X + W * u0;
      const b = X + W * u1;
      const cut = i < row ? b : i > row ? a : Math.max(a, Math.min(b, x));
      lines += seg(c, a, cut, y, true) + seg(c, cut, b, y, false);
    }
  return (
    P('c', 'M52 7L42 1M62 7L74 1') +
    P('fs', 'M30 7H92Q95 7 95 10V42Q95 45 92 45H30Q27 45 27 42V10Q27 7 30 7Z') +
    lines +
    P(
      'c',
      'M34 10.5Q54.5 9 75 10.5Q78.5 11 78.8 14Q79.5 26 78.8 38Q78.5 41.5 75 42Q54.5 43.5 34 42Q30.5 41.5 30.2 38Q29.5 26 30.2 14Q30.5 11 34 10.5Z',
    ) +
    gbDot('fc', 87, 17, 3) +
    gbDot('fc', 87, 26, 3) +
    P('c t', 'M83.5 34H90.5M83.5 37H90.5M83.5 40H90.5') +
    gbDot('ka', x, Y + row * H, 2.4)
  );
}
