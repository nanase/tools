import { mod, P, r1 } from '../draw';

export const loop = 3;

/* GIF: 少ない色のパレットと、コマを順に見せるアニメーション。フィルムが 1 コマずつ左へ送られ、
   真ん中の囲みに来たコマがいま見えている絵になる */
const PAL = ['fa', 'fr', 'fb', 'w1', 'fc', 'ka', 'w3', 'w4'];
/** 8×9 画素のドット絵 4 コマ。1 = 体、2 = 目（背景色）、3 = 頬、4 = 地面、5 = 影 */
const POSE = [
  ['........', '........', '........', '........', '..1111..', '.121121.', '11211211', '13111131', '44444444'],
  ['........', '........', '..1111..', '..1111..', '.121121.', '.121121.', '.131131.', '..1111..', '44444444'],
  ['..1111..', '.121121.', '.121121.', '.131131.', '..1111..', '........', '........', '...55...', '44444444'],
  ['........', '..1111..', '.121121.', '.121121.', '.131131.', '..1111..', '........', '..5555..', '44444444'],
];
const CL: Record<string, string> = { 1: 'fa', 3: 'fr', 4: 'fb', 5: 'fc' },
  FP = 30,
  PXS = 3;
const FRAMES = POSE.map((rows) => {
  let s = '';
  for (const k of ['1', '3', '4', '5']) {
    let d = '';
    rows.forEach((l, r) => {
      for (const m of l.matchAll(new RegExp(`${k}+`, 'g')))
        d += `M${(m.index as number) * PXS} ${r * PXS}h${m[0].length * PXS}v${PXS}h-${m[0].length * PXS}Z`;
    });
    if (d) s += P(CL[k], d, ' shape-rendering="crispEdges"');
  }
  return s;
});
const SW = PAL.map(
  (c, i) =>
    `<rect class="${c}" x="${4 + (i % 2) * 10.8}" y="${r1(3.2 + Math.floor(i / 2) * 10.7)}" width="9.6" height="9.6" rx="1.2"/>`,
).join('');

export function art(t: number): string {
  /* 1 コマ 0.75 s。前の 6 割は止まり、残りで送る */
  const u = (mod(t, loop) / loop) * 4,
    n = Math.floor(u),
    w = Math.min(1, Math.max(0, (u - n - 0.6) / 0.4)),
    x0 = 57 - w * w * (3 - 2 * w) * FP;
  let s = '',
    holes = '';
  for (let k = -2; k <= 3; k++) {
    const x = x0 + k * FP;
    s += `<g transform="translate(${r1(x + 3)} 10.5)">${P('hd', 'M-1.5 -1.5h27v30h-27Z')}${FRAMES[mod(n + k + 1, 4)]}</g>`;
    for (let i = 0; i < 4; i++)
      holes += `M${r1(x + 1.8 + i * 7.5)} 4.6h3.4v2.6h-3.4ZM${r1(x + 1.8 + i * 7.5)} 40.8h3.4v2.6h-3.4Z`;
  }
  return (
    SW +
    `<svg x="28" y="3" width="88" height="42" viewBox="28 3 88 42">${P('fc', 'M28 3H116V45H28Z')}${s}${P('hd', holes)}</svg>` +
    P('kr', 'M58.5 9h27v30h-27Z')
  );
}
