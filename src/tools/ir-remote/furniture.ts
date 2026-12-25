/** 部屋の家具・リモコン・段ボール箱の見える形。光をさえぎる箱（room.ts）と大きさをそろえる */
import { BTNS, POWER } from './code';
import { at, GLOW, Mesh, PLAIN, SCREEN, SHINY } from './mesh';
import { BOX, EYE, type Pose, SCALE, TOP, TV } from './room';
import { hash, mix } from './shell';
import { mul, type P3 } from './vec';

const WOOD: P3 = [0.36, 0.215, 0.12];
const DARK: P3 = [0.028, 0.03, 0.034];
const METAL: P3 = [0.42, 0.42, 0.42];
/** 床に立てた照明の、笠の中 */
export const LAMP: P3 = [4.98, 1.3, 0.42];

/** テレビと台。画面の下の中央に受光部の窓がある */
function television(m: Mesh): void {
  const q = at([TV[0], 0, 0.3]);
  m.box(q, [0, 0.27, 0], [1.12, 0.2, 0.22], WOOD, 0.008);
  for (const x of [-0.98, 0.98])
    for (const z of [-0.14, 0.14]) m.post(q, [x, z], DARK, { r: [0.013, 0.02], y: [0, 0.075], n: 12 });
  for (const s of [-1, 1]) {
    m.box(q, [s * 0.555, 0.27, 0.221], [0.54, 0.182, 0.008], mix(WOOD, [0.48, 0.3, 0.18], 0.55), 0.004);
    m.box(q, [s * 0.09, 0.27, 0.234], [0.007, 0.06, 0.006], METAL, 0.004, SHINY);
  }
  m.box(q, [0, 0.476, 0], [0.24, 0.006, 0.12], DARK, 0.005, SHINY);
  m.box(q, [0, 0.535, -0.012], [0.05, 0.07, 0.014], DARK, 0.004);
  m.box(at(TV), [0, 0, 0], [0.74, 0.425, 0.022], DARK, 0.008, SHINY);
  const p = at(TV);
  const [x, z] = [0.727, 0.0226];
  m.quad([p(-x, -0.4, z), p(x, -0.4, z), p(x, 0.413, z), p(-x, 0.413, z)], [1, 1, 1], SCREEN, [0, 0, 1]);
  const e = at([EYE[0], 0.592, 0.322]);
  m.box(e, [0, 0, 0], [0.058, 0.0125, 0.013], DARK, 0.006, SHINY);
  m.box(e, [0, 0, 0.0085], [0.04, 0.0078, 0.0058], [0.1, 0.012, 0.03], 0.004, SHINY);
}

function plant(m: Mesh): void {
  const q = at([2.72, 0.47, 0.31]);
  m.post(q, [0, 0], [0.66, 0.62, 0.55], { r: [0.044, 0.056], y: [0, 0.09], n: 20 });
  m.post(q, [0, 0], [0.07, 0.045, 0.03], { r: [0.05, 0.05], y: [0.088, 0.09], n: 16 });
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const lean = 0.25 + 0.95 * ((i % 13) / 13);
    const len = 0.15 + 0.07 * hash(i, 2);
    const col = mix([0.06, 0.2, 0.07], [0.2, 0.42, 0.13], hash(i, 9));
    /** 葉の根元から t の所の、左右 s の縁 */
    const edge = (t: number, s: number): P3 => {
      const b = lean * (0.35 + 0.75 * t);
      const r = len * t * Math.sin(b);
      const w = 0.02 * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06)) * s;
      return q(r * Math.cos(a) - w * Math.sin(a), 0.09 + len * t * Math.cos(b), r * Math.sin(a) + w * Math.cos(a));
    };
    for (let k = 0; k < 4; k++) {
      const [t, u] = [k / 4, (k + 1) / 4];
      m.quad([edge(t, -1), edge(t, 1), edge(u, 1), edge(u, -1)], col);
    }
  }
}

/** 本の表紙の色 */
const CLOTH: readonly P3[] = [
  [0.36, 0.12, 0.1],
  [0.12, 0.2, 0.32],
  [0.45, 0.36, 0.2],
  [0.16, 0.27, 0.2],
  [0.55, 0.52, 0.45],
  [0.2, 0.14, 0.22],
  [0.42, 0.24, 0.1],
];
function bookshelf(m: Mesh): void {
  const q = at([0.42, 0, 0.24]);
  for (const s of [-1, 1]) m.box(q, [s * 0.385, 0.9, 0], [0.015, 0.9, 0.2], WOOD, 0.003);
  m.box(q, [0, 0.9, -0.19], [0.385, 0.9, 0.008], mul(WOOD, 0.6));
  for (let i = 0; i < 6; i++) m.box(q, [0, 0.03 + i * 0.35, 0], [0.372, 0.013, 0.195], WOOD, 0.002);
  for (let s = 0; s < 5; s++) {
    let x = -0.36;
    for (let i = 0; x < 0.33; i++) {
      const w = 0.011 + 0.014 * hash(i, s);
      const h = 0.105 + 0.035 * hash(i, s + 20);
      const vase = s === 3 && i > 9;
      if (hash(i, s + 40) <= 0.93 && !vase)
        m.box(
          q,
          [x + w, 0.043 + s * 0.35 + h, 0.035 - 0.03 * hash(i, s + 60)],
          [w * 0.94, h, 0.09],
          mul(CLOTH[Math.floor(hash(i, s + 80) * CLOTH.length)], 0.75 + 0.5 * hash(i, s + 90)),
        );
      x += 2 * w;
    }
  }
  /* つぼ */
  const clay: P3 = [0.5, 0.34, 0.24];
  m.post(q, [0.18, 0.02], clay, { r: [0.05, 0.075], y: [1.093, 1.24], n: 24 });
  m.post(q, [0.18, 0.02], clay, { r: [0.075, 0.03], y: [1.24, 1.3], n: 24 });
}

/** 壁の絵。夕日と山 */
function picture(m: Mesh): void {
  const q = at([1.75, 1.36, 0.014]);
  m.box(q, [0, 0, 0], [0.3, 0.38, 0.014], [0.05, 0.045, 0.04], 0.004);
  const flat = (z: number, col: P3, pts: readonly (readonly [number, number])[]): void =>
    m.flat(
      pts.map(([x, y]) => q(x, y, z)),
      col,
    );
  const rect = (x: number, y: number): [number, number][] => [
    [-x, -y],
    [x, -y],
    [x, y],
    [-x, y],
  ];
  flat(0.0145, [0.72, 0.7, 0.63], rect(0.275, 0.355));
  flat(0.015, [0.62, 0.42, 0.22], rect(0.2, 0.27));
  const sun = (i: number): [number, number] => [
    0.04 + 0.075 * Math.cos((i / 12) * Math.PI),
    0.1 + 0.075 * Math.sin((i / 12) * Math.PI),
  ];
  flat(
    0.0155,
    [0.85, 0.7, 0.42],
    Array.from({ length: 24 }, (_, i) => sun(i)),
  );
  flat(
    0.016,
    [0.24, 0.3, 0.32],
    [
      [-0.2, -0.27],
      [0.2, -0.27],
      [0.2, -0.02],
      [0.08, 0.04],
      [-0.06, -0.05],
      [-0.2, 0],
    ],
  );
  flat(
    0.0165,
    [0.12, 0.17, 0.2],
    [
      [-0.2, -0.27],
      [0.2, -0.27],
      [0.2, -0.16],
      [0, -0.09],
      [-0.2, -0.14],
    ],
  );
}

/** 床に立てた照明。昼は消えていて、white なら白い光にする */
function lamp(m: Mesh, day: boolean, white: boolean): void {
  const q = at([LAMP[0], 0, LAMP[2]]);
  m.post(q, [0, 0], DARK, { r: [0.13, 0.13], y: [0, 0.018], n: 32 });
  m.post(q, [0, 0], DARK, { r: [0.009, 0.009], y: [0.018, 1.24], n: 12 });
  const col: P3 = day ? [0.55, 0.52, 0.45] : white ? [2.1, 2.1, 1.9] : [1.7, 1.35, 0.9];
  const k = day ? PLAIN : GLOW;
  m.post(q, [0, 0], col, { r: [0.17, 0.115], y: [1.16, 1.42], n: 40, k, open: true });
  m.post(q, [0, 0], mul(col, 1.2), { r: [0.115, 0.115], y: [1.412, 1.42], n: 32, k });
}

function rug(m: Mesh): void {
  const q = at([2.6, 0, 2.35]);
  m.box(q, [0, 0.006, 0], [1.35, 0.006, 0.95], [0.2, 0.235, 0.25], 0.004);
  m.box(q, [0, 0.0085, 0], [1.24, 0.006, 0.84], [0.47, 0.47, 0.44], 0.003);
  for (let i = 0; i < 7; i++) m.box(q, [0, 0.0125, -0.66 + i * 0.22], [1.16, 0.006, 0.014], [0.36, 0.38, 0.38], 0.001);
}

function sofa(m: Mesh): void {
  const base: P3 = [0.13, 0.19, 0.235];
  const seat: P3 = [0.165, 0.235, 0.285];
  const q = at([0, 0, 2.1]);
  m.box(q, [0.55, 0.16, 0], [0.44, 0.09, 0.9], base, 0.03);
  for (const z of [-0.41, 0.41]) {
    m.box(q, [0.64, 0.335, z], [0.39, 0.095, 0.4], seat, 0.055, PLAIN, 4);
    m.box(q, [0.25, 0.63, z], [0.12, 0.24, 0.39], seat, 0.07, PLAIN, 4);
  }
  m.box(q, [0.12, 0.47, 0], [0.1, 0.34, 0.95], base, 0.05, PLAIN, 3);
  for (const s of [-1, 1]) {
    m.box(q, [0.55, 0.36, s * 0.92], [0.46, 0.25, 0.1], base, 0.065, PLAIN, 4);
    for (const x of [0.16, 0.93]) m.post(q, [x, s * 0.88], WOOD, { r: [0.014, 0.022], y: [0, 0.08], n: 10 });
  }
  m.box(at([0.44, 0.58, 1.6], 0.35), [0, 0, 0], [0.065, 0.17, 0.17], [0.55, 0.36, 0.1], 0.06, PLAIN, 4);
}

/** 動かない家具 */
export function furniture(day: boolean, white: boolean): Mesh {
  const m = new Mesh();
  television(m);
  plant(m);
  bookshelf(m);
  picture(m);
  lamp(m, day, white);
  rug(m);
  sofa(m);
  return m;
}

/** 台とリモコン。mine は手元のもの、press は押しているボタンの番号 */
function remote(m: Mesh, p: Pose, mine: boolean, press: number): void {
  const table = at([p.x, 0, p.z]);
  const top: P3 = [0.46, 0.29, 0.165];
  const iron: P3 = [0.05, 0.052, 0.056];
  m.post(table, [0, 0], top, { r: [0.245, 0.27], y: [TOP - 0.028, TOP - 0.004], n: 56 });
  m.post(table, [0, 0], top, { r: [0.27, 0.265], y: [TOP - 0.004, TOP], n: 56, k: SHINY });
  m.post(table, [0, 0], iron, { r: [0.02, 0.02], y: [0.026, TOP - 0.02], n: 16, k: SHINY });
  m.post(table, [0, 0], iron, { r: [0.17, 0.162], y: [0, 0.028], n: 48, k: SHINY });
  /* 先（−z の側）に光を出す窓がある */
  const q = at([p.x, TOP + 0.0186, p.z], p.yaw);
  const size = (x: number, y: number, z: number): P3 => [x * SCALE, y * SCALE, z * SCALE];
  m.box(q, [0, 0, 0], size(0.026, 0.011, 0.095), mine ? [0.045, 0.048, 0.055] : [0.36, 0.36, 0.35], 0.011, SHINY, 3);
  m.box(q, size(0, 0, -0.0935), size(0.013, 0.0062, 0.0035), [0.1, 0.015, 0.045], 0.004, SHINY);
  BTNS.forEach((b, i) => {
    /* 電源は左上、1〜9 は 3 列、音量は下の左右 */
    const power = b.n === POWER;
    const row = power ? 0 : i < 10 ? 1 + Math.floor((i - 1) / 3) : 4;
    const col = power || i === 10 ? -1 : i < 10 ? ((i - 1) % 3) - 1 : 1;
    const on = mine && b.n === press;
    const key: P3 = mine ? [0.62, 0.64, 0.63] : [0.12, 0.12, 0.13];
    m.box(
      q,
      size(col * 0.0152, 0.0118, -0.062 + row * 0.0265),
      size(0.0056, 0.0016, power ? 0.0062 : 0.0085),
      on ? [1.6, 1.05, 0.12] : power ? [0.6, 0.075, 0.05] : key,
      0.003,
      on ? GLOW : PLAIN,
    );
  });
}

/** 段ボール箱。c は中央 */
function carton(m: Mesh, c: P3): void {
  const q = at(c, BOX.yaw);
  const [x, y, z] = BOX.h;
  const tape: P3 = [0.56, 0.46, 0.3];
  m.box(q, [0, 0, 0], BOX.h, [0.44, 0.3, 0.17], 0.004);
  m.box(q, [0, y, 0], [x, 0.0012, 0.028], tape);
  m.box(q, [0, y - 0.05, z], [0.028, 0.05, 0.0012], tape);
  m.box(q, [0, y + 0.001, 0], [0.028, 0.0012, z], tape);
}

/** 動く物 */
export function movable(me: Pose, other: Pose | null, box: P3 | null, press: number): Mesh {
  const m = new Mesh();
  remote(m, me, true, press);
  if (other) remote(m, other, false, -1);
  if (box) carton(m, box);
  return m;
}
