/** 断面図の見る位置と、図の上の点の求め方。長さは cm で、x は右、y は上（地面が 0）、z = 0 が切った面 */
import { clamp } from '@lib/num/clamp';
import { CEIL, type Jar } from './shapes';

export interface Cam {
  /** 見る点と、そこからの距離・見下ろす角度 [rad] */
  x: number;
  y: number;
  dist: number;
  pitch: number;
}
/** 画角（画面の高さの半分を 1 としたときの、目から画面までの距離） */
export const FOC = 3.4;
type V3 = [number, number, number];
type V4 = [number, number, number, number];

/** 目の位置と、前・右・上の向き */
export function basis(c: Cam): { eye: V3; fw: V3; rt: V3; up: V3 } {
  const cp = Math.cos(c.pitch),
    sp = Math.sin(c.pitch);
  return { eye: [c.x, c.y + c.dist * sp, c.dist * cp], fw: [0, -sp, -cp], rt: [1, 0, 0], up: [0, cp, -sp] };
}

/** 切った面の点 [cm] の、幅 w・高さ h の画面での位置 [px] */
export function toScreen(c: Cam, x: number, y: number, w: number, h: number): [number, number] {
  const { eye, fw, up } = basis(c),
    dy = y - eye[1],
    dz = -eye[2],
    k = ((FOC / (fw[1] * dy + fw[2] * dz)) * h) / 2;
  return [w / 2 + (x - eye[0]) * k, h / 2 - (up[1] * dy + up[2] * dz) * k];
}

/** 画面の点 [px] が指す、切った面の上の位置 [cm] */
export function toPlane(c: Cam, px: number, py: number, w: number, h: number): [number, number] {
  const { eye, fw, up } = basis(c),
    a = (px - w / 2) / (h / 2),
    b = (h / 2 - py) / (h / 2),
    t = -eye[2] / (fw[2] * FOC + up[2] * b);
  return [eye[0] + a * t, eye[1] + (fw[1] * FOC + up[1] * b) * t];
}

/** 図の縮尺を決める大きさ。点をドラッグしている間は、縮尺が動かないように固定する [cm] */
export interface Frame {
  a: number;
  h: number;
}

/** かめの大きさに合わせた見る位置。k は 0 で庭まで入る全体、1 でかめだけ。aspect は図の幅÷高さ、small は狭い画面 */
export function viewOf(jar: Jar, hold: Partial<Frame>, k: number, aspect: number, small: boolean): Cam {
  const { h } = jar,
    a = hold.a ?? jar.a,
    near = hold.h ?? h,
    half = (a + (small ? 6 : 5)) / Math.min(small ? 1 : 0.46 * aspect, aspect),
    mix = (p: number, q: number): number => p + (q - p) * k;
  return {
    x: mix(small ? 7 : 3, 0),
    y: mix(CEIL - h * 0.5 + 7.5, CEIL - near * 0.5 + (small ? 1 : -1.5)),
    dist: mix(
      172 * Math.max(1, (h + 34) / 76, (a * 2 + 30) / 66) * (small ? 1.02 : 1),
      FOC * Math.max(near * 0.5 + (small ? 12 : 11.5), half) + 4,
    ),
    pitch: mix(0.25, 0.13),
  };
}

/** 注ぐ動きの長さと、水が落ち始めるまでの時間 [s] */
export const POUR_S = 4.1,
  POUR_AT = 2;
/** 手水鉢に置いた柄杓の位置と傾き [x, y, z, rad] */
export const REST: V4 = [28, 20.4, -24, 0];
export interface Ladle {
  at: V4;
  /** 流れる水 [x, y, z, 太さ] と、流れ始めてからの時間 [s] */
  stream: V4;
  t: number;
}
/** 注いでいる柄杓。u は動き始めてからの時間 [s] */
export function pouring(u: number): Ladle {
  const ease = (a: number, b: number): number => {
      const x = clamp((u - a) / (b - a), 0, 1);
      return x * x * (3 - 2 * x);
    },
    go = ease(0, 0.9) - ease(3.1, POUR_S),
    tilt = ease(0.75, 1.5) - ease(2.7, 3.2),
    to = [0.5, 16.5, -10],
    [x, y, z] = to.map((v, i) => REST[i] + (v - REST[i]) * go),
    top = y + Math.sin(Math.PI * go) * 5;
  return {
    at: [x, top, z, tilt * 1.4],
    stream: [x, top - 3, z + 3.6, clamp((tilt - 0.75) / 0.2, 0, 1) * 0.95],
    t: Math.max(0.001, u - 1.15),
  };
}
