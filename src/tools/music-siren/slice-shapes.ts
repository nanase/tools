/** 断面の図の立体の形。筒は軸に直角に切った手前の面を、ダイアフォンは軸に沿って切った面を、別の色の薄い板で重ねる */
import type { Machine } from './machine';
import type { Mat, Part } from './metal-gl';
import { arc } from './shapes';
import { move, type P3, Solid, spinX } from './solid';
import { widthOf } from './spec';

const TAU = Math.PI * 2;
/** 軸の高さ */
export const H = 13;
/** 外側の筒・回る筒・ふたの半径。すき間と厚みは、見やすいように実際より大きくした */
export const S1 = 10,
  S0 = 8.7,
  R1 = 8.45,
  R0 = 7.1,
  HUB = 1.9,
  LID = 10.5;
/** 穴の奥行き（切った面から）と、筒の奥行き */
const HOLE = 1.7,
  DEEP = 3.6;
/** 手前の板にある、空気の吸い込み口の半径と位置。板そのものは描かない */
export const MOUTH = 4.4,
  MX = -2.4;
/** 開いたふたが筒から離れる量 */
const OUT = 3.7;
export const BLADES = 8;
/** 羽根の曲がり。先ほど遅れる */
export const bend = (r: number): number => -0.62 * ((r - HUB) / (R0 - HUB));

const mat = (r: number, g: number, b: number, rough: number, metal: number, glow = 0): Mat => ({
  c: [r, g, b],
  rough,
  metal,
  glow,
});
const M = {
  stator: mat(0.2, 0.31, 0.33, 0.42, 0.25),
  statorCut: mat(0.62, 0.7, 0.72, 0.95, 0, 0.35),
  rotor: { c: [0.9, 0.47, 0.1], metal: 0.9, rough: 0.4 } as Mat,
  rotorCut: mat(0.95, 0.42, 0.06, 0.95, 0, 0.4),
  lid: mat(0.5, 0.045, 0.02, 0.5, 0, 0.1),
  lidCut: mat(0.85, 0.1, 0.05, 0.95, 0, 0.3),
  steel: { c: [0.62, 0.64, 0.66], metal: 1, rough: 0.34 } as Mat,
  horn: mat(0.3, 0.025, 0.015, 0.42, 0),
};
const at = (r: number, t: number, x: number): P3 => [x, r * Math.sin(t), -r * Math.cos(t)];
export const world = (r: number, t: number, x: number): P3 => [x, H + r * Math.sin(t), -r * Math.cos(t)];

/** 穴の並ぶ輪。手前の面で切ってあり、奥は穴のない輪になる */
function wall(n: number, a: number, r0: number, r1: number): [Solid, Solid] {
  const s = new Solid(),
    f = new Solid();
  for (let k = 0; k < n; k++) {
    const t0 = ((k + a / 2) / n) * TAU,
      t1 = ((k + 1 - a / 2) / n) * TAU;
    arc(s, 0, HOLE, r0, r1, t0, t1);
    arc(f, -0.04, -0.01, r0, r1, t0, t1);
  }
  arc(s, HOLE, DEEP, r0, r1, 0, TAU);
  return [s, f];
}
function blades(): [Solid, Solid] {
  const s = new Solid(),
    f = new Solid(),
    N = 10;
  for (let k = 0; k < BLADES; k++)
    for (let i = 0; i < N; i++) {
      const q = HUB + ((R0 - HUB) * i) / N,
        r = HUB + ((R0 - HUB) * (i + 1)) / N,
        t = ((k + 0.5) / BLADES) * TAU,
        w = 0.13;
      const p = (rr: number, side: number, x: number): P3 => at(rr, t + bend(rr) + (side * w) / rr, x);
      for (const e of [-1, 1]) s.quad(p(q, e, 0), p(r, e, 0), p(r, e, DEEP - 0.4), p(q, e, DEEP - 0.4));
      f.quad(p(q, -1, -0.03), p(r, -1, -0.03), p(r, 1, -0.03), p(q, 1, -0.03));
    }
  return [s, f];
}
/** 軸に沿った半分の筒。ラッパもこれで作る */
function half(list: readonly (readonly [number, number])[]): Solid {
  const s = new Solid(),
    N = 28;
  for (let i = 1; i < list.length; i++)
    for (let k = 0; k < N; k++) {
      const [xa, ra] = list[i - 1],
        [xb, rb] = list[i],
        a = -TAU / 4 + (k / N) * (TAU / 2),
        b = -TAU / 4 + ((k + 1) / N) * (TAU / 2);
      s.quad(at(ra, a, xa), at(rb, a, xb), at(rb, b, xb), at(ra, b, xa));
    }
  return s;
}

/** ダイアフォンの寸法 */
export const P = { n: 4, pit: 3.6, slot: 1.08, x0: -10, r1: 6.6, r0: 5.6, q1: 5.45, q0: 4.5 };
/** k 番目の壁の始まりと終わり。溝は壁と壁の間 */
const FIRST = P.pit * 0.3;
export const solidOf = (k: number): [number, number] => {
  if (k === 0) return [P.x0, P.x0 + FIRST];
  const a = P.x0 + FIRST + P.slot + (k - 1) * P.pit;
  return [a, a + (k === P.n ? P.pit * 0.7 : P.pit - P.slot)];
};
/** k 番目の溝の真ん中 */
export const slotAt = (k: number): number => P.x0 + FIRST + P.slot / 2 + k * P.pit;
function slots(r0: number, r1: number, plate: boolean): [Solid, Solid] {
  const s = new Solid(),
    f = new Solid();
  for (let k = 0; k <= P.n; k++) {
    const [a, b] = solidOf(k);
    arc(s, a, b, r0, r1, -TAU / 4, TAU / 4);
    for (const y of [-1, 1]) f.box(a, b, Math.min(y * r0, y * r1), Math.max(y * r0, y * r1), 0, 0.05);
  }
  /* 壁どうしをつなぐ奥の柱 */
  const end = solidOf(P.n)[1];
  for (const t of [-0.9, 0, 0.9]) arc(s, P.x0, end, r0, r1, t - 0.07, t + 0.07);
  if (plate) {
    arc(s, P.x0 - 0.8, P.x0, 0.02, r1, -TAU / 4, TAU / 4);
    f.box(P.x0 - 0.8, P.x0, -r1, r1, 0, 0.05);
  }
  return [s, f];
}

/** 機械に合った形を送る */
export function fillSlice(c: Machine, put: (id: string, s: Solid) => void): void {
  const both = (id: string, [a, b]: [Solid, Solid]): void => {
    put(id, a);
    put(`${id}Cut`, b);
  };
  if (c.kind === 'piston') {
    both('stator', slots(P.r0, P.r1, false));
    both('rotor', slots(P.q0, P.q1, true));
    const x = solidOf(P.n)[1],
      prof: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      prof.push([x + 0.6 + u * 13, P.q1 * (13 / P.q1) ** (u ** 1.6)]);
    }
    put('horn', half(prof));
    return;
  }
  const n = c.n(),
    wd = widthOf(c.kind),
    hub = new Solid(),
    back = new Solid();
  both('stator', wall(n, wd, S0, S1));
  both('rotor', wall(n, wd, R0, R1));
  both('blades', blades());
  arc(hub, -0.5, DEEP, 0.02, HUB, 0, TAU);
  put('hub', hub);
  arc(back, DEEP - 0.4, DEEP - 0.1, c.kind === 'rotor' ? R0 - 0.8 : HUB, R0 + 0.05, 0, TAU);
  put('back', back);
  for (const j of [0, 1]) {
    const a = j ? TAU / 2 : 0,
      s = new Solid(),
      f = new Solid();
    arc(s, 0, HOLE + 0.4, LID, LID + 0.6, a - 1.5, a + 1.5);
    arc(f, -0.04, -0.01, LID, LID + 0.6, a - 1.5, a + 1.5);
    both(`lid${j}`, [s, f]);
  }
}
/** 部品を並べる。ang は回る筒の角度、sway はピストンのずれ */
export function sliceParts(c: Machine, ang: number, sway: number): Part[] {
  const o: Part[] = [],
    add = (id: string, m: Mat, cut: Mat, a: Part['at']): void => {
      o.push({ mesh: id, mat: m, at: a }, { mesh: `${id}Cut`, mat: cut, at: a });
    };
  add('stator', M.stator, M.statorCut, move(0, H, 0));
  if (c.kind === 'piston') {
    add('rotor', M.rotor, M.rotorCut, move(sway, H, 0));
    o.push({ mesh: 'horn', mat: M.horn, at: move(0, H, 0) });
    return o;
  }
  const s = spinX(-ang, 0, H, 0);
  add('rotor', M.rotor, M.rotorCut, s);
  o.push({ mesh: 'back', mat: M.rotor, at: s });
  if (c.kind !== 'rotor') {
    add('blades', M.rotor, M.rotorCut, s);
    o.push({ mesh: 'hub', mat: M.steel, at: s });
  }
  if (c.kind === 'music') for (const j of [0, 1]) add(`lid${j}`, M.lid, M.lidCut, move(0, H, j ? OUT : -OUT));
  return o;
}
/** 開いたふたの内側までの半径。ふたのない角度では大きな値を返す */
export function lidAt(c: Machine, t: number): number {
  if (c.kind !== 'music') return 99;
  const q = Math.abs(Math.cos(t));
  if (q < 0.33) return 99;
  return OUT * q + Math.sqrt(LID * LID - OUT * OUT * (1 - q * q));
}
