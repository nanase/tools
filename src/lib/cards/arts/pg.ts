/** ping と traceroute: 海を越えてサーバまで往復する封筒。ルータを通るたびに数（TTL）が 1 減る */
import { P, pl, r1 } from '../draw';

export const loop = 4.2;

type XY = readonly [number, number];
/** 封筒の通り道。PC・3 台のルータ・サーバの手前 */
const PATH: readonly XY[] = [
  [28, 34.2],
  [33, 37],
  [49, 25],
  [87, 37],
  [95.5, 32.5],
];
/** 各区間にかける時間の割合。海を渡る区間を長くする */
const SHARE = [0.2, 0.2, 0.4, 0.2];
/** 行き・サーバで待つ間・帰りの長さと、止まっている絵の時刻 [s] */
const OUT = 1.9,
  STAY = 0.35,
  BACK = 1.55,
  T0 = 1.27;

/** 行きの割合 u の位置と、いまの区間 */
function spot(u: number): [x: number, y: number, leg: number] {
  let v = u,
    i = 0;
  while (i < 3 && v > SHARE[i]) v -= SHARE[i++];
  const k = Math.min(1, v / SHARE[i]),
    [ax, ay] = PATH[i],
    [bx, by] = PATH[i + 1];
  return [ax + (bx - ax) * k, ay + (by - ay) * k, i];
}
/** 封筒。中心が (x, y) */
function mail(c: string, x: number, y: number): string {
  const X = r1(x - 5),
    Y = r1(y - 3.6),
    box = `M${X} ${Y}h10v7.2h-10Z`;
  return P('hd', box) + P(c, `${box}M${X} ${Y}l5 4.1l5 -4.1`);
}
/** 円柱の形のルータ。(x, y) は上の面の中心 */
function router(x: number, y: number): string {
  const side = `M${x - 7} ${y}v5a7 3 0 0 0 14 0v-5`,
    top = `M${x - 7} ${y}a7 3 0 1 0 14 0a7 3 0 1 0 -14 0Z`,
    mark = `M${x - 3.5} ${r1(y - 1.2)}L${x + 3.5} ${r1(y + 1.2)}M${x + 3.5} ${r1(y - 1.2)}L${x - 3.5} ${r1(y + 1.2)}`;
  return (
    P('hd', `${side}Z`) + P('fb', `${side}Z`, ' opacity=".45"') + P('hd', top) + P('b', side + top) + P('b t', mark)
  );
}
/** 線で書いた数字。幅 1・高さ 2 の範囲の中の折れ線 */
const DIGIT: Record<string, number[][][]> = {
  1: [
    [
      [0.15, 0.35],
      [0.6, 0],
      [0.6, 2],
    ],
  ],
  2: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 2],
      [1, 2],
    ],
  ],
  3: [
    [
      [0, 0],
      [1, 0],
      [1, 2],
      [0, 2],
    ],
    [
      [0.2, 1],
      [1, 1],
    ],
  ],
  4: [
    [
      [0, 0],
      [0, 1.15],
      [1, 1.15],
    ],
    [
      [1, 0],
      [1, 2],
    ],
  ],
  6: [
    [
      [1, 0],
      [0, 0],
      [0, 2],
      [1, 2],
      [1, 1],
      [0, 1],
    ],
  ],
};
/** 高さ 7 の数字の並び。左上が (x, y) */
const num = (c: string, s: string, x: number, y: number): string =>
  P(
    c,
    [...s]
      .flatMap((d, i) => DIGIT[d].map((l) => pl(l.map(([a, b]) => [x + i * 5.46 + a * 3.5, y + b * 3.5]))))
      .join(''),
  );

/* 斜めに横切る海と波、線、PC、ルータ、サーバの棚 */
const STILL =
  P('fb', 'M88 0H110L66 48H44Z', ' opacity=".22"') +
  P('b t', 'M91 6q2 -2.4 4 0t4 0M62 43q2 -2.4 4 0t4 0M55.5 37.5q2 -2.4 4 0M82 14.5q2 -2.4 4 0t4 0') +
  P('c', 'M24 32L33 37L49 25M87 37L105 27') +
  P('c d', 'M49 25L87 37') +
  P('fs', 'M4 15H22V28H4Z') +
  P('c', 'M1 32H25') +
  P('b', 'M8 19.5L10.5 21.5L8 23.5M13 23.5H17') +
  router(33, 35) +
  router(49, 22) +
  router(87, 34) +
  P('fs', 'M101 8H117V35H101Z') +
  P('c', 'M101 17H117M101 26H117');

export function art(t: number): string {
  /* 1 周の端で同じ絵に戻るよう、端数を落とす */
  const u = Math.round(((t + T0) % loop) * 1000) / 1000,
    back = u - OUT - STAY;
  let s = STILL + P(u > OUT && back < 0 ? 's3' : 'c', 'M105 12.5H109M105 21.5H109M105 30.5H109');
  if (u < OUT) {
    const [x, y, i] = spot(u / OUT);
    s += mail('s4', x, y - 8) + num('s4', `6${4 - i}`, x - 4.5, y - 22);
  } else if (back > 0 && back < BACK) {
    const [x, y] = spot(1 - back / BACK);
    s += mail('s3', x, y - 8);
  }
  return s;
}
