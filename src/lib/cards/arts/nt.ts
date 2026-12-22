/** ネットワークトポロジー: 横長に伸ばしたピーターセングラフ（10 ノード・15 本）を行き交うパケット。TTL が減るごとに色が変わる */
import { mod, P, r1, TAU } from '../draw';

type XY = readonly [number, number];
/** path = 通るノード、at = 送り出す時刻 [ホップ] */
type Packet = readonly [path: readonly number[], at: number];

/** 1 ホップの時間 [s]。ページと同じく、エッジの長さによらない */
const HOP = 0.5;
/** 1 周の長さ [ホップ] */
const L = 8;
/** 全部のパケットが 3 ホップで着く */
const HOPS = 3;
const R = 2.4;
/** 跡の長さと、到着の輪が消えるまでの時間 [ホップ] */
const TAIL = 0.9;
const HOLD = 1;
/** 止まっている絵に選んだ時刻 [ホップ] */
const T0 = 1.6;
/** k ホップ目の色 */
const COL = ['s4', 's3', 's2', 's1'];

const N: XY[] = Array.from({ length: 10 }, (_, i) => {
  const a = (i % 5) * 0.2 * TAU - TAU / 4,
    inner = i > 4;
  return [60 + (inner ? 25 : 50) * Math.cos(a), 26 + (inner ? 10.5 : 19) * Math.sin(a)];
});
const EDGES = [0, 1, 2, 3, 4].flatMap((i) => [
  [i, (i + 1) % 5],
  [i, i + 5],
  [i + 5, 5 + ((i + 2) % 5)],
]);
const PACKETS: Packet[] = [
  [[4, 9, 6, 1], 0],
  [[3, 2, 1, 0], 1.5],
  [[1, 6, 8, 3], 4],
  [[0, 5, 7, 2], 3],
  [[2, 7, 9, 4], 5.5],
  [[0, 4, 3, 2], 6.5],
  [[5, 8, 6, 1], 6],
];

const line = ([ax, ay]: XY, [bx, by]: XY): string => `M${r1(ax)} ${r1(ay)}L${r1(bx)} ${r1(by)}`;
const dot = (c: string, [x, y]: XY, r: number, ex = ''): string =>
  `<circle class="${c}" cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}"${ex}/>`;
const op = (v: number): string => (v < 0.99 ? ` opacity="${Math.round(v * 100) / 100}"` : '');

/** 送り出してから s ホップ後のパケット。[ノードの下に描く跡, 上に描く点と到着の輪] */
function packet(path: readonly number[], s: number): [string, string] {
  if (s <= 0 || s > HOPS + HOLD) return ['', ''];
  const f = Math.max(0, (s - HOPS) / HOLD),
    dim = 1 - f * f;
  const at = (k: number, u: number): XY => {
    const [ax, ay] = N[path[k]],
      [bx, by] = N[path[k + 1]];
    return [ax + (bx - ax) * u, ay + (by - ay) * u];
  };
  let tail = '';
  /* 跡は、後ろの薄い部分と先の濃い部分の 2 つに分ける */
  for (let k = 0; k < HOPS; k++)
    for (const [from, to, v] of [
      [TAIL, TAIL * 0.55, 0.4],
      [TAIL * 0.55, 0, 1],
    ]) {
      const a = Math.max(k, s - from),
        b = Math.min(k + 1, s - to);
      if (b > a) tail += P(COL[k], line(at(k, a - k), at(k, b - k)), op(v * dim));
    }
  if (s >= HOPS) return [tail, dot('s3', N[path[HOPS]], R + 1 + 2 * f, op(dim))];
  const k = Math.floor(s),
    q = at(k, s - k);
  return [tail, dot(COL[k], q, 0.6) + dot(COL[k], q, 1.7)];
}

const BASE = P('c t', EDGES.map(([a, b]) => line(N[a], N[b])).join(''));
const NODES = N.map((p) => dot('fs t', p, R)).join('');

export const loop = L * HOP;
export const art = (t: number): string => {
  /* 1 周の前後で丸めの誤差が変わらないよう、時刻を 1/1000 ホップにそろえる */
  const u = Math.round(mod(t / HOP + T0, L) * 1000) / 1000;
  let low = '',
    high = '';
  /* 1 周の終わりをまたぐパケットのため、1 周ずらしたものも重ねる */
  for (const [path, at] of PACKETS)
    for (const w of [0, L]) {
      const [a, b] = packet(path, u + w - at);
      low += a;
      high += b;
    }
  return BASE + low + NODES + high;
};
