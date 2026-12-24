import { ease, gbDot, mod, P, pl, r1 } from '../draw';

type Pt = [number, number];
/** しずくが落ちる間隔 [s]。止まっている絵は、水面を打ってから S0 秒の所 */
export const loop = 1.9;
const S0 = 0.84,
  FALL = 0.34,
  CX = 50,
  GY = 14,
  TOP = 18.5,
  BOT = 46,
  WL = 40.5;
/* かめの内側の [高さ, 半分の幅] */
const JAR: Pt[] = [
  [TOP, 11],
  [21, 15],
  [25, 18.4],
  [31, 20.2],
  [37, 19.4],
  [42, 17.4],
  [BOT, 15],
];
/** 点をなめらかにつないだ、高さ y での幅 */
const half = (y: number): number => {
  let i = 0;
  while (i < JAR.length - 2 && y > JAR[i + 1][0]) i++;
  const g = (k: number): Pt => JAR[Math.max(0, Math.min(JAR.length - 1, k))],
    [p, q, r, s] = [g(i - 1), g(i), g(i + 1), g(i + 2)],
    h = r[0] - q[0],
    m = (r[1] - p[1]) / (r[0] - p[0]),
    n = (s[1] - q[1]) / (s[0] - q[0]),
    u = (y - q[0]) / h;
  return q[1] + u * u * (3 - 2 * u) * (r[1] - q[1]) + h * u * (1 - u) * ((1 - u) * m - u * n);
};
const side = (dir: number, y0: number, w = 0): Pt[] => {
    const p: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const y = y0 + ((BOT - y0) * i) / 24;
      p.push([CX + dir * (half(y) + w), y]);
    }
    return p;
  },
  IN = `${pl([...side(-1, TOP), ...side(1, TOP).reverse()])}Z`,
  /* 焼き物の厚み */
  CLAY = [-1, 1]
    .map(
      (d) =>
        `${pl([[CX + d * 2.6, TOP - 2.4], ...side(d, TOP, 2.4).map(([x, y], i): Pt => [x, i ? y : y - 2.4]), ...side(d, TOP).reverse(), [CX + d * 2.6, TOP]])}Z`,
    )
    .join(''),
  SOIL = `M2 ${GY}H39Q44.5 ${GY} 47.4 16.1H52.6Q55.5 ${GY} 61 ${GY}H118L114 23L116 33L111 47H9L5 38L7 26Z`,
  BASIN = 'M83 14.5Q79.5 10.5 82 6.6Q92 8.2 102 6.4Q105 10.5 101.5 14.5Z',
  POOL = `${pl([...side(-1, WL), ...side(1, WL).reverse()])}Z`;
const arc = (cy: number, r: number): string => {
  const p: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = (Math.PI * i) / 40,
      x = r * Math.cos(a),
      y = cy - r * Math.sin(a);
    if (cy === GY ? y < GY - 0.6 : y < WL - 1.4 && Math.abs(x) < half(Math.max(TOP, y)) - 2.4) p.push([CX - x, y]);
  }
  return pl(p);
};
const fade = (r: number, max: number): string => ` opacity="${r1(ease((max - r) / 4))}"`;

/* 水琴窟: 筧の水が落ちる手水鉢と、地中に伏せて埋めたかめ。しずくの音は、かめの中を上がり、穴から地上へ広がる */
export function art(t: number): string {
  const s = mod(t + S0, loop),
    rise = WL - TOP - 1.6;
  let o = P('fc', SOIL, ' fill-opacity=".22"');
  for (let k = 0; k < 3; k++) {
    const r = (s - 0.6 - 0.2 * k) * 21;
    if (r > 2.5 && r < 12.6) o += P('a', arc(GY, r), fade(r, 12.6));
  }
  for (const [x, y, r] of [
    [13, 24, 2.4],
    [20, 37, 1.8],
    [23, 19.5, 1.4],
    [13, 43, 1.4],
    [80, 21, 1.7],
    [92, 36, 2.4],
    [106, 23, 1.5],
    [104, 43, 1.7],
    [79, 42, 1.4],
  ])
    o += `<ellipse class="fc" cx="${x}" cy="${y}" rx="${r}" ry="${r1(r * 0.7)}" fill-opacity=".45"/>`;
  o += P('c', `M2 ${GY}H39Q44.5 ${GY} 47.4 16.1M52.6 16.1Q55.5 ${GY} 61 ${GY}H118`);
  /* 筧と手水鉢。あふれた水が穴へ流れる */
  o += P('b', `M92.5 3.6V7M82.5 13H61Q56 13 53.4 15.4`);
  o += P('hd', BASIN) + P('fc', BASIN, ' fill-opacity=".4"') + P('c', BASIN) + P('b', 'M85 7.6Q92 8.8 99 7.5');
  o += P('c w', 'M92 2.6L112 0.4M109.5 1.5V13.2');
  o += P('hd', IN);
  for (let k = 0; k < 4; k++) {
    const r = (s - 0.17 * k) * 36;
    if (r > 3 && r < rise) o += P('a', arc(WL, r), fade(r, rise));
  }
  const w: Pt[] = [],
    e = half(WL);
  for (let i = 0; i <= 36; i++) {
    const x = -e + (2 * e * i) / 36,
      d = Math.abs(x) - s * 15;
    w.push([CX + x, WL - 1.9 * Math.exp(-1.9 * s - (d * d) / 40) * Math.cos(d)]);
  }
  o += P('fb', POOL, ' fill-opacity=".45"') + P('b', pl(w));
  o += P('fc', CLAY) + P('c', `M${CX - 24} ${BOT}H${CX + 24}`);
  const f = (s - loop + FALL) / FALL;
  if (f >= 0) o += gbDot('fb', CX, TOP + 2.4 + (WL - TOP - 2.4) * f * f, 2);
  else o += gbDot('fb', CX, TOP + 0.4 + (2 * s) / (loop - FALL), r1(0.8 + (1.2 * s) / (loop - FALL)));
  return o;
}
