import { mod, P, r1 } from '../draw';

export const loop = 2;

/* リズムマシン: 左にハイハット・スネア・バスドラムの絵、右に 16 分の刻みの格子。打点は弱・中・強の高さの塗り。
     今の刻みの枠が 1 小節（1 周 2 s・16 コマ）を左から右へ進み、枠の中の打点と、鳴った楽器の絵が光る。
     止まっている絵は 1 拍目の頭で、ハイハットとバスドラムが光っている */
export function art(t: number): string {
  /* 打点の強さ（0 なし・1 弱・2 中・3 強）。上からハイハット・スネア・バスドラム */
  const ROWS = ['3020302030203020', '0000300100003001', '3000000230200000'],
    YC = [10, 24, 38],
    H = [0, 3.4, 6.4, 9.4],
    cw = 3.4,
    xAt = (i: number): number => 16.6 + i * (cw + 2.3) + Math.floor(i / 4) * 3.5,
    k = mod(Math.floor(t * 8 + 1e-9), 16),
    hit = ROWS.map((r) => r[k] !== '0');
  /* 拍ごとの床の細線 */
  let floor = '';
  for (const y of YC) for (let b = 0; b < 4; b++) floor += `M${r1(xAt(b * 4))} ${y + 5}H${r1(xAt(b * 4 + 3) + cw)}`;
  let s = P('c t g', floor),
    on = '',
    off = '';
  ROWS.forEach((r, ri) => {
    for (let i = 0; i < 16; i++) {
      const v = +r[i];
      if (!v) continue;
      const rect = `M${r1(xAt(i))} ${r1(YC[ri] + 5 - H[v])}h${cw}V${YC[ri] + 5}h${-cw}Z`;
      if (i === k) on += rect;
      else off += rect;
    }
  });
  s += P('fb', off) + P('fa', on);
  /* 今の刻みの枠。隣の刻みの打点に掛からないよう、枠と打点のすきまは 0.5 にとどめる */
  s += `<rect class="c" x="${r1(xAt(k) - 0.5)}" y="2.5" width="${cw + 1}" height="43" rx="1"/>`;
  /* 楽器の絵: ハイハット（すきまを空けて重ねた 2 枚の皿と、下の皿から下りる軸）・スネア（胴）・バスドラム（正面の皮） */
  s += P(hit[0] ? 'a' : 'c', 'M2.5 8Q8 3.6 13.5 8M2.5 10.6Q8 6.2 13.5 10.6M8 8.4V16.5');
  s += P(hit[1] ? 'a' : 'c', 'M3 21a5 1.8 0 1 0 10 0a5 1.8 0 1 0 -10 0ZM3 21V27.2Q8 29.6 13 27.2V21');
  s += P(hit[2] ? 'a' : 'c', 'M2.4 38a5.6 5.6 0 1 0 11.2 0a5.6 5.6 0 1 0 -11.2 0Z');
  s += P(hit[2] ? 'a t' : 'c t', 'M6 38a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z');
  return s;
}
