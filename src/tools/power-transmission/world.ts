/** 1 本の送電の 3D モデルを組み立てる。左に風車、右に家、その間に電柱と 2 本の電線を置く */
import { DEEP, Land } from './land';
import type { V3 } from './math';
import { cord, Shape, sag } from './shape';
import { blades, bushing, type Device, field, HUB, house, INK, receiver, sender, tower, tree } from './things';

/** 3D モデルの長さ。0 が短く、3 が長い */
export type Size = 0 | 1 | 2 | 3;
export interface WorldOptions {
  size: Size;
  /** 途中を省いた切れ目の数 */
  cuts: 0 | 1 | 2 | 3;
  dev: Device;
  /** 電線の太さの倍率 */
  thick: number;
}
export interface World {
  /** 動かない物・電線・羽根 */
  still: Shape;
  wire: Shape;
  rotor: Shape;
  /** 2 本の電線が通る点。風車の側から家の側へ並ぶ */
  wires: [V3[], V3[]];
  /** 風車の x と、家の x */
  px: number;
  hx: number;
  /** 風車の側の装置の位置 */
  sender: V3;
  /** 視点を決めるときに、画面に収める点 */
  frame: readonly V3[];
}

/** 電柱の、腕金までの高さ */
const POLE = 6.4;
/** 毎回同じ並びになる、でたらめな数（0〜1） */
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function build({ size, cuts, dev, thick }: WorldOptions): World {
  const span = [10.5, 14, 19, 23][size],
    px = -span,
    hx = span,
    land = new Land(span, cuts),
    still = new Shape(),
    wire = new Shape(),
    rotor = new Shape();
  land.draw(still);
  tower(still, px);
  blades(rotor);
  const at: V3 = [px + 6.1, 0, 0.2],
    into = sender(still, dev, at);
  into.forEach((b, i) => {
    cord(wire, [px + 1.05, 1, i ? 0.16 : -0.16], b, 0.25, 0.05, INK.dark);
  });

  /* 電柱。切れ目に近い柱は、切れ目の外へ寄せる */
  const n = size + 2 + cuts,
    first = px + 9.4,
    last = hx - 5,
    ends: [V3, V3][] = [
      [
        [at[0] + 0.45, 3.12, at[2] - 0.45],
        [at[0] + 0.45, 3.12, at[2] + 0.45],
      ],
    ];
  for (let k = 0; k < n; k++) {
    let x = first + ((last - first) * k) / (n - 1);
    for (const g of land.gaps) if (Math.abs(x - g) < 1.5) x = g + (x < g ? -1.5 : 1.5);
    const y = land.height(x, 0.2);
    still.rod([x, y - 0.2, 0.2], [x, y + POLE + 0.35, 0.2], 0.19, 0.13, INK.pole, 12);
    still.box(x, y + POLE - 0.12, 0.2, 0.16, 0.14, 2, INK.steel);
    for (const q of [-0.7, 0.7]) bushing(still, [x, y + POLE + 0.02, 0.2 + q], 0.42, 0.13);
    ends.push([
      [x, y + POLE + 0.46, -0.5],
      [x, y + POLE + 0.46, 0.9],
    ]);
  }
  const wires: [V3[], V3[]] = [[], []];
  for (const q of [0, 1] as const)
    for (let k = 1; k < ends.length; k++)
      for (let i = k === 1 ? 0 : 1; i <= 10; i++)
        wires[q].push(sag(ends[k - 1][q], ends[k][q], k === 1 ? 0.15 : 0.55, i / 10));
  wire.glow = 2;
  for (const p of wires) wire.tube(p, 0.075 * thick, INK.wire, 7);
  wire.glow = 0;

  /* 家の側の装置と、家へ引き込む線 */
  const tx = last + 0.62,
    ty = 4.1,
    end = ends[ends.length - 1];
  receiver(still, dev, [tx, ty, 0.2]);
  for (const [i, q] of [-0.24, 0.24].entries()) {
    const e = end[i];
    bushing(still, [tx, ty + 1.58, 0.2 + q], 0.35, 0.1);
    still.tube([e, [e[0] + 0.45, e[1] - 0.35, 0.2 + q * 1.6], [tx, ty + 1.95, 0.2 + q]], 0.04, INK.dark, 6);
    cord(still, [tx + 0.4, ty + 0.75, 0.2 + q * 0.7], [hx - 2.9, 3.35, 0.2 + q * 0.7], 0.22, 0.045, INK.dark);
  }
  house(still, hx);

  for (let k = 0; k < [0, 1, 3, 4][size]; k++) {
    const x = px + 13.2 + k * 5.6;
    if (!land.near(x, 3.3)) field(still, x, 5.1, k);
  }
  const trees: [x: number, z: number, k: number][] = [
    [hx + 4.9, -3.4, 1.35],
    [hx + 5.7, -0.4, 1.05],
    [hx + 4.6, -6, 1.1],
    [hx - 3.6, -5.2, 1.2],
    [hx + 0.2, -5.8, 1.45],
    [px + 3.8, -4.6, 1],
    [px + 6.3, -5.6, 1.25],
    [px + 2.9, 6.6, 0.85],
    [px - 4.6, 3.6, 1.1],
    [px - 6.4, 1.4, 1.25],
    [px - 5.6, 6.3, 0.95],
    [px - 3.2, -6.4, 0.9],
  ];
  for (let k = 0; k < [0, 4, 9, 13][size]; k++)
    trees.push([px + 10.5 + k * 2.1 + rnd(k) * 0.9, -4.2 - rnd(k + 20) * 3, 0.85 + rnd(k + 40) * 0.6]);
  for (const [i, [x, z, k]] of trees.entries())
    if (!land.near(x, 1.9) && land.hills(x, z) <= 1.6) tree(still, [x, land.height(x, z), z], k, i);

  const { half } = land;
  return {
    still,
    wire,
    rotor,
    wires,
    px,
    hx,
    sender: at,
    frame: [
      ...[-half, half].flatMap((x): V3[] => [
        [x, 0, DEEP],
        [x, 0, -DEEP],
      ]),
      [px + HUB[0], HUB[1] + 4.6, 0],
      [px + HUB[0] - 4.6, HUB[1], 1],
      [hx, 6, 0],
    ],
  };
}
