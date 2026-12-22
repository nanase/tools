import { fx, P, r1, TAU } from '../draw';

export const loop = 2;

/* 水晶振動子（HC-49/S）と、発振中の両端の波。缶の窓から、足の先のばねに支えられた水晶の板と電極が見える。
   板は厚みすべり振動で、表の電極（黄）と裏の電極（青）が左右の逆へずれる。両端の電圧も逆相になる */
export function art(t: number): string {
  const w = (TAU * 2 * t) / loop,
    d = 2.2 * Math.cos(w),
    y = (q: number) => (x: number) => 24 - q * 15 * Math.cos(((x - 77) / 19.6) * TAU - w);
  return (
    P('a', 'M20 31V45') +
    P('b', 'M52 31V45') +
    P('hd', 'M7 28V14Q7 4 17 4H55Q65 4 65 14V28Z') +
    P('fc', 'M7 28V14Q7 4 17 4H55Q65 4 65 14V28Z', ' style="opacity:.28"') +
    P('hd', 'M11 26V15Q11 7.5 18.5 7.5H53.5Q61 7.5 61 15V26Z') +
    P('c', 'M7 28V14Q7 4 17 4H55Q65 4 65 14V28') +
    P('c t', 'M11 26V15Q11 7.5 18.5 7.5H53.5Q61 7.5 61 15V26Z') +
    '<rect class="fb" x="17.5" y="10" width="37" height="13.5" opacity=".22"/><rect class="c" x="17.5" y="10" width="37" height="13.5"/>' +
    `<rect class="fb" x="${r1(26.5 - d)}" y="12.5" width="19" height="8.5" opacity=".7"/><rect class="hd" x="${r1(26.5 + d)}" y="12.5" width="19" height="8.5"/><rect class="fa" x="${r1(26.5 + d)}" y="12.5" width="19" height="8.5" opacity=".85"/>` +
    P('c', 'M20 28V26L14.5 22.5V16.7H17.5M52 28V26L57.5 22.5V16.7H54.5') +
    '<rect class="fs" x="4" y="27.5" width="64" height="4" rx="1.5"/>' +
    P('b', fx(y(-1), 77, 116, 40)) +
    P('a', fx(y(1), 77, 116, 40))
  );
}
