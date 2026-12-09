/**
 * 大きな衛星の状態（惑星の前・裏・影）と、描くときの明るさ
 */
import { dot, len, sub } from '../../astro/vec';
import type { Geo, PlanetModel } from '../ephem';
import { limb, planetShadow, sunHidden, toEarth } from '../events';
import type { MoonLook } from '../view';

/** 衛星の状態 */
export interface MoonStatus {
  /** 惑星の前 */
  tr: boolean;
  /** 惑星の裏 */
  oc: boolean;
  /** 影が惑星に */
  sh: boolean;
  /** 惑星の影の中 */
  ec: boolean;
}

/** 衛星 k の状態 */
export function moonState(M: PlanetModel, g: Geo, k: number): MoonStatus {
  const m = g.moons[k];
  const [o, fo] = limb(g, M.re, M.rp, m, toEarth(g));
  const [s, fs] = limb(g, M.re, M.rp, m, g.s);
  return { tr: o < 0 && fo, oc: o < 0 && !fo, sh: s < 0 && fs, ec: s < 0 && !fs };
}

/** 衛星の明るさ: 惑星の影と、ほかの衛星の影（中心で見積もる） */
export function moonLooks(
  M: PlanetModel,
  moons: readonly { r: number; rgb: [number, number, number] }[],
  g: Geo,
): MoonLook[] {
  const ts = 695700 / (g.r * 149597870.7);
  return moons.map((m, k) => {
    let lit = 1 - planetShadow(g, M.re, M.rp, k);
    for (let i = 0; i < moons.length; i++) {
      if (i === k) continue;
      const d = sub(g.moons[i], g.moons[k]);
      const L = dot(d, g.s);
      if (L <= 0) continue;
      const perp = len(sub(d, [L * g.s[0], L * g.s[1], L * g.s[2]]));
      lit *= 1 - sunHidden(ts, moons[i].r / L, perp / L);
    }
    return { r: m.r, rgb: m.rgb, lit };
  });
}
