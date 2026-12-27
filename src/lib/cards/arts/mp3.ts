import { hn, mod, P, r1 } from '../draw';

export const loop = 4;

/* MP3: 縦が周波数、濃さが音の強さ。ビットレートを下げるほど弱い成分と高い成分がなくなり、データの量も減る。
   バーの長さの比は CD（1411 kbps）に対する 128・64・128・256 kbps、破線はローパスの位置で、
   破線が行の上端を下回るとその行が消える */
const NC = 9,
  NR = 8,
  CW = 5,
  CH = 4.1,
  TOP = 3,
  SEQ = [
    /* kbps・残す行の数・残す強さ */
    [128, 6, 0.3],
    [64, 4, 0.46],
    [128, 6, 0.3],
    [256, 7, 0.16],
  ];
/** 強さ。下（低い周波数）ほど強く、2 列目と 6 列目は打楽器で上まで届く */
const LV = Array.from({ length: NC * NR }, (_, i) => {
  const c = i % NC,
    r = Math.floor(i / NC),
    hit = c % 4 === 1 ? 0.42 : c % 4 === 2 ? 0.16 : 0;
  return Math.min(1, Math.max(0.1, 1.02 - r * 0.15 + hit - 0.42 * hn(i + 5)));
});
const map = (x0: number, rows: number, min: number): string => {
  const d = ['', '', ''];
  LV.forEach((v, i) => {
    const r = Math.floor(i / NC);
    if (r + 1 > rows + 1e-6 || v < min) return;
    d[v > 0.72 ? 2 : v > 0.42 ? 1 : 0] += `M${x0 + (i % NC) * CW} ${r1(TOP + (NR - 1 - r) * CH)}h4.4v3.5h-4.4Z`;
  });
  return d.map((s, k) => (s ? P(x0 < 50 ? 'fb' : 'fa', s, ` opacity="${[0.28, 0.6, 1][k]}"`) : '')).join('');
};
const ORG = map(4, NR, 0);
export function art(t: number): string {
  const u = (mod(t, loop) / loop) * 4,
    k = Math.floor(u + 1e-9) % 4,
    f = Math.max(0, (u - k - 0.7) / 0.3),
    [ka, ra, ma] = SEQ[k],
    [kb, rb, mb] = SEQ[(k + 1) % 4],
    rows = ra + (rb - ra) * f,
    len = (45 * (ka + (kb - ka) * f)) / 1411,
    cut = r1(TOP + (NR - rows) * CH - 0.3);
  return (
    ORG +
    map(71, rows, ma + (mb - ma) * f) +
    P('c d', `M69 ${cut}H117`) +
    P('c', 'M54 19H65M60.5 14.5L65 19L60.5 23.5') +
    P('fc', 'M4 39.5h45v5h-45ZM71 39.5h45v5h-45Z', ' style="opacity:.2"') +
    P('fb', 'M4 39.5h45v5h-45Z') +
    P('fa', `M71 39.5h${r1(len)}v5H71Z`)
  );
}
