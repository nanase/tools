/**
 * 想像図の計算。自転していないブラックホール（シュワルツシルト）のまわりで曲がる光の道筋を解く。
 * 長さの単位は GM/c²。座標は、ガスの円盤の面が x と z、回転の軸が y
 */
import { clamp } from '@lib/num/clamp';

export type V3 = readonly [x: number, y: number, z: number];

/** GM/c² が、いて座A*の距離でどれだけの角度に見えるか [マイクロ秒角] */
export const UNIT = 5.1;
/** 見る位置の、中心からの距離 */
export const EYE = 30;
/** 影の半径 √27。光は、これより内側をねらうと吸い込まれる */
export const SHADOW = Math.sqrt(27);

export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** a + b·t */
export const add = (a: V3, b: V3, t = 1): V3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
export const times = (a: V3, t: number): V3 => [a[0] * t, a[1] * t, a[2] * t];
export const unit = (a: V3): V3 => times(a, 1 / Math.hypot(...a));
/** v を、軸 n のまわりに角度 t だけ回す */
export function spin(v: V3, n: V3, t: number): V3 {
  const c = Math.cos(t);
  return add(add(times(v, c), cross(n, v), Math.sin(t)), n, dot(n, v) * (1 - c));
}

/** 見る位置から中心までの光の、重力による縮み。k は光の曲がりの割合 */
const squeeze = (k: number): number => Math.sqrt(1 - (2 * k) / EYE);
/** 衝突径数 b の光が、見る位置で中心の方向となす角 [rad]。k は光の曲がりの割合 */
export const angleOf = (b: number, k = 1): number => Math.asin(Math.min(1, (b * squeeze(k)) / EYE));

/**
 * 光が抜けられる最小の衝突径数。これより内側が影になる。
 * k は光の曲がりの割合で、1 が実際、0 は曲がらないとき（表面に触れる半径 2 になる）
 */
export const edgeOf = (k: number): number => (k > 2 / 3 ? SHADOW * k : 2 / Math.sqrt(1 - k));

/** 衝突径数 b の光が、ブラックホールの横を抜けるまでに向きを変える角度と、初めの向きの和 [rad] */
export function bend(b: number, k = 1): number {
  const s = Math.min(0.9999, (b * squeeze(k)) / EYE);
  let x = -EYE,
    z = 0,
    vx = Math.sqrt(1 - s * s),
    vz = s / squeeze(k),
    sum = Math.atan2(vz, vx),
    last = sum;
  const h2 = (x * vz) ** 2;
  /* 曲がる強さ d²x/dλ² = −3 h² x / r⁵ */
  const pull = (): number => (-3 * k * h2) / Math.hypot(x, z) ** 5;
  for (let n = 0; n < 900; n++) {
    const r = Math.hypot(x, z);
    if ((r > 400 && x * vx + z * vz > 0) || r < 1.9) break;
    /* 影のふちの近くの光は長く回るので、内側ほど細かく進める */
    const dl = (r < 9 ? 0.03 : 0.09) * r;
    let g = pull();
    vx += (g * x * dl) / 2;
    vz += (g * z * dl) / 2;
    x += vx * dl;
    z += vz * dl;
    g = pull();
    vx += (g * x * dl) / 2;
    vz += (g * z * dl) / 2;
    /* 影のふちの近くでは何周も回るので、向きの変化を足していく */
    const now = Math.atan2(vz, vx);
    sum += ((now - last + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    last = now;
  }
  return sum;
}

/** 表の項目の数。シェーダと合わせる */
export const TABLE = 256;
/** 影のふちの近くほど細かく区切るための、区切りの強さ */
const FINE = 9;
export interface Bends {
  /** 光が抜けた後の、中心の方向とのずれ [rad] */
  out: Float32Array;
  /** 影のふちの b・区切りの幅・区切りの強さ */
  par: readonly [edge: number, wide: number, fine: number];
}
/** b ごとの、抜けた後の光の向きの表 */
export function bends(k: number): Bends {
  const edge = edgeOf(k),
    wide = (EYE - 1 - edge) / (Math.exp(FINE) - 1),
    out = new Float32Array(TABLE);
  for (let i = 0; i < TABLE; i++) out[i] = bend(edge + Math.max(1e-5, step(i, wide)), k);
  return { out, par: [edge, wide, FINE] };
}
const step = (i: number, wide: number): number => wide * (Math.exp((FINE * i) / (TABLE - 1)) - 1);
/** 中心の方向から beta [rad] ずれた天体が、外側の像としてどの b に見えるか。0 なら輪の半径になる */
export function imageOf({ out, par }: Bends, beta: number): number {
  let i = TABLE - 1;
  while (i > 0 && out[i - 1] > beta) i--;
  return par[0] + step(i, par[1]);
}

/** 見る向き。inc は円盤の真上からの角度、az は軸のまわりの角度 [rad] */
export interface Turn {
  inc: number;
  az: number;
}
export interface Camera {
  /** 右・上・前の向き */
  r: V3;
  up: V3;
  f: V3;
  /** 画面の幅と高さの半分（角度の正接） */
  hx: number;
  hy: number;
}
/** カメラの向き。画面の幅 uas [マイクロ秒角] は、影の大きさが撮影された画像の縮尺と合うように決める */
export function camera({ inc, az }: Turn, w: number, h: number, uas: number): Camera {
  const f: V3 = [-Math.sin(inc) * Math.sin(az), -Math.cos(inc), -Math.sin(inc) * Math.cos(az)],
    r = unit([-f[2], 0, f[0]]),
    hx = (Math.tan(angleOf(SHADOW)) / SHADOW) * (uas / UNIT / 2);
  return { r, up: cross(r, f), f, hx, hy: (hx * h) / w };
}
/** 見る向きを範囲に収める。真上と真下ちょうどは、画面の上が決まらない */
export const fitTurn = (t: number): number => clamp(t, 0.087, Math.PI - 0.087);
