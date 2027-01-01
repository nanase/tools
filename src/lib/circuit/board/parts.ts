/** 基板に差し込んだ部品の立体。座標は世界の座標（X 右・Y 手前・Z 上。長さは等倍）で、基板の表が Z = 0 */

import type { Mesh, V3 } from '@lib/gfx/mesh';
import { boneOf } from '@lib/gfx/turned';
import { COLORS, type ColorKey, DIGIT_KEYS } from '@lib/num/colorcode';

export type Dir = 'v' | 'h';
/** 足の金属の色 */
export const TIN = '#c6ced4';
/** つまみ・押す所の色 */
export const KNOB = '#f2823f';
const BRASS = '#d8b257';
/** 寝かせた部品の軸の高さ */
export const RZ = 7.5;
/** 抵抗器の軸の高さ。太いものは基板に沈まないように上げる */
export const axisOf = (R: number): number => Math.max(RZ, R + 0.9);

/* ---------- 値から決まる見た目 ---------- */
const fillOf = (k: ColorKey) => COLORS[k].fill ?? 'none';
/** 抵抗器の色の線。有効数字 2 桁なら 4 本、3 桁なら 5 本。許容差は 5 %（金）と 1 %（茶） */
export function bandsOf(v: number): string[] {
  for (const nd of [2, 3]) {
    let e = Math.floor(Math.log10(v) + 1e-9) - (nd - 1),
      r = Math.round(v / 10 ** e);
    if (r >= 10 ** nd) {
      r = Math.round(r / 10);
      e++;
    }
    if (nd === 2 && Math.abs(r * 10 ** e - v) > v * 1e-6) continue;
    const mul = e >= 0 ? fillOf(DIGIT_KEYS[Math.min(9, e)] as ColorKey) : fillOf(e === -1 ? 'gd' : 'sv');
    return [...String(r)].map((d) => fillOf(DIGIT_KEYS[+d] as ColorKey)).concat(mul, fillOf(nd === 2 ? 'gd' : 'br'));
  }
  return [];
}
/** コンデンサの形: 10 nF 未満は円板、1 μF 未満はフィルム、それ以上は電解 */
export const capKind = (v: number) => (v < 0.99e-8 ? 'disc' : v < 0.99e-6 ? 'film' : 'can');

/* ---------- 差し込む部品 ---------- */
/** 軸の向きに沿って d だけ動いた点 */
const along = (x: number, y: number, dir: Dir, d: number, z: number): V3 =>
  dir === 'h' ? [x + d, y, z] : [x, y + d, z];
/** 足: 本体の端 a から穴 b へ下りる針金。R は太さ（半径） */
export function lead(m: Mesh, x: number, y: number, z: number, dir: Dir, a: number, b: number, R = 1.15): void {
  const sg = Math.sign(b - a),
    r = Math.min(4, Math.abs(b - a)),
    ps = [along(x, y, dir, a, z)];
  for (let i = 0; i <= 5; i++) {
    const t = (i * Math.PI) / 10;
    ps.push(along(x, y, dir, b - sg * r * (1 - Math.sin(t)), z - r * (1 - Math.cos(t))));
  }
  ps.push(along(x, y, dir, b, -0.5));
  m.gloss = 0.7;
  m.tube(ps, R, TIN);
}
/** 色の線の入った回転体。bands は [中央, 幅, 色] */
export function body(
  m: Mesh,
  o: V3,
  dir: Dir,
  rho: (t: number) => number,
  E: number,
  base: string,
  bands: readonly (readonly [number, number, string])[],
): void {
  const cut = new Set<number>();
  for (let i = 0; i <= 26; i++) cut.add(-E + (2 * E * i) / 26);
  for (const [t, w] of bands) for (const e of [t - w / 2, t + w / 2]) if (Math.abs(e) < E) cut.add(e);
  const ts = [...cut].sort((a, b) => a - b),
    col = (t: number) => bands.find(([c, w]) => Math.abs(t - c) < w / 2)?.[2] ?? base;
  m.spin(
    o,
    dir === 'h' ? 'x' : 'y',
    ts.map((t, i) => [t, rho(t), col((t + (ts[i + 1] ?? t)) / 2)] as const),
  );
}

/** 抵抗器。中央 (x, y)、穴は中央から pad。縦では奥が 1 本目の線 */
export function resistor(m: Mesh, x: number, y: number, dir: Dir, pad: number, val: number, H = 16, R = 6.6): void {
  const bd = bandsOf(val),
    five = bd.length === 5,
    at = five ? [-0.78, -0.47, -0.18, 0.11, 0.74] : [-0.74, -0.4, -0.08, 0.72],
    w = H * (five ? 0.17 : 0.2),
    z = axisOf(R);
  for (const s of [-1, 1]) lead(m, x, y, z, dir, s * H, s * pad);
  m.gloss = 0.45;
  body(
    m,
    [x, y, z],
    dir,
    boneOf(H, R, R * 0.85, R * 0.64, H * 0.36, 1.2),
    H + 2,
    five ? '#8cc0cf' : '#dfb888',
    bd.map((c, i) => [(at[i] as number) * H, w, c] as const),
  );
}
/** 小信号のガラスのダイオード。k は陰極（黒い線）の側で、1 が手前か右 */
export function glass(m: Mesh, x: number, y: number, dir: Dir, pad: number, k: 1 | -1): void {
  const H = 9,
    R = 4.6;
  for (const s of [-1, 1]) lead(m, x, y, 6, dir, s * H, s * pad);
  m.gloss = 0.9;
  body(m, [x, y, 6], dir, boneOf(H, R, R, R * 0.8, H, 1.2), H + 1.5, '#d9763a', [
    [k * H * 0.53, H * 0.38, '#1b1d20'],
    [-k * H * 0.12, H * 0.9, '#b6532a'],
  ]);
}

/** コンデンサ。上の足が奥、下の足が手前。形は値の範囲に合わせる */
export function capacitor(m: Mesh, x: number, y: number, v: number, ky: number, small = false): number {
  const kind = capKind(v);
  if (kind === 'film') {
    const w = small ? 5.4 : 7.5,
      h = (small ? 9 : 10.5) * ky,
      z = small ? 13 : 17;
    m.gloss = 0.4;
    m.box(x - w, y - h, x + w, y + h, 1.5, z, '#d9584a', 1.1);
    return z;
  }
  if (kind === 'disc') {
    /* 円板は左右の足で立つ。基板の線は左奥から右手前へ抜ける */
    const r = 10.5,
      z = 6 + r;
    m.gloss = 0.7;
    for (const s of [-5, 5])
      m.tube(
        [
          [x + s, y, 9],
          [x + s, y, -0.5],
        ],
        1.15,
        TIN,
      );
    m.gloss = 0.3;
    const c = '#cf8b33';
    m.spin([x, y, z], 'y', [
      [-2.6, 0, c],
      [-2.6, r * 0.72, c],
      [-1.5, r * 0.94, c],
      [0, r, c],
      [1.5, r * 0.94, c],
      [2.6, r * 0.72, c],
      [2.6, 0, c],
    ]);
    return z + r;
  }
  const k = small ? 0.8 : 0.86 + 0.06 * Math.max(0, Math.min(3, Math.log10(v) + 6)),
    r = 11.5 * k,
    z = 2 + 24 * k,
    blue = '#4f67ad';
  m.gloss = 0.4;
  /* 白い線は − の側（手前） */
  m.spin(
    [x, y, 0],
    'z',
    [
      [0.5, r * 0.97, blue],
      [3.2, r * 0.97, blue],
      [4.2, r * 0.9, blue],
      [5.2, r, blue],
      [z - 1.2, r, blue],
      [z, r * 0.93, blue],
      [z, r * 0.84, '#c6cdd3'],
      [z - 0.5, r * 0.82, '#c6cdd3'],
      [z - 0.5, 0, '#c6cdd3'],
    ],
    40,
    (a, c) => (c === blue && Math.abs(a - Math.PI / 2) < 0.32 ? '#c3ccdf' : c),
  );
  m.gloss = 0.1;
  m.box(x - 1, y + r - 0.6, x + 1, y + r + 0.12, z * 0.42, z * 0.6, '#2f406f');
  /* 頭の安全弁の溝は 3 方向。十字にすると + の記号に見える */
  m.gloss = 1;
  for (const a of [90, 210, 330]) {
    const t = (a * Math.PI) / 180;
    m.ribbon(
      [
        [x, y],
        [x + r * 0.6 * Math.cos(t), y - r * 0.6 * Math.sin(t)],
      ],
      z - 0.35,
      1,
      '#8b949b',
    );
  }
  return z;
}

/** 砲弾形の LED の台。光る所は dome が作る */
export function ledBase(m: Mesh, x: number, y: number): void {
  m.gloss = 0.4;
  m.spin([x, y, 0], 'z', [
    [0.8, 10, '#93322a'],
    [4, 10, '#93322a'],
    [4, 0, '#93322a'],
  ]);
}
export const DOME_Z = 13;
export function dome(m: Mesh, x: number, y: number): void {
  const r = 8.2,
    c = '#8a2f28',
    p: [number, number, string][] = [[4, r, c]];
  for (let i = 0; i <= 9; i++) {
    const a = (i * Math.PI) / 18;
    p.push([DOME_Z + r * Math.sin(a), i === 9 ? 0 : r * Math.cos(a), c]);
  }
  m.gloss = 1;
  m.spin([x, y, 0], 'z', p, 32);
}

export function cds(m: Mesh, x: number, y: number): void {
  m.gloss = 0.3;
  m.spin(
    [x, y, 0],
    'z',
    [
      [1, 17, '#d6cdbb'],
      [6, 17, '#e6dfd0'],
      [6, 14.3, '#c9b48f'],
      [6, 0, '#c9b48f'],
    ],
    40,
  );
  m.gloss = 1;
  const zig: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const yy = (-9.5 + i * 3.8) * 1.27,
      w = Math.sqrt(Math.max(0, 12.5 ** 2 - yy ** 2)) - 1;
    zig.push([x + (i % 2 ? w : -w), y + yy], [x + (i % 2 ? -w : w), y + yy]);
  }
  m.ribbon(zig, 6.2, 2, '#b4481f');
}

/* ---------- 操作する部品 ---------- */
/** 押しボタンの台。押す所は cap が作る */
export function buttonBase(m: Mesh, x: number, y: number): void {
  m.gloss = 0.7;
  for (const s of [-1, 1])
    m.tube(
      [
        [x, y + s * 12, 4.5],
        [x, y + s * 16.6, 3.4],
        [x, y + s * 17.8, -0.5],
      ],
      1.6,
      TIN,
    );
  m.gloss = 0.3;
  m.box(x - 13, y - 13, x + 13, y + 13, 0.5, 7, '#3b4148', 0.8);
  m.gloss = 0.6;
  m.box(x - 12, y - 12, x + 12, y + 12, 7, 7.9, '#b9c0c6', 0.4);
  m.gloss = 0.1;
  m.disc(x, y, 8, 8.8, '#4b5158', 28, true);
}
export function buttonCap(m: Mesh, x: number, y: number): void {
  m.gloss = 0.35;
  m.spin([x, y, 0], 'z', [
    [6, 7.8, KNOB],
    [13.2, 7.8, KNOB],
    [14, 7, KNOB],
    [14, 0, KNOB],
  ]);
}

/** ナイフスイッチの台 */
export function knifeBase(m: Mesh, x0: number, x1: number, y: number): void {
  m.gloss = 0.3;
  m.box(x0 - 6, y - 8.3, x1 + 6, y + 8.3, 0, 2.5, '#e9e4d8', 0.6);
  m.gloss = 0.7;
  for (const x of [x0, x1])
    for (const s of [-1, 1]) m.box(x - 2.4, y + s * 2.6 - 1, x + 2.4, y + s * 2.6 + 1, 2.5, 10, BRASS, 0.3);
}
/** 刃。a は開いた角度 [rad] */
export function blade(m: Mesh, x0: number, x1: number, y: number, a: number): void {
  const L = x1 - x0 + 3,
    co = Math.cos(a),
    si = Math.sin(a),
    /* 刃に沿って d、刃の面の中で直角に h の点 */
    at = (d: number, h: number, s: number): V3 => [x0 + d * co - h * si, y + s, 7 + d * si + h * co],
    slab = (d0: number, d1: number, h: number, s: number, c: string) => {
      const f = (k: number): [V3, V3, V3, V3] => [at(d0, -h, k), at(d1, -h, k), at(d1, h, k), at(d0, h, k)],
        A = f(-s),
        B = f(s);
      m.quad(A[0], A[1], A[2], A[3], c);
      m.quad(B[3], B[2], B[1], B[0], c);
      m.quad(A[3], A[2], B[2], B[3], c);
      m.quad(B[0], B[1], A[1], A[0], c);
      m.quad(A[1], B[1], B[2], A[2], c);
      m.quad(A[0], A[3], B[3], B[0], c);
    };
  m.gloss = 0.8;
  slab(-3, L, 2.2, 0.9, BRASS);
  m.gloss = 0.35;
  m.tube([at(L - 1, 0, 0), at(L, 0, 0), at(L + 9, 0, 0), at(L + 9.6, 0, 0)], 3.1, KNOB, 14);
  const e = at(L + 9.6, 0, 0),
    n: V3 = [co, 0, si];
  for (let i = 0; i < 14; i++) {
    const p = (k: number): V3 => {
      const g = (k / 14) * Math.PI * 2,
        u = 3.1 * Math.cos(g),
        w = 3.1 * Math.sin(g);
      return [e[0] - si * w, e[1] + u, e[2] + co * w];
    };
    m.tri(e, p(i), p(i + 1), n, n, n, KNOB);
  }
}

/**
 * スライド抵抗の台。抵抗の面（両端の電圧の色）と金属のレールを、つまみの下の刷子がつなぐ。
 * dir は抵抗の面の向き、p は面の位置、q はレールの位置、a〜b は面の両端、tap はレールの端子の位置（世界の座標）
 */
export function sliderBase(
  m: Mesh,
  dir: Dir,
  p: number,
  q: number,
  a: number,
  b: number,
  tap: number,
  nets: [number, number],
): void {
  const lo = Math.min(p, q),
    hi = Math.max(p, q),
    k = 8,
    out = q < p ? q - k : q + k,
    R = (u0: number, v0: number, u1: number, v1: number, z: number, c: string | [number, number]) =>
      dir === 'h' ? m.rect(u0, v0, u1, v1, z, c, 'h') : m.rect(v0, u0, v1, u1, z, c, 'v');
  m.gloss = 0.3;
  if (dir === 'h') m.box(a - 6, lo - k, b + 6, hi + k, 0, 3, '#363d46', 0.6);
  else m.box(lo - k, a - 6, hi + k, b + 6, 0, 3, '#363d46', 0.6);
  m.gloss = 1;
  R(tap - 1.6, Math.min(q, out), tap + 1.6, Math.max(q, out), 3.1, '#c3cad0');
  R(a - 6, p - 1.8, b + 6, p + 1.8, 3.1, '#c3cad0');
  R(a - 1.5, p - 4, b + 1.5, p + 4, 3.15, '#101317');
  R(a, p - 3.1, b, p + 3.1, 3.2, nets);
  R(a - 1.5, q - 1.8, b + 1.5, q + 1.8, 3.15, '#c3cad0');
}
/** つまみ。位置 0 で作り、動かして置く */
export function sliderKnob(m: Mesh, dir: Dir, p: number, q: number): void {
  const lo = Math.min(p, q) - 5,
    hi = Math.max(p, q) + 5,
    n = Math.min(4.8, Math.abs(p - q) / 3),
    B = (u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, c: string, e = 0) =>
      dir === 'h' ? m.box(u0, v0, u1, v1, z0, z1, c, e) : m.box(v0, u0, v1, u1, z0, z1, c, e);
  m.gloss = 0.3;
  B(-1.6, lo + 3, 1.6, hi - 3, 3.3, 5, '#aab3ba');
  m.gloss = 0.35;
  B(-n, lo, n, hi, 4.6, 12, KNOB, 0.9);
  m.gloss = 0;
  B(-0.7, lo + 1, 0.7, hi - 1, 12, 12.15, '#fff3e6');
}

/* ---------- IC ---------- */
export const ICZ = 12;
/** 足の先（基板の線がつながる点）と、本体から出る向き */
export type Leg = readonly [number, number, 'l' | 'r' | 't' | 'b'];
export function chip(m: Mesh, x0: number, y0: number, x1: number, y1: number, legs: readonly Leg[]): void {
  const w = 3.6;
  m.gloss = 0.7;
  for (const [x, y, d] of legs) {
    const h = d === 'l' || d === 'r',
      o = d === 'l' || d === 't' ? -1 : 1,
      /* 本体から t だけ外、高さ z、幅の片側 s の点 */
      at = (t: number, z: number, s: number): V3 => (h ? [x + o * t, y + s * w, z] : [x + s * w, y + o * t, z]),
      /* 本体の横から出て、折れて基板に着く板 */
      prof: [number, number][] = [
        [-1, 6.6],
        [4, 6.6],
        [5.4, 5.6],
        [6.6, 1.6],
        [8, 1],
        [12, 1],
      ];
    for (let i = 0; i + 1 < prof.length; i++) {
      const [t0, z0] = prof[i] as [number, number],
        [t1, z1] = prof[i + 1] as [number, number],
        f = (s: number, up: number) => [at(t0, z0 - up, s), at(t1, z1 - up, s)] as const;
      const [a0, a1] = f(-1, 0),
        [b0, b1] = f(1, 0),
        [c0, c1] = f(-1, 1.2),
        [e0, e1] = f(1, 1.2),
        up: V3 = (() => {
          const l = Math.hypot(t1 - t0, z1 - z0),
            nt = -(z1 - z0) / l,
            nz = (t1 - t0) / l;
          return h ? [o * nt, 0, nz] : [0, o * nt, nz];
        })(),
        sd = (s: number): V3 => (h ? [0, s, 0] : [s, 0, 0]);
      m.quad(a0, a1, b1, b0, TIN, up);
      m.quad(a0, a1, c1, c0, TIN, sd(-1));
      m.quad(b0, b1, e1, e0, TIN, sd(1));
      if (i === prof.length - 2) m.quad(a1, b1, e1, c1, TIN, h ? [o, 0, 0] : [0, o, 0]);
    }
  }
  m.gloss = 0.22;
  m.box(x0, y0, x1, y1, 1.5, ICZ, '#2a2e33', 1.4);
}
