import { ease, hn, mod, P, r1 } from '../draw';

export const loop = 4;

/* 動画の圧縮: 時間の順に並ぶコマ。I フレームは絵が全部あり、間のコマは変わったブロックだけを持つ */
const N = 9,
  CW = 34,
  CH = 27;
const full =
  P('fb', `M0 15L7 8L14 14L23 5L${CW} 16V${CH}H0Z`, ' fill-opacity=".3"') +
  P('fa', `M0 21H${CW}V${CH}H0Z`, ' fill-opacity=".5"') +
  '<circle class="fa" cx="27" cy="5" r="2.6"/>';
const patch = (i: number): string => {
  let d = '';
  for (let k = 0; k < 5; k++) {
    const x = Math.floor(2 + i * 0.4 + 3 * hn(i * 9 + k)) * 4.25,
      y = Math.floor(2 + 3.4 * hn(i * 13 + k * 3)) * 4.5;
    if (x < CW - 4) d += `M${r1(x)} ${r1(y)}h4.25v4.5h-4.25Z`;
  }
  return P('ka', d, ' fill-opacity=".85"');
};
export function art(t: number): string {
  const at = (mod(t, loop) / loop) * N;
  let s = '';
  for (let i = N - 1; i >= 0; i--) {
    const d = Math.min(Math.abs(i - at), N - Math.abs(i - at)),
      up = t === 0 ? 0 : ease(1 - d) * 5,
      I = i % 5 === 0;
    s += `<g transform="matrix(.62 .24 0 1 ${r1(5 + i * 10.9)} ${r1(8 - up)})">${P('hd', `M0 0H${CW}V${CH}H0Z`)}${I ? full : patch(i)}${P(I ? 'c w' : 'c t', `M0 0H${CW}V${CH}H0Z`)}</g>`;
  }
  return s;
}
