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

/** 注ぐ動きの長さ [s] */
export const POUR_S = 4.1;
/** 手水鉢に置いた柄杓の位置と傾き [x, y, z, rad] */
export const REST: V4 = [28, 20.4, -24, 0];
/** 柄杓の合（水をくむ筒）の寸法 [cm] と、柄を手前へ振る角度 [rad]。シェーダの形もこの値で作る */
export const CUP = { outer: 4.1, inner: 3.6, half: 2.7, floor: 2.2, yaw: 0.156 };
/** 流れの太さ 1 あたりの、縁での幅の半分 [cm] */
export const SHEET = 2.2;
/** 注いだ水が落ち着く石の間の高さ [cm] */
export const BED = -3.6;
/** 流れの太さを、縁から石の間まで等しい時間の間隔で取る点の数 */
export const FLOW_N = 64;
/** 注いだ水が落ちる速さ。t 秒で FALL·t² [cm] 落ちる。目で追えるように、実際の重力より遅くしている */
const FALL = 70;
/** 注ぐときの最大の傾き [rad]。傾ける間と戻す間の、始まりと終わりの時刻 [s] */
const TILT = 1.4,
  TIP = [0.75, 1.5],
  BACK = [2.7, 3.2];
/** 水が縁を越え始める傾きと、流れが最も太くなる傾き。TILT に対する割合 */
const SPILL = 0.75,
  FULL = 0.95;

const ease = (u: number, [a, b]: number[]): number => {
  const x = clamp((u - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};
/** ease の値が v になる時刻 */
const when = (v: number, [a, b]: number[]): number => a + (b - a) * (0.5 - Math.sin(Math.asin(1 - 2 * v) / 3));
const tiltAt = (u: number): number => ease(u, TIP) - ease(u, BACK);
/** 水が縁を越え始める時刻と、縁から離れて途切れる時刻 [s] */
const START = when(SPILL, TIP),
  STOP = when(1 - SPILL, BACK);

/** 傾きが a [rad] の合の、いちばん低い縁の位置。合の中心から測る [cm]。r は中心から縁までの半径 */
export function lip(a: number, r: number): V3 {
  const z = Math.sin(a) * CUP.half + Math.cos(a) * r;
  return [Math.sin(CUP.yaw) * z, Math.cos(a) * CUP.half - Math.sin(a) * r, Math.cos(CUP.yaw) * z];
}

/** 時刻 u に縁を越える流れの太さ。指数を 1 より小さくして、流れの先端と後ろの端を丸くする */
const widthAt = (u: number): number => clamp((tiltAt(u) - SPILL) / (FULL - SPILL), 0, 1) ** 0.25 * 0.95;
/** 高さ y [cm] から石の間まで落ちる時間 [s] */
const dropTime = (y: number): number => Math.sqrt((y - BED) / FALL);

/** 時刻 u の合の位置と傾き */
function cupAt(u: number): V4 {
  const go = ease(u, [0, 0.9]) - ease(u, [3.1, POUR_S]),
    to = [0.5, 16.5, -10],
    [x, y, z] = to.map((v, i) => REST[i] + (v - REST[i]) * go);
  return [x, y + Math.sin(Math.PI * go) * 5, z, tiltAt(u) * TILT];
}
/** 時刻 u に水が縁を越える位置 */
function brink(u: number): V3 {
  const [x, y, z, a] = cupAt(u),
    [dx, , dz] = lip(a, CUP.outer),
    /* 縁を幅いっぱいに越えるだけ、水面は縁より高い */
    over = Math.sin(a) * (CUP.inner - Math.sqrt(CUP.inner ** 2 - (widthAt(u) * SHEET) ** 2));
  return [x + dx, y + lip(a, CUP.inner)[1] + over, z + dz];
}
/** 注いだ水が石に届く時刻 [s]。しずくが速まるのも、この時刻から */
export const POUR_AT = START + dropTime(brink(TIP[1])[1]);

export interface Ladle {
  /** 合の位置と傾き */
  at: V4;
  /**
   * 縁を越えて流れる水の始まり [x, y, z]。途切れた後は、最後に縁を離れた位置に留まる。
   * 先に離れた水もこの位置から描くので、戻し始めの 0.1 秒ほどは流れの上のほうが 1 cm 足らず動く
   */
  stream: V3;
  /** 流れの太さ。縁から石の間までを、落ちる時間で等しく分けた FLOW_N 点の値 */
  flow: Float32Array;
}
/** 注いでいる柄杓。u は動き始めてからの時間 [s] */
export function pouring(u: number): Ladle {
  const stream = brink(Math.min(u, STOP)),
    drop = dropTime(stream[1]);
  return {
    at: cupAt(u),
    stream,
    /* 下にある水ほど前に縁を離れているので、そのときの太さになる */
    flow: Float32Array.from({ length: FLOW_N }, (_, i) => widthAt(u - (drop * i) / (FLOW_N - 1))),
  };
}
