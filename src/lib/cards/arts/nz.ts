import { hn, mod, P, pl } from '../draw';

/* ---------- ノイズ: 7 ビットの LFSR（帰還は b6 ⊕ b5、最大周期 127） ---------- */
const LFSR = (() => {
  let s = [1, 0, 0, 1, 0, 1, 1];
  const st: number[][] = [],
    out: number[] = [];
  for (let i = 0; i < 127; i++) {
    st.push(s);
    out.push(s[6]);
    s = [s[6] ^ s[5], ...s.slice(0, 6)];
  }
  return { st, out };
})();

/** 1 周は 25.4 s と長いので 2 s で区切る。絵がとびとびに変わるので、余りへ移ったときの飛びは目立たない */
export const loop = 2;

/* ノイズジェネレータ: ホワイトノイズの波形と、LFSR のセル・⊕ の帰還・出力のビット列。ビットが 1 つずつ送られる */
export function art(t: number): string {
  const k = Math.floor(t / 0.2),
    wave: [number, number][] = [];
  for (let i = 0; i <= 56; i++) wave.push([4 + i * 2, 14 + 18 * (hn(i + k * 3) - 0.5)]);
  let s = P('a', pl(wave));
  LFSR.st[k % 127].forEach((b, i) => {
    const x = 9 + i * 8;
    if (b) s += `<rect class="fc" x="${x + 1}" y="34" width="5" height="6"/>`;
    s += `<rect class="c t" x="${x}" y="33" width="7" height="8"/>`;
  });
  s +=
    P('c t', 'M60.5 33V28.5H55M52.5 33V31M50 28.5H4V37H9M65 37H70M52.5 26V31M50 28.5H55') +
    '<circle class="c t" cx="52.5" cy="28.5" r="2.5"/>';
  const bits: [number, number][] = [];
  for (let j = 0; j < 12; j++) {
    const y = LFSR.out[mod(k - 1 - j, 127)] ? 33 : 41,
      x = 71 + j * 3.8;
    bits.push([x, y], [x + 3.8, y]);
  }
  return s + P('b', pl(bits));
}
