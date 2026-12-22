import { mod, P, r1, TAU } from '../draw';

export const loop = 6;

/* ブラウザの画面に置いたロゴの SVG と、右の太陽と月の切り替えスイッチ。明るい地では濃い文字が見えるが、暗い地へ替えると
   文字が地と同じ色で消える（破線は消えた文字の輪郭）。そのあと左の文字から明るい色に直る。止まっている絵は直った後 */
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const PAGE = 'M4 11.5H86V41.5Q86 44.5 83 44.5H7Q4 44.5 4 41.5Z',
  MARK = 'M13.5 33.5L20.5 20.5L27.5 33.5Z',
  WORD = [
    'M37 19.5h11v4h-7v2.5h7v10.5h-11v-4h7v-2.5h-7Z',
    'M51 19.5h4.2L57 30.5L58.8 19.5H63L59.2 36.5H54.8Z',
    'M66 19.5h11v4h-7v9h3v-2h-2v-4h6v10h-11Z',
  ];
let rays = '';
for (let i = 0; i < 8; i++) {
  const c = Math.cos((i / 8) * TAU),
    s = Math.sin((i / 8) * TAU);
  rays += `M${r1(103 + 5 * c)} ${r1(14 + 5 * s)}L${r1(103 + 6 * c)} ${r1(14 + 6 * s)}`;
}
export function art(t: number): string {
  const u = mod(t, loop),
    /* 暗い地の濃さ: 0.7 秒で明るくなり、2.2 秒で暗く戻る */
    k = u < 1.5 ? 1 - clamp((u - 0.7) / 0.3) : clamp((u - 2.2) / 0.3),
    /* 文字 i が明るい色に直った度合い */
    fix = (i: number): number => (u < 1.5 ? k : clamp((u - 4 - i * 0.25) / 0.25)),
    lost = u > 2.5 ? clamp((u - 2.5) / 0.2) : 0,
    op = (v: number): string => (v < 1 ? ` opacity="${v.toFixed(2)}"` : '');
  let s = P('pl', PAGE);
  if (k > 0) s += P('pd', PAGE, op(k));
  s += '<circle class="sn" cx="20.5" cy="28" r="10"/>';
  [MARK, ...WORD].forEach((d, i) => {
    const f = fix(i);
    if (f < 1) s += P('pd', d);
    if (f > 0) s += P('sk', d, op(f));
    if (i && lost > 0 && f < 1) s += `<g opacity="${(lost * (1 - f)).toFixed(2)}">${P('ih t d', d)}</g>`;
  });
  return (
    s +
    P('c', 'M7 3.5H83Q86 3.5 86 6.5V41.5Q86 44.5 83 44.5H7Q4 44.5 4 41.5V6.5Q4 3.5 7 3.5ZM4 11.5H86') +
    '<circle class="fc" cx="9" cy="7.5" r="1.3"/><circle class="fc" cx="13.5" cy="7.5" r="1.3"/><circle class="fc" cx="18" cy="7.5" r="1.3"/>' +
    P('c t', 'M25 7.5H80') +
    P('fs', 'M91.5 15A11.5 11.5 0 0 1 114.5 15V33A11.5 11.5 0 0 1 91.5 33Z') +
    '<circle class="pl" cx="103" cy="14" r="8"/><circle class="sn" cx="103" cy="14" r="3.2"/>' +
    P('sr t', rays) +
    '<circle class="pd" cx="103" cy="34" r="8"/>' +
    P('mn', 'M102.4 29.2A5 5 0 1 0 107.6 35.8A5.2 5.2 0 0 1 102.4 29.2Z') +
    `<circle class="kr" cx="103" cy="${r1(14 + 20 * k)}" r="8.4"/>`
  );
}
