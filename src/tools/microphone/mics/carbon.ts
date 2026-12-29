import { parkMiller } from '@lib/num/rng';
import { lathe, tube } from '../lathe';
import type { M4, V3 } from '../matrix';
import type { P2 } from '../shape';
import { axle, FILM, Kit, METAL, type Mic, path, put, RUBBER, strip } from './kit';

/** 昔の電話機のカーボン型の送話器。卓上型の電話機の上に付いている */
export function carbon(): Mic {
  const k = new Kit(),
    a = axle(),
    brass: V3 = [0.72, 0.5, 0.2],
    blk: V3 = [0.028, 0.028, 0.03];
  /* 送話口のラッパ */
  k.turn(
    a,
    strip(
      [
        [26, -38],
        [24, -36],
        [15, -20],
        [10.5, -10],
        [10, -7],
      ],
      2.2,
    ),
    { col: blk, metal: 0.1, rough: 0.18 },
    [0.2, 0.2, 0.22],
  );
  /* 胴: 前のふたと後ろのわん */
  k.turn(
    a,
    [
      [9, -7],
      [27, -7],
      [31, -3],
      [31, 6],
      [29, 6],
      [29, -2],
      [26, -4.6],
      [9, -4.6],
    ],
    { col: brass, ...METAL, rough: 0.25 },
    [0.86, 0.66, 0.34],
  );
  k.turn(
    a,
    [
      [29, 6],
      [31, 6],
      [29, 18],
      [20, 28],
      [0, 31],
      [0, 29],
      [19, 26],
      [27, 17],
    ],
    { col: brass, ...METAL, rough: 0.25 },
    [0.86, 0.66, 0.34],
  );
  k.turn(a, tube(27, 29, -1.6, 1.6), { col: RUBBER, rough: 0.7 }, [0.17, 0.17, 0.19]);
  /* 膜と、膜に付いた前の電極 */
  k.turn(
    a,
    tube(0, 27.6, -0.35, 0.35),
    { col: FILM, metal: 0.5, rough: 0.25, move: { dome: [0, 5, 27] } },
    [0.92, 0.97, 1],
  );
  k.turn(a, tube(0, 9.4, 0.4, 2.2), { col: [0.1, 0.1, 0.11], rough: 0.6, move: 'all' }, [0.3, 0.31, 0.34]);
  k.turn(a, tube(0, 9.4, 11, 13), { col: [0.1, 0.1, 0.11], rough: 0.6 }, [0.3, 0.31, 0.34]);
  k.turn(
    a,
    [
      [10.2, 1.4],
      [12, 1.4],
      [12, 15],
      [0, 15],
      [0, 13],
      [10.2, 13],
    ],
    { col: [0.8, 0.78, 0.7], rough: 0.6 },
    [0.72, 0.7, 0.62],
  );
  k.turn(a, tube(0, 3, 15, 29), { col: brass, ...METAL }, [0.86, 0.66, 0.34]);
  /* 炭素の粒 */
  const rnd = parkMiller(11),
    ball = lathe(
      path(8, (u): P2 => [Math.max(0, Math.sin(u * Math.PI)), -Math.cos(u * Math.PI)]),
      0,
      360,
    ).skin;
  for (let i = 0, x = 3.1; x < 10.6; x += 1.32, i++)
    for (let z = -8.8 + (i % 2) * 0.7; z < 9; z += 1.42) {
      const r = 0.66 + rnd() * 0.16,
        px = x + (rnd() - 0.5) * 0.35,
        pz = z + (rnd() - 0.5) * 0.35;
      k.items.push({
        shape: ball,
        at: new Float32Array([r, 0, 0, 0, 0, r, 0, 0, 0, 0, r, 0, px, 0.9 + rnd() * 0.6, pz, 1]) as M4,
        col: [0.13, 0.135, 0.15],
        metal: 0.35,
        rough: 0.35,
        move: 'all',
        gain: Math.max(0, (11 - px) / 8),
        solo: true,
        heat: true,
      });
    }
  k.box(3, 11, 2.4, 2.8, -9.4, 9.4, { col: [0.02, 0.02, 0.022], rough: 1 });
  /* 支柱と台・受話器 */
  const f = -205;
  k.turn(
    put(12, 0, 0),
    [
      [0, f],
      [48, f],
      [48, f + 6],
      [40, f + 13],
      [11, f + 22],
      [7, f + 32],
      [6.5, -44],
      [9, -36],
      [9, -29],
      [0, -29],
    ],
    { col: brass, ...METAL, rough: 0.22 },
    [0.86, 0.66, 0.34],
  );
  k.turn(
    put(47, 0, 0),
    [
      [0, -150],
      [21, -150],
      [20, -143],
      [9, -134],
      [8.5, -70],
      [11, -58],
      [11, -52],
      [0, -52],
    ],
    { col: blk, metal: 0.1, rough: 0.16 },
    [0.13, 0.13, 0.15],
  );
  k.wire(
    [
      [18, 0, -50],
      [34, 0, -50],
      [47, 0, -50],
    ],
    2,
    { col: brass, ...METAL },
  );
  k.wire(
    [
      [2.2, 1, -9],
      [6, 1.6, -15],
      [18, 1.6, -17],
      [21, 1.2, -24],
    ],
    0.6,
    { col: [0.75, 0.12, 0.08], rough: 0.4 },
  );
  k.wire(
    [
      [13, 1, -7],
      [18, 1, -12],
      [18, 1.2, -22],
    ],
    0.6,
    { col: [0.12, 0.2, 0.6], rough: 0.4 },
  );
  return {
    items: k.items,
    tags: [
      { k: '膜', at: [0, 17], to: [-30, 38], move: 'x' },
      { k: '炭素の粒', at: [7, 5], to: [12, 46] },
      { k: '電極', at: [12, -6], to: [40, -30] },
      { k: '送話口', at: [-24, -17], to: [-38, -38] },
    ],
    out: { c: [14, 0, -82], size: 265, wide: 170 },
    cut: { c: [0, 0, 1], size: 74, wide: 84 },
    travel: 1.3,
    floor: f,
    dead: [
      [-3, -28, 0.4, -10.6],
      [-3, 10.6, 0.4, 28],
      [0.4, -29, 17, 29],
      [17, -22, 23, 22],
      [23, -12, 30, 12],
    ],
    bar: [50, 10],
  };
}
