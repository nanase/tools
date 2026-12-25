/** 1 枚の絵の条件（太陽・目・カメラ）と、大気の計算の結果の使い回し。露出もここで決める。DOM に依存しない */
import { type Air, BODY, type Opt, optics } from './air';
import { direct, look, type Multi, multi, skyLight } from './scatter';
import { lum, toRgb } from './spectrum';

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
export type V3 = [number, number, number];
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
  key: string;
}
let last: Sky | null = null;
export function sky(a: Air): Sky {
  const key = JSON.stringify(a);
  if (last?.key === key) return last;
  const o = optics(a);
  last = { o, ms: multi(o), key };
  return last;
}

/** 写る範囲から決めた露出。空の写る所だけを測る */
export function exposure(s: Shot, k = sky(s.air)): number {
  const b = basis(s),
    t = Math.tan((s.fov * RAD) / 2),
    sun = dir(0, s.sun),
    ys: number[] = [];
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 5; j++) {
      const x = (i / 6 - 0.5) * 3 * t,
        y = (j / 4 - 0.5) * 1.9 * t,
        v = b[2].map((_, n) => b[0][n] * x + b[1][n] * y + b[2][n]) as V3,
        l = Math.hypot(...v),
        u = v.map((c) => c / l) as V3;
      if (u[1] < (s.h < 1 ? 0.01 : -0.02) && s.h < 30) continue;
      const L =
        s.h > SPACE ? spaceLum(k, s, u, sun) : lum(toRgb(look(k.o, k.ms, s.h, u[1], sun[1], dot(u, sun), 16).L));
      if (s.h > SPACE && L < 1e-5) continue;
      ys.push(Math.max(1e-9, L));
    }
  /* 太陽のまわりの明るさに引かれないよう、中央の値に合わせる。空がほとんど黒いときは、日の当たる地面が飛ばないようにする */
  ys.sort((p, q) => p - q);
  const g = s.h > SPACE ? 0 : groundLum(k, sun[1]);
  return (0.6 / Math.max(1e-9, ys[Math.floor(ys.length / 2)] ?? g, 0.5 * g)) * 2 ** s.ev;
}
/** 平らな地面の明るさ。mu は太陽の高さの正弦 */
function groundLum({ o, ms }: Sky, mu: number): number {
  const E = skyLight(o, ms, 0, mu),
    T = mu > 0 ? direct(o, 0, mu)?.T : null;
  return lum(toRgb(E.map((e, i) => (o.alb[i] * (e + (T ? mu * T[i] : 0))) / Math.PI)));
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
