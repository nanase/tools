/** 恒星の位置の計算。位置はいて座A*からの見かけのずれ [″] で、x は画面の右、y は上が正（銀河の北が上） */
import { DRIFTS, ORBITS, type Orbit } from './orbits';
import { DEG } from './view';

const TAU = 2 * Math.PI;
/** 銀河の中心までの距離 [pc]。軌道の表と同じ論文の値の組にそろえる */
export const R0 = 8320;
/** 1 パーセク [光年] */
export const LY = 3.2616;
/** 銀河の北の位置角 [rad]。いて座A*の位置で、天の北から東回り */
export const NORTH = 5.260345361722351;

const orbitOf = (name: string): Orbit => {
  const o = ORBITS.find((q) => q.name === name);
  if (!o) throw new Error(name);
  return o;
};
export const S2 = orbitOf('S2');
/** 中心の重さ × 万有引力定数 [″³/年²]。S2 の長半径と周期から求める */
export const GM = (TAU * TAU * S2.a ** 3) / S2.period ** 2;
/** 中心の重さ [太陽の質量]。長半径を天文単位にすると、重さは長半径の 3 乗 ÷ 周期の 2 乗になる */
export const MASS = (S2.a * R0) ** 3 / S2.period ** 2;

/** 東・北へのずれを、画面の右・上へのずれに直す */
export const toScreen = (e: number, n: number): [x: number, y: number] => [
  -(e * Math.sin(NORTH + Math.PI / 2) + n * Math.cos(NORTH + Math.PI / 2)),
  e * Math.sin(NORTH) + n * Math.cos(NORTH),
];

/** 軌道の面の中での位置 [″] と、いて座A*からの距離 [″]。近点の向きが x */
function inPlane(o: Orbit, t: number): [x: number, y: number, r: number] {
  const { a, e } = o;
  if (a < 0) {
    const m = Math.sqrt(GM / -(a ** 3)) * (t - o.tp);
    let f = Math.asinh(m / e);
    for (let i = 0; i < 30; i++) f -= (e * Math.sinh(f) - f - m) / (e * Math.cosh(f) - 1);
    return [a * (Math.cosh(f) - e), -a * Math.sqrt(e * e - 1) * Math.sinh(f), -a * (e * Math.cosh(f) - 1)];
  }
  let m = ((t - o.tp) / o.period) % 1;
  if (m > 0.5) m -= 1;
  if (m < -0.5) m += 1;
  m *= TAU;
  let k = e < 0.8 ? m : Math.sign(m || 1) * Math.PI;
  for (let i = 0; i < 40; i++) {
    const d = (k - e * Math.sin(k) - m) / (1 - e * Math.cos(k));
    k -= d;
    if (Math.abs(d) < 1e-10) break;
  }
  return ellipse(o, k);
}
/** 離心近点角 k での位置 */
const ellipse = ({ a, e }: Orbit, k: number): [number, number, number] => [
  a * (Math.cos(k) - e),
  a * Math.sqrt(1 - e * e) * Math.sin(k),
  a * (1 - e * Math.cos(k)),
];

export interface Star extends Orbit {
  /** 時刻 t [年] の位置と、いて座A*からの実際の距離 [″] */
  at(t: number): [x: number, y: number, r: number];
  /** 1 周の道すじ。閉じない軌道では空 */
  path: readonly (readonly [x: number, y: number])[];
}

function star(o: Orbit): Star {
  const [i, q, w] = [o.inc * DEG, o.node * DEG, o.peri * DEG],
    { cos, sin } = Math;
  /* 軌道の面の x・y の向きを、北・東へのずれに直してから画面の向きにする */
  const p = toScreen(cos(w) * sin(q) + sin(w) * cos(q) * cos(i), cos(w) * cos(q) - sin(w) * sin(q) * cos(i)),
    r = toScreen(-sin(w) * sin(q) + cos(w) * cos(q) * cos(i), -sin(w) * cos(q) - cos(w) * sin(q) * cos(i));
  const turn = ([x, y, d]: [number, number, number]): [number, number, number] => [
    p[0] * x + r[0] * y,
    p[1] * x + r[1] * y,
    d,
  ];
  const path: [number, number][] = [];
  if (o.a > 0)
    for (let n = 0; n <= 220; n++) {
      const [x, y] = turn(ellipse(o, (n / 220) * TAU));
      path.push([x, y]);
    }
  return { ...o, path, at: (t) => turn(inPlane(o, t)) };
}
export const STARS: readonly Star[] = ORBITS.map(star);
export const starOf = (name: string): Star => STARS.find((s) => s.name === name) ?? STARS[0];

/** 軌道が求まっていない星の、時刻 t の位置 */
export function drift(k: number, t: number): [x: number, y: number] {
  const [, , t0, e0, e1, e2, n0, n1, n2] = DRIFTS[k],
    d = t - t0;
  return toScreen((e0 + e1 * d + e2 * d * d) / 1000, (n0 + n1 * d + n2 * d * d) / 1000);
}

/** いて座A*から r [″] にあるときの速さ [km/s] */
export const speed = (o: Orbit, r: number): number => Math.sqrt(Math.max(0, GM * (2 / r - 1 / o.a))) * R0 * 4.74047;

/** t より後で、最も近づく年 */
export function nextPeri(o: Orbit, t: number): number {
  return o.tp + Math.ceil((t - o.tp) / o.period) * o.period;
}
