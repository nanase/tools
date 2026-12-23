/** 信号つき交差点: 赤信号と一緒に右折矢印が出ている間に、右折の車だけが曲がる */
import { mod, P, r1 } from '../draw';
import { car, eye, shape, thin, type XY } from '../shared/street';

/* 道路。中心が原点で、左側通行。左の車線は直進、右の車線は右折 */
const HALF = 6.6,
  LEFT_LANE = 4.95,
  RIGHT_LANE = 1.65,
  STOP = 11,
  FAR = 70;
/** 画面の x の範囲。左の信号機を除く */
const X0 = 40;
const project = eye(79, 23.6, 2.02, 0.14, 0.47, 0.88);

/** 上から見て、q × 90° 回す */
const spin = (p: readonly XY[], q: number): XY[] => {
  const c = [1, 0, -1, 0][q],
    s = [0, 1, 0, -1][q];
  return p.map(([x, y]) => [x * c - y * s, x * s + y * c]);
};

/* 手前から来る車の道すじ */
const AHEAD: readonly XY[] = [
  [-LEFT_LANE, FAR],
  [-LEFT_LANE, -FAR],
];
const TURN: readonly XY[] = [
  [-RIGHT_LANE, FAR],
  ...Array.from({ length: 13 }, (_, i): XY => {
    const R = 10,
      a = Math.PI + (i / 12) * (Math.PI / 2);
    return [R - RIGHT_LANE + R * Math.cos(a), R - RIGHT_LANE + R * Math.sin(a)];
  }),
  [FAR, -RIGHT_LANE],
];
type Track = (d: number) => { x: number; y: number; h: number };
/** 折れ線の道すじの、長さ d の所の車の位置と向き */
function track(p: readonly XY[]): Track {
  const at = [0];
  for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const spot = (d: number): XY => {
    let i = 1;
    while (i < p.length - 1 && at[i] < d) i++;
    const k = (d - at[i - 1]) / (at[i] - at[i - 1]);
    return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k];
  };
  return (d) => {
    const [x0, y0] = spot(d - 1.4),
      [x1, y1] = spot(d + 1.4);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, h: Math.atan2(y1 - y0, x1 - x0) };
  };
}

/* 信号の 1 周。青 → 黄 → 右折矢印 → 黄 → 赤で、赤の間に横の道の車が通る */
export const loop = 8;
const GREEN = 3.85,
  ARROW = 6.5,
  CROSS = 1.6;
/** 列ごとの、車が出る時刻と道すじと色 */
const LINES: readonly { at: number; path: Track; colors: readonly string[] }[] = [
  { at: GREEN, path: track(AHEAD), colors: ['fc', 'fb'] },
  { at: GREEN + 0.1, path: track(spin(AHEAD, 2)), colors: ['fb', 'fc'] },
  { at: ARROW, path: track(TURN), colors: ['fa', 'fa'] },
  { at: CROSS, path: track(spin(AHEAD, 1)), colors: ['fb'] },
  { at: CROSS + 0.1, path: track(spin(AHEAD, 3)), colors: ['fc'] },
];
/** 列の間隔・続いて出るまでの時間・速さ・加速度 */
const GAP = 6.6,
  LAG = 0.55,
  SPEED = 18,
  ACC = 12;
/** 列の n 番目の車が、先頭の停止の位置から進んだ道のり。u は列が出てからの時間で、出る前は後ろから来て待つ */
function moved(u: number, n: number): number {
  const w = u - n * LAG;
  if (w > 0) return (w < SPEED / ACC ? (ACC * w * w) / 2 : SPEED * (w - SPEED / ACC / 2)) - n * GAP;
  const k = Math.min(1, (w + loop - 2.6 + n * LAG) / 2.4 - n * 0.2);
  return -n * GAP - 34 * (1 - k) ** 2 * (k < -1 ? 9 : 1);
}

/** 腕 q の長方形 */
const rect = (x0: number, x1: number, y0: number, y1: number, q: number): string =>
  shape(
    spin(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      q,
    ).map(([x, y]) => project(x, y)),
  );
const each = (f: (q: number) => string): string => [0, 1, 2, 3].map(f).join('');
const GROUND = (() => {
  const N = 5,
    w = (2 * HALF) / N,
    /* 1 つの角。縁石は半径 3.5 の丸み */
    corner: XY[] = [
      [-HALF, 60],
      ...Array.from({ length: 5 }, (_, i): XY => {
        const a = (i / 4) * (Math.PI / 2);
        return [-HALF - 3.5 + 3.5 * Math.cos(a), 10 - 3.5 * Math.sin(a)];
      }),
    ],
    zebra = (q: number): string =>
      Array.from({ length: N }, (_, i) => rect(-HALF + (i + 0.22) * w, -HALF + (i + 0.78) * w, 7, 9.5, q)).join('');
  return (
    thin(0.45, P('fc', shape([0, 1, 2, 3].flatMap((q) => spin(corner, q)).map(([x, y]) => project(x, y))))) +
    thin(0.8, P('pl', each(zebra))) +
    thin(
      0.8,
      P(
        'pl',
        each((q) => rect(-HALF, 0, 10.5, 11.3, q) + rect(-0.2, 0.2, 11.3, 60, q)),
      ),
    )
  );
})();

/** 信号機。左から青・黄・赤で、赤の下に右折矢印。on は点いている灯の番号 */
function signal(on: number, arrow: boolean): string {
  const lamp = (cls: string, x: number): string => `<circle class="${cls}" cx="${x}" cy="11" r="4.4"/>`;
  return (
    P('c w', 'M10 4V45') +
    P('fs', 'M5 9.5a5 5 0 0 1 5 -5H32a5 5 0 0 1 5 5v3a5 5 0 0 1 -5 5H10a5 5 0 0 1 -5 -5Z') +
    P('fs', 'M24.3 17.5h12.4v9.6a2.4 2.4 0 0 1 -2.4 2.4h-7.6a2.4 2.4 0 0 1 -2.4 -2.4Z') +
    [11.2, 21, 30.8].map((x, i) => lamp('fs', x) + (i === on ? lamp(['fb', 'fa', 'fr'][i], x) : '')).join('') +
    thin(arrow ? 1 : 0.22, P(arrow ? 'fb' : 'fc', 'M26 22.2h4.4v-2.7l4.8 4l-4.8 4v-2.7h-4.4Z'))
  );
}

/* 止まっているときは、右折の 1 台目が曲がり始めたところ */
export function art(t: number): string {
  const now = mod(t, loop),
    list: { y: number; s: string }[] = [];
  for (const { at, path, colors } of LINES) {
    /* 列が出てからの時間。出ていく途中の、1 周前の車も描く */
    const u = mod(now - at + loop / 2, loop) - loop / 2;
    for (const v of [u, u + loop])
      colors.forEach((color, n) => {
        const d = moved(v, n);
        if (d < -40) return;
        const c = path(FAR - STOP - 3 + d),
          [x, y] = project(c.x, c.y),
          /* 範囲の端では薄くして消し、途中で切れた車を見せない */
          o = Math.min(x - X0 - 4, 112 - x, y - 4, 44 - y) / 4 + 1;
        if (o <= 0.05) return;
        const s = car(project, c.x, c.y, c.h, color);
        list.push({ y, s: o >= 1 ? s : thin(r1(o), s) });
      });
  }
  const cars = list
      .sort((a, b) => a.y - b.y)
      .map((v) => v.s)
      .join(''),
    arrow = now >= ARROW - 0.15 || now < 0.6,
    yellow = (now >= 5.35 && now < 5.9) || (now >= 0.6 && now < 1.1),
    green = now >= GREEN - 0.1 && now < 5.35;
  return `<svg x="${X0}" y="3" width="${116 - X0}" height="42" viewBox="${X0} 3 ${116 - X0} 42">${GROUND}${cars}</svg>${signal(green ? 0 : yellow ? 1 : 2, arrow)}`;
}
