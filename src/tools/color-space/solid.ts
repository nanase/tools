/**
 * 色の立体の形（DOM に依存しない）。sRGB の色を、空間ごとの表示の座標へ置く。
 * 高さ y（−0.5〜0.5）は明るさの軸、水平は (px, pz)。どの空間も白は上、黒は下の中心に来る。
 * 返す座標は world の [X, Y, Z] = [px, y − 0.5, −pz]
 */
import {
  clamp01,
  gam,
  hsl2rgb,
  hsv2rgb,
  lab2linrgb,
  oklab2linrgb,
  polar,
  rgb2hex,
  rgb2hsl,
  rgb2hsv,
  rgb2lab,
  rgb2oklab,
  type Vec3,
} from './color';

export type Space = 'rgb' | 'hsv' | 'hsl' | 'lab' | 'ok';
export type Shape = 'cyl' | 'cone';
/** 立体の形の名前（HSV・HSL は円柱と円錐で 2 つ） */
export type SolidKey = 'rgb' | 'hsv-cyl' | 'hsv-cone' | 'hsl-cyl' | 'hsl-cone' | 'lab' | 'ok';
export const SPACE_KEYS: readonly Space[] = ['rgb', 'hsv', 'hsl', 'lab', 'ok'];

/** HSV・HSL の半径、CIELAB の a* b* 1 あたりと OKLab の a b 1 あたりの横の倍率 */
export const R0 = 0.6,
  KLAB = 0.0047,
  KOK = 2.0;
const SQ3 = Math.sqrt(3),
  CS = 1 / SQ3;
/* sRGB の立方体を黒と白の対角線が縦になるよう回す基底 */
const E1: Vec3 = [2 / Math.sqrt(6), -1 / Math.sqrt(6), -1 / Math.sqrt(6)],
  E2: Vec3 = [0, 1 / Math.SQRT2, -1 / Math.SQRT2],
  E3: Vec3 = [1 / SQ3, 1 / SQ3, 1 / SQ3];

export const keyOf = (sp: Space, sh: Shape): SolidKey => (sp === 'hsv' || sp === 'hsl' ? `${sp}-${sh}` : sp);
export const spaceOf = (k: SolidKey): Space => k.split('-')[0] as Space;

/** sRGB の色を立体 key の座標へ置く */
export function place(key: SolidKey, r: number, g: number, b: number): Vec3 {
  let rad: number, h: number, y: number;
  switch (key) {
    case 'rgb': {
      const u = r - 0.5,
        v = g - 0.5,
        w = b - 0.5;
      const px = CS * (u * E1[0] + v * E1[1] + w * E1[2]),
        pz = CS * (u * E2[0] + v * E2[1] + w * E2[2]);
      return [px, (r + g + b) / 3 - 0.5, -pz];
    }
    case 'hsv-cyl':
    case 'hsv-cone': {
      const c = rgb2hsv(r, g, b);
      h = c[0];
      y = c[2];
      rad = R0 * c[1] * (key === 'hsv-cone' ? c[2] : 1);
      break;
    }
    case 'hsl-cyl':
    case 'hsl-cone': {
      const c = rgb2hsl(r, g, b);
      h = c[0];
      y = c[2];
      rad = R0 * c[1] * (key === 'hsl-cone' ? 1 - Math.abs(2 * c[2] - 1) : 1);
      break;
    }
    case 'lab': {
      const c = rgb2lab(r, g, b);
      return [c[1] * KLAB, c[0] / 100 - 0.5, -c[2] * KLAB];
    }
    case 'ok': {
      const c = rgb2oklab(r, g, b);
      return [c[1] * KOK, c[0] - 0.5, -c[2] * KOK];
    }
  }
  const t = (h * Math.PI) / 180;
  return [rad * Math.cos(t), y - 0.5, -rad * Math.sin(t)];
}

/** place の逆。高さ y（0〜1）と水平 (px, pz) の点が sRGB の中なら色、外なら null（断面の絵に使う） */
export function unplace(key: SolidKey, px: number, pz: number, y: number): Vec3 | null {
  const inb = (c: number): boolean => c >= -1e-6 && c <= 1 + 1e-6;
  let rgb: Vec3;
  if (key === 'rgb') {
    const k = 1 / CS,
      yy = y - 0.5;
    rgb = [0, 1, 2].map((i) => 0.5 + k * (px * E1[i] + pz * E2[i] + yy * E3[i])) as Vec3;
  } else if (key === 'lab' || key === 'ok') {
    const l = key === 'lab' ? lab2linrgb(y * 100, px / KLAB, pz / KLAB) : oklab2linrgb(y, px / KOK, pz / KOK);
    if (!l.every(inb)) return null;
    return l.map((v) => gam(clamp01(v))) as Vec3;
  } else {
    let h = (Math.atan2(pz, px) * 180) / Math.PI;
    if (h < 0) h += 360;
    let s = Math.hypot(px, pz) / R0;
    if (key === 'hsv-cone') s = y > 0 ? s / y : 2;
    if (key === 'hsl-cone') {
      const w = 1 - Math.abs(2 * y - 1);
      s = w > 0 ? s / w : 2;
    }
    if (s > 1 + 1e-6) return null;
    s = Math.min(s, 1);
    rgb = key.startsWith('hsv') ? hsv2rgb(h, s, y) : hsl2rgb(h, s, y);
  }
  return rgb.every(inb) ? rgb : null;
}

/** 空間ごとの「高さ」（0〜1。明るさの分布の横軸） */
export function heightOf(sp: Space, r: number, g: number, b: number): number {
  if (sp === 'rgb') return (r + g + b) / 3;
  if (sp === 'hsv') return Math.max(r, g, b);
  if (sp === 'hsl') return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
  if (sp === 'lab') return rgb2lab(r, g, b)[0] / 100;
  return rgb2oklab(r, g, b)[0];
}
/** 空間ごとの色相 °（色相の分布の横軸）。sRGB は HSV の色相 */
export function hueIn(sp: Space, r: number, g: number, b: number): number {
  if (sp === 'lab') {
    const c = rgb2lab(r, g, b);
    return polar(c[1], c[2])[1];
  }
  if (sp === 'ok') {
    const c = rgb2oklab(r, g, b);
    return polar(c[1], c[2])[1];
  }
  return rgb2hsv(r, g, b)[0];
}

/* ---------- 形が変わる動き ---------- */

/** 角度を −π〜π へ */
export const wrapPI = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** 両端でゆるやかな 3 次の動き */
export const easeT = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * 2 つの点 A・B を極座標（半径・角度・高さ）で補い、out[o..o+2] に world の座標を書く。
 * 角度は短い向きに回すので、形が色相に沿って回りながら移る。半径がほぼ 0 の点は相手の角度を使う
 */
export function lerpPol(
  rA: number,
  tA: number,
  yA: number,
  rB: number,
  tB: number,
  yB: number,
  e: number,
  out: Float32Array | number[],
  o: number,
): void {
  if (rA < 1e-4) tA = tB;
  if (rB < 1e-4) tB = tA;
  const r = rA + (rB - rA) * e,
    t = tA + wrapPI(tB - tA) * e;
  out[o] = r * Math.cos(t);
  out[o + 1] = yA + (yB - yA) * e;
  out[o + 2] = -r * Math.sin(t);
}
/** world の座標 → [半径, 角度, 高さ] */
export const toPol = (p: readonly number[]): Vec3 => [Math.hypot(p[0], p[2]), Math.atan2(-p[2], p[0]), p[1]];

/* ---------- 立体の材料（すべて sRGB の点で持つ） ---------- */

/** 面の格子の分け方 */
export const N = 18;
/** 両端を細かくする格子の位置（黒と白の近くで形が急に変わるため） */
const TT = (i: number): number => (1 - Math.cos((Math.PI * i) / N)) / 2;

export interface Quad {
  v: [number, number, number, number];
  /** 面の色（0〜255） */
  rgb: Vec3;
}
export interface Seg {
  a: number;
  b: number;
  css: string;
  /** 黒と白を結ぶ灰色の軸 */
  gray?: boolean;
}
export interface Mesh {
  /** 点の sRGB（3 つずつ） */
  base: Float32Array;
  quads: Quad[];
  netSegs: Seg[];
  edgeSegs: Seg[];
  corners: { name: string; id: number }[];
}

/** 角の色の名前 */
export const CORNERS: readonly [string, Vec3][] = [
  ['赤', [1, 0, 0]],
  ['黄', [1, 1, 0]],
  ['緑', [0, 1, 0]],
  ['シアン', [0, 1, 1]],
  ['青', [0, 0, 1]],
  ['マゼンタ', [1, 0, 1]],
  ['白', [1, 1, 1]],
  ['黒', [0, 0, 0]],
];

/** 立方体の表面の格子（面）・網・辺・角を作る */
export function buildMesh(): Mesh {
  const base: number[] = [];
  const add = (c: readonly number[]): number => {
    base.push(c[0], c[1], c[2]);
    return base.length / 3 - 1;
  };
  /*
   * 面の格子は、面の白か黒の角を中心にした正方形の輪（角からの距離 r）と、輪に沿う位置 t で切る。
   * 白と黒の近くは HSV・HSL で円の面に広がるので、輪に沿って細かく切っておかないと端の面が大きな多角形になる
   */
  const quads: Quad[] = [];
  for (let ax = 0; ax < 3; ax++)
    for (const v of [0, 1]) {
      const ids: number[] = [];
      for (let i = 0; i <= N; i++)
        for (let j = 0; j <= N; j++) {
          const r = TT(i),
            t = j / N,
            da = t < 0.5 ? r : r * 2 * (1 - t),
            db = t < 0.5 ? r * 2 * t : r,
            c = [0, 0, 0];
          c[ax] = v;
          c[(ax + 1) % 3] = v ? 1 - da : da;
          c[(ax + 2) % 3] = v ? 1 - db : db;
          ids.push(add(c));
        }
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
          const q: Quad['v'] = [
            ids[i * (N + 1) + j],
            ids[(i + 1) * (N + 1) + j],
            ids[(i + 1) * (N + 1) + j + 1],
            ids[i * (N + 1) + j + 1],
          ];
          quads.push({
            v: q,
            rgb: [0, 1, 2].map((k) => (q.reduce((s, a) => s + base[a * 3 + k], 0) / 4) * 255) as Vec3,
          });
        }
    }
  /* 網は面ごとの正方形の格子で描く（輪の格子だと白と黒の角に線が集まって読みにくい） */
  const netSegs: Seg[] = [];
  const mid = (a: number, b: number): string =>
    rgb2hex(...(([0, 1, 2] as const).map((k) => (base[a * 3 + k] + base[b * 3 + k]) / 2) as Vec3));
  for (let ax = 0; ax < 3; ax++)
    for (const v of [0, 1]) {
      const ids: number[] = [];
      for (let i = 0; i <= N; i++)
        for (let j = 0; j <= N; j++) {
          const c = [0, 0, 0];
          c[ax] = v;
          c[(ax + 1) % 3] = TT(i);
          c[(ax + 2) % 3] = TT(j);
          ids.push(add(c));
        }
      for (let i = 0; i <= N; i += 3)
        for (let j = 0; j < N; j++)
          for (const [a, b] of [
            [ids[i * (N + 1) + j], ids[i * (N + 1) + j + 1]],
            [ids[j * (N + 1) + i], ids[(j + 1) * (N + 1) + i]],
          ])
            netSegs.push({ a, b, css: mid(a, b) });
    }
  /* 立方体の 12 本の辺と灰色の軸。1 本を 32 に分ける */
  const edgeSegs: Seg[] = [],
    ES = 32;
  const edgeLine = (p: readonly number[], q: readonly number[], gray: boolean): void => {
    let prev = add(p);
    for (let k = 1; k <= ES; k++) {
      const id = add(p.map((v, i) => v + ((q[i] - v) * k) / ES));
      edgeSegs.push({
        a: prev,
        b: id,
        gray,
        css: rgb2hex(...(p.map((v, i) => v + ((q[i] - v) * (k - 0.5)) / ES) as Vec3)),
      });
      prev = id;
    }
  };
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++) {
      const p = [a & 1, (a >> 1) & 1, (a >> 2) & 1],
        q = [b & 1, (b >> 1) & 1, (b >> 2) & 1];
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) === 1) edgeLine(p, q, false);
    }
  edgeLine([0, 0, 0], [1, 1, 1], true);
  const corners = CORNERS.map(([name, c]) => ({ name, id: add(c) }));
  return { base: new Float32Array(base), quads, netSegs, edgeSegs, corners };
}
