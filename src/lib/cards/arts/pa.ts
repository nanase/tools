import { mod, P, r1 } from '../draw';

export const loop = 3;

/* アクションのてこのつながりを、実物の部品の並びのまま単純にした図。指（青の矢印）が鍵の右の端を押すと左の端が上がり、
   ウィッペン（青）を押し上げ、その先のジャック（橙）がハンマーの柄の根元を突く。柄は根元の軸の近くを突かれるので、先の頭が大きく動く。
   打つ直前にジャックが外れ、頭は勢いで弦に当たって落ちる。止まっている絵は弦に当たる瞬間 */
const rot = (g: string, a: number, x: number, y: number): string =>
  `<g transform="rotate(${r1(a)} ${x} ${y})">${g}</g>`;
/** 斜め上から鍵に当てた指と爪（右の外が手） */
const FINGER =
  'M116 11.5Q110 14 107 17.6L98.6 27.8Q95.8 32.4 98.6 34.8Q101.6 36.6 104.8 33.2L111.6 26Q113.4 24.2 116 23.4Z';
export function art(t: number): string {
  const s = mod(t, loop),
    c = (v: number): number => Math.min(1, Math.max(0, v)),
    ez = (v: number): number => c(v) * c(v) * (3 - 2 * c(v)),
    /* 鍵の沈み: 1.3〜1.7 s で戻り、2.4 s から 3 s でまた押す */
    dn = s < 2.4 ? 1 - ez((s - 1.3) / 0.4) : ez((s - 2.4) / 0.52),
    /* ハンマーの上がり: 落ちて途中で受け止められ、鍵といっしょに戻る */
    hm = s < 1.3 ? 1 - 0.45 * ez(s / 0.35) : s < 2.4 ? 0.55 * dn : c((s - 2.4) / 0.6) ** 1.8,
    esc = s < 2.4 ? ez(s < 1.3 ? 1 : dn) : ez((s - 2.86) / 0.14),
    ka = 3 * dn,
    wa = -2.6 * dn,
    ha = 12.5 * hm,
    hit = s < 0.7 ? Math.exp(-4 * s) * Math.cos(38 * s) : 0,
    fy = 2.1 * dn,
    /* 矢印は押している間だけ濃い */
    op = ` opacity="${r1(0.2 + 0.8 * (s < 2.4 ? 1 - ez((s - 0.15) / 0.3) : ez((s - 2.4) / 0.12)))}"`;
  return (
    P('a', `M4 5Q22 ${r1(5 - 3 * hit)} 46 5`) +
    P('fc', 'M46 2.6h4v5h-4Z') +
    /* 鍵 */
    rot(P('fs', 'M8 37H115V41.8H8Z') + P('fc', 'M33 34h4v3h-4Z'), ka, 62, 42) +
    P('fc', 'M62 42.5L65 45.5H59Z') +
    /* ウィッペンとジャック */
    rot(
      `${P('b w', 'M9 32H62') + rot(P('kr', `M58 31V22`), 14 * esc, 58, 31)}<circle class="fb" cx="58" cy="32" r="2"/>`,
      wa,
      9,
      32,
    ) +
    '<circle class="fs" cx="9" cy="32" r="2.2"/>' +
    /* ハンマー */
    rot(
      P('c w', 'M68 17H18') +
        P('fc', 'M55 17h6v2.6h-6Z') +
        P('fa', 'M17 7Q21 7.6 21.4 12Q21 16 18.6 19.5H15.4Q13 16 12.6 12Q13 7.6 17 7Z'),
      ha - 10.5,
      68,
      17,
    ) +
    '<circle class="fs" cx="68" cy="17" r="2.2"/>' +
    /* 指の力 */
    `<g transform="translate(0 ${r1(fy)})">` +
    P('hd', FINGER) +
    `<g opacity=".4">${P('fc', FINGER)}</g>` +
    P('c', FINGER.slice(0, -1)) +
    P('c t', 'M100.6 25.6Q103.4 27.2 101.8 29.4L98.4 33') +
    P('fb', 'M87 14.5h4v8h4l-6 7l-6 -7h4Z', op) +
    '</g>' +
    /* 頭の動き */
    P('fa', 'M4.4 27v-9h-3l5 -6l5 6h-3v9Z', op)
  );
}
