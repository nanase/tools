/**
 * ディスクとドライブの部品。原点は回転の中心で、x は右、y はドライブの奥、z は上（mm）。
 * ディスクの寸法は規格の図、ドライブは外形の幅と奥行きのほかはよくある作りをもとにした代表的な形（SOURCES.md）
 */
import type { V3 } from './matrix';
import type { Item } from './painter';
import { box, circle, type P2, plate, rect, ring, rod, Shape } from './shape';

const CASE: readonly P2[] = [
  [45, 43.5],
  [40, 48.5],
  [-43, 48.5],
  [-44.4, 47.9],
  [-45, 46.5],
  [-45, -43.5],
  [-44.4, -44.9],
  [-43, -45.5],
  [43, -45.5],
  [44.4, -44.9],
  [45, -43.5],
];
/** ケースの内側 */
const HOLLOW: readonly P2[] = [
  [43.6, 42.9],
  [39.4, 47.1],
  [-43.6, 47.1],
  [-43.6, -44.1],
  [43.6, -44.1],
];
/** ヘッドの入る窓、書き込み禁止の穴、2HD の目印の穴 */
const WINDOW = rect(-4.5, 19.5, 4.5, 43.3, 0.6),
  PROTECT = rect(-42, -38.5, -38, -35),
  HD = rect(38, -33, 42, -29.5);
/** 閉じたシャッターが、開いた位置から右へずれる長さ */
export const SHUTTER_SLIDE = 10.75;

const halfCase = (top: boolean): Shape => {
  const [a, b] = top ? [0.84, 1.64] : [-1.66, -0.86],
    holes = top ? [WINDOW, PROTECT, HD] : [WINDOW, circle(13.25, 64), PROTECT, HD];
  return plate(CASE, a, b, holes).add(plate(CASE, top ? 0 : -0.86, top ? 0.84 : 0, [HOLLOW]));
};
const shutter = (): Shape => {
  const o = rect(-35, 18.3, 13.75, 48.7, 0.8),
    hole = [rect(-6, 19.9, 6, 44, 0.8)];
  return plate(o, 1.68, 1.9, hole)
    .add(plate(o, -1.92, -1.7, hole))
    .add(box(-35, 48.6, -1.92, 13.75, 48.85, 1.9, 0.05));
};
/** 金属のハブ。中央の四角い穴に軸が、長い穴に回すピンが入る */
const hub = (): Shape => {
  const slot = rect(-6, 7.6, 2, 12, 0.8).map(([x, y]): P2 => {
    const [X, Y] = [x * 0.966 - y * 0.259, x * 0.259 + y * 0.966],
      k = Math.min(1, 11.6 / Math.hypot(X, Y));
    return [X * k, Y * k];
  });
  return ring(12.3, 15.5, 0.06, 0.36)
    .add(ring(12.2, 12.5, -1.36, 0.36))
    .add(plate(circle(12.4, 72), -1.36, -1.1, [rect(-2, -2, 2, 2, 0.6), slot]));
};
const labelLines = (): Shape => {
  const s = new Shape();
  for (let i = 0; i < 4; i++) s.add(plate(rect(-31, -4 - i * 9.5, 31, -3.7 - i * 9.5), 1.72, 1.76));
  return s;
};
const liner = plate(circle(43, 128), -0.07, 0.07, [circle(16.6, 64), rect(-5.5, 18.6, 5.5, 42.2, 0.8)]);

const NAVY: V3 = [0.055, 0.1, 0.19],
  CLOTH: V3 = [0.78, 0.78, 0.74];
export const DISK = {
  bottom: { shape: halfCase(false), col: NAVY, rough: 0.5 },
  linerLow: { shape: liner, col: CLOTH, rough: 0.95 },
  media: { shape: ring(12.5, 42.9, -0.05, 0.05, 192), col: [0.055, 0.04, 0.034], disk: true },
  hub: { shape: hub(), col: [0.72, 0.73, 0.74], metal: 0.9, rough: 0.35 },
  linerTop: { shape: liner, col: CLOTH, rough: 0.95 },
  top: { shape: halfCase(true), col: NAVY, rough: 0.5 },
  label: { shape: plate(rect(-36.5, -45.2, 36.5, 9.5, 1.2), 1.64, 1.72), col: [0.86, 0.85, 0.8], rough: 0.9 },
  lines: { shape: labelLines(), col: [0.35, 0.5, 0.66], rough: 0.9, flat: true },
  shutter: { shape: shutter(), col: [0.74, 0.75, 0.77], metal: 0.92, rough: 0.38 },
} satisfies Record<string, Item>;

const frame = (): Shape => {
  const s = plate(rect(-50.8, -53, 50.8, 92, 1), -12, -11.2, [circle(30, 64), rect(-26, 50, 34, 86, 2)])
    .add(box(-50.8, -53, -11.2, -49.8, 92, 5))
    .add(box(49.8, -53, -11.2, 50.8, 92, 5))
    .add(box(-49.8, 91.2, -11.2, 50, 92, 1));
  const post = ring(0, 1.7, -11.2, -1.75, 24);
  for (const x of [-40, 40]) for (const y of [31, -38]) s.add(post, x, y);
  return s;
};
const bezel = (): Shape =>
  box(-50.8, -57, -12.7, 50.8, -53, -3, 0.8)
    .add(box(-50.8, -57, 3, 50.8, -53, 8.5, 0.8))
    .add(box(-50.8, -57, -3, -47, -53, 3, 0.4))
    .add(box(47, -57, -3, 50.8, -53, 3, 0.4));
const chips = (): Shape =>
  box(-46, 62, -9.6, -36, 72, -7.6)
    .add(box(37, 60, -9.6, 46, 74, -7.8))
    .add(box(-46, 77, -9.6, -38, 81, -8.2))
    .add(box(38, 78, -9.6, 45, 87, -5));
/** ヘッドを載せて動く台。y = 0 がヘッドの中心で、奥へ伸びる */
const carriage = (): Shape =>
  box(-3.6, -3, -6, 3.6, 27, -2.2, 0.5)
    .add(box(-2.5, -2.5, -2.2, 2.5, 2.5, -1.25, 0.5))
    .add(box(-12, 25.4, -9, 12, 43, -1.2, 0.8))
    .add(box(-12, 33, -1.2, 12, 43, 4.2, 0.8))
    .add(box(-20.6, 27.5, -5.4, -11.5, 30.3, -2.6, 0.4));
/** 送りねじの 1 回転で進む長さ。1 トラックに 36° 回るので、10 トラック分 */
export const LEAD = 1.875;
/** 送りねじの中心 */
export const SCREW = { x: -20, z: -4 } as const;
export const DRIVE = {
  frame: { shape: frame(), col: [0.5, 0.52, 0.53], metal: 0.6, rough: 0.55 },
  bezel: { shape: bezel(), col: [0.66, 0.64, 0.57], rough: 0.7 },
  button: { shape: box(30, -59, -10.5, 43, -57, -6, 0.6), col: [0.72, 0.7, 0.63], rough: 0.6 },
  lamp: { shape: box(-42, -57.5, -9.2, -37, -57, -7.4, 0.3), col: [0.1, 0.5, 0.12], rough: 0.4 },
  board: {
    shape: box(-49, 56, -10.6, -31, 90, -9.6).add(box(34, 52, -10.6, 49, 90, -9.6)),
    col: [0.03, 0.2, 0.1],
    rough: 0.5,
  },
  chips: { shape: chips(), col: [0.03, 0.03, 0.035], rough: 0.5 },
  rotor: {
    shape: ring(9, 29, -11, -6.4, 96).add(ring(0, 11, -6.4, -1.4, 64)),
    col: [0.4, 0.41, 0.43],
    metal: 0.85,
    rough: 0.4,
  },
  pin: {
    shape: plate(rect(-1.9, -1.9, 1.9, 1.9, 0.9), -1.4, 0.4).add(ring(0, 1.7, -1.4, -0.5, 24), -3.9, 9.2),
    col: [0.8, 0.8, 0.8],
    metal: 0.9,
    rough: 0.3,
  },
  carriage: { shape: carriage(), col: [0.1, 0.105, 0.115], rough: 0.55 },
  arm: {
    shape: box(-3.4, -4.8, 2.5, 3.4, 33.4, 3.7, 0.6)
      .add(box(-8, 24, 2.5, 8, 36, 3.7, 0.8))
      .add(box(-2.5, -4, 1.2, 2.5, 1, 2.5, 0.5)),
    col: [0.72, 0.6, 0.3],
    metal: 0.55,
    rough: 0.45,
  },
  /** 円板をはさむ上下のヘッド */
  heads: {
    shape: box(-1.9, -3.1, 0.06, 1.9, 0.1, 1.25, 0.4).add(box(-1.9, -1.6, -1.25, 1.9, 1.6, -0.06, 0.4)),
    col: [0.9, 0.88, 0.82],
    rough: 0.25,
  },
  screw: { shape: rod(1.75, 49.5, 76, LEAD), col: [0.75, 0.76, 0.78], metal: 0.9, rough: 0.3 },
  stepper: { shape: rod(8.2, 76, 88), col: [0.6, 0.62, 0.64], metal: 0.85, rough: 0.4 },
  stepperBand: {
    shape: rod(8.9, 80, 83).add(rod(3, 73.5, 76)),
    col: [0.45, 0.46, 0.48],
    metal: 0.85,
    rough: 0.45,
  },
  guide: { shape: rod(1.5, 49, 91), col: [0.8, 0.81, 0.83], metal: 0.95, rough: 0.2 },
} satisfies Record<string, Item>;
