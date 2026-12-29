import { lathe, tube } from '../lathe';
import type { P2 } from '../shape';
import {
  axle,
  COPPER,
  CUT,
  DARK,
  FILM,
  GOLD,
  Kit,
  MAG,
  METAL,
  type Mic,
  NICKEL,
  path,
  RUBBER,
  STEEL,
  stand,
  strip,
} from './kit';

/** 手で持つダイナミック型。全長 162 mm・頭の直径 51 mm */
export function dynamic(): Mic {
  const k = new Kit(),
    a = axle();
  /* 頭の金網 */
  k.turn(
    a,
    strip(
      path(22, (u) => {
        const t = u * 2.32;
        return [25.2 * Math.sin(t), 4 - 25.2 * Math.cos(t)];
      }),
      1,
    ),
    { col: STEEL, ...METAL, mesh: 1.55 },
    [0.7, 0.72, 0.74],
  );
  /* 金網の内側のスポンジ */
  k.turn(
    a,
    strip(
      path(18, (u) => {
        const t = 0.02 + u * 1.9;
        return [22.6 * Math.sin(t), 4 - 22.6 * Math.cos(t)];
      }),
      3.4,
    ),
    { col: [0.05, 0.05, 0.055], rough: 1 },
    [0.115, 0.12, 0.13],
  );
  k.turn(
    a,
    [
      [24.6, 2.6],
      [26, 2.6],
      [26, 7.4],
      [24.6, 7.4],
    ],
    { col: NICKEL, ...METAL, rough: 0.25 },
    CUT,
  );
  k.turn(
    a,
    [
      [17.4, 22],
      [20.4, 22],
      [20.4, 34],
      [17.4, 34],
    ],
    { col: NICKEL, ...METAL, rough: 0.3 },
    CUT,
  );
  /* 胴 */
  k.turn(
    a,
    [
      [17, 34],
      [19.6, 34],
      [19.8, 46],
      [11.7, 139],
      [10.9, 140],
      [9.7, 140],
      [9.7, 138],
      [17.6, 46],
    ],
    { col: DARK, metal: 0.35, rough: 0.42 },
    [0.3, 0.32, 0.35],
  );
  k.turn(a, tube(0, 9.4, 128, 131), { col: [0.03, 0.03, 0.03], rough: 0.7 }, [0.12, 0.12, 0.13]);
  for (const z of [-3.4, 3.4])
    k.items.push({
      shape: lathe(tube(0, 1.1, 124, 138), 0, 360).skin,
      at: axle(0, z),
      col: GOLD,
      ...METAL,
      solo: true,
    });
  /* 磁気回路 */
  k.turn(a, tube(0, 7.9, 6, 14), { col: [0.09, 0.09, 0.1], rough: 0.6 }, MAG);
  k.turn(a, tube(0, 8.3, 2.6, 6), { col: STEEL, ...METAL }, CUT);
  k.turn(
    a,
    [
      [0, 14],
      [15, 14],
      [15, 3],
      [10.8, 3],
      [10.8, 5.6],
      [13, 5.6],
      [13, 11.6],
      [15, 17],
      [0, 17],
    ],
    { col: STEEL, ...METAL },
    CUT,
  );
  /* 動く膜とコイル */
  const film = path(30, (u): P2 => {
    const r = 14.8 * u;
    if (r < 9.4) return [r, -3.6 * (1 - (r / 9.4) ** 2)];
    return [r, 0.55 * Math.sin((r - 9.4) * 2.9) * Math.min(1, (14.8 - r) * 1.2)];
  });
  k.turn(a, strip(film, 0.55), { col: FILM, rough: 0.25, move: { dome: [0, 10, 14.6] } }, [0.92, 0.97, 1]);
  k.turn(
    a,
    tube(9.1, 10, 0.2, 7.4),
    { col: COPPER, metal: 0.5, rough: 0.35, move: 'all', heat: true },
    [0.95, 0.5, 0.2],
  );
  /* カートリッジの殻と緩衝ゴム */
  k.turn(
    a,
    [
      [14.9, -1.4],
      [16.8, -1.4],
      [16.8, 40],
      [0, 40],
      [0, 38.4],
      [15.2, 38.4],
      [15.2, 0.6],
      [14.9, 0.6],
    ],
    { col: [0.09, 0.1, 0.115], metal: 0.2, rough: 0.5 },
    [0.36, 0.38, 0.42],
  );
  k.turn(
    a,
    [
      [16.8, 24],
      [17.6, 23],
      [17.6, 33],
      [16.8, 32],
    ],
    { col: RUBBER, rough: 0.6 },
    [0.17, 0.17, 0.19],
  );
  k.wire(
    [
      [0.6, 0.6, 10],
      [-0.9, 0.6, 15],
      [0.5, 0.6, 15.8],
      [20, 0.6, 15.8],
      [27, 0.8, 9],
      [48, 0.8, 5],
      [124, 0.8, 3.4],
    ],
    0.55,
    { col: [0.75, 0.12, 0.08], rough: 0.4 },
  );
  k.wire(
    [
      [0.6, 0.6, -10],
      [-0.9, 0.6, -15],
      [0.5, 0.6, -15.8],
      [20, 0.6, -15.8],
      [27, 0.8, -9],
      [48, 0.8, -5],
      [124, 0.8, -3.4],
    ],
    0.55,
    { col: [0.12, 0.2, 0.6], rough: 0.4 },
  );
  /* スタンド */
  stand(k, 74, -17, -88);
  k.turn(
    axle(),
    [
      [17.6, 62],
      [20.6, 62],
      [19, 88],
      [16, 88],
    ],
    { col: RUBBER, rough: 0.6 },
    [0.12, 0.12, 0.13],
  );
  return {
    items: k.items,
    tags: [
      { k: '膜', at: [-1.6, 6], to: [-30, 40], move: 'x' },
      { k: 'コイル', at: [4, 9.8], to: [-6, 46], move: 'x' },
      { k: '磁石', at: [10, 3], to: [30, 46] },
      { k: '金網', at: [-19, -10], to: [-40, -32] },
      { k: 'スポンジ', at: [-9, -19], to: [-16, -42] },
    ],
    out: { c: [52, 0, -30], size: 150, wide: 210 },
    cut: { c: [2, 0, 1], size: 66, wide: 84 },
    travel: 2.1,
    floor: -88,
    dead: [
      [24, -17, 52, 17],
      [52, -16, 82, 16],
      [82, -13, 110, 13],
      [110, -10.6, 140, 10.6],
      [17, -15, 41, 15],
      [6, -8, 17, 8],
    ],
    bar: [50, 10],
  };
}
