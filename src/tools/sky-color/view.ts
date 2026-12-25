/** 1 枚の絵の条件（太陽・目・カメラ）と、大気の計算の結果の使い回し。露出もここで決める。DOM に依存しない */
import { type Air, BODY, type Opt, optics } from './air';
import { LUX, MOON, moonDir, type Night, night, nightAt, seen, type V3 } from './night';
import { direct, floorE, glow, type Look, look, type Multi, skyLight, solve } from './scatter';
import { lum, N, type Spec, spec, toRgb } from './spectrum';

export interface Shot {
  air: Air;
  /** 太陽の高さ [°] */
  sun: number;
  /** 目の高さ [km] */
  h: number;
  /** カメラの向き。方位は太陽から右回り、仰角 [°] */
  az: number;
  el: number;
  /** 縦の画角 [°] */
  fov: number;
  /** 露出の補正 [段] */
  ev: number;
  /** 満月を出すか。満月は太陽の反対側にあり、太陽が沈むと昇る */
  moon: boolean;
}
export const RAD = Math.PI / 180;
/** 目の高さがこれを超えたら、宇宙から見る絵にする [km] */
export const SPACE = 60;
/** 太陽が地平線からこれだけ下がれば、目には光が直接届かない [°] */
export const DARK = -0.17;
/** 目の高さ h [km] から見た地平線が、水平からどれだけ下にあるか [°] */
export const dip = (p: Air['planet'], h: number): number => Math.acos(BODY[p].R / (BODY[p].R + h)) / RAD;
/** 太陽が地平線の下に隠れているか。高い所ほど遅く隠れる */
export const isDark = (s: Shot, sun = s.sun): boolean => s.h <= SPACE && sun < DARK - dip(s.air.planet, s.h);
export type { V3 };
/** 向きの単位ベクトル。y が真上、z が太陽の方位 */
export const dir = (az: number, el: number): V3 => [
  Math.cos(el * RAD) * Math.sin(az * RAD),
  Math.sin(el * RAD),
  Math.cos(el * RAD) * Math.cos(az * RAD),
];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** カメラの右・上・前 */
export function basis(s: Shot): [V3, V3, V3] {
  const f = dir(s.az, s.el),
    r: V3 = [Math.cos(s.az * RAD), 0, -Math.sin(s.az * RAD)];
  return [r, cross(f, r), f];
}

/** 大気の計算の結果。条件が同じなら使い回す */
export interface Sky {
  o: Opt;
  ms: Multi;
  up: Multi;
  key: string;
}
let last: Sky | null = null;
export function sky(a: Air): Sky {
  const key = JSON.stringify(a);
  if (last?.key === key) return last;
  const o = optics(a);
  last = { o, ...solve(o), key };
  return last;
}

/** 太陽がこれより下なら、空に太陽の光は残っていない [°]。火星では高い所のちりが長く光を受ける */
const GONE = { earth: -24, mars: -45 } as const;
/** 平行に届く光。太陽と、太陽が沈んでいる間の満月 */
export interface Light {
  v: V3;
  /** 太陽の光との比 */
  E: Spec;
  moon: boolean;
}
const ONE = spec(() => 1);
export const moonUp = (s: Shot): boolean =>
  s.moon && s.air.planet === 'earth' && s.h <= SPACE && s.sun < DARK - dip('earth', s.h);
export function lights(s: Shot): Light[] {
  const out: Light[] = [];
  if (s.sun > GONE[s.air.planet] || s.h > SPACE) out.push({ v: dir(0, s.sun), E: ONE, moon: false });
  if (moonUp(s)) out.push({ v: moonDir(s.sun), E: MOON, moon: true });
  return out;
}
/** 夜の光。太陽の円が地平線の上に全部出ている間は、空の明るさに比べて小さいので入れない */
export const nightOf = (s: Shot): Night | null => (s.h > SPACE || s.sun > 0.3 ? null : night(s.air, s.sun, s.h));
const add = (to: Spec, v: Spec, k = ONE): void => {
  for (let i = 0; i < N; i++) to[i] += v[i] * k[i];
};
/** 大気の中の目から向き v に見える光。太陽・月・夜の光を合わせる */
export function view(s: Shot, v: V3, n = 40, k = sky(s.air)): Look {
  const all = lights(s).map((q) => ({ q, l: look(k.o, k.ms, s.h, v[1], q.v[1], dot(v, q.v), n) })),
    g = nightOf(s),
    L = new Float64Array(N);
  for (const { q, l } of all) add(L, l.L, q.E);
  if (g) add(L, glow(k.o, k.up, s.h, v[1], nightAt(g, v), g.mean, n));
  const b = (s.h + BODY[s.air.planet].R) ** 2 * (v[1] * v[1] - 1) + BODY[s.air.planet].R ** 2;
  return { L, T: all[0]?.l.T ?? spec(() => 1), ground: v[1] < 0 && b >= 0, d: all[0]?.l.d ?? 0 };
}
/** 平らな地面が、空の全体から受ける光 */
export function skyE(s: Shot, k = sky(s.air)): Spec {
  const E = new Float64Array(N),
    g = nightOf(s);
  for (const q of lights(s)) add(E, skyLight(k.o, k.ms, 0, q.v[1]), q.E);
  if (g) for (let i = 0; i < N; i++) E[i] += floorE(k.o, k.up, i) * g.mean[i];
  return E;
}

/** 写る範囲から決めた露出。空の写る所だけを測る。bare なら、目に見える暗さを残す */
export function exposure(s: Shot, k = sky(s.air), bare = false): number {
  const b = basis(s),
    t = Math.tan((s.fov * RAD) / 2),
    sun = dir(0, s.sun),
    deep = s.h < 30 ? Math.min(1, Math.max(0, (s.sun + 5.5) / -4)) : 0,
    ys: [number, number][] = [];
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 5; j++) {
      const x = (i / 6 - 0.5) * 3 * t,
        y = (j / 4 - 0.5) * 1.9 * t,
        v = b[2].map((_, n) => b[0][n] * x + b[1][n] * y + b[2][n]) as V3,
        l = Math.hypot(...v),
        u = v.map((c) => c / l) as V3;
      const low = s.h < 1 ? 0.01 : -0.02;
      if (u[1] < low && s.h < 30) continue;
      const L = s.h > SPACE ? spaceLum(k, s, u, sun) : lum(toRgb(view(s, u, 16, k).L));
      if (s.h > SPACE && L < 1e-5) continue;
      /* 沈んだ後は、地平線のすぐ上だけがとても明るい。軽く数え、向きが変わっても露出が跳ばないようにする */
      ys.push([Math.max(1e-12, L), 1 - deep * (1 - Math.min(1, (u[1] - low) / 0.07))]);
    }
  /* 太陽のまわりの明るさに引かれないよう、中央の値に合わせる。空がほとんど黒いときは、日の当たる地面が飛ばないようにする */
  const g = s.h > SPACE ? 0 : groundLum(k, s),
    old = ys.map((q) => q[0]).sort((p, q) => p - q)[Math.floor(ys.length / 2)],
    /* 空が 1 か所も写らないときは undefined になり、地面の明るさに合わせる */
    mid = deep && ys.length ? old ** (1 - deep) * middle(ys) ** deep : old,
    y = Math.max(1e-12, mid ?? g, 0.5 * g);
  return (
    (0.6 / y) *
    2 ** (bare ? s.ev + Math.max(0, -0.5 - s.ev) * Math.min(1, Math.max(0, s.sun / -8)) : s.ev) *
    (bare ? seen(y * cd(s)) : 1)
  );
}
/** 例の「昼」の露出。夜の露出を比べるのに使う */
export const DAY_EV = 17;
/** 重みを付けた中央の値。並びの間は、桁の違う値なので比でつなぐ */
function middle(v: [number, number][]): number {
  v.sort((p, q) => p[0] - q[0]);
  const half = v.reduce((t, q) => t + q[1], 0) / 2;
  let at = 0,
    prev: [number, number] | null = null;
  for (const [y, w] of v) {
    const x = at + w / 2;
    if (x >= half) return prev ? prev[1] * (y / prev[1]) ** ((half - prev[0]) / Math.max(1e-9, x - prev[0])) : y;
    prev = [x, y];
    at += w;
  }
  return prev?.[1] ?? 0;
}
/** 空の明るさ（太陽の光との比）を cd/m² に直す倍率 */
export const cd = (s: Shot): number => LUX * BODY[s.air.planet].e;
/** 平らな地面の明るさ */
function groundLum(k: Sky, s: Shot): number {
  const E = skyE(s, k);
  for (const q of lights(s)) {
    const mu = q.v[1],
      T = mu > 0 ? direct(k.o, 0, mu)?.T : null;
    if (T) for (let i = 0; i < N; i++) E[i] += mu * T[i] * q.E[i];
  }
  return lum(toRgb(E.map((e, i) => (k.o.alb[i] * e) / Math.PI)));
}
/** 大気の外の目から見た太陽の光が、大気に入る所の高さと向き、いちばん低い所の高さ。大気を通らなければ null */
export function graze(s: Shot): { h: number; mu: number; low: number } | null {
  const { R, top } = BODY[s.air.planet],
    r = R + s.h,
    b = r * Math.sin(s.sun * RAD),
    q = b * b - r * r + (R + top) ** 2;
  if (q < 0 || b > 0) return null;
  return { h: top - 0.01, mu: -Math.sqrt(q) / (R + top), low: Math.sqrt(r * r - b * b) - R };
}
/** 大気の外の目から向き u を見て、大気に入る所の位置と、そこまでの距離。大気に当たらなければ null */
export function enter(s: Shot, u: V3): { p: V3; up: V3; h: number } | null {
  const { R, top } = BODY[s.air.planet],
    r = R + s.h,
    b = r * u[1],
    q = b * b - r * r + (R + top) ** 2;
  if (q < 0 || b > 0) return null;
  const d = -b - Math.sqrt(q),
    p: V3 = [u[0] * d, r + u[1] * d, u[2] * d],
    l = Math.hypot(...p);
  return { p, up: p.map((c) => c / l) as V3, h: l - R };
}
function spaceLum(k: Sky, s: Shot, u: V3, sun: V3): number {
  const e = enter(s, u);
  return e ? lum(toRgb(look(k.o, k.ms, e.h, dot(e.up, u), dot(e.up, sun), dot(u, sun), 20).L)) : 0;
}
