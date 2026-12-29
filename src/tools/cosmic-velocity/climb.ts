/**
 * 「重力の坂」の高さを求める。横は中心からの距離、値はそこまで上るのに必要な、地上から打つときの速さ [km/s]。
 * 1 秒近くかかる計算なので、ページを作るときに済ませて HTML に入れる
 */
import { galaxyPath } from './galaxy';
import { kepler } from './kepler';
import { AU, E_DIR, E_POS, GM_E, GM_S, KPC, LY, R_E, R0, S_OUT, SUN_V, toGal, V_E, V2 } from './space';
import { add, cross, dot, len, mul, unit, type V } from './vec';

/** 坂を分ける数（地球・太陽・銀河系のそれぞれ） */
export const STEPS = 90;
/** 坂に描く距離の範囲 [km] */
export const REACH: readonly [number, number][] = [
  [R_E, 1.2e6],
  [AU, 0.8 * LY],
  [R0 * KPC, 260 * KPC],
];

/** 打ち出す向き。公転と同じ・公転と逆 */
export type Way = 'with' | 'against';
export const WAYS: readonly Way[] = ['with', 'against'];

const DEG = Math.PI / 180;
/** 銀河系を最も遅い速さで離れられる向き（黄緯・黄経）。太陽が銀河系を回る向きに近い */
const LAT = 54.612 * DEG,
  LON = -19.64 * DEG,
  AHEAD: V = [Math.cos(LAT) * Math.cos(LON), Math.cos(LAT) * Math.sin(LON), Math.sin(LAT)];

/** 弾が地球を離れた後に進む向き。100 km/s から先は、公転ではなく、太陽が銀河系を回る向きに合わせる */
export function heading(way: Way, v: number): V {
  const d = v < 100 ? E_DIR : AHEAD;
  return way === 'with' ? d : mul(d, -1);
}

/** 向き dir へ速さ v で打ち、地球を離れたときの、太陽に対する速度 */
const leaving = (dir: V, v: number): V => add(mul(E_DIR, V_E), dir, Math.sqrt(Math.max(0, v * v - V2 * V2)));

const radius = (zone: number, i: number): number => {
  const [a, b] = REACH[zone];
  return a * (b / a) ** (i / STEPS);
};

/** f が真になる最も小さい値を、lo から hi の間で探す */
function least(lo: number, hi: number, n: number, f: (v: number) => boolean): number {
  let a = lo,
    b = hi;
  for (let i = 0; i < n; i++) {
    const m = (a + b) / 2;
    if (f(m)) b = m;
    else a = m;
  }
  return b;
}

/** 太陽から最も離れる距離 */
function reachSun(w: V): number {
  const p = mul(E_POS, AU),
    energy = dot(w, w) / 2 - GM_S / AU;
  if (energy >= 0) return Infinity;
  const h = len(cross(p, w)),
    a = -GM_S / (2 * energy);
  return a * (1 + Math.sqrt(Math.max(0, 1 - (h * h) / (GM_S * a))));
}

/** 太陽から各距離まで上るのに必要な速さ */
const solar = (dir: V): number[] =>
  Array.from({ length: STEPS + 1 }, (_, i) => {
    const r = Math.max(radius(1, i), AU * 1.0001);
    return least(V2, 1400, 34, (v) => reachSun(leaving(dir, v)) >= r);
  });

/** 銀河系の中心から各距離まで上るのに必要な速さ。最後の値は、銀河系を離れるのに必要な速さ */
function galactic(dir: V, from: number): number[] {
  const fly = (v: number) => {
    const w = leaving(dir, v),
      s = kepler(GM_S, mul(E_POS, AU), w, { out: S_OUT, n: 2 }),
      rest = Math.sqrt(Math.max(0, dot(w, w) - (2 * GM_S) / AU));
    return galaxyPath(add(SUN_V, toGal(mul(unit(s.v[s.v.length - 1]), rest))), 6e9, 300);
  };
  /* 速さを上げながら、届いた距離を記録する */
  const log: { v: number; r: number }[] = [];
  let r = 0,
    last = 0;
  for (let v = from * 1.0005; !last; v += Math.max(v * 0.05, 1.5)) {
    const g = fly(v);
    if (g.free) {
      last = least(log[log.length - 1].v, v, 12, (m) => {
        const q = fly(m);
        if (!q.free) {
          r = Math.max(r, q.far);
          log.push({ v: m, r });
        }
        return q.free;
      });
    } else {
      r = Math.max(r, g.far);
      log.push({ v, r });
    }
  }
  const out = Array.from({ length: STEPS }, (_, i) => {
    const want = radius(2, i) / KPC,
      j = log.findIndex((q) => q.r >= want);
    if (j === 0) return from;
    if (j < 0) return log[log.length - 1].v;
    const a = log[j - 1],
      b = log[j];
    return a.v + ((b.v - a.v) * (want - a.r)) / (b.r - a.r || 1);
  });
  return [...out, last];
}

/** 坂の高さ。地球・太陽・銀河系の順に STEPS + 1 個ずつ並べる */
export function climb(way: Way): number[] {
  const earth = Array.from({ length: STEPS + 1 }, (_, i) => Math.sqrt(2 * GM_E * (1 / R_E - 1 / radius(0, i)))),
    sun = solar(heading(way, 0)),
    ahead = heading(way, 1e3),
    galaxy = galactic(ahead, solar(ahead)[STEPS]);
  /* 太陽系を離れる速さから続くように、銀河系の部分の高さを合わせる */
  const p = sun[STEPS],
    q = galaxy[0],
    end = galaxy[STEPS],
    top = galaxy[STEPS - 1],
    fit = galaxy.map((v) => p + ((Math.min(v, top) - q) * (end - p)) / (top - q));
  return [...earth, ...sun, ...fit];
}

/** 地球・太陽系・銀河系を離れるのに必要な速さ */
export const needs = (table: readonly number[]): [number, number, number] => [
  V2,
  table[2 * STEPS + 1],
  table[3 * STEPS + 2],
];
