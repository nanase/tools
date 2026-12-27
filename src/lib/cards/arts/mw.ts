import { gbDot, hn, mod, P, pl, r1, TAU } from '../draw';

export const loop = 12;

type P2 = [number, number];
/** 2 つの円の半径と中心 */
const R = 21.5,
  X0 = 27,
  X1 = 93,
  Y0 = 24;

/* 左の円: 中央がふくらむ天の川と、その中を横切る暗い塵 */
/** 円の中に収めた点 */
const keep = (x: number, y: number): P2 => {
  const h = Math.sqrt(Math.max(0, R * R - (x - X0) ** 2));
  return [x, Math.max(Y0 - h, Math.min(Y0 + h, y))];
};
/** 左の円の幅いっぱいに、上の端 f と下の端 g の間を塗る形 */
const strip = (f: (x: number) => number, g: (x: number) => number): string => {
  const up: P2[] = [],
    low: P2[] = [];
  for (let i = 0; i <= 43; i++) {
    const x = X0 - R + i;
    up.push(keep(x, Y0 + f(x - X0)));
    low.unshift(keep(x, Y0 + g(x - X0)));
  }
  return `${pl([...up, ...low])}Z`;
};
const half = (x: number, w: number, b: number): number =>
  0.78 * (w * (1 - (x / 48) ** 2 * 0.55) + b * Math.exp(-((x / 11.7) ** 2))) * (1 + 0.1 * Math.sin(x * 0.4 + w));
const glow = (w: number, b: number): string =>
  strip(
    (x) => -half(x, w, b),
    (x) => 0.92 * half(x, w, b),
  );
/** 塵の [x, y, 太さの半分] */
const DUST = [
  [-24, 0.8, 2],
  [-16, -0.5, 1.6],
  [-9, -1.1, 2.3],
  [-3, -0.2, 1.7],
  [3, -0.9, 1.4],
  [9, -0.3, 2.3],
  [16, -1.2, 1.6],
  [24, 0.3, 2],
] as const;
const dust = (x: number): [number, number] => {
  const i = Math.max(
      0,
      DUST.findLastIndex((d) => d[0] <= x),
    ),
    a = DUST[i],
    b = DUST[Math.min(DUST.length - 1, i + 1)],
    f = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0,
    e = f * f * (3 - 2 * f);
  return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * f];
};
const MILKY =
  P('fa', glow(9, 7), ' style="opacity:.2"') +
  P('fa', glow(5.4, 6), ' style="opacity:.5"') +
  P(
    'hd',
    strip(
      (x) => dust(x)[0] - dust(x)[1],
      (x) => dust(x)[0] + 0.8 * dust(x)[1],
    ),
  );
const STARS = Array.from({ length: 20 }, (_, i): [number, number, number] => [
  X0 + (hn(i) - 0.5) * 42,
  Y0 + (hn(i + 50) - 0.5) * 39,
  r1(0.45 + 0.55 * hn(i + 90)),
])
  .filter(([x, y]) => Math.abs(y - Y0) > 8.5 && Math.hypot(x - X0, y - Y0) < R - 2)
  .map(([x, y, r]) => gbDot('fc', x, y, r))
  .join('');

/* 右の円: いて座A*を回る恒星 */
/** 中心のマークの位置と、1″ の長さ */
const CX = 97,
  K = 118;
/**
 * 恒星 S38・S55・S2 の軌道。[色, 長半径 ″, 離心率, 近点の向き, それに直交する向き, 1 周の図柄で回る数, 初めの位置]。
 * 値は src/tools/milky-way-center/orbits.ts から計算し、S2 の長い側が左へ向くように回した。周期は区切りよく丸めた
 */
const ORBITS: readonly ['a' | 'b', number, number, P2, P2, number, number][] = [
  ['b', 0.1416, 0.8201, [0.0551, -0.9973], [-0.988, -0.0476], 3, 0.97],
  ['b', 0.1078, 0.7209, [-0.9712, -0.0101], [-0.1166, 0.8913], 5, 0.7],
  ['a', 0.1255, 0.8839, [0.7577, 0], [-0.2561, -0.9198], 4, 0.36],
];
type Orbit = (typeof ORBITS)[number];
const at = ([, a, e, p, q]: Orbit, k: number): P2 => {
  const x = a * (Math.cos(k) - e),
    y = a * Math.sqrt(1 - e * e) * Math.sin(k);
  return [CX + K * (p[0] * x + q[0] * y), Y0 - K * (p[1] * x + q[1] * y)];
};
/** 平均近点角 m から離心近点角を求める */
const solve = (e: number, m: number): number => {
  const w = mod(m + Math.PI, TAU) - Math.PI;
  let k = e > 0.8 ? Math.sign(w || 1) * Math.PI : w;
  for (let i = 0; i < 30; i++) k -= (k - e * Math.sin(k) - w) / (1 - e * Math.cos(k));
  return k;
};
const inside = ([x, y]: P2, pad = 0): boolean => Math.hypot(x - X1, y - Y0) < R - pad;
/** 円の外に出た所を除いた線 */
const cut = (pts: P2[]): string => {
  const runs: P2[][] = [[]];
  for (const p of pts) {
    if (inside(p, 0.4)) runs[runs.length - 1].push(p);
    else if (runs[runs.length - 1].length) runs.push([]);
  }
  return runs.map((r) => (r.length > 1 ? pl(r) : '')).join('');
};
const PATHS = ORBITS.map((o) =>
  P(o[0], cut(Array.from({ length: 73 }, (_, i) => at(o, (TAU * i) / 72))), ` opacity="${o[0] === 'a' ? 0.75 : 0.4}"`),
).join('');
const star = (o: Orbit, t: number): string => {
  const [c, , e, , , laps, from] = o,
    m = TAU * ((laps * t) / loop + from),
    tail = Array.from({ length: 11 }, (_, i) => at(o, solve(e, m - 0.75 * (1 - i / 10)))),
    p = tail[10];
  const line = cut(tail);
  return (
    (line ? P(`${c} w`, line, ' opacity=".8"') : '') +
    (inside(p, 2.5) ? gbDot('hd', p[0], p[1], 3.6) + gbDot(`f${c}`, p[0], p[1], 2.5) : '')
  );
};
const MARK = [
  ['hl', 5.8],
  ['kr w', 5.2],
]
  .map(([c, l]) =>
    P(
      String(c),
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]
        .map(([a, b]) =>
          pl([
            [CX + a * 2.2, Y0 + b * 2.2],
            [CX + a * Number(l), Y0 + b * Number(l)],
          ]),
        )
        .join(''),
    ),
  )
  .join('');

/* 天の川の中心を四角で囲み、その中を右の円に拡大する */
const circle = (c: string, x: number): string => `<circle class="${c}" cx="${x}" cy="${Y0}" r="${R}"/>`;
const TOUCH = R * 0.55,
  HIGH = r1(R * 0.835);
const BACK =
  P('kr', `M${X0 + 3} 21.3L${r1(X1 - TOUCH)} ${r1(Y0 - HIGH)}M${X0 + 3} 26.7L${r1(X1 - TOUCH)} ${r1(Y0 + HIGH)}`) +
  circle('hd', X0) +
  circle('hd', X1) +
  MILKY +
  STARS +
  PATHS +
  MARK;
const FRONT = circle('c', X0) + circle('c', X1) + P('kr', `M${X0 - 3} 21H${X0 + 3}V27H${X0 - 3}Z`);

/** 天の川といて座A*: 天の川の中心を拡大すると、いて座A*のまわりを恒星が回っている */
export const art = (t: number): string => BACK + ORBITS.map((o) => star(o, t)).join('') + FRONT;
