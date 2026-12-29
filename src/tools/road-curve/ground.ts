/** 舗装・白線・道の色分け・タイヤの跡・空の形。平らな舗装に白線だけを引き、ほかの物は置かない */
import { Geo, hex, type RGB, TAU, type V3 } from '@lib/street/car-geo';
import { LANE, type Run, type Shot } from './drive';
import { ZONE } from './ink';
import { type Line, zones } from './line';

const UP: V3 = [0, 0, 1];
/** カーブの前後に白線を引く長さ [m] */
const REACH = 420;
/** 白線の幅の半分 [m] */
const HALF_LINE = 0.09;

/** 道に沿った幅のある面。a・b は中心線からのずれ、z は重なりの順を決める高さ */
function strip(
  g: Geo,
  line: Line,
  [from, to]: readonly [number, number],
  [a, b]: readonly [number, number],
  z: number,
  col: RGB,
  step = 1.5,
): void {
  const n = Math.max(1, Math.ceil((to - from) / step)),
    at = (i: number, o: number): V3 => {
      const p = line.at(from + ((to - from) * i) / n);
      return [p.x - Math.sin(p.h) * o, p.y + Math.cos(p.h) * o, z];
    };
  for (let i = 0; i < n; i++) g.quad(at(i, a), at(i + 1, a), at(i + 1, b), at(i, b), col, UP);
}
/** 両側の白線と、速さの手がかりにする 10 m ごとの短い目盛り */
export function whiteLines(line: Line, dark: boolean): Geo {
  const g = new Geo(),
    col = hex(dark ? '#d5dad8' : '#fdfdf9');
  g.gloss = 0.05;
  for (const s of [-1, 1]) {
    const o = (s * LANE) / 2,
      across = [o - HALF_LINE, o + HALF_LINE] as const;
    strip(g, line, [-REACH, 0], across, 0.02, col, 30);
    strip(g, line, [0, line.len], across, 0.02, col);
    strip(g, line, [line.len, line.len + REACH], across, 0.02, col, 30);
    for (let x = 20 - REACH; x < line.len + REACH - 20; x += 10)
      strip(g, line, [x - 0.07, x + 0.07], [o + s * 0.2, o + s * 0.62], 0.02, col, 1);
  }
  return g;
}
/** 緩和曲線と円弧の区間を示す色 */
export function tints(line: Line): Geo {
  const g = new Geo(),
    half = LANE / 2 - HALF_LINE;
  g.gloss = 0;
  for (const z of zones(line)) strip(g, line, [z.from, z.to], [-half, half], 0.012, hex(ZONE[z.kind]));
  return g;
}
/** 車の後ろに残る、通った跡。n は記録の番号ごとの、そこまでに描く頂点の数 */
export function trail({ shots }: Run, col: RGB): { g: Geo; n: number[] } {
  const g = new Geo(),
    /* 後ろの車輪の位置から、左右に e だけ離れた点 */
    rear = (q: Shot, e: number): V3 => {
      const c = Math.cos(q.h),
        s = Math.sin(q.h);
      return [q.x - 1.3 * c - e * s, q.y - 1.3 * s + e * c, 0.03];
    };
  g.gloss = 0;
  let was = shots[0];
  const n = shots.map((q, i) => {
    if (i && i % 4 === 0) {
      g.quad(rear(was, -0.11), rear(q, -0.11), rear(q, 0.11), rear(was, 0.11), col, UP);
      was = q;
    }
    return g.count;
  });
  return { g, n };
}
/** 一面の舗装。近くを細かく、遠くを粗く分ける。模様はシェーダで描く */
export function pavement(): Geo {
  const g = new Geo(),
    n = 24,
    at = Array.from({ length: n + 1 }, (_, i) => {
      const u = (i / n) * 2 - 1;
      return Math.sign(u) * Math.abs(u) ** 2.2 * 1100;
    });
  g.gloss = 10;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      g.quad([at[i], at[j], 0], [at[i + 1], at[j], 0], [at[i + 1], at[j + 1], 0], [at[i], at[j + 1], 0], [1, 1, 1], UP);
  return g;
}
/** 空の色: 高さ [m] と、明るい配色・暗い配色の色 */
const SKY = [
  [-60, '#d9e6eb', '#212a33'],
  [40, '#d9e6eb', '#212a33'],
  [260, '#bcd5e4', '#18202a'],
  [800, '#93b8d3', '#10161e'],
  [1500, '#7fa9c9', '#0d1219'],
] as const;
/** 遠くの低い山並み: 距離・高さ [m]・形の細かさと、明るい配色・暗い配色の色 */
const HILLS = [
  [1700, 95, 1, '#b4c9d0', '#1b242c'],
  [1500, 52, 2.3, '#97b0ac', '#161e23'],
] as const;
export function sky(dark: boolean): Geo {
  const g = new Geo(),
    n = 96,
    pt = (r: number, i: number, z: number): V3 => [r * Math.cos((i / n) * TAU), r * Math.sin((i / n) * TAU), z],
    /* 上へ行くほど内側へ寄せて、丸い屋根にする */
    dome = (z: number, high: boolean): number => 1900 - z * (high ? 0.8 : 0.4);
  g.gloss = -1;
  for (let k = 0; k + 1 < SKY.length; k++) {
    const [z0, day0, dark0] = SKY[k],
      [z1, day1, dark1] = SKY[k + 1],
      c0 = hex(dark ? dark0 : day0),
      c1 = hex(dark ? dark1 : day1),
      r0 = dome(z0, false),
      r1 = dome(z1, true);
    for (let i = 0; i < n; i++)
      for (const [r, j, z, c] of [
        [r0, i, z0, c0],
        [r0, i + 1, z0, c0],
        [r1, i + 1, z1, c1],
        [r0, i, z0, c0],
        [r1, i + 1, z1, c1],
        [r1, i, z1, c1],
      ] as const)
        g.vert(pt(r, j, z), UP, c);
  }
  for (const [r, top, f, day, night] of HILLS) {
    const col = hex(dark ? night : day),
      ridge = (i: number): V3 => {
        const a = (i / n) * TAU,
          wave = 0.28 * Math.sin(a * 3 * f + f) + 0.17 * Math.sin(a * 7 * f + 2) + 0.1 * Math.sin(a * 17 + f);
        return pt(r, i, top * (0.55 + wave));
      };
    for (let i = 0; i < n; i += 0.25) g.quad(pt(r, i, -40), pt(r, i + 0.25, -40), ridge(i + 0.25), ridge(i), col, UP);
  }
  return g;
}
