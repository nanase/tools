import { mod, P, r1 } from '../draw';

export const loop = 4;

/** 7 セグメントの点灯（上・右上・右下・下・左下・左上・中）。幅 5・高さ 9 */
const SEG = [
  '1111110',
  '0110000',
  '1101101',
  '1111001',
  '0110011',
  '1011011',
  '1011111',
  '1110000',
  '1111111',
  '1111011',
];
const SP = ['M0 0H5', 'M5 0V4.5', 'M5 4.5V9', 'M0 9H5', 'M0 4.5V9', 'M0 0V4.5', 'M0 4.5H5'];
const dig = (n: number, x: number, y: number): string =>
  `<g transform="translate(${x} ${y})">${P('a', SP.filter((_, i) => SEG[n][i] === '1').join(''))}</g>`;

/** 抵抗器。kohm は 2.7 のような E12 の値で、帯は 2 桁の数字・×100 の赤・許容差 5 % の金 */
function res(x: number, y: number, kohm: number): string {
  const d = Math.round(kohm * 10),
    cl = [Math.floor(d / 10) - 2, (d % 10) - 2, 0];
  let s = P('w1', `M${x + 2} ${y - 6}h20q2 0 2 2v8q0 2 -2 2h-20q-2 0 -2 -2v-8q0 -2 2 -2Z`);
  cl.forEach((c, i) => {
    s += P(`s${c} w`, `M${r1(x + 4.5 + i * 4.6)} ${y - 6}v12`);
  });
  return (
    s +
    P('a w', `M${x + 19.8} ${y - 6}v12`) +
    P('c', `M${x + 2} ${y - 6}h20q2 0 2 2v8q0 2 -2 2h-20q-2 0 -2 -2v-8q0 -2 2 -2Z`)
  );
}
/** 上の 2 本と下の 1 本 [kΩ] */
const SETS = [
  [2.7, 2.7, 4.7],
  [3.3, 2.7, 4.7],
  [3.3, 2.7, 5.6],
  [2.7, 2.7, 5.6],
];

/* 受動素子の組み合わせ: (R1 + R2) ∥ R3 をテスターで測る。1 秒に 1 本ずつ E12 の抵抗器に差し替え、
   表示は計算どおりの合成抵抗 [kΩ] になる */
export function art(t: number): string {
  const [a, b, c] = SETS[mod(Math.floor(t + 1e-9), 4)],
    v = Math.round((100 * (a + b) * c) / (a + b + c));
  return (
    P('kr', 'M34 29H45') +
    P('c', 'M34 38Q38 44 44 44H109Q115 44 115 38V29') +
    P('c', 'M45 11H115V29H45ZM75 11H82') +
    '<circle class="ka" cx="45" cy="29" r="2.2"/><circle class="fc" cx="115" cy="29" r="2.2"/>' +
    res(50, 11, a) +
    res(83, 11, b) +
    res(66, 29, c) +
    P('fs', 'M8 4H32Q35 4 35 7V41Q35 44 32 44H8Q5 44 5 41V7Q5 4 8 4Z') +
    P('c t', 'M7.5 7.5H33.5V21.5H7.5Z') +
    dig(Math.floor(v / 100), 9.5, 10) +
    dig(Math.floor(v / 10) % 10, 19.7, 10) +
    dig(v % 10, 26.8, 10) +
    '<circle class="fa" cx="17.1" cy="18.7" r="1.1"/>' +
    '<circle class="c" cx="20" cy="32.5" r="6.5"/>' +
    P('kr', 'M20 32.5L24 28.5')
  );
}
