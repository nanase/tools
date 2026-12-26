/** ふたを開けた電卓の部品の配置と形。長さは mm、Y が上、Z が手前 */
import { isDigit } from './keys';
import type { Key } from './machine';
import { type M4, move } from './matrix';
import { box, cyl, type Shape, slab } from './shape';
import { type Item, type Mat, rgb, type Stage } from './stage';

/** 部品の色。立体が描けないときの平らな図も同じ色を使う */
export const PAINT = {
  desk: '#3b3733',
  shell: '#b5afa2',
  inner: '#2a2c2e',
  pcb: '#36503f',
  gold: '#bfa166',
  steel: '#c3c7ca',
  ic: '#24262a',
  die: '#10151d',
  adder: '#33404f',
  num: '#cdc8ba',
  op: '#505a62',
  eq: '#ad6a45',
  led: '#1a0b0a',
} as const;

/** 部品の置き場所。横長は PC、縦長はスマートフォン */
export interface Lay {
  tall: boolean;
  /** 電卓の半分の幅と奥行き */
  w: number;
  d: number;
  /** 表示の左奥 */
  disp: { x: number; z: number };
  /** 計算の IC の左奥 */
  chip: { x: number; z: number };
  /** キーの並びの左奥と、横と縦の間隔 */
  pad: { x: number; z: number; px: number; pz: number; rows: readonly (readonly Key[])[] };
}
export const PITCH = 16;
export const CHIP = { w: 150, h: 121 },
  DISP = { w: 150, h: 40 };
export const WIDE: Lay = {
  tall: false,
  w: 160,
  d: 92,
  disp: { x: -4, z: -84 },
  chip: { x: -4, z: -37.5 },
  pad: {
    x: -148,
    z: -82,
    px: 33,
    pz: 33,
    rows: [
      ['C', 'E', '/', '*'],
      ['7', '8', '9', '-'],
      ['4', '5', '6', '+'],
      ['1', '2', '3', '='],
      ['0', '.'],
    ],
  },
};
export const TALL: Lay = {
  tall: true,
  w: 84,
  d: 155,
  disp: { x: -75, z: -148 },
  chip: { x: -75, z: -101 },
  pad: {
    x: -77,
    z: 25,
    px: 30.8,
    pz: 30,
    rows: [
      ['7', '8', '9', '/', 'C'],
      ['4', '5', '6', '*', 'E'],
      ['1', '2', '3', '-', '='],
      ['0', '.', '+'],
    ],
  },
};
export interface KeyBox {
  key: Key;
  x: number;
  z: number;
  w: number;
  d: number;
}
/** キーの中心と大きさ */
export function keyBoxes(l: Lay): KeyBox[] {
  const { pad } = l,
    o: KeyBox[] = [];
  pad.rows.forEach((r, j) => {
    r.forEach((key, i) => {
      o.push({ key, x: pad.x + pad.px * (i + 0.5), z: pad.z + pad.pz * (j + 0.5), w: pad.px - 6, d: pad.pz - 7 });
    });
  });
  /* 0 は 2 つ分の幅、小数点から右は 1 つずらす。= は 2 つ分の高さ */
  for (const b of o) {
    if (b.key === '0') {
      b.w = pad.px * 2 - 6;
      b.x += pad.px / 2;
    } else if (b.key === '.' || (l.tall && b.key === '+')) b.x += pad.px;
    else if (b.key === '=') {
      b.d = pad.pz * 2 - 7;
      b.z += pad.pz / 2;
    }
  }
  return o;
}
const mat = (k: keyof typeof PAINT, gloss: number, more: Partial<Mat> = {}): Mat => ({
    color: rgb(PAINT[k]),
    gloss,
    ...more,
  }),
  M = {
    desk: mat('desk', 0.4, { floor: true }),
    shell: mat('shell', 0.5),
    inner: mat('inner', 0.15),
    pcb: mat('pcb', 0.45),
    gold: mat('gold', 0.8, { metal: 1 }),
    steel: mat('steel', 0.8, { metal: 1 }),
    ic: mat('ic', 0.3),
    die: mat('die', 0.7),
    adder: mat('adder', 0.5),
    num: mat('num', 0.5),
    op: mat('op', 0.55),
    eq: mat('eq', 0.6),
    led: mat('led', 0.9),
  };
export const keyPaint = (k: Key): 'num' | 'eq' | 'op' => (isDigit(k) || k === '.' ? 'num' : k === '=' ? 'eq' : 'op');
export interface Scene {
  items: Item[];
  keys: Map<Key, { item: Item; x: number; z: number }>;
}
/** キーの上の面の高さ */
export const KEY_Y = 13,
  DIE_Y = 5,
  DISP_Y = 7;
export function build(st: Stage, l: Lay): Scene {
  const items: Item[] = [],
    keys: Scene['keys'] = new Map();
  const add = (s: Shape, mat: Mat, at: M4 = move(0, 0, 0)): Item => {
    const it = { mesh: st.mesh(s), mat, at };
    items.push(it);
    return it;
  };
  const { w, d } = l;
  add(slab(-900, 900, -25, -24, -900, 900, 5), M.desk);
  add(slab(-w - 7, w + 7, -24, 3, -d - 7, d + 7, 16, 3), M.shell);
  add(slab(-w, w, 3, 3.2, -d, d, 10, 0.1), M.inner);
  add(slab(-w + 3, w - 3, 3.2, 4.4, -d + 3, d - 3, 6, 0.2), M.pcb);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) add(cyl(2.6, 4.4, 5.6, 24), M.steel, move(sx * (w - 6.5), 0, sz * (d - 6.5)));
  /* 表示 */
  add(slab(l.disp.x - 2, l.disp.x + DISP.w + 2, 4.4, DISP_Y - 0.6, l.disp.z - 2, l.disp.z + DISP.h + 2, 3), M.ic);
  add(slab(l.disp.x, l.disp.x + DISP.w, DISP_Y - 0.6, DISP_Y, l.disp.z, l.disp.z + DISP.h, 2, 0.2), M.led);
  /* 計算の IC。上のふたを外した形 */
  const c = l.chip;
  for (let i = 0; i < 18; i++) {
    const z = c.z + 6 + (i * (CHIP.h - 12)) / 17;
    add(box(c.x - 8, c.x - 3, 4.4, 5, z - 1.4, z + 1.4), M.gold);
  }
  add(slab(c.x - 3, c.x + CHIP.w + 3, 4.4, DIE_Y - 0.1, c.z - 3, c.z + CHIP.h + 3, 3), M.gold);
  add(slab(c.x - 1.6, c.x + CHIP.w + 1.6, 4.4, DIE_Y, c.z - 1.6, c.z + CHIP.h + 1.6, 2, 0.1), M.die);
  for (const f of adderBoxes(l)) add(slab(f.x, f.x + f.w, DIE_Y, FA_Y, f.z, f.z + f.d, 2), M.adder);
  /* キー */
  for (const k of keyBoxes(l)) {
    add(slab(-k.w / 2 - 2, k.w / 2 + 2, 4.4, 5.6, -k.d / 2 - 2, k.d / 2 + 2, 3), M.ic, move(k.x, 0, k.z));
    const item = add(
      slab(-k.w / 2, k.w / 2, 5.6, KEY_Y, -k.d / 2, k.d / 2, 4, 1.4),
      M[keyPaint(k.key)],
      move(k.x, 0, k.z),
    );
    keys.set(k.key, { item, x: k.x, z: k.z });
  }
  return { items, keys };
}
export const FA_Y = 7.4;
/** IC の中の行の位置（左奥からの奥行き） */
export const ROW = { A: 3, B: 27, C: 51, add: 76 } as const;
/** 全加算器 4 つと補正の箱。上のビット（8）が左 */
export function adderBoxes(l: Lay): { x: number; z: number; w: number; d: number }[] {
  const z = l.chip.z + ROW.add + 11;
  return [
    ...[0, 1, 2, 3].map((k) => ({ x: l.chip.x + 25 + k * 23.5, z, w: 19, d: 27 })),
    { x: l.chip.x + 121, z, w: 25, d: 27 },
  ];
}
/** レジスタの i けた目の中心 */
export const colX = (l: Lay, i: number): number => l.chip.x + 3 + PITCH * (i + 0.5);
export const lampX = (l: Lay, i: number, bit: number): number => colX(l, i) + (1.5 - bit) * 3.5;
