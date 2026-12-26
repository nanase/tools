/** 保存した条件の読み戻し。人が書き換えられ、古い版の形のこともあるので、範囲の外の値は無かったことにする */
import type { Air, Dust } from './air';
import { AIR, OZ, TAU } from './inputs';
import type { Shot } from './view';

const inside = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && v >= a && v <= b;
const DUSTS: Record<Air['planet'], readonly Dust[]> = { earth: ['haze', 'dust'], mars: ['mars'] };

/** 保存した値 → 条件。読めなければ null */
export function readShot(v: Record<string, unknown> | undefined): Shot | null {
  const a = v?.air as Record<string, unknown> | undefined;
  if (!v || !a || typeof a !== 'object') return null;
  const planet = a.planet;
  if (planet !== 'earth' && planet !== 'mars') return null;
  const dust = DUSTS[planet].find((d) => d === a.dust),
    ok =
      dust &&
      inside(a.air, AIR.min, AIR.max) &&
      inside(a.tau, TAU.min, TAU.max) &&
      inside(a.du, OZ.min, OZ.max) &&
      inside(v.sun, -90, 90) &&
      inside(v.h, 0.05, 400) &&
      inside(v.az, -1e4, 1e4) &&
      inside(v.el, -90, 90) &&
      inside(v.fov, 5, 90) &&
      inside(v.ev, -6, 6);
  if (!ok) return null;
  const { sun, h, az, el, fov, ev } = v as unknown as Shot;
  return {
    air: { planet, dust, air: a.air as number, tau: a.tau as number, du: a.du as number },
    sun,
    h,
    az,
    el,
    fov,
    ev,
    moon: v.moon === true,
  };
}
