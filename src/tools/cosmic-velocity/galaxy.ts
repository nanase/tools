/**
 * 銀河系の重力と、その中を進む道。バルジ（Hernquist）・円盤（宮本・永井）・ダークマターハロー（NFW）を足す。
 * 長さは kpc、速さは km/s。中心が原点で、打ち出したときの太陽は x = −R0 にある
 */
import { at, type Path } from './path';
import { fromGal, KPC, R0, SUN_V, YEAR } from './space';
import { add, dot, len, mul, type V } from './vec';

/** 重力定数 [kpc (km/s)² / 太陽質量] */
const G = 4.30091e-6;
/** 太陽の位置での円軌道の速さ（McMillan 2017）と、脱出速度として使う値 */
export const V_CIRC = 232.8;
export const V_ESC = 550;

const BULGE = { m: 1.0e10, a: 0.5 };
const DISC = { m: 6.6e10, a: 3.6, b: 0.3 };

/** 質量が r より内側に、太陽質量の m(x) 倍あるハローの係数（x = r / rs） */
const shell = (x: number): number => Math.log(1 + x) - x / (1 + x);
interface Halo {
  /** 重さの係数 4πGρrs³ */
  k: number;
  rs: number;
}

/** 位置 p での加速度 [(km/s)²/kpc] */
function pull(p: V, halo: Halo): V {
  const r = len(p) || 1e-9,
    s = Math.hypot(p[2], DISC.b),
    q = DISC.a + s,
    round = (G * BULGE.m) / (r * (r + BULGE.a) ** 2) + (halo.k * shell(r / halo.rs)) / r ** 3,
    flat = (G * DISC.m) / (p[0] * p[0] + p[1] * p[1] + q * q) ** 1.5;
  return [-p[0] * (round + flat), -p[1] * (round + flat), -p[2] * (round + (flat * q) / s)];
}
/** 位置 p での重力の位置エネルギー [(km/s)²]。無限に遠い所が 0 */
function depth(p: V, halo: Halo): number {
  const r = len(p) || 1e-9,
    q = DISC.a + Math.hypot(p[2], DISC.b);
  return (
    -(G * BULGE.m) / (r + BULGE.a) - (G * DISC.m) / Math.hypot(p[0], p[1], q) - (halo.k * Math.log(1 + r / halo.rs)) / r
  );
}

const SUN: V = [-R0, 0, 0];
/** 太陽の位置で円軌道の速さが V_CIRC、脱出速度が V_ESC になるハロー */
const HALO: Halo = (() => {
  const haloOf = (rs: number): Halo => {
    const need = (k: number): number => pull(SUN, { k, rs })[0] * R0;
    return { k: (V_CIRC ** 2 - need(0)) / (need(1) - need(0)), rs };
  };
  let a = 2,
    b = 60;
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (Math.sqrt(-2 * depth(SUN, haloOf(m))) < V_ESC) a = m;
    else b = m;
  }
  return haloOf(b);
})();
export const accel = (p: V): V => pull(p, HALO);
export const potential = (p: V): number => depth(p, HALO);

export interface GalaxyPath extends Path {
  /** 銀河系を離れていくか */
  free: boolean;
  /** 中心から最も離れた距離 [kpc] */
  far: number;
}

/**
 * 太陽の位置から、中心に対する速度 v で進む道。p は kpc、t は秒、v は kpc/秒。
 * 離れないなら span 年まで、離れるなら rMax kpc まで計算する
 */
export function galaxyPath(v: V, span = 1.5e9, rMax = 78): GalaxyPath {
  const free = dot(v, v) / 2 + potential(SUN) >= 0,
    path: GalaxyPath = { t: [0], p: [SUN], v: [mul(v, 1 / KPC)], free, far: R0 };
  let q = SUN,
    w = v,
    t = 0;
  for (let i = 0; i < 40000; i++) {
    const r = len(q),
      fine = Math.min((0.012 * (r + 0.3)) / (len(w) + 20), 0.03 / 40),
      h = free ? Math.min((0.02 * r) / (len(w) + 1), fine * 40) : fine;
    w = add(w, accel(q), h / 2);
    q = add(q, w, h);
    w = add(w, accel(q), h / 2);
    /* 長さが kpc、速さが km/s のときの時間の単位は KPC 秒 */
    t += h * KPC;
    if (free || i % 3 === 0) {
      path.t.push(t);
      path.p.push(q);
      path.v.push(mul(w, 1 / KPC));
    }
    path.far = Math.max(path.far, len(q));
    if (len(q) > rMax || (!free && t > span * YEAR)) break;
  }
  return path;
}

/** 銀河系の中の位置 [kpc] を、打ち出したときの太陽を原点にした黄道座標 [km] にする */
export const toWorld = (p: V): V => mul(fromGal(add(p, [R0, 0, 0])), KPC);

/** 太陽が銀河系を回る道。30 億年分で、それより先は初めに戻す */
const SUN_PATH = galaxyPath(SUN_V, 3e9);
/** 打ち出しから t 秒後の太陽の位置 [km]。打ち出したときの太陽が原点 */
export function sunAt(t: number): V {
  const T = SUN_PATH.t;
  return toWorld(at(SUN_PATH, t % T[T.length - 1]));
}
