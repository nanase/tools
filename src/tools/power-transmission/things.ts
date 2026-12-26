/** 地面に置く物: 風車・変圧器・変換器・家・木・畑 */
import type { V3 } from './math';
import { type Color, hex, type Shape } from './shape';

export const INK = {
  concrete: hex('#b9b6ab'),
  steel: hex('#8f9aa1'),
  dark: hex('#39424a'),
  pole: hex('#b4afa4'),
  wire: hex('#a9a39a'),
};
const PORCELAIN = hex('#efe9dc'),
  STEEL2 = hex('#5d686f'),
  WALL = hex('#e9e2d2'),
  ROOF = hex('#8a4a3a'),
  GLASS = hex('#ffd58a'),
  LEAF = hex('#5c8148'),
  LEAF2 = hex('#75994f'),
  TRUNK = hex('#6d5140'),
  PATH = hex('#c9bd9f'),
  SOIL = hex('#7a5b43'),
  CROP = hex('#9fae55'),
  CROP2 = hex('#b9b862'),
  WHITE = hex('#e6e9ea'),
  WHITE2 = hex('#c8ced1'),
  TANK = hex('#71827f'),
  FIN = hex('#5f706d'),
  CABINET = hex('#c9d0d2'),
  VENT = hex('#7f8b91'),
  DOOR = hex('#aeb8bb'),
  READY = hex('#6fe39a'),
  WOOD = hex('#7c4f36');

/** 絶縁のためのひだの付いた、磁器の筒 */
export function bushing(s: Shape, [x, y, z]: V3, h: number, r: number): void {
  s.rod([x, y, z], [x, y + h, z], r * 0.55, r * 0.45, PORCELAIN, 10);
  const n = Math.max(3, Math.round(h / (r * 0.85)));
  for (let i = 0; i < n; i++) {
    const q = y + ((i + 0.35) / n) * h;
    s.rod([x, q, z], [x, q + (h / n) * 0.45, z], r, r * 0.6, PORCELAIN, 12);
  }
}

export function tree(s: Shape, [x, y, z]: V3, k: number, i: number): void {
  const c = i % 2 ? LEAF : LEAF2,
    puff = (dx: number, dy: number, dz: number, r: number, sy: number, n: number, m: number, bump: number): void =>
      s.ball([x + dx * k, y + dy * k, z + dz * k], r * k, c, { sy, n, m, bump });
  s.rod([x, y - 0.1, z], [x, y + 1.1 * k, z], 0.13 * k, 0.09 * k, TRUNK, 7);
  puff(0, 1.75, 0, 0.95, 1.1, 11, 8, 0.25);
  puff(0.55, 1.4, 0.3, 0.62, 0.95, 9, 6, 0.2);
  puff(-0.5, 1.35, -0.25, 0.6, 0.95, 9, 6, 0.2);
}
export function field(s: Shape, x: number, z: number, i: number): void {
  s.box(x, 0, z, 4.7, 0.16, 4.2, SOIL);
  for (let r = 0; r < 6; r++)
    for (let m = 0; m < 9; m++)
      s.ball([x - 2.05 + m * 0.51, 0.26, z - 1.7 + r * 0.68], 0.24, i % 2 ? CROP : CROP2, { sy: 0.8, n: 6, m: 4 });
}

/** 風車の足元から見た、軸の先の位置と、羽根の長さ */
export const HUB: V3 = [-0.6, 11.4, 1.35];
export const BLADE = 5.3;
/** 風車の塔と、軸の後ろの箱 */
export function tower(s: Shape, px: number): void {
  const x = px + HUB[0],
    top = HUB[1];
  s.rod([x, -0.1, 0], [x, 0.22, 0], 1.5, 1.4, INK.concrete, 24);
  s.rod([x, 0.2, 0], [x, top - 0.25, 0], 0.62, 0.34, WHITE, 24);
  s.box(x + 0.05, 0.25, 0.6, 0.5, 1.15, 0.12, STEEL2);
  s.box(px + 0.75, 0, 0, 0.75, 1.25, 1, STEEL2);
  s.box(x, top - 0.42, -0.45, 0.95, 0.9, 2.7, WHITE);
  s.box(x, top + 0.48, -1.45, 0.06, 0.45, 0.06, INK.dark);
}
/** 風車の羽根。回す中心が原点 */
export function blades(s: Shape): void {
  s.rod([0, 0, -0.55], [0, 0, 0.1], 0.42, 0.42, WHITE2, 20);
  s.ball([0, 0, 0.1], 0.42, WHITE2, { n: 16, m: 10 });
  const n = 7;
  for (let k = 0; k < 3; k++) {
    const c = Math.cos((k / 3) * 2 * Math.PI),
      e = Math.sin((k / 3) * 2 * Math.PI);
    /** 羽根の i 番目の切り口の、前の縁と後ろの縁の表と裏。先ほど細く薄く、ねじれを小さくする */
    const cut = (i: number): [V3, V3, V3, V3] => {
      const q = i / n,
        r = 0.3 + (BLADE - 0.3) * q,
        w = q < 0.18 ? 0.24 + q * 2 : 0.62 - 0.46 * ((q - 0.18) / 0.82),
        thick = 0.16 * (1 - q) + 0.02,
        twist = 0.22 * (1 - q),
        at = (u: number, z: number): V3 => [r * e + u * c, r * c - u * e, z],
        front = -w * 0.32,
        rear = w * 0.68;
      return [
        at(front, thick / 2 + twist * 0.5),
        at(rear, -twist * 0.5),
        at(front, -thick / 2 + twist * 0.4),
        at(rear, -thick / 2 - twist * 0.5),
      ];
    };
    for (let i = 0; i < n; i++) {
      const [a, b, a2, b2] = cut(i),
        [d, f, d2, f2] = cut(i + 1);
      s.quad(a, d, f, b, WHITE);
      s.quad(b2, f2, d2, a2, WHITE2);
      s.quad(a2, d2, d, a, WHITE);
      s.quad(b, f, f2, b2, WHITE);
    }
  }
}

/** 直流の電圧を変える変換器の箱。通気の溝と、動いている印の緑の灯り */
function cabinet(s: Shape, [x, y, z]: V3, w: number, h: number, l: number): void {
  const front = z + l / 2 + 0.02;
  s.box(x, y + 0.2, z, w, h - 0.3, l, CABINET);
  s.box(x, y + h - 0.1, z, w + 0.14, 0.1, l + 0.14, VENT);
  for (let i = 0; i < 5; i++) s.box(x - w * 0.2, y + 0.45 + i * h * 0.12, front, w * 0.42, h * 0.05, 0.05, VENT);
  s.box(x + w * 0.24, y + 0.35, front, w * 0.36, h * 0.62, 0.05, DOOR);
  s.glow = 3;
  s.box(x + w * 0.24, y + h * 0.72, front + 0.03, w * 0.12, h * 0.06, 0.05, READY);
  s.glow = 0;
}
/** 電圧を変える装置。none は、変えずにつなぐだけの端子 */
export type Device = 'transformer' | 'converter' | 'none';
/** 風車の側の装置を置く。風車からの線を受ける 2 点を返す。送り出す端子は (x + 0.45, 3.12, z ± 0.45) */
export function sender(s: Shape, dev: Device, [x, , z]: V3): [V3, V3] {
  if (dev === 'none') {
    s.box(x, 0, z, 1.2, 0.2, 1.7, INK.concrete);
    s.rod([x + 0.45, 0.2, z], [x + 0.45, 2, z], 0.13, 0.11, INK.pole, 10);
    s.box(x + 0.45, 1.9, z, 0.2, 0.14, 1.4, INK.steel);
    for (const q of [-0.45, 0.45]) bushing(s, [x + 0.45, 2.04, z + q], 1.06, 0.16);
    return [
      [x + 0.45, 2.9, z - 0.4],
      [x + 0.45, 2.9, z + 0.4],
    ];
  }
  const ac = dev === 'transformer',
    ix = x - (ac ? 0.55 : 0.75),
    iz = z + (ac ? 0.25 : 0);
  if (ac) {
    s.box(x, 0, z, 2.6, 0.22, 2.4, INK.concrete);
    s.box(x, 0.22, z, 1.7, 1.75, 1.5, TANK);
    for (let i = 0; i < 7; i++)
      for (const q of [-0.9, 0.9]) s.box(x - 0.72 + i * 0.24, 0.42, z + q, 0.09, 1.3, 0.32, FIN);
    s.rod([x - 0.75, 2.42, z - 0.45], [x + 0.55, 2.42, z - 0.45], 0.24, 0.24, TANK, 14);
    s.box(x - 0.5, 1.95, z - 0.45, 0.14, 0.3, 0.14, INK.dark);
  } else {
    s.box(x, 0, z, 3, 0.2, 2.2, INK.concrete);
    cabinet(s, [x, 0, z], 2.5, 1.95, 1.6);
  }
  for (const q of [-0.45, 0.45]) bushing(s, [x + 0.45, 1.95, z + q], 1.15, 0.2);
  for (const q of [-0.4, 0.4]) bushing(s, [ix, 1.95, iz + q], 0.55, 0.14);
  return [
    [ix, 2.52, iz - 0.4],
    [ix, 2.52, iz + 0.4],
  ];
}
/** 家の側の装置を、電柱の上に置く。電柱の x は x − 0.62 */
export function receiver(s: Shape, dev: Device, [x, y, z]: V3): void {
  if (dev === 'transformer') {
    s.rod([x, y, z], [x, y + 1.45, z], 0.48, 0.48, hex('#8a9694'), 18);
    s.rod([x, y + 1.45, z], [x, y + 1.6, z], 0.52, 0.4, hex('#7c8886'), 18);
  } else if (dev === 'converter') cabinet(s, [x + 0.1, y, z], 1.05, 1.5, 1);
  else s.box(x - 0.1, y + 0.9, z, 0.5, 0.55, 0.8, INK.dark);
  s.box(x - 0.42, y + 0.4, z, 0.3, 0.5, 0.2, INK.dark);
}

/** 切妻の屋根と、その下の三角の壁。棟は x 方向で、over だけ軒を出す */
function gable(s: Shape, [x, y, z]: V3, w: number, l: number, h: number, over: number): void {
  const X = w / 2,
    Z = l / 2,
    thick = 0.16,
    x0 = x - X - over,
    x1 = x + X + over,
    low = y - (over * h) / Z + thick,
    ridge = y + h + thick;
  s.tri([x + X, y, z + Z], [x + X, y, z - Z], [x + X, y + h, z], WALL);
  s.tri([x - X, y, z - Z], [x - X, y, z + Z], [x - X, y + h, z], WALL);
  const under = ([a, b, c]: V3): V3 => [a, b - thick, c];
  for (const q of [1, -1]) {
    const e = z + (Z + over) * q,
      /* 外から見て左の端から右の端へ */
      [l0, r0] = q > 0 ? [x0, x1] : [x1, x0],
      a: V3 = [l0, low, e],
      b: V3 = [r0, low, e],
      c: V3 = [r0, ridge, z],
      d: V3 = [l0, ridge, z];
    s.quad(a, b, c, d, ROOF);
    s.quad(under(b), under(a), under(d), under(c), ROOF);
    s.quad(under(a), under(b), b, a, ROOF);
    s.quad(under(b), under(c), c, b, ROOF);
    s.quad(under(d), under(a), a, d, ROOF);
  }
}
/** 窓。灯りの色で光る。side なら x の向きの壁に付ける */
function pane(s: Shape, [x, y, z]: V3, w: number, h: number, side = false): void {
  const slab = (dy: number, along: number, high: number, deep: number, k: Color): void =>
    side ? s.box(x, y + dy, z, deep, high, along, k) : s.box(x, y + dy, z, along, high, deep, k);
  slab(-0.09, w + 0.18, h + 0.18, 0.1, INK.dark);
  s.glow = 1;
  slab(0, w, h, 0.16, GLASS);
  s.glow = 0;
  slab(0, 0.07, h, 0.2, INK.dark);
  if (!side) slab(h / 2, w, 0.06, 0.2, INK.dark);
}
export function house(s: Shape, x: number): void {
  s.box(x, 0, 0.2, 6.6, 0.3, 5.6, INK.concrete);
  s.box(x, 0.3, 0.2, 5.8, 3.1, 4.8, WALL);
  gable(s, [x, 3.4, 0.2], 5.8, 4.8, 1.9, 0.5);
  s.box(x - 1.6, 4, -0.6, 0.6, 1.6, 0.6, INK.concrete);
  pane(s, [x - 1.45, 1.15, 2.6], 1.7, 1.45);
  pane(s, [x + 1.75, 1.15, 2.6], 1.3, 1.45);
  pane(s, [x - 2.9, 1.2, 0.9], 1.4, 1.35, true);
  pane(s, [x + 2.9, 1.2, 0], 1.6, 1.35, true);
  for (const q of [-2.9, 2.9]) pane(s, [x + q, 3.72, 0.2], 0.7, 0.6, true);
  /* 戸と、その上の灯り */
  s.box(x + 0.25, 0.3, 2.62, 0.95, 2.1, 0.12, WOOD);
  s.glow = 1;
  s.ball([x + 0.95, 2.35, 2.8], 0.13, GLASS);
  s.glow = 0;
  s.box(x + 0.25, 0, 3.1, 1.3, 0.18, 0.9, INK.concrete);
  /* 庭の道と生け垣 */
  s.box(x + 0.25, 0.13, 5.9, 1, 0.03, 5, PATH);
  s.box(x - 2.3, 0.05, 5, 2.7, 0.55, 0.5, LEAF);
  s.box(x + 2.6, 0.05, 5, 2.3, 0.55, 0.5, LEAF);
}
