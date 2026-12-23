// このファイルは f 字孔の輪郭を使うため CC BY-SA 3.0 で、MIT ライセンスを適用しない（src/tools/violin/SOURCES.md）
import { crPts, FHOLE, OUTLINE, STR_NUT, STR_TAIL, STR_U } from '@lib/cards/shared/violin-shapes';
import { P, pl, r1, TAU } from '../draw';

export const loop = 3;

/* ヴァイオリンの胴の大写し（ページと同じ外形のデータ、0.235 倍、渦巻きは左上の外）。弓は駒と指板の間で A 線を擦り、上に毛箱が見える。胴の上下はカードの縁で切れる。
   弓は 3 秒で 1 往復し、弦の振れ幅は弓の速さに合わせて変わる。止まっている絵は弓がいちばん速い所 */
const K = 0.235,
  MB = 197,
  MBOW = 164,
  X = (m: number): number => 64 + (m - 172) * K,
  Y = (h: number): number => 24 - h * K,
  at = (m: number, h: number): string => `${r1(X(m))} ${r1(Y(h))}`;
const HALF = crPts(OUTLINE, 2),
  BODY = `${pl(
    HALF.map(([m, h]): [number, number] => [X(m), Y(h)]).concat(
      HALF.slice(0, -1)
        .reverse()
        .map(([m, h]): [number, number] => [X(m), Y(-h)]),
    ),
  )}Z`,
  FH = [1, -1]
    .map((sg) => `${pl(FHOLE.filter((_, i) => i % 4 === 0).map(([m, h]): [number, number] => [X(m), Y(sg * h)]))}Z`)
    .join('');
/** 弦 i の、m の位置での横の位置（上駒は m = −130）。細い線が重ならないように 1.15 倍に広げる */
const sh = (i: number, m: number): number => (STR_NUT[i] + ((STR_U[i] - STR_NUT[i]) * (m + 130)) / 327) * 1.15;
const STILL =
  `<g opacity=".45">${P('fc', BODY)}</g>` +
  P('c', BODY) +
  P('hd', FH) +
  P('fs', `M${at(-130, 13)}L${at(140, 21)}Q${at(147, 0)} ${at(140, -21)}L${at(-130, -13)}Z`) +
  P(
    'fs',
    `M${at(245, 20)}L${at(342, 11)}Q${at(350, 0)} ${at(342, -11)}L${at(245, -20)}Q${at(240, 0)} ${at(245, 20)}Z`,
  ) +
  P('c t', [0, 2, 3].map((i) => `M${at(-130, sh(i, -130))}L${at(MB, sh(i, MB))}L${at(250, STR_TAIL[i])}`).join('')) +
  P('c w', `M${at(MB, 25)}L${at(MB, -25)}`);
export function art(t: number): string {
  const w = (TAU * t) / loop,
    A = 8 * Math.min(1, 1.6 * Math.abs(Math.cos(w))),
    /* 毛箱の、弦に近い側の端の y */
    f = 11.5 - 7 * Math.sin(w),
    str = (sg: number): string => {
      let d = '';
      for (let m = -130; m <= MB; m += 327 / 24) {
        const u = (m + 130) / 327;
        d += `${d ? 'L' : 'M'}${at(m, sh(1, m) + sg * A * 4 * u * (1 - u))}`;
      }
      return d;
    },
    x = r1(X(MBOW)),
    xs = r1(X(MBOW) - 3.2);
  return (
    '<svg x="4" y="-1" width="112" height="50" viewBox="4 -1 112 50"><g transform="rotate(12 64 24)">' +
    STILL +
    P('a', `${str(1) + str(-1)}M${at(MB, sh(1, MB))}L${at(250, STR_TAIL[1])}`) +
    P('hd', `M${r1(X(MBOW) - 4.6)} -20h6.2v90h-6.2Z`) +
    P('b w', `M${x} ${r1(f)}V66`) +
    P('c', `M${xs} -20V66`) +
    P('fc', `M${r1(X(MBOW) - 4)} ${r1(f)}h5.8v-10h-5.8Z`) +
    '</g></svg>'
  );
}
