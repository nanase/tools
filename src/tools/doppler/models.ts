/** 図に置く物の形。乗り物と人は 1 m を 1 とし、音源の通る線を y = 0 に、右向きに作る */
import type { V3 } from './camera';
import { LAMPS } from './layout';
import { Mesh } from './mesh';
import { hex, type RGB } from './palette';
import type { SourceId } from './sources';

const WHITE = hex('#eef1ee'),
  RED = hex('#d0342c'),
  GLASS = hex('#223142'),
  DARK = hex('#12161b'),
  STEEL = hex('#9aa4ab'),
  LIGHT = hex('#fff6d8');
/** 左右の側 */
const SIDES = [-1, 1] as const;

export interface VehicleMesh {
  body: number[];
  /** 赤色灯（救急車だけ）の点いた形と消えた形 */
  lampOn: number[];
  lampOff: number[];
}

/** 車体の側面 y に、地面に接して立つ半径 r の車輪 */
function wheel(m: Mesh, x: number, y: number, r: number): void {
  const s = Math.sign(y);
  m.rod([x, y - s * 0.22, r], [x, y, r], r, r, DARK, 14);
  m.rod([x, y - s * 0.02, r], [x, y + s * 0.03, r], r * 0.5, r * 0.5, STEEL, 10);
}

function ambulance(m: Mesh): void {
  m.box(-2.9, 1.1, -1, 1, 0.5, 2.45, WHITE);
  m.hexa(2.45, [-2.9, 1.1, -1, 1], 2.6, [-2.8, 1, -0.88, 0.88], WHITE);
  m.hexa(0.5, [1.1, 2.75, -1, 1], 1.35, [1.1, 2.65, -0.97, 0.97], WHITE);
  m.hexa(1.35, [1.1, 2.1, -0.97, 0.97], 2.42, [1.1, 1.35, -0.86, 0.86], GLASS);
  m.box(-2.8, 2.6, -0.85, 0.85, 0.32, 0.55, DARK);
  for (const s of SIDES) {
    /** 側面に貼る板。out は車体から出る厚み */
    const plate = (x0: number, x1: number, z0: number, z1: number, c: RGB, out = 0.02): void =>
      m.box(x0, x1, s - out, s + out, z0, z1, c);
    plate(-2.9, 2.55, 1.1, 1.3, RED);
    plate(-2.5, -1.3, 1.5, 2.2, hex('#cfe0ea'));
    plate(-0.8, 0.2, 1.5, 2.2, GLASS);
    plate(-1.98, -1.82, 1.58, 2.12, RED, 0.035);
    plate(-2.17, -1.63, 1.77, 1.93, RED, 0.035);
    for (const x of [-1.75, 1.75]) wheel(m, x, s * 1.01, 0.44);
    m.box(2.66, 2.76, s * 0.75 - 0.17, s * 0.75 + 0.17, 0.9, 1.1, LIGHT, true);
    m.box(-2.94, -2.88, s * 0.82 - 0.1, s * 0.82 + 0.1, 0.9, 1.3, hex('#ff3b2e'), true);
  }
  m.box(-2.93, -2.88, -0.75, 0.75, 1.5, 2.2, GLASS);
  m.box(-2.93, -2.88, -0.85, 0.85, 1.1, 1.3, RED);
}

/** 2 両の電車。警笛のある先頭の近くが音源 */
function train(m: Mesh): void {
  const body = hex('#dfe4e2'),
    stripe = hex('#2f8f5b'),
    lit = hex('#ffe6a8'),
    roof = hex('#aeb6b8'),
    a = 1.45;
  for (const [x0, x1, head] of [
    [-14.2, 2.6, true],
    [-31.6, -14.8, false],
  ] as const) {
    const front = head ? x1 - 1 : x1;
    m.box(x0, front, -a, a, 0.9, 3.6, body);
    m.hexa(3.6, [x0, front, -a, a], 3.95, [x0 + 0.2, head ? x1 - 1.3 : x1 - 0.2, -a + 0.4, a - 0.4], roof);
    if (head) {
      m.box(x1 - 1, x1, -a, a, 0.9, 2, body);
      m.hexa(2, [x1 - 1, x1, -a, a], 3.6, [x1 - 1, x1 - 0.5, -a + 0.1, a - 0.1], GLASS);
      for (const s of SIDES) m.rod([x1 - 0.05, s * 0.9, 1.4], [x1 + 0.04, s * 0.9, 1.4], 0.18, 0.18, LIGHT, 10, true);
    }
    m.box(x0 + 0.3, x1 - 0.5, -a + 0.3, a - 0.3, 0.45, 0.95, DARK);
    for (const s of SIDES) {
      m.box(x0 + 0.02, x1 - 0.02, s * a - 0.02, s * a + 0.02, 1.35, 1.65, stripe);
      for (let x = x0 + 0.7; x < x1 - (head ? 3 : 1.6); x += 2.1)
        m.box(x, x + 1.45, s * a - 0.02, s * a + 0.02, 2.05, 3.05, lit, true);
      for (const x of [x0 + 2, x0 + 4, x1 - 5, x1 - 3]) wheel(m, x, s, 0.42);
    }
  }
  /* パンタグラフ */
  for (const y of [-0.6, 0.6]) {
    m.rod([-9, y, 3.9], [-8.2, y, 4.7], 0.05, 0.05, STEEL, 5);
    m.rod([-8.2, y, 4.7], [-9, y, 5.35], 0.05, 0.05, STEEL, 5);
  }
  m.rod([-9, -0.9, 5.35], [-9, 0.9, 5.35], 0.06, 0.06, STEEL, 5);
}

/** 小型のオートバイと乗り手 */
function motorcycle(m: Mesh): void {
  const jacket = hex('#3d6b8a'),
    black = hex('#2b333b');
  for (const x of [-0.95, 0.95]) {
    m.rod([x, -0.09, 0.5], [x, 0.09, 0.5], 0.5, 0.5, DARK, 20);
    m.rod([x, -0.1, 0.5], [x, 0.1, 0.5], 0.3, 0.3, STEEL, 14);
  }
  for (const y of [-0.13, 0.13]) {
    m.rod([0.95, y, 0.5], [0.6, y, 1.35], 0.05, 0.05, STEEL, 6);
    m.rod([-0.95, y, 0.5], [-0.1, y, 0.55], 0.05, 0.05, STEEL, 6);
  }
  /* マフラー・エンジン・タンク・シート・荷台・ハンドル・前照灯 */
  m.rod([-1.35, 0.22, 0.42], [-0.1, 0.22, 0.4], 0.08, 0.06, STEEL, 8);
  m.box(-0.35, 0.3, -0.18, 0.18, 0.35, 0.8, hex('#59646c'));
  m.hexa(0.8, [-0.2, 0.55, -0.17, 0.17], 1.12, [-0.1, 0.6, -0.13, 0.13], RED);
  m.box(-1.05, -0.15, -0.15, 0.15, 0.85, 1, black);
  m.box(-1.3, -0.8, -0.18, 0.18, 1, 1.35, black);
  m.rod([0.55, -0.42, 1.35], [0.55, 0.42, 1.35], 0.035, 0.035, black, 6);
  m.rod([0.72, 0, 1.12], [0.8, 0, 1.12], 0.13, 0.13, LIGHT, 10, true);
  /* 乗り手: 胴・頭・シールド・腕・脚 */
  m.hexa(0.98, [-0.55, -0.18, -0.2, 0.2], 1.62, [-0.3, 0.08, -0.24, 0.24], jacket);
  m.ball(-0.02, 0, 1.86, 0.19, WHITE);
  m.box(0.06, 0.19, -0.12, 0.12, 1.8, 1.93, GLASS);
  for (const s of SIDES) {
    m.rod([-0.1, s * 0.25, 1.55], [0.55, s * 0.36, 1.36], 0.08, 0.06, jacket, 6);
    m.rod([-0.35, s * 0.14, 1], [0.2, s * 0.22, 0.92], 0.11, 0.09, black, 6);
    m.rod([0.2, s * 0.22, 0.92], [0, s * 0.22, 0.42], 0.09, 0.07, black, 6);
  }
}

/** 台車に載せたスピーカー。前と左右に向ける */
function speaker(m: Mesh): void {
  const cone = hex('#15191c');
  m.box(-0.8, 0.8, -0.7, 0.7, 0.45, 2.6, hex('#6d543f'));
  for (const s of SIDES) for (const x of [-0.5, 0.5]) wheel(m, x, s * 0.6, 0.22);
  for (const [z, r] of [
    [1.15, 0.5],
    [2.1, 0.26],
  ]) {
    /** 箱の面から a〜b だけ出る円盤。dir は面の向き */
    const disc = (dir: 'x' | -1 | 1, a: number, b: number, r0: number, r1: number, c: RGB, n = 20): void => {
      const at = (k: number): V3 => (dir === 'x' ? [0.78 + k, 0, z] : [0, dir * (0.68 + k), z]);
      m.rod(at(a), at(b), r0, r1, c, n);
    };
    for (const dir of ['x', -1, 1] as const) {
      const lip = dir === 'x' ? 0.08 : 0.06;
      disc(dir, 0, lip, r, r, STEEL);
      disc(dir, lip, lip + 0.02, r * 0.86, r * 0.86, cone);
      disc(dir, lip + 0.02, lip + 0.08, r * 0.4, r * 0.3, STEEL, 14);
    }
  }
}

export function vehicleMesh(src: SourceId): VehicleMesh {
  const m = new Mesh(),
    on = new Mesh(),
    off = new Mesh();
  if (src === 'horn') train(m);
  else if (src === 'engine') motorcycle(m);
  else if (src === 'tone') speaker(m);
  else {
    ambulance(m);
    on.box(0.45, 0.95, -0.8, 0.8, 2.58, 2.85, hex('#ff5a4a'), true);
    off.box(0.45, 0.95, -0.8, 0.8, 2.58, 2.85, hex('#a3261f'));
  }
  return { body: m.data, lampOn: on.data, lampOff: off.data };
}

/** 道のほうを向いて立つ聞き手（背の高さ 1.75 m）。side は道のどちら側か */
export function listenerMesh(side: 1 | -1): number[] {
  const m = new Mesh((x, y, z) => [x * side, y * side, z]),
    jacket = hex('#5b7aa6'),
    skin = hex('#d9b18f');
  for (const s of SIDES) {
    m.rod([s * 0.11, 0, 0.06], [s * 0.1, 0, 0.85], 0.075, 0.1, hex('#2f3a4d'), 8);
    m.box(s * 0.11 - 0.06, s * 0.11 + 0.06, -0.18, 0.09, 0, 0.09, hex('#c9ced2'));
    m.rod([s * 0.25, 0, 1.36], [s * 0.3, -0.02, 0.82], 0.07, 0.055, jacket, 8);
    m.ball(s * 0.3, -0.03, 0.77, 0.06, skin, 1, 8, 6);
    m.ball(s * 0.125, 0, 1.62, 0.035, skin, 1, 8, 6);
  }
  m.hexa(0.8, [-0.18, 0.18, -0.11, 0.11], 1.4, [-0.24, 0.24, -0.12, 0.12], jacket);
  m.hexa(1.4, [-0.24, 0.24, -0.12, 0.12], 1.48, [-0.1, 0.1, -0.08, 0.08], jacket);
  m.rod([0, 0, 1.44], [0, 0, 1.56], 0.06, 0.06, skin, 8);
  m.ball(0, 0, 1.63, 0.13, skin, 1.1);
  m.ball(0, 0.025, 1.66, 0.137, hex('#3a302b'), 1.02);
  return m.data;
}

/** 番号から決まる 0〜1 の数。開くたびに同じ街並みにする */
const pick = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/** 道の奥の街灯・家・木。rail なら街灯の代わりに架線柱を立てる。half は道幅の半分で、道の中央を y = 0 とする */
export function townMesh(rail: boolean, half: number): number[] {
  const m = new Mesh(),
    pole = hex('#6b7783'),
    ends = rail ? 8 : 7;
  for (let i = -ends; i <= ends; i++) {
    const x = i * LAMPS;
    if (rail) {
      const y = -half - 0.6;
      m.rod([x, y, 0], [x, y, 13], 0.22, 0.16, pole, 8);
      m.rod([x, y, 12.2], [x, 1.2, 12.2], 0.12, 0.1, pole, 6);
      m.rod([x, y, 9.6], [x, -1, 12.2], 0.08, 0.08, pole, 6);
    } else {
      const y = -half - 1.2;
      m.rod([x, y, 0], [x, y, 11.2], 0.2, 0.13, pole, 8);
      m.rod([x, y, 11.2], [x, -half + 1.4, 11.7], 0.11, 0.09, pole, 6);
      m.box(x - 0.32, x + 0.32, -half + 0.7, -half + 2, 11.35, 11.6, hex('#fff2d2'), true);
    }
  }
  if (rail) m.rod([-8 * LAMPS, 0, 11.6], [8 * LAMPS, 0, 11.6], 0.05, 0.05, pole, 4);

  const walls = ['#3a4256', '#463f4d', '#354552', '#4a4740'].map(hex),
    roofs = ['#232a3b', '#2f2730', '#1f2e38'].map(hex),
    lit = hex('#f0c67c'),
    trunk = hex('#3b322c'),
    leaf = hex('#1f3b36'),
    leaf2 = hex('#284640'),
    tree = (x: number, y: number, s: number): void => {
      m.rod([x, y, 0], [x, y, s * 1.5], 0.22, 0.16, trunk, 6);
      m.ball(x, y, s * 2.3, s * 1.15, leaf, 1.15, 9, 6);
      m.ball(x + s * 0.5, y + 0.3, s * 3, s * 0.75, leaf2, 1, 8, 5);
    };
  for (let i = -9; i <= 9; i++) {
    const k = i + 40,
      x = i * 17 + (pick(k) - 0.5) * 5,
      y = -half - 15 - pick(k + 9) * 7,
      w = 8 + pick(k + 3) * 4,
      d = 7 + pick(k + 5) * 3,
      h = 4.4 + pick(k + 7) * 2.4;
    if (pick(k + 20) > 0.22) {
      const x0 = x - w / 2,
        x1 = x + w / 2,
        y0 = y - d / 2,
        y1 = y + d / 2;
      m.box(x0, x1, y0, y1, 0, h, walls[k % 4]);
      m.hexa(
        h,
        [x0 - 0.5, x1 + 0.5, y0 - 0.5, y1 + 0.5],
        h + 2.4,
        [x0 + 0.6, x1 - 0.6, y - 0.1, y + 0.1],
        roofs[k % 3],
      );
      for (let q = x0 + 1; q < x1 - 1.4; q += 2.4)
        if (pick(q * 3.3 + k) > 0.4) m.box(q, q + 1.3, y1 - 0.02, y1 + 0.06, 1.5, 2.9, lit, true);
    }
    tree(x + 8.5, y + 5 + pick(k + 31) * 3, 1.5 + pick(k + 33) * 0.9);
    if (pick(k + 60) > 0.5) tree(x + 2, y - 9, 2.2 + pick(k + 63));
  }
  return m.data;
}
