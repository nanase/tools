/** ラウンドアバウト: 標識の向こうで、環道の車が目の前を横切り、待っていた車が続いて入る */
import { ease, mod, P, r1 } from '../draw';

type XY = readonly [x: number, y: number];
const QUARTER = Math.PI / 2;

/* 道路。中心が原点で、x が右・y が手前。左側通行なので、車は上から見て時計回りに走る */
const ISLAND = 6.6,
  RING = 10,
  OUTER = 13.6,
  /** 車線の中心と、道の縁。道の中央からの距離 */
  LANE = 2.1,
  EDGE = 4,
  /** 待つ車が止まる位置 */
  STOP = 17.7,
  FAR = 110;

/* 車の流れ。入口ごとに GAP 秒おきに 1 台入る */
const GAP = 2.2,
  SPEED = 12,
  START = 0.6,
  /** 停止線と、列の中の間隔 */
  FIRST = 11,
  NEXT = 7.2,
  LAG = [0, 0.22, -0.12, 0.12],
  /** 入口ごとの、交互に来る車の色 */
  COLORS = [
    ['fa', 'fa'],
    ['fb', 'fb'],
    ['fc', 'fc'],
    ['fb', 'fb'],
  ];
export const loop = 2 * GAP;

/* 見る向き。画面の x の範囲は、左の標識を除いた LEFT から 116 まで */
const CX = 74,
  CY = 19,
  SCALE = 2.35,
  COS = Math.cos(0.1),
  SIN = Math.sin(0.1),
  TILT = 0.47,
  UP = 0.86,
  LEFT = 17;
const project = (x: number, y: number, z = 0): XY => [
  CX + SCALE * (x * COS - y * SIN),
  CY + SCALE * ((x * SIN + y * COS) * TILT - z * UP),
];
/** 腕の座標（外向き x）の点を、角 a の腕へ移して映す */
const onArm = (a: number, x: number, y: number): XY =>
  project(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a));

const shape = (p: readonly XY[]): string => `M${p.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`;
/** fc などの濃さは CSS で決まるので、外側の g で薄くする */
const thin = (o: number, s: string): string => `<g opacity="${o}">${s}</g>`;
/** 2 次のベジェ曲線の 1 つの座標 */
const curve = (a: number, b: number, c: number, t: number): number =>
  (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c;

/** 入口から入り、半周して向かいへ出る道すじ。[x, y, 道のり] */
const ROUTE = (() => {
  const a = Math.PI / 5,
    k = (RING * Math.sin(a) - LANE) / Math.cos(a),
    bend = RING * Math.cos(a) + k * Math.sin(a),
    out: (readonly [number, number, number])[] = [],
    add = (x: number, y: number): void => {
      const q = out.at(-1);
      out.push([x, y, q ? q[2] + Math.hypot(x - q[0], y - q[1]) : 0]);
    },
    ramp = (i: number, side: 1 | -1): void =>
      add(side * curve(15.4, bend, RING * Math.cos(a), i / 8), curve(LANE, LANE, RING * Math.sin(a), i / 8));
  add(FAR, LANE);
  for (let i = 0; i <= 8; i++) ramp(i, 1);
  for (let i = 1; i <= 24; i++) {
    const g = a + ((Math.PI - 2 * a) * i) / 24;
    add(RING * Math.cos(g), RING * Math.sin(g));
  }
  for (let i = 7; i >= 0; i--) ramp(i, -1);
  add(-FAR, LANE);
  return out;
})();
function along(s: number): XY {
  const d = s + FAR - STOP;
  let i = 1;
  while (i < ROUTE.length - 1 && ROUTE[i][2] < d) i++;
  const [x0, y0, s0] = ROUTE[i - 1],
    [x1, y1, s1] = ROUTE[i],
    k = (d - s0) / (s1 - s0);
  return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
}
/** 出発から u 秒の道のり。0 より前は、列の中で 1 台分ずつ進んで待つ */
function distance(u: number): number {
  if (u >= 0) return u < START ? (SPEED * u * u) / (2 * START) : SPEED * (u - START / 2);
  const k = Math.ceil(-u / GAP),
    q = k - ease((u + k * GAP - 0.15) / 1.3);
  return q < 1 ? -FIRST * q : -FIRST - NEXT * (q - 1);
}

/** 輪郭を、中心から e だけ外へ広げる */
function grow(p: readonly XY[], e: number): string {
  const x = p.reduce((sum, q) => sum + q[0], 0) / p.length,
    y = p.reduce((sum, q) => sum + q[1], 0) / p.length;
  return shape(
    p.map(([a, b]) => {
      const l = Math.hypot(a - x, b - y) || 1;
      return [a + ((a - x) / l) * e, b + ((b - y) / l) * e];
    }),
  );
}
/** 点を囲む凸の輪郭 */
function hull(points: readonly XY[]): XY[] {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    half = (list: XY[]): XY[] => {
      const h: XY[] = [];
      for (const v of list) {
        while (h.length > 1) {
          const a = h[h.length - 2],
            b = h[h.length - 1];
          if ((b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]) > 0) break;
          h.pop();
        }
        h.push(v);
      }
      h.pop();
      return h;
    };
  return [...half(s), ...half(s.reverse())];
}

/** 斜めから見た車。車体と屋根の 2 段 */
function car(x: number, y: number, h: number, color: string): string {
  const L = 2.7,
    W = 1.35,
    at = (a: number, b: number, z: number): XY =>
      project(x + a * Math.cos(h) - b * Math.sin(h), y + a * Math.sin(h) + b * Math.cos(h), z),
    slab = (x0: number, x1: number, w: number, z: number): XY[] => [
      at(x0, -w, z),
      at(x1, -w, z),
      at(x1, w, z),
      at(x0, w, z),
    ],
    body = hull([...slab(-L, L, W, 0.2), ...slab(-L, L, W, 1.5)]),
    roof = slab(-L * 0.52, L * 0.14, W * 0.8, 2.8),
    cabin = hull([...slab(-L * 0.76, L * 0.46, W * 0.92, 1.5), ...roof]);
  return (
    P('hd', grow(hull([...body, ...cabin]), 0.7)) +
    P(color, shape(body)) +
    P(color, shape(cabin)) +
    P('hd', shape(cabin), ' opacity=".45"') +
    P(color, shape(roof))
  );
}
/** 範囲の端では薄くして消し、途中で切れた車を見せない */
function fade([x, y]: XY, s: string): string {
  const o = Math.min(x - LEFT - 5.5, 110.5 - x, y - 7, 42.6 - y) / 3 + 1;
  return o <= 0.05 ? '' : o >= 1 ? s : thin(r1(o), s);
}

/** 4 本の道と環道を 1 つにした輪郭 */
function roads(): string {
  const p: XY[] = [],
    e = 0.62,
    corner = (a: number, t: number, side: 1 | -1): void => {
      p.push(
        onArm(
          a,
          curve(OUTER + 6, OUTER * 0.98, OUTER * Math.cos(e), t),
          side * curve(EDGE, EDGE + 0.2, OUTER * Math.sin(e), t),
        ),
      );
    };
  for (let i = 0; i < 4; i++) {
    const a = i * QUARTER;
    p.push(onArm(a, 60, -EDGE), onArm(a, 60, EDGE));
    for (let j = 0; j <= 4; j++) corner(a, j / 4, 1);
    for (let j = 1; j < 4; j++) {
      const g = e + ((QUARTER - 2 * e) * j) / 4;
      p.push(onArm(a, OUTER * Math.cos(g), OUTER * Math.sin(g)));
    }
    for (let j = 4; j >= 0; j--) corner(a + QUARTER, j / 4, -1);
  }
  return shape(p);
}
/** 手前の道に引く、長方形の白線 */
const paint = (x0: number, x1: number, y0: number, y1: number): string =>
  shape([onArm(QUARTER, x0, y0), onArm(QUARTER, x1, y0), onArm(QUARTER, x1, y1), onArm(QUARTER, x0, y1)]);
const disc = (cls: string, r: number, ex = ''): string =>
  `<ellipse class="${cls}" cx="${CX}" cy="${CY}" rx="${r1(SCALE * r)}" ry="${r1(SCALE * r * TILT)}"${ex}/>`;

const STRIPE = (2 * EDGE) / 7;
const GROUND =
  thin(0.3, P('fc', roads())) +
  thin(0.6, P('fc', [0, 2, 4, 6].map((i) => paint(21, 24, i * STRIPE - EDGE, (i + 1) * STRIPE - EDGE)).join(''))) +
  thin(0.6, P('fc', paint(13.8, 14.6, 0.2, 3.9))) +
  disc('hd', ISLAND) +
  disc('fa', ISLAND, ' opacity=".25"') +
  disc('hd', ISLAND - 1.7) +
  thin(0.35, disc('fc', ISLAND - 1.7)) +
  disc('c', ISLAND);

/** 環状の交差点の標識 */
const SIGN = (() => {
  const X = 17,
    Y = 16,
    at = (r: number, a: number): XY => [X + r * Math.cos(a), Y + r * Math.sin(a)],
    ring = [0, 1, 2, 3, 4, 5],
    arrow = (a: number): string =>
      shape([
        ...ring.map((i) => at(8.6, a + i * 0.2)),
        at(10.2, a + 0.95),
        at(6.7, a + 1.75),
        at(3.2, a + 0.95),
        ...ring.map((i) => at(4.8, a + (5 - i) * 0.2)),
      ]),
    plate = (cls: string, r: number): string => `<circle class="${cls}" cx="${X}" cy="${Y}" r="${r}"/>`;
  return (
    P('w c', `M${X} ${Y}V45`) +
    plate('hd', 12) +
    plate('fb', 11) +
    P('hd', [0, 1, 2].map((i) => arrow(i * 2.0944 - 1.9)).join(''))
  );
})();

/* 止まっているときは、環道の車が切れて次の車が入るところ */
export function art(t: number): string {
  const now = t + 2.27,
    turn = Math.floor(now / GAP),
    since = now - turn * GAP,
    list: { y: number; s: string }[] = [];
  COLORS.forEach((colors, i) => {
    const a = i * QUARTER,
      c = Math.cos(a),
      n = Math.sin(a);
    for (let k = -2; k <= 6; k++) {
      const s = distance(since + k * GAP + LAG[i]),
        [x0, y0] = along(s - 1.3),
        [x1, y1] = along(s + 1.3),
        mx = (x0 + x1) / 2,
        my = (y0 + y1) / 2,
        x = mx * c - my * n,
        y = mx * n + my * c,
        p = project(x, y);
      if (p[0] <= 0 || p[0] >= 120 || p[1] <= -1 || p[1] >= 50) continue;
      list.push({ y: p[1], s: fade(p, car(x, y, Math.atan2(y1 - y0, x1 - x0) + a, colors[mod(turn - k, 2)])) });
    }
  });
  const cars = list
    .sort((a, b) => a.y - b.y)
    .map((v) => v.s)
    .join('');
  return `<svg x="${LEFT}" y="3" width="${116 - LEFT}" height="42" viewBox="${LEFT} 3 ${116 - LEFT} 42">${GROUND}${cars}</svg>${SIGN}`;
}
