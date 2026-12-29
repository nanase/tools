import { tube } from '../lathe';
import type { V3 } from '../matrix';
import type { P2 } from '../shape';
import { axle, CUT, DARK, GOLD, Kit, METAL, type Mic, NICKEL, PCB, path, put, STEEL, stand, strip } from './kit';

/** 大きな膜のコンデンサ型。胴の直径 56 mm・高さ 200 mm */
export function condenser(floor = -205): Mic {
  const k = new Kit(),
    a = axle(),
    up = put(0, 0, 0),
    body: V3 = [0.4, 0.38, 0.34];
  k.turn(
    up,
    strip(
      [
        [26.5, -33],
        [26.5, 22],
        ...path(8, (u): P2 => [14.5 + 12 * Math.cos((u * Math.PI) / 2), 22 + 12 * Math.sin((u * Math.PI) / 2)]),
        [0, 34.4],
      ],
      1,
    ),
    { col: NICKEL, ...METAL, mesh: 2.1, see: 1 },
    [0.72, 0.72, 0.68],
  );
  k.turn(
    up,
    [
      [24.5, -40],
      [28, -40],
      [28, -33],
      [24.5, -33],
    ],
    { col: body, ...METAL },
    CUT,
  );
  k.turn(
    up,
    [
      [26, -40],
      [28, -40],
      [28, -146],
      [22, -160],
      [14, -163],
      [0, -163],
      [0, -161],
      [13, -161],
      [21, -158],
      [26, -145],
    ],
    { col: body, metal: 0.8, rough: 0.42 },
    CUT,
  );
  k.turn(up, tube(0, 26, -40, -37), { col: DARK, rough: 0.5 }, [0.17, 0.18, 0.2]);
  k.turn(
    up,
    [
      [0, -37],
      [6, -37],
      [4, -22],
      [4, -17],
      [0, -17],
    ],
    { col: [0.8, 0.78, 0.7], rough: 0.5 },
    [0.75, 0.73, 0.66],
  );
  /* カプセル: 前後の膜と、穴のあいた電極 */
  for (const s of [-1, 1]) {
    k.turn(
      a,
      tube(14, 17.5, Math.min(s * 3.4, s * 5.8), Math.max(s * 3.4, s * 5.8)),
      { col: GOLD, metal: 0.8, rough: 0.3 },
      [0.86, 0.64, 0.3],
    );
    const x = s * 5.2;
    k.turn(
      a,
      tube(0, 14.2, x - 0.22, x + 0.22),
      { col: [1, 0.75, 0.3], metal: 0.8, rough: 0.22, move: s < 0 ? { dome: [0, 0, 14] } : undefined },
      [1, 0.86, 0.5],
    );
  }
  k.turn(a, tube(0, 13.6, -3.1, 3.1), { col: [0.72, 0.55, 0.28], metal: 0.7, rough: 0.4 }, [0.66, 0.5, 0.26]);
  for (const r of [0, 4.6, 9.2])
    for (const z of r ? [-r, r] : [0])
      for (const s of [-1, 1])
        k.face(
          [
            [s * 3.2, z - 0.75],
            [s * 0.7, z - 0.75],
            [s * 0.7, z + 0.75],
            [s * 3.2, z + 0.75],
          ],
          { col: [0.02, 0.02, 0.022] },
        );
  k.turn(a, tube(13.6, 17.5, -3.4, 3.4), { col: [0.75, 0.73, 0.66], rough: 0.5 }, [0.7, 0.68, 0.62]);
  /* 回路 */
  k.box(-1.2, 0.4, 2, 20, -150, -48, { col: PCB, rough: 0.5 });
  k.box(-5, -1.2, 5, 10, -66, -58, { col: [0.02, 0.02, 0.024], rough: 0.4 });
  k.turn(put(-5, 9, 0), tube(0, 4, -96, -80), { col: [0.08, 0.14, 0.3], rough: 0.35 }, undefined, 0, 360);
  k.box(-13, -1.2, 5, 18, -142, -118, { col: STEEL, ...METAL });
  k.wire(
    [
      [-5.2, 0.8, 0],
      [-9, 1, -14],
      [-9, 1, -34],
      [-2, 3, -48],
    ],
    0.45,
    { col: [0.75, 0.12, 0.08], rough: 0.4 },
  );
  k.wire(
    [
      [0, 0.5, -12.6],
      [0.6, -0.6, -15],
      [8.5, 1, -20],
      [8, 1, -36],
      [0, 3, -50],
    ],
    0.45,
    { col: [0.12, 0.2, 0.6], rough: 0.4 },
  );
  stand(k, 0, -160, floor);
  return {
    items: k.items,
    tags: [
      { k: '膜', at: [-5.2, 5], to: [-34, 26], move: 'x' },
      { k: '電極', at: [-1.6, 7], to: [6, 50] },
      { k: '後ろの膜', at: [5.2, -6], to: [34, -22] },
      { k: '金網', at: [-26.4, -20], to: [-40, -34] },
    ],
    out: { c: [0, 0, -78], size: 270, wide: 160 },
    cut: { c: [0, 0, 2], size: 66, wide: 76 },
    travel: 1.7,
    floor: -205,
    dead: [
      [-28, -163, 28, -33],
      [-3.4, -17.5, 3.4, 17.5],
    ],
    bar: [50, 10],
  };
}
