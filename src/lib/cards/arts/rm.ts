import { mod, P, r1 } from '../draw';

export const loop = 4;
/* ページの楽器でそろえたドラムセット。左からハイハット・クラッシュ・スネア・高いタムと低いタム・バスドラム・フロアタム・ライド。
   鳴った楽器が黄色に光る。下の点は 16 の刻み。1 小節目はプリセット「8 ビート」の A（1 刻み目はハイハットをクラッシュに替えた）、2 小節目は長いフィル */
const PAT: Record<string, string> = {
  hat: '..2.2.2.3.2.2.2.3.2.2.2.........',
  crash: '3...............................',
  snare: '....3.......3.......3..1223.....',
  ht: '...........................22...',
  lt: '..............................23',
  kick: '3.....2.3.......3.....2.2...2...',
};
const drum = (x: number, y: number, w: number, h: number, on: boolean): string => {
  const e = 2.2,
    body = `M${x - w} ${y}V${y + h}A${w} ${e} 0 0 0 ${x + w} ${y + h}V${y}`,
    top = `M${x - w} ${y}a${w} ${e} 0 1 0 ${2 * w} 0a${w} ${e} 0 1 0 ${-2 * w} 0Z`;
  return (
    P('hd', `${body}Z`) +
    P('fb', `${body}Z`, ' opacity=".3"') +
    P('c', body) +
    P('hd', top) +
    (on ? P('fa', top) : '') +
    P(on ? 'a' : 'c', top)
  );
};
const cym = (x: number, y: number, r: number, tilt: number, on: boolean): string =>
  `<g transform="rotate(${tilt} ${x} ${y})">${P('hd', `M${x - r} ${y}a${r} 1.9 0 1 0 ${2 * r} 0a${r} 1.9 0 1 0 ${-2 * r} 0Z`)}<ellipse class="fa" cx="${x}" cy="${y}" rx="${r}" ry="1.9" opacity="${on ? 1 : 0.3}"/><ellipse class="${on ? 'a' : 'c'}" cx="${x}" cy="${y}" rx="${r}" ry="1.9"/></g>`;
export function art(t: number): string {
  const f = mod(t * 8, 32),
    k = Math.floor(f + 1e-9),
    /* 打った楽器は 1.6 刻みの間光る。最後の刻みの余韻は次の周へ持ち越さない（止まった絵の 1 刻み目に低いタムが光らないように） */
    on = (n: string): boolean => PAT[n][k] !== '.' || (k > 0 && PAT[n][k - 1] !== '.' && f - k < 0.6),
    kick = on('kick'),
    dip = (n: string): number => (PAT[n][k] !== '.' ? r1(Math.sin((f - k) * Math.PI * 3) * 3 * (1 - (f - k))) : 0);
  /* 台と脚 */
  let s = P(
    'c',
    'M14 17V40M9 41.500L14 37L19 41.500M31 9V22M103 10V40M98 41.500L103 37L108 41.500M33 33V40M29 41.500L33 38L37 41.500M80 40V42M94 40V42',
  );
  s += drum(49, 9, 8.5, 7, on('ht')) + drum(70, 9, 9, 8, on('lt'));
  /* バスドラム */
  s += `<circle class="hd" cx="59.500" cy="28.500" r="13.500"/><circle class="${kick ? 'fa' : 'fb'}" cx="59.500" cy="28.500" r="13.500" opacity="${kick ? 0.55 : 0.18}"/><circle class="${kick ? 'a' : 'c'}" cx="59.500" cy="28.500" r="13.500"/><circle class="${kick ? 'a' : 'c'} t" cx="59.500" cy="28.500" r="${kick ? r1(9.6 + 1.2 * (1 - (f - k))) : 9.6}"/>`;
  s += drum(33, 26, 9.5, 5.5, on('snare')) + drum(87, 24, 10, 14, false);
  s += cym(14, 17, 9, 0, on('hat')) + cym(14, 14.6, 9, 0, on('hat'));
  s += cym(31, 7.5, 10.5, -10 + dip('crash'), on('crash')) + cym(103, 9, 11.5, 9, false);
  /* 刻みの点 */
  let dots = '';
  for (let i = 0; i < 16; i++) {
    const x = r1(8 + i * 6.6 + Math.floor(i / 4) * 1.6);
    if (i === k % 16) s += P('ka', `M${x - 2} 44.200h4v2.200h-4Z`);
    else dots += `M${r1(x - 2)} 44.200h4v2.200h-4Z`;
  }
  return s + P('fc', dots, ' style="opacity:.4"');
}
