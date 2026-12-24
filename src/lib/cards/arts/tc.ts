/** TCP: 3 軒の家のパケットが 1 本の細い回線へ並び、サーバへ向かう。並びきれない分は消え、確認が戻る */
import { ease, P, pl, r1 } from '../draw';

export const loop = 6;

type XY = [number, number];
/** 送り手ごとの塗りと線の class */
const FILL = ['w4', 'w0', 'fb'],
  LINE = ['s4', 's1', 'b'];
/** 1 個が回線へ出る間隔・並べる数・家からルータまで・回線の上・確認が戻る時間と、止まっている絵の時刻 [s] */
const SVC = 0.4,
  CAP = 5,
  IN = 0.8,
  LINK = 1.1,
  ACK = 1.7,
  T0 = 3.45;

interface Box {
  who: number;
  /** ルータに着く時刻と、回線へ出る時刻 */
  at: number;
  go: number;
  drop: boolean;
}
/** 0.2 秒ごとに順番に着く 15 個。CAP 個を超えて並ぶ分は消える */
const BOXES = ((): Box[] => {
  let free = 0;
  return Array.from({ length: 15 }, (_, i) => {
    const at = i * 0.2,
      go = Math.max(at, free),
      drop = go - at > (CAP - 0.02) * SVC;
    if (!drop) free = go + SVC;
    return { who: i % 3, at, go, drop };
  });
})();

const HOME: XY[] = [
    [38, 15.5],
    [24, 22.5],
    [10, 29.5],
  ],
  /** 家の前からルータまでの道 */
  DOOR: XY[][] = [
    [
      [43, 16.5],
      [52, 21],
    ],
    [
      [29, 23.5],
      [36, 27],
      [49, 21],
    ],
    [
      [15, 30.5],
      [26, 36],
      [49, 24.5],
    ],
  ],
  ROUTER: XY = [52, 21.5],
  END: XY = [104, 45.5];
/** 折れ線 w の上で、始めから k（0〜1）進んだ所 */
function along(w: XY[], k: number): XY {
  const s = w.slice(1).map(([x, y], i) => Math.hypot(x - w[i][0], y - w[i][1]));
  let d = Math.max(0, Math.min(1, k)) * s.reduce((a, b) => a + b, 0),
    i = 0;
  while (i < s.length - 1 && d > s[i]) d -= s[i++];
  const f = d / s[i];
  return [w[i][0] + (w[i + 1][0] - w[i][0]) * f, w[i][1] + (w[i + 1][1] - w[i][1]) * f];
}
/** 回線の上の点。k = 0 がルータ、1 がサーバで、up だけ上の奥へずらす */
const on = (k: number, up = 0): XY => [
  ROUTER[0] + (END[0] - ROUTER[0]) * k + up * 0.55,
  ROUTER[1] + (END[1] - ROUTER[1]) * k - up,
];
/** 待ち行列の先頭の位置と、1 個分の間隔 */
const HEAD = 0.54,
  STEP = 0.085;

function house([x, y]: XY, k: number): string {
  const roof = `M${x - 8.5} ${y - 7.5}l8.5 4.7l8.5 -4.7l-8.5 -6Z`;
  return (
    P('hd', `M${x - 7} ${y - 3}v-6l7 -4.5l7 4.5v6l-7 4Z`) +
    P('c', `M${x - 7} ${y - 8}v5l7 4l7 -4v-5M${x} ${y + 1}v-5`) +
    P('hd', roof) +
    P(FILL[k], roof, ' opacity=".85"')
  );
}
/** 立方体のパケット。(x, y) は底の面の手前の角、a は 1 辺 */
function cube(k: number, x: number, y: number, a: number, op = 1): string {
  const h = a * 0.866,
    v = a * 0.5,
    face = (c: string, p: XY[], o: number): string => P(c, `${pl(p)}Z`, ` opacity="${r1(o * 100) / 100}"`),
    L: XY = [x - h, y - v],
    R: XY = [x + h, y - v],
    lt: XY = [x - h, y - v - a],
    rt: XY = [x + h, y - v - a],
    mid: XY = [x, y - a],
    top: XY = [x, y - 2 * a];
  return (
    face('hd', [[x, y], L, lt, top, rt, R], op) +
    face(FILL[k], [[x, y], L, lt, mid], 0.8 * op) +
    face(FILL[k], [[x, y], R, rt, mid], op) +
    face(FILL[k], [mid, lt, top, rt], 0.5 * op)
  );
}
const cross = (x: number, y: number, r: number): string =>
  P('s0', `M${r1(x - r)} ${r1(y - r)}l${2 * r} ${2 * r}M${r1(x + r)} ${r1(y - r)}l${-2 * r} ${2 * r}`);
/** 届いたという確認。✓ の丸 */
const ok = (k: number, x: number, y: number, r: number): string =>
  `<circle class="hd" cx="${r1(x)}" cy="${r1(y)}" r="${r}"/><circle class="${LINE[k]}" cx="${r1(x)}" cy="${r1(y)}" r="${r}"/>${P(
    LINE[k],
    `M${r1(x - r * 0.45)} ${r1(y)}l${r1(r * 0.35)} ${r1(r * 0.4)}l${r1(r * 0.6)} ${r1(-r * 0.75)}`,
  )}`;

/** 川・道・回線・家・ルータ */
const TOWN =
  P('fb', 'M93 0H115L71 48H49Z', ' opacity=".2"') +
  P('b t', 'M98 6.5q2 -2.4 4 0t4 0M62 44.5q2 -2.4 4 0t4 0M89 14.5q2 -2.4 4 0') +
  DOOR.map((d) => P('c', pl(d))).join('') +
  P('c w', pl([on(0), on(1)])) +
  HOME.map(house).join('') +
  P('fs', 'M45 20v4a7 3.2 0 0 0 14 0v-4') +
  P('fs', 'M45 20a7 3.2 0 1 0 14 0a7 3.2 0 1 0 -14 0Z');
const SERVER =
  P('fs', 'M101 16h16v29h-16Z') + P('c', 'M101 25.7h16M101 35.3h16') + P('s3', 'M105 21h4M105 30.5h4M105 40h4');
/** 待ち行列の囲み */
const SHELF = ((): string => {
  const [ax, ay] = on(HEAD - STEP * CAP - 0.02),
    [bx, by] = on(HEAD);
  return P(
    'c t',
    `${pl([
      [ax - 5, ay + 1.5],
      [ax + 1, ay - 2],
      [bx + 5.5, by - 1],
      [bx - 0.5, by + 2.5],
    ])}Z`,
  );
})();

export function art(t: number): string {
  const now = Math.round(((t + T0) % loop) * 1000) / 1000,
    cubes: [order: number, svg: string][] = [];
  let acks = '',
    lost = '';
  for (const { who, at, go, drop } of BOXES)
    for (const T of [now - loop, now, now + loop]) {
      const s = T - at;
      if (s < -IN) continue;
      if (s < 0) {
        const [x, y] = along(DOOR[who], 1 + s / IN);
        cubes.push([-1, cube(who, x, y + 1.5, 4.2)]);
        continue;
      }
      if (drop) {
        if (s >= 1.6) continue;
        const k = ease(s / 0.5);
        lost += cube(who, 52 - 4 * k, 23 + 23 * k, 5.4, s < 0.5 ? 1 : 0.3) + (s > 0.4 ? cross(48, 40.6, 3.4) : '');
        continue;
      }
      const wait = (go - T) / SVC,
        k = (T - go) / LINK,
        a = (T - go - LINK) / ACK;
      if (wait > 0) {
        const p = HEAD - STEP * wait,
          [x, y] = on(p * Math.min(1, s / 0.25));
        cubes.push([p, cube(who, x, y + 2, 4.6)]);
      } else if (k < 1) {
        const [x, y] = on(HEAD + (0.97 - HEAD) * k);
        cubes.push([HEAD + k, cube(who, x, y + 2, 4.6)]);
      } else if (a < 1) {
        const [x, y] = on(0.74 - 0.68 * a, 11);
        acks += ok(who, x, y, 2.6);
      }
    }
  cubes.sort((a, b) => a[0] - b[0]);
  return TOWN + lost + SHELF + cubes.map((c) => c[1]).join('') + SERVER + acks;
}
