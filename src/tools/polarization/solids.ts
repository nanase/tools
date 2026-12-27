/** 立体図に置く物の形 */
import { CASES, isScene, type SceneId, type State } from './cases';
import { tiltAt } from './jones';
import { GLOW, type Mat, Mesh, TABLE } from './mesh';
import { beams, DEL, FAR_X, FLOOR, GLASS, glassAxes, plateAt, TANK, UP, WY } from './scenery';
import { LCD_LEN, X0, X1 } from './train';
import { add, cross, mul, type P3, SIDE, TAU, upOf } from './vec';

/** 偏光板と波長板の半径 */
export const R = 0.95;
export const R_WAVE = 0.86;
const X: P3 = [1, 0, 0];
const BLACK: Mat = [0.028, 0.03, 0.034, 0.55, 0.36];
const STEEL: Mat = [0.62, 0.64, 0.66, 1, 0.24];
const ALU: Mat = [0.42, 0.45, 0.48, 1, 0.34];
const BULB: Mat = [6, 5.4, 4.4, 0, GLOW];
const MOLECULE: Mat = [0.16, 0.42, 0.56, 0, 0.35];
const CERAMIC: Mat = [0.66, 0.62, 0.54, 0, 0.22];
const WOOD: Mat = [0.2, 0.12, 0.07, 0, 0.5];
const GREEN: Mat = [0.045, 0.085, 0.06, 0, 0.35];
const EDGE: Mat = [0.46, 0.56, 0.6, 0, 0.15];
const WHITE: Mat = [0.62, 0.58, 0.5, 0, 0.35];
const RED: Mat = [0.5, 0.15, 0.05, 0, 0.35];

/** 物ごとに決まるばらつき（0〜1） */
const hash = (i: number): number => {
  const x = Math.sin(i * 127.1 + 3.7) * 43758.5453;
  return x - Math.floor(x);
};

/* ---------- 光学台の部品 ---------- */
/** 台から高さ top まで立てた柱 */
function post(m: Mesh, x: number, z: number, top: number): void {
  const mid = Math.max(0.1, (top - FLOOR) * 0.45);
  m.lathe(
    [x, FLOOR, z],
    UP,
    [
      [0, 0],
      [0.34, 0],
      [0.34, 0.07],
      [0.31, 0.1],
      [0.15, 0.1],
      [0.15, 0.2],
      [0, 0.2],
    ],
    BLACK,
    36,
  );
  m.lathe(
    [x, FLOOR + 0.2, z],
    UP,
    [
      [0.105, 0],
      [0.105, mid],
      [0.09, mid + 0.02],
      [0.058, mid + 0.02],
    ],
    BLACK,
    24,
  );
  m.lathe(
    [x, FLOOR + 0.2 + mid, z],
    UP,
    [
      [0.06, 0],
      [0.06, Math.max(0.05, top - FLOOR - 0.2 - mid)],
    ],
    STEEL,
    20,
  );
}
/** 細い柱 */
function rod(m: Mesh, x: number, z: number, top: number): void {
  m.lathe(
    [x, FLOOR, z],
    UP,
    [
      [0, 0],
      [0.26, 0],
      [0.26, 0.05],
      [0.22, 0.08],
      [0.06, 0.08],
      [0.05, Math.max(0.1, top - FLOOR)],
    ],
    BLACK,
    28,
  );
}
/** 板を回す輪。中心 c・光の向き d */
function ring(m: Mesh, c: P3, d: P3, r: number): void {
  m.lathe(
    add(c, d, -0.07),
    d,
    [
      [r, 0],
      [r + 0.17, 0],
      [r + 0.19, 0.02],
      [r + 0.19, 0.12],
      [r + 0.17, 0.14],
      [r + 0.02, 0.14],
      [r, 0.12],
      [r, 0],
    ],
    BLACK,
    72,
  );
}
/** 輪の 15° ごとの目盛りと、軸の向きのマーク。軸が横を向いた形 */
function scale(m: Mesh, c: P3, d: P3, r: number, on: boolean): void {
  const u = upOf(d);
  const mark: Mat = on ? [0.45, 1.5, 2, 0, GLOW] : [0.3, 0.32, 0.34, 0, 0.5];
  const o = add(c, d, 0.074);
  for (let k = 0; k < 24; k++) {
    const b = (k / 24) * TAU;
    const e = add(mul(SIDE, Math.cos(b)), u, Math.sin(b));
    const axis = k % 12 === 0;
    const [w, l] = axis ? [0.035, 0.075] : [0.008, k % 3 ? 0.03 : 0.05];
    m.box(
      add(o, e, r + 0.095),
      mul(e, l),
      mul(cross(d, e), w),
      mul(d, 0.006),
      axis ? mark : [0.5, 0.52, 0.54, 0, 0.5],
      0.002,
    );
  }
}
function lamp(m: Mesh, c: P3, d: P3): void {
  m.lathe(
    add(c, d, -1.05),
    d,
    [
      [0, 0],
      [0.4, 0],
      [0.46, 0.05],
      [0.46, 0.75],
      [0.42, 0.8],
      [0.42, 1],
      [0.4, 1.03],
      [0.34, 1.03],
      [0.34, 0.96],
    ],
    BLACK,
    56,
  );
  for (let i = 0; i < 6; i++)
    m.lathe(
      add(c, d, -0.95 + i * 0.1),
      d,
      [
        [0.46, 0],
        [0.52, 0.01],
        [0.52, 0.04],
        [0.46, 0.05],
      ],
      BLACK,
      56,
    );
  m.lathe(
    add(c, d, -0.09),
    d,
    [
      [0.34, 0],
      [0, 0.02],
    ],
    BULB,
    40,
  );
}
/** 光に垂直な、半分の幅 r の四角いわく */
function holder(m: Mesh, x: number, r: number, bar: number, mat: Mat): void {
  for (const s of [1, -1]) {
    m.box([x, 0, s * r], [bar, 0, 0], [0, r, 0], [0, 0, bar], mat, 0.01);
    m.box([x, s * r, 0], [bar, 0, 0], [0, bar, 0], [0, 0, r + bar], mat, 0.01);
  }
}
/** 液晶の分子。層ごとに向きがそろい、奥から手前へねじれる */
function molecules(m: Mesh, x: number, lift: number): void {
  const N = 9;
  for (let j = 0; j < N; j++) {
    const z = (j + 0.5) / N;
    const b = (z * Math.PI) / 2;
    const u = tiltAt(z, lift);
    const ax: P3 = [Math.sin(u), Math.sin(b) * Math.cos(u), -Math.cos(b) * Math.cos(u)];
    for (const y of [0.6, 0, -0.6])
      for (const w of [0.6, 0, -0.6])
        if (y || w)
          m.lathe(
            [x + 0.12 + z * (LCD_LEN - 0.24), y, w],
            ax,
            [
              [0, -0.2],
              [0.03, -0.1875],
              [0.05, -0.15],
              [0.05, 0.15],
              [0.03, 0.1875],
              [0, 0.2],
            ],
            MOLECULE,
            10,
          );
  }
}

/* ---------- 景色のある例の物 ---------- */
/** 面で光る箱。空や通りの明るさの代わり */
function panel(m: Mesh, c: P3, d: P3, v: P3, hw: number, hh: number, glow: P3): void {
  const h = cross(v, d);
  m.box(add(c, d, -0.07), mul(d, 0.06), mul(v, hh + 0.05), mul(h, hw + 0.05), BLACK, 0.015);
  const q = (a: number, b: number): P3 => add(add(add(c, d, 0.002), v, a * hh), h, b * hw);
  m.quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), d, [...glow, 0, GLOW]);
}
function camera(m: Mesh, p: P3, d: P3): void {
  const v = upOf(d);
  m.lathe(
    add(p, d, -0.12),
    d,
    [
      [0.5, 0],
      [0.62, 0],
      [0.64, 0.03],
      [0.64, 0.2],
      [0.58, 0.24],
      [0.58, 0.42],
      [0.62, 0.45],
      [0.62, 0.6],
      [0.3, 0.6],
    ],
    BLACK,
    56,
  );
  m.lathe(
    p,
    d,
    [
      [0.5, -0.12],
      [0.44, 0.1],
    ],
    BLACK,
    48,
  );
  /* レンズの一番前のガラス */
  m.lathe(
    add(p, d, 0.02),
    d,
    [
      [0.46, 0.06],
      [0.3, 0],
      [0, -0.03],
    ],
    [0.02, 0.035, 0.05, 0.2, 0.06],
    40,
  );
  const body = add(p, d, 0.86);
  m.box(body, mul(d, 0.3), mul(v, 0.6), mul(SIDE, 0.86), BLACK, 0.06);
  m.box(add(body, v, 0.68), mul(d, 0.24), mul(v, 0.13), mul(SIDE, 0.3), BLACK, 0.05);
  m.lathe(
    add(add(add(p, d, 0.8), v, 0.6), SIDE, -0.58),
    v,
    [
      [0.13, 0],
      [0.13, 0.08],
      [0, 0.09],
    ],
    STEEL,
    24,
  );
  const b = add(add(p, d, 0.8), v, -0.6);
  rod(m, b[0], b[2], b[1] + 0.1);
}
/** 泳ぐ鯉。L は長さ、a は頭と尾、b は胴の色 */
function koi(m: Mesh, c: P3, L: number, a: Mat, b: Mat): void {
  const x: P3 = [Math.cos(0.5), 0, -Math.sin(0.5)];
  const z: P3 = [-x[2], 0, x[0]];
  const prof = (
    [
      [0, -0.5],
      [0.05, -0.42],
      [0.09, -0.25],
      [0.135, 0],
      [0.13, 0.2],
      [0.1, 0.36],
      [0.05, 0.46],
      [0, 0.5],
    ] as const
  ).map(([r, h]) => [r * L, h * L] as const);
  m.lathe(c, x, prof.slice(0, 4), a, 18);
  m.lathe(c, x, prof.slice(3, 6), b, 18);
  m.lathe(c, x, prof.slice(5), a, 18);
  const at = (u: number, w: number): P3 => add(add(c, x, u * L), z, w * L);
  for (const s of [1, -1]) {
    m.quad(at(-0.46, 0), at(-0.7, 0.15 * s), at(-0.61, 0.02 * s), at(-0.46, 0), UP, a);
    m.quad(at(0.2, 0.1 * s), at(0.02, 0.26 * s), at(0.06, 0.1 * s), at(0.2, 0.1 * s), UP, a);
  }
}
function tank(m: Mesh): void {
  const { x, w } = TANK;
  const mid = (WY + FLOOR) / 2 + 0.05;
  const half = (WY - FLOOR) / 2 + 0.05;
  for (const z of [1, -1]) {
    m.box([x, WY + 0.1, z], [w, 0, 0], [0, 0.018, 0], [0, 0, 0.025], EDGE, 0.006);
    m.box([x + z * w, WY + 0.1, 0], [0.025, 0, 0], [0, 0.018, 0], [0, 0, 1], EDGE, 0.006);
    for (const s of [1, -1]) m.box([x + s * w, mid, z], [0.025, 0, 0], [0, half, 0], [0, 0, 0.025], EDGE, 0.006);
  }
  for (let i = 0; i < 90; i++) {
    const g = 0.1 + 0.16 * hash(i + 9);
    const at: P3 = [x + (hash(i) * 2 - 1) * (w - 0.12), FLOOR + 0.03, (hash(i + 200) * 2 - 1) * 0.88];
    m.ball(at, 0.07 + 0.09 * hash(i + 400), [g * 1.05, g, g * 0.86, 0, 0.55], 0.55, 9);
  }
  koi(m, [x - 0.75, FLOOR + 0.42, 0.45], 0.66, RED, WHITE);
}
function shop(m: Mesh): void {
  const { n, t } = glassAxes();
  const o: P3 = [GLASS.x, 0, 0];
  for (const s of [1, -1]) {
    m.box(add(o, UP, s * 1.12), mul(t, 1.2), [0, 0.06, 0], mul(n, 0.06), GREEN, 0.015);
    m.box(add(o, t, s * 1.14), mul(t, 0.06), [0, 1.1, 0], mul(n, 0.06), GREEN, 0.015);
  }
  m.box([GLASS.x, (FLOOR - 1.12) / 2 - 0.02, 0], mul(t, 1.2), [0, (-1.14 - FLOOR) / 2, 0], mul(n, 0.05), GREEN, 0.015);
  /* 棚の花びん */
  const x = GLASS.x - 1.5;
  m.box([x, -0.98, 0], [0.55, 0, 0], [0, 0.04, 0], [0, 0, 0.6], WOOD, 0.012);
  rod(m, x, 0, -1);
  m.lathe(
    [x, -0.94, 0],
    UP,
    [
      [0, 0],
      [0.13, 0],
      [0.24, 0.12],
      [0.29, 0.3],
      [0.25, 0.5],
      [0.12, 0.68],
      [0.08, 0.82],
      [0.11, 0.95],
      [0.09, 0.94],
      [0.06, 0.82],
    ],
    CERAMIC,
    40,
  );
}
function sky(m: Mesh, p: P3): void {
  rod(m, p[0] - 0.62, 0, p[1] + 0.62);
  m.box([p[0] - 0.42, p[1] + 0.6, 0], [0.24, 0, 0], [0, 0.035, 0], [0, 0, 0.035], BLACK, 0.01);
  /* 空気の分子 */
  for (let i = 0; i < 34; i++) {
    const r = 0.24 + 0.36 * hash(i + 50);
    const a = hash(i) * TAU;
    const z = hash(i + 90) * 2 - 1;
    const k = Math.sqrt(1 - z * z);
    const at: P3 = [FAR_X.sky + r * k * Math.cos(a), DEL + r * z * 0.8, r * k * Math.sin(a)];
    m.ball(at, 0.032, [0.28, 0.48, 0.66, 0, 0.35], 1, 10);
  }
  /* 雲 */
  for (const [x, y, z, r] of [
    [-2.75, -0.42, 0, 0.3],
    [-3.02, -0.5, 0.1, 0.24],
    [-2.5, -0.52, 0.06, 0.22],
    [-2.8, -0.55, 0.26, 0.23],
    [-2.62, -0.36, -0.22, 0.22],
    [-3, -0.38, -0.18, 0.2],
  ])
    m.ball([x, y, z], r, [0.86, 0.87, 0.88, 0, 0.9], 0.86, 24);
  rod(m, -2.75, 0, -0.7);
}
function laptop(m: Mesh): void {
  const { screen: x } = FAR_X;
  for (const s of [1, -1]) {
    m.box([x, DEL + s * 0.56, 0], [0.04, 0, 0], [0, 0.04, 0], [0, 0, 0.86], BLACK, 0.01);
    m.box([x, DEL, s * 0.82], [0.04, 0, 0], [0, 0.56, 0], [0, 0, 0.04], BLACK, 0.01);
  }
  for (const p of [x, x - 0.82]) rod(m, p, -0.6, DEL - 0.5);
  /* キーボード */
  m.box([-2, -0.72, 0], [0.42, 0, 0], [0, 0.035, 0], [0, 0, 0.8], ALU, 0.02);
  rod(m, -2, 0, -0.74);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 9; j++)
      m.box([-2.27 + i * 0.18, -0.675, (j - 4) * 0.168], [0.07, 0, 0], [0, 0.014, 0], [0, 0, 0.066], BLACK, 0.008);
}
/** 光を出す所の明るさ。池は空、店は通り、画面はバックライト */
const LIGHTS: Record<Exclude<SceneId, 'sky'>, readonly [w: number, h: number, glow: P3]> = {
  pond: [0.7, 0.5, [0.55, 0.72, 0.9]],
  shop: [0.55, 0.5, [0.95, 0.78, 0.55]],
  screen: [0.78, 0.52, [0.62, 0.76, 0.88]],
};

/* ---------- 組み立て ---------- */
/** 板の中心と、光の向き。i は例の中の番号 */
export function placeOf(s: Pick<State, 'id' | 'pitch'>, i: number): { c: P3; d: P3; r: number } {
  if (isScene(s.id)) return { ...plateAt(s.id, s.pitch), r: R };
  const e = CASES[s.id].els[i];
  /* 波長板は 2 つの輪で挟む。軸のマークは奥の輪に付ける */
  return e.k === 'qwp' ? { c: [e.x + 0.37, 0, 0], d: X, r: R_WAVE } : { c: [e.x, 0, 0], d: X, r: R };
}
/** 例を開いている間は変わらない物 */
export function fixed(s: State): Mesh {
  const m = new Mesh();
  const table: Mat = [0.055, 0.06, 0.068, 0.35, TABLE];
  m.quad([-40, FLOOR, 40], [40, FLOOR, 40], [40, FLOOR, -40], [-40, FLOOR, -40], UP, table);
  if (!isScene(s.id)) {
    lamp(m, [X0, 0, 0], X);
    post(m, X0 - 0.55, 0, -0.4);
    holder(m, X1, 1.04, 0.05, ALU);
    post(m, X1, 0, -1.04);
    for (const e of CASES[s.id].els) {
      const foot = { pol: [e.x], qwp: [e.x + 0.21], tape: [e.x + 0.15], lcd: [e.x, e.x + LCD_LEN] }[e.k];
      for (const x of foot) post(m, x, 0, e.k === 'pol' ? -R - 0.15 : -0.95);
      if (e.k === 'tape') holder(m, foot[0], 0.98, 0.05, BLACK);
      if (e.k === 'lcd') for (const x of foot) holder(m, x, 0.95, 0.05, BLACK);
      if (e.k === 'qwp') for (const x of [0.05, 0.37]) ring(m, [e.x + x, 0, 0], X, R_WAVE);
      if (e.k === 'pol') ring(m, [e.x, 0, 0], X, R);
    }
    return m;
  }
  if (s.id === 'pond') {
    tank(m);
    return m;
  }
  const { c, d, q } = plateAt(s.id, s.pitch);
  const from = beams(s.id, s).one[0];
  camera(m, add(c, d, q), d);
  ring(m, c, d, R);
  post(m, c[0], 0, -R - 0.15);
  if (s.id === 'sky') {
    lamp(m, from.p, from.d);
    sky(m, from.p);
    return m;
  }
  const [w, h, glow] = LIGHTS[s.id];
  panel(m, from.p, from.d, UP, w, h, glow);
  if (s.id === 'shop') {
    const b = add(from.p, from.d, -0.1);
    rod(m, b[0], b[2], -0.1);
    shop(m);
  } else laptop(m);
  return m;
}
/** 見下ろす角度や電圧で動く物。なければ空 */
export function moving(s: State): Mesh {
  const m = new Mesh();
  if (s.id === 'lcd') {
    const e = CASES.lcd.els.find((q) => q.k === 'lcd');
    if (e) molecules(m, e.x, s.lift);
  } else if (s.id === 'pond') {
    const { c, d, q } = plateAt('pond', s.pitch);
    const b = beams('pond', s);
    const from = b.one[0];
    camera(m, add(c, d, q), d);
    ring(m, c, d, R);
    post(m, c[0] + 0.55, 0, c[1] - 0.78);
    const [w, h, glow] = LIGHTS.pond;
    panel(m, from.p, from.d, upOf(from.d), w, h, glow);
    const o = add(from.p, from.d, -0.1);
    rod(m, o[0], 0, o[1] - 0.3);
    koi(m, b.two[0].p, 0.82, WHITE, RED);
  }
  return m;
}
/** 回る目盛り。輪ごとに 1 組で、i は例の中の番号 */
export function scales(s: State): { i: number; mesh: Mesh }[] {
  const { els, turn } = CASES[s.id];
  return els.flatMap((e, i) => {
    if (e.k !== 'pol' && e.k !== 'qwp') return [];
    const { c, d, r } = placeOf(s, i);
    const mesh = new Mesh();
    scale(mesh, c, d, r, turn.includes(i));
    return [{ i, mesh }];
  });
}
