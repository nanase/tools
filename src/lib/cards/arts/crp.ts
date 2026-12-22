import { hn, mod, P, r1 } from '../draw';

export const loop = 3;

/* 画像の破損: 海のヨットの写真。橙の点の所でデータが壊れ、そこから下の段は横にずれて色が入れ替わる。
   いちばん下はもう読めず、灰色で残る */
const ROW = 6,
  N = 7,
  W = 112;
/** 絵の部品。色のクラスを入れ替えられるように分けておく */
const pic = (sail: string, sea: string, sun: string): string =>
  P(sea, 'M4 3H116V45H4Z', ' fill-opacity=".1"') +
  `<circle class="${sun}" cx="19" cy="13" r="6" opacity=".5"/>` +
  P(sail, 'M61 4V29H32Q54 21 61 4ZM65 8Q82 17 87 29H65Z', ' opacity=".5"') +
  P('c', 'M61 4V29H32Q54 21 61 4ZM65 8Q82 17 87 29H65Z') +
  P('fc', 'M26 31.5H95L87 40H37Z') +
  P(sea, 'M4 38q5 -3 10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t2 -0.500V45H4Z', ' opacity=".5"');
const OK = pic('fa', 'fb', 'fr').replaceAll('.500', '.5'),
  BAD = [pic('fb', 'fr', 'fa'), pic('fr', 'fa', 'fb')].map((s) => s.replaceAll('.500', '.5'));

export function art(t: number): string {
  const f = Math.floor(mod(t, loop) * 8 + 1e-9),
    u = Math.floor(f / 4),
    at = [3, 4, 5, 4, 2, 3][u],
    cut = at + 2 + (at < 4 ? 1 : 0),
    y0 = 3 + at * ROW,
    mx = 28 + 14 * u;
  let s = `<svg x="4" y="3" width="${W}" height="${at * ROW}" viewBox="4 3 ${W} ${at * ROW}">${OK}</svg>`;
  for (let r = at; r < Math.min(N, cut); r++) {
    const y = 3 + r * ROW,
      /* 壊れた所から下へ行くほど大きくずれる。4 コマごとに変わる */
      dx = r1((r - at + 1) * 7 + 7 * hn(r * 7 + u * 31)),
      body = BAD[(r + u) % 2];
    s += `<svg x="4" y="${y}" width="${W}" height="${ROW}" viewBox="${r1(4 - dx)} ${y} ${W} ${ROW}">${body}<g transform="translate(${-W} 0)">${body}</g></svg>`;
  }
  /* 壊れた点より左は、同じ段でもまだ無事 */
  s += `<svg x="4" y="${y0}" width="${mx - 4}" height="${ROW}" viewBox="4 ${y0} ${mx - 4} ${ROW}"><rect class="hd" x="4" y="${y0}" width="${mx - 4}" height="${ROW}"/>${OK}</svg>`;
  if (cut < N) s += P('fc', `M4 ${3 + cut * ROW}H116V45H4Z`, ' fill-opacity=".35"');
  s += P('c t', 'M4 3H116V45H4Z') + P('kr', `M4 ${y0 + ROW}H${mx}V${y0}H116`);
  return `${s}<circle class="hd" cx="${mx}" cy="${y0}" r="4"/><circle class="ka" cx="${mx}" cy="${y0}" r="2.8"/>`;
}
