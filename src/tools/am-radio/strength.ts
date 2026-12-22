/**
 * 受ける電波の強さの図の数。再生と同じ揺らぎの式（Fade、同じ種）で、ある時刻の経路ごとの強さを求める。DOM に依存しない
 */
import { pattern } from './antenna';
import { Fade } from './fade';
import { MAX_INTF, MAX_PATHS } from './link';
import { mix, SEED } from './random';
import type { Solved } from './setup';

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-9));

/* Link と同じ種の揺らぎ。経路ごと・混信の局ごと */
const FADE_PATH = Array.from({ length: MAX_PATHS }, (_, k) => new Fade(mix(SEED >>> 0, k + 1)));
const FADE_INTF = Array.from({ length: MAX_INTF }, (_, k) => new Fade(mix(SEED >>> 0, k + 101)));

/** ある時刻の強さ [dBµV/m] */
export interface Strength {
  /** 経路を合わせた A 局の強さ */
  tot: number;
  /** 経路ごとの強さ */
  each: number[];
  /** 混信の局ごとの強さ。切った局は null */
  it: (number | null)[];
}

/** 揺らぎの時刻 t [s] の、受信機の所の強さを返す（建物とアンテナを含む） */
export function strength(r: Solved, t: number): Strength {
  const p = r.params,
    g = [0, 0],
    wall = 10 ** (-(p.wall || 0) / 20),
    gd = wall * pattern(p.ant, p.deg);
  let cr = 0,
    ci = 0;
  const each: number[] = [];
  p.paths.forEach((c, k) => {
    FADE_PATH[k].at(t, c, g);
    cr += g[0];
    ci += g[1];
    each.push(p.e0 + db(Math.hypot(g[0], g[1]) * gd));
  });
  const it = p.intf.map((c, k) => {
    if (!(c.a > 0)) return null;
    FADE_INTF[k].at(t, c, g);
    return p.e0 + db(Math.hypot(g[0], g[1]) * wall * pattern(p.ant, c.deg));
  });
  return { tot: p.e0 + db(Math.hypot(cr, ci) * gd), each, it };
}

/**
 * 図の物差しへの足し分 [dB] を返す。図は上の数値の電界強度と同じ「建物の外・A 局の向きのアンテナの利得を戻した」物差しで描く。
 * strength は受信機の所の値（建物とアンテナ込み）なので、建物の損失と A 局の向きのアンテナの利得の分を足し戻す。
 * 混信の局と雑音も同じだけ足すので、線どうしの差（受信機の所での比）は変わらない
 */
export const fdOff = (r: Solved): number => (r.params.wall || 0) - db(pattern(r.params.ant, r.params.deg));

/** strength を図の物差しに直して返す */
export function strengthOut(r: Solved, t: number): Strength {
  const s = strength(r, t),
    o = fdOff(r);
  return { tot: s.tot + o, each: s.each.map((v) => v + o), it: s.it.map((v) => (v === null ? null : v + o)) };
}

/** 図の縦の範囲 [dBµV/m] と、雑音の高さ */
export interface FdRange {
  lo: number;
  hi: number;
  /** 信号の側から見た雑音（Solved の nEff。家電・雷・同調のずれも含み、線と同じ物差し） */
  nz: number;
}

/** 揺らぎの時刻 tn [s] の前後 60 s の強さから、図の縦の範囲を決めて返す（10 dB 刻み、30 dB 以上、70 dB まで） */
export function fdRange(r: Solved, tn: number): FdRange {
  let mn = 1e9,
    mx = -1e9;
  for (let t = tn - 60; t < tn + 60; t += 0.5) {
    const s = strengthOut(r, t);
    mn = Math.min(mn, s.tot);
    mx = Math.max(mx, s.tot, ...s.it.filter((v): v is number => v !== null));
  }
  const nz = r.nEff;
  mn = Math.min(mn, nz);
  const lo = Math.floor((Math.max(mn, mx - 70) - 5) / 10) * 10,
    hi = Math.max(lo + 30, Math.ceil((mx + 5) / 10) * 10);
  return { lo, hi, nz };
}

/** 縦の目盛りの値を返す（10 dB か 20 dB の等間隔） */
export function fdTicks({ lo, hi }: FdRange): number[] {
  const step = hi - lo > 50 ? 20 : 10,
    v: number[] = [];
  for (let x = Math.ceil((lo + 1) / step) * step; x < hi; x += step) v.push(x);
  return v;
}

/**
 * 景色の空間波の線に足す、いまの強さの平均からのずれ [dB] を返す（−30〜+8）。paths[k] は A 局の経路 k、intf[k] は混信の局 k。
 * 平均は経路の振幅（建物とアンテナを含む）。経路や局がなければ 0
 */
export function deviations(r: Solved, s: Strength): { paths: number[]; intf: number[] } {
  const p = r.params,
    wall = 10 ** (-(p.wall || 0) / 20),
    gdd = wall * pattern(p.ant, p.deg);
  return {
    paths: p.paths.map((c, k) => (c.a > 0 ? clamp(s.each[k] - (p.e0 + db(c.a * gdd)), -30, 8) : 0)),
    intf: p.intf.map((c, k) => {
      const v = s.it[k];
      return c.a > 0 && v !== null ? clamp(v - (p.e0 + db(c.a * wall * pattern(p.ant, c.deg))), -30, 8) : 0;
    }),
  };
}
