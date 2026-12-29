/**
 * 地球・太陽・銀河系の値と向き。長さは km、速さは km/s、時間は秒。
 * 座標は太陽を原点にした黄道座標で、x・y は黄道面、z は黄道の北。値の出典は SOURCES.md にある
 */
import { add, cross, dot, mul, unit, type V } from './vec';

const DEG = Math.PI / 180;

/* 地球と太陽（NASA NSSDCA） */
export const GM_E = 398600;
export const R_E = 6378.137;
export const GM_S = 1.32712e11;
export const R_S = 695700;
export const AU = 1.496e8;
/** 地球が太陽を回る速さ */
export const V_E = Math.sqrt(GM_S / AU);
/** 地球の重力圏の半径。ここから先は太陽の重力で計算する */
export const SOI = AU * (GM_E / GM_S) ** 0.4;
/** 砲耳（砲身を支える軸）の高さ。弾はこの高さから出て、地面に当たると止まる */
export const PIVOT = 0.00105;

/** 大砲を置く場所の緯度と経度 [rad]。関東平野の北緯 36.1 度・東経 139.9 度 */
export const LAT = 36.1 * DEG;
export const LON = 139.9 * DEG;
/** 地図の座標軸（経度 0 度の赤道・東経 90 度の赤道・北極の向き） */
export interface MapAxes {
  zero: V;
  east: V;
  pole: V;
}
/** 大砲の上が up、弾を打つ水平の向き side が東になるように、地図を地球へ貼る向き */
export function mapAxes(up: V, side: V): MapAxes {
  const north = cross(up, side),
    out = add(mul(up, Math.cos(LAT)), north, -Math.sin(LAT));
  return {
    zero: add(mul(out, Math.cos(LON)), side, -Math.sin(LON)),
    east: add(mul(out, Math.sin(LON)), side, Math.cos(LON)),
    pole: add(mul(up, Math.sin(LAT)), north, Math.cos(LAT)),
  };
}

/** 第一・第二・第三宇宙速度 */
export const V1 = Math.sqrt(GM_E / R_E);
export const V2 = Math.SQRT2 * V1;
export const V3 = Math.hypot((Math.SQRT2 - 1) * V_E, V2);

export const KPC = 3.0857e16;
export const LY = 9.4607e12;
export const YEAR = 3.15576e7;
/** 太陽の重力から銀河系の重力へ替える、太陽からの距離 */
export const S_OUT = 0.8e-3 * KPC;

/** 赤道座標（J2000、度）の向きを、黄道座標にする */
export function fromEquator(ra: number, dec: number): V {
  const e = 23.44 * DEG,
    x = Math.cos(dec * DEG) * Math.cos(ra * DEG),
    y = Math.cos(dec * DEG) * Math.sin(ra * DEG),
    z = Math.sin(dec * DEG);
  return [x, y * Math.cos(e) + z * Math.sin(e), -y * Math.sin(e) + z * Math.cos(e)];
}
/** 銀河系の北極・中心・回転の向き */
export const G_N = fromEquator(192.85948, 27.12825);
export const G_C = fromEquator(266.40499, -28.93617);
export const G_R = cross(G_N, G_C);

/** 銀河系の座標（x は太陽から中心へ、y は回転の向き、z は北）との変換 */
export const toGal = (v: V): V => [dot(v, G_C), dot(v, G_R), dot(v, G_N)];
export const fromGal = (v: V): V => add(add(mul(G_C, v[0]), G_R, v[1]), G_N, v[2]);

/** 太陽から銀河系の中心までの距離 [kpc] と、中心に対する太陽の速度 */
export const R0 = 8.2;
export const SUN_V: V = [11.1, 245.04, 7.25];
/** 打ち出しの速さを、地上から打つときの速さに直す。その逆が fromGround */
export const toGround = (v: number, alt: number): number => Math.sqrt(v * v + 2 * GM_E * (1 / R_E - 1 / (R_E + alt)));
export const fromGround = (v: number, alt: number): number =>
  Math.sqrt(Math.max(0, v * v - 2 * GM_E * (1 / R_E - 1 / (R_E + alt))));

/** 銀河系の中心（打ち出したときの太陽が原点） */
export const CENTER = mul(G_C, R0 * KPC);
/** 太陽が銀河系を回る向き */
export const SUN_DIR = unit(fromGal(SUN_V));

/** 打ち出すときに地球が動く向きと、太陽から見た地球の向き。公転の向きが銀河系の回転に最も近い時期にする */
export const E_DIR: V = unit([SUN_DIR[0], SUN_DIR[1], 0]);
export const E_POS: V = cross(E_DIR, [0, 0, 1]);

/** 打ち出してから t 秒後の、太陽から見た地球の位置（円軌道とする） */
export function earthAt(t: number): V {
  const a = (V_E / AU) * t;
  return add(mul(E_POS, AU * Math.cos(a)), E_DIR, AU * Math.sin(a));
}
/** 同じ時刻の、地球が動く速度 */
export function earthSpeed(t: number): V {
  const a = (V_E / AU) * t;
  return add(mul(E_DIR, V_E * Math.cos(a)), E_POS, -V_E * Math.sin(a));
}
