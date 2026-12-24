import { ease, mod, P, r1 } from '../draw';

export const loop = 6;
/* 118 元素を電子の入り方のまとまり（s・p・d・f ブロック）で色分けした長周期型の表。
   動かすと、欄がページの「ピラミッド型」の位置へ移り、また戻る */
const LEN = [2, 8, 8, 18, 18, 32, 32];
type Box = [x: number, y: number, w: number, h: number];
const CELLS: { b: 's' | 'p' | 'd' | 'f'; a: Box; z: Box }[] = [];
LEN.forEach((n, p) => {
  for (let i = 0; i < n; i++) {
    const b = i < 2 ? 's' : i >= n - 6 ? 'p' : n === 32 && i < 16 ? 'f' : 'd',
      col = b === 'f' || (b === 's' && !(p === 0 && i)) ? i : 18 - (n - i),
      row = b === 'f' ? p + 2.35 : p;
    CELLS.push({
      b,
      a: [4 + col * 6.25, 2.4 + row * 4.72, 5.1, 3.9],
      z: [60 + (i - n / 2) * 3.5, 2.6 + p * 6.2, 2.8, 5],
    });
  }
});
const CLS = [
  ['s', 'ka', 0.85],
  ['p', 'fa', 1],
  ['d', 'fc', 0.75],
  ['f', 'fb', 1],
] as const;
export function art(t: number): string {
  const T = mod(t, loop);
  let s = '';
  for (const [b, c, o] of CLS) {
    let d = '';
    CELLS.forEach((e, k) => {
      if (e.b !== b) return;
      /* 原子番号の小さい欄から順に動き出す */
      const q = (k / 118) * 0.7,
        u = ease((T - 0.2 - q) / 0.9) - ease((T - 3.4 - q) / 0.9),
        [x, y, w, h] = e.a.map((v, i) => r1(v + (e.z[i] - v) * u));
      d += `M${x} ${y}h${w}v${h}h-${w}Z`;
    });
    s += P(c, d, ` style="opacity:${o}"`);
  }
  return s;
}
