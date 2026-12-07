import { expect } from 'vitest';
import { CARS, type CarId, type Run } from '../src/tools/vvvf/cars';
import type { Drive } from '../src/tools/vvvf/drive';
import { Inverter } from '../src/tools/vvvf/inverter';
import { FS } from './helpers/audio';

export { FS };
export const ids = Object.keys(CARS) as CarId[];
export const power = (v: number): Run => ({ v, a: 0, power: true, brake: false });

/** 音を作る。road は走行音、force は磁力の音 */
export function sound(
  id: CarId,
  r: Run,
  sec: number,
  opt: { road?: boolean; force?: boolean; rail?: number } = {},
): Float32Array {
  const inv = new Inverter(CARS[id], FS);
  inv.road = opt.road ?? false;
  inv.forceMix = opt.force ? 1 : 0;
  inv.rail = opt.rail ?? 0;
  const n = Math.floor(sec * FS),
    x = new Float32Array(n);
  for (let i = 0; i < n; i += 256) inv.render(r, x, i, Math.min(256, n - i));
  return x.subarray(Math.floor(0.2 * FS));
}
/** ハン窓を掛けた 1 点の周波数成分の大きさ */
export function amp(x: ArrayLike<number>, f: number): number {
  let re = 0,
    im = 0;
  const n = x.length;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n),
      a = (2 * Math.PI * f * i) / FS;
    re += w * x[i] * Math.cos(a);
    im -= w * x[i] * Math.sin(a);
  }
  return (4 * Math.hypot(re, im)) / n;
}
/** 範囲の中で最も強い周波数 */
export function peak(x: ArrayLike<number>, lo: number, hi: number, step = 2): number {
  let best = lo,
    v = -1;
  for (let f = lo; f <= hi; f += step) {
    const a = amp(x, f);
    if (a > v) {
      v = a;
      best = f;
    }
  }
  return best;
}
/** 自動で走らせ、条件を満たすまでの時間 [s] を返す */
export function timeUntil(d: Drive, ok: (d: Drive) => boolean, max = 200): number {
  const dt = 1 / 750;
  for (let t = 0; t < max; t += dt) {
    if (ok(d)) return t;
    d.tick(dt);
  }
  return Number.POSITIVE_INFINITY;
}

/** 切り替える前後の 20 ms ごとの山の大きさ */
export function peaks(from: boolean, r: Run, id: CarId = 'tokyu5000') {
  const inv = new Inverter(CARS[id], FS);
  inv.road = false;
  inv.rail = 0;
  inv.forceMix = from ? 1 : 0;
  const n = FS * 2,
    L = new Float32Array(n),
    R = new Float32Array(n),
    at = FS,
    win = FS / 50;
  for (let i = 0; i < n; i += 128) {
    if (i === at) inv.forceMix = from ? 0 : 1;
    inv.render(r, L, i, Math.min(128, n - i), R);
  }
  const peak = (a: number, b: number) => {
    let p = 0;
    for (let i = a; i < b; i++) p = Math.max(p, Math.abs(L[i]));
    return p;
  };
  return {
    before: peak(at - 10 * win, at),
    during: peak(at, at + 15 * win),
    after: peak(at + 25 * win, at + 35 * win),
  };
}

/** 音源を切り替えても、どの車種・走り方でも破裂音も無音の間もない */
export function expectSmoothSwitch(from: boolean): void {
  for (const id of ids)
    for (const r of [power(5), power(40), power(70), { v: 40, a: -3, power: false, brake: true }]) {
      const p = peaks(from, r, id);
      expect(p.during).toBeLessThan(Math.max(p.before, p.after) * 1.5);
      /* 切り替えたあとも、すぐ同じくらいの大きさで鳴る */
      expect(p.after).toBeGreaterThan(p.before * 0.2);
    }
}
