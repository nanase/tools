import type { V3 } from '../matrix';
import { plate, Shape } from '../shape';
import { GOLD, Kit, METAL, type Mic, NICKEL, stand } from './kit';

/** リボン型。リボンは幅 4.7 mm・長さ 60 mm */
export function ribbon(): Mic {
  const k = new Kit(),
    grey: V3 = [0.16, 0.16, 0.17];
  k.shell(21, 34, 12, 1, -36, 42, { col: NICKEL, ...METAL, mesh: 2.4, see: 2 }, [0.72, 0.72, 0.68]);
  k.lid(21.6, 34.6, 12, 42, 47, { col: grey, metal: 0.6, rough: 0.35 }, [0.3, 0.31, 0.33]);
  k.lid(21.6, 34.6, 12, -40, -36, { col: grey, metal: 0.6, rough: 0.35 }, [0.3, 0.31, 0.33]);
  k.shell(21.6, 34.6, 12, 1.6, -92, -40, { col: grey, metal: 0.6, rough: 0.35 }, [0.3, 0.31, 0.33]);
  k.lid(21.6, 34.6, 12, -95, -92, { col: grey, metal: 0.6, rough: 0.35 }, [0.3, 0.31, 0.33]);
  /* 磁極と磁石 */
  k.items.push({
    shape: plate(
      [
        [-4, 3],
        [4, 3],
        [9, 10],
        [9, 20],
        [-9, 20],
        [-9, 10],
      ],
      -31,
      34,
    ),
    col: [0.3, 0.31, 0.33],
    metal: 0.8,
    rough: 0.4,
  });
  k.items.push({
    shape: plate(
      [
        [-9, 20],
        [9, 20],
        [9, 27],
        [-9, 27],
      ],
      -84,
      34,
    ),
    col: [0.45, 0.09, 0.07],
    rough: 0.5,
  });
  k.box(-9, 9, 0, 27, -84, -66, { col: [0.45, 0.09, 0.07], rough: 0.5 }, [0.6, 0.16, 0.12]);
  /* リボンと、上下で留める所 */
  const s = new Shape(),
    n = 180,
    z = (i: number): number => -30 + (60 * i) / n,
    x = (i: number): number => 0.75 * Math.sin((i / n) * 60 * 2.1) * Math.min(1, i / 8, (n - i) / 8),
    t = 0.32;
  for (let i = 0; i < n; i++) {
    const [p, q, u, v] = [z(i), z(i + 1), x(i), x(i + 1)],
      nn: V3 = [-(q - p), 0, v - u],
      l = Math.hypot(...nn),
      N: V3 = [nn[0] / l, 0, nn[2] / l];
    s.quad([u - t, 0, p], [u - t, 2.35, p], [v - t, 2.35, q], [v - t, 0, q], N);
    s.quad([u + t, 0, p], [v + t, 0, q], [v + t, 2.35, q], [u + t, 2.35, p], [-N[0], 0, -N[2]]);
    s.quad([u - t, -0.02, p], [u + t, -0.02, p], [v + t, -0.02, q], [v - t, -0.02, q], [0, -1, 0]);
  }
  k.items.push({
    shape: s,
    col: [0.86, 0.9, 0.94],
    metal: 0.55,
    rough: 0.25,
    move: { bow: [0, 30] },
    glow: 0.16,
    heat: true,
  });
  for (const c of [31.5, -31.5])
    k.box(-3, 3, 0, 5, c - 1.6, c + 1.6, { col: GOLD, metal: 0.7, rough: 0.35 }, [0.86, 0.64, 0.3]);
  /* 変圧器 */
  k.box(-7, 7, 0, 15, -62, -46, { col: [0.2, 0.2, 0.21], ...METAL }, [0.32, 0.33, 0.35]);
  k.wire(
    [
      [3, 0.8, -31.5],
      [13, 1, -34],
      [13, 1, -44],
      [7, 1, -50],
    ],
    0.5,
    { col: [0.75, 0.12, 0.08], rough: 0.4 },
  );
  k.wire(
    [
      [3, 1.4, 31.5],
      [15.5, 1.4, 31.5],
      [15.5, 1.4, -46],
      [7, 1.4, -56],
    ],
    0.5,
    { col: [0.12, 0.2, 0.6], rough: 0.4 },
  );
  stand(k, 0, -94, -140);
  return {
    items: k.items,
    tags: [
      { k: 'リボン', at: [-0.4, -6], to: [-38, 8], move: 'x' },
      { k: '磁極', at: [-7, 14], y: 10, to: [-38, 38] },
      { k: '磁石', at: [5, -74], to: [36, -62] },
      { k: '変圧器', at: [-5, -55], to: [-36, -58] },
    ],
    out: { c: [0, 0, -46], size: 215, wide: 150 },
    cut: { c: [0, 0, -10], size: 126, wide: 100 },
    travel: 3,
    floor: -140,
    dead: [
      [-21.6, -95, 21.6, -36],
      [-21.6, 42, 21.6, 47],
    ],
    bar: [50, 10],
  };
}
