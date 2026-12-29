/** 試験コースの、動かない物とタイヤの跡。x が進む向き、y が右、z が上で、0 m の線を車の前の端が通る所に引く */

import { Geo, hex, mix, type RGB, TAU, type V3 } from '@lib/street/car-geo';
import { WHEELS } from '@lib/street/car-mesh';
import { LANE, NOSE } from './car';
import { DRUM_H, DRUM_R } from './pile';
import type { Shot } from './record';
import type { RoadId } from './road';

/** 路面の先の端と、初めの端 */
const FAR = 1250;
const NEAR = -160;
/** 車線の中央（ABS なし・あり）。ぶつかる車を手前に置く。よけるときは右隣の車線へ入る */
export const HOME = [1.5 * LANE + 0.3, -1.5 * LANE - 0.3] as const;
/** 道の端 */
export const EDGE = 2 * LANE + 0.9;

const flat = (g: Geo, x0: number, x1: number, y0: number, y1: number, z: number, c: RGB): void =>
  g.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c, [0, 0, 1]);

/** 草地と路面。模様は塗る式の中で作る（つや 10 が路面、11 が草地） */
/** 道の外の地面の幅の半分 [m]。視点を引いても端が見えない広さ */
const SIDE = 500;
export function ground(): Geo {
  const g = new Geo();
  g.gloss = 11;
  flat(g, NEAR, FAR, -SIDE, SIDE, -0.03, hex('#c9d3b6'));
  g.gloss = 10;
  flat(g, NEAR, FAR, -EDGE, EDGE, 0, [1, 1, 1]);
  return g;
}

/** 車線と、10 m ごとの線。0 m は太い */
export function lines(road: RoadId, dark: boolean): Geo {
  const g = new Geo(),
    pale = road === 'snow' || road === 'ice',
    w = hex(pale ? '#7b909d' : dark ? '#c9cecb' : '#fbfbf7');
  g.gloss = 0.05;
  if (road !== 'gravel') {
    for (const y of [-EDGE + 0.25, -0.09, 0.09, EDGE - 0.25]) flat(g, NEAR, FAR, y - 0.06, y + 0.06, 0.012, w);
    for (let x = NEAR; x < FAR; x += 6)
      for (const s of [-1, 1]) flat(g, x, x + 3, s * (LANE + 0.3) - 0.05, s * (LANE + 0.3) + 0.05, 0.012, w);
  }
  for (let x = 0; x < FAR; x += 10) {
    const h = x ? 0.07 : 0.24,
      c = x ? w : hex(pale ? '#c24a34' : '#f0a63a');
    for (const s of [-1, 1])
      flat(g, NOSE + x - h, NOSE + x + h, s > 0 ? 0.3 : -EDGE + 0.4, s > 0 ? EDGE - 0.4 : -0.3, 0.014, c);
  }
  return g;
}

/** 道の両側の木と杭 */
export function roadside(): Geo {
  const g = new Geo(),
    stem = hex('#7d6248'),
    leaves = [hex('#6f9457'), hex('#93b26f')] as const;
  g.gloss = 0.05;
  for (let i = 0; -40 + i * 7.3 < FAR; i++) {
    const x = -40 + i * 7.3 + ((i * 37) % 11) * 0.4;
    for (const s of [-1, 1]) {
      const k = (i * 53 + (s > 0 ? 17 : 0)) % 7;
      if (k === 3) continue;
      const y = s * (EDGE + (s > 0 ? 24 : 6) + k * 2.6),
        h = 1 + ((i * 29) % 5) * 0.14,
        leaf = mix(...leaves, ((i * 31) % 10) / 10);
      g.rod([x, y, 0], [x, y, 1.1 * h], 0.14, stem, 7);
      g.ball(x, y, 2.2 * h, 1.35 * h, leaf, 10);
      g.ball(x + 0.6, y + 0.3, 1.8 * h, 0.9 * h, leaf, 8);
    }
  }
  const top = hex('#e8e9e4'),
    side = hex('#d8562f');
  for (let x = NEAR; x < FAR; x += 4)
    for (const s of [-1, 1]) {
      const y = s * (EDGE + 0.55);
      g.box(x - 0.06, x + 0.06, y - 0.06, y + 0.06, 0, 0.62, top, side);
    }
  return g;
}

/** 障害物: 空の樽。中心が原点で、軸は上向き。上下の縁と、胴の 2 本の輪が少し張り出す */
export function drum(): Geo {
  const g = new Geo(),
    N = 26,
    paint = hex('#f0962a'),
    white = hex('#f7f5ee'),
    lid = mix(paint, hex('#5a3208'), 0.22),
    side: readonly (readonly [r: number, z: number, white?: true])[] = [
      [0.88, -1],
      [1, -0.93],
      [1, -0.84],
      [0.95, -0.8],
      [0.95, -0.52, true],
      [0.95, -0.08],
      [0.95, 0.2, true],
      [0.95, 0.64],
      [0.95, 0.8],
      [1, 0.84],
      [1, 0.93],
      [0.88, 1],
    ],
    at = (r: number, z: number, a: number): V3 => [r * DRUM_R * Math.cos(a), r * DRUM_R * Math.sin(a), z * DRUM_H];
  g.gloss = 0.35;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * TAU,
      b = ((k + 1) / N) * TAU;
    for (let i = 0; i + 1 < side.length; i++) {
      const [r0, z0, pale] = side[i],
        [r1, z1] = side[i + 1],
        up = (z1 - z0) * DRUM_H,
        out = (r1 - r0) * DRUM_R,
        l = Math.hypot(up, out) || 1,
        n = (q: number): V3 => [(up / l) * Math.cos(q), (up / l) * Math.sin(q), -out / l];
      g.smooth(
        [at(r0, z0, a), at(r0, z0, b), at(r1, z1, b), at(r1, z1, a)],
        [n(a), n(b), n(b), n(a)],
        pale ? white : paint,
      );
    }
    for (const s of [-1, 1]) g.tri([0, 0, s * DRUM_H * 0.96], at(0.88, s, a), at(0.88, s, b), lid, [0, 0, s]);
  }
  return g;
}

/** 路面ごとの、タイヤの跡の色と濃さ */
const SKID: Readonly<Record<RoadId, readonly [string, number]>> = {
  dry: ['#14181a', 0.62],
  wet: ['#14181a', 0.4],
  gravel: ['#6a6152', 0.55],
  snow: ['#8fa2b3', 0.55],
  ice: ['#e9f2f7', 0.55],
};
/** 跡をつなぐ区切りの数の上限 */
const SKID_MAX = 1500;
export const skidAlpha = (road: RoadId): number => SKID[road][1];

/** 滑ったタイヤの跡。n は、記録ごとの頂点の数 */
export function skid(shots: readonly Shot[], road: RoadId, home: number): { g: Geo; n: number[] } {
  const g = new Geo(),
    n: number[] = [],
    c = hex(SKID[road][0]),
    /* 長く滑る路面では、跡を粗くつなぐ */
    every = Math.ceil(shots.length / SKID_MAX);
  let was = shots[0];
  g.gloss = 0;
  shots.forEach((s, k) => {
    const next = k > 0 && (k % every === 0 || k === shots.length - 1);
    if (next && (s.v > 0.1 || was.v > 0.1))
      for (const [i, [wx, wy]] of WHEELS.entries()) {
        const slip = i < 2 ? s.s : s.v > 0.2 ? 1 - s.wr / s.v : 1;
        if (slip < 0.16) continue;
        const from = was,
          q = (o: Shot, e: number): V3 => {
            const a = Math.cos(o.yaw),
              b = Math.sin(o.yaw);
            return [o.x + wx * a - (wy + e) * b, home + o.y + wx * b + (wy + e) * a, 0.018];
          };
        g.quad(q(from, -0.09), q(s, -0.09), q(s, 0.09), q(from, 0.09), c, [0, 0, 1]);
      }
    if (next) was = s;
    n.push(g.count);
  });
  return { g, n };
}
