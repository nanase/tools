import { gbDot, P, pl, r1, TAU } from '../draw';

export const loop = 6;

const EX = 42,
  EY = 24,
  R = 13,
  A = 22.5,
  B = 16.2;
/** 北極の上から見た陸地の輪郭（地球の半径が 100、経度 0 が右、東回りが左回り） */
const LAND: string = [
  [
    0, 32, 11, 62, 21, 50, 37, 52, 22, 64, 33, 59, 17, 74, 15, 90, -11, 93, 33, 93, 62, 78, 82, 58, 32, 95, -21, 93,
    -43, 65, -36, 57, -42, 23, -56, 16, -37, 8, -16, 34,
  ],
  [
    -6, -20, -32, -2, -48, 0, -47, -13, -58, -24, -42, -33, -52, -65, -37, -66, -47, -75, -17, -98, 0, -92, 22, -97, 57,
    -64, 44, -80, 57, -77, 69, -69, 73, -46, 87, -50, 98, -17, 93, 27, 79, 9, 81, -28, 57, -51, 74, -30, 71, -12, 79,
    13, 71, 12, 53, -9, 42, -23, 51, -15, 53, -6, 28, -16, 31, -31, 14, -35,
  ],
  [19, 9, 33, 19, 34, 34, 6, 20],
]
  .map((a) => {
    const p: [number, number][] = [];
    for (let i = 0; i < a.length; i += 2) p.push([(a[i] * R) / 100, (a[i + 1] * R) / 100]);
    return `${pl(p)}Z`;
  })
  .join('');

/* 潮の満ち引き: 月は右に止め、地球と港を左回りに回す。海は月の側と反対側の 2 か所で膨らむ（高さは誇張）。
   黄の矢印は地球の中心との引力の差。港から海面までの線が、港の上の海の深さ */
export function art(t: number): string {
  const a = (TAU * t) / loop + 0.55,
    c = Math.cos(a),
    s = Math.sin(a),
    d = (A * B) / Math.hypot(B * c, A * s),
    x = EX + R * c,
    y = EY - R * s,
    u = EX + d * c,
    v = EY - d * s;
  return (
    `<ellipse class="fb" cx="${EX}" cy="${EY}" rx="${A}" ry="${B}" opacity=".4"/><ellipse class="b" cx="${EX}" cy="${EY}" rx="${A}" ry="${B}"/>` +
    gbDot('hd', EX, EY, R) +
    `<circle class="fb" cx="${EX}" cy="${EY}" r="${R}" opacity=".15"/>` +
    `<g transform="rotate(${r1((-360 * (t % loop)) / loop)} ${EX} ${EY})"><g transform="translate(${EX} ${EY})">${P('fc', LAND, ' style="opacity:.7"')}</g></g>` +
    gbDot('c', EX, EY, R) +
    P('a', `M68 ${EY}H82m-4.5 -4.5l4.5 4.5l-4.5 4.5M16 ${EY}H5m4.5 -4.5l-4.5 4.5l4.5 4.5`) +
    P('hl', `M${r1(x)} ${r1(y)}L${r1(u)} ${r1(v)}`) +
    P(
      'kr',
      `M${r1(x)} ${r1(y)}L${r1(u)} ${r1(v)}M${r1(u + 3 * s)} ${r1(v + 3 * c)}L${r1(u - 3 * s)} ${r1(v - 3 * c)}`,
    ) +
    gbDot('ka', x, y, 2.6) +
    /* 月と、表面のまだら */
    gbDot('fa', 103, EY, 12) +
    P(
      'hd',
      'M97 19.5a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0 -7.2 0M104.5 27a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0M97.5 29.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
      ' opacity=".35"',
    )
  );
}
