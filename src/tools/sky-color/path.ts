/** 太陽の光が空気の中を通る道すじ（DOM に依存しない）。惑星の図と断面図が同じ点の列を描く */
import { column, type Opt, phaseR, straight } from './air';
import { direct } from './scatter';
import { lum, N, type Spec, toRgb } from './spectrum';
import { graze, RAD, type Shot, SPACE, sky } from './view';

/** 図に描く空気の上端 [km]。これより上の空気は 0.1 % に満たない */
export const TOP = 60;
/** 太陽がこの高さより低ければ、足もとには光が直接届かない [°] */
export const DARK = -0.4;
/** 沈んだ太陽の光のうち、図に描く 2 本が目の真上を通る高さ [km]。低いほうは分子、高いほうはオゾンが多い */
export const OVER = { low: 12, high: 38 } as const;

export interface Pt {
  /** 横（太陽の側が正）と、地面からの縦 [km]。原点は立つ場所 */
  x: number;
  y: number;
  /** ここまでに残った光と、ここで散らばる光 */
  T: Spec;
  s: Spec;
  /** 散らばる光の明るさ */
  k: number;
}
export interface Path {
  /** 遠いほうから近いほうへ並ぶ点 */
  pts: Pt[];
  /** 通る空気の量（目の真上にある海面からの空気を 1 とする）。光が届かないときは null */
  mass: number | null;
}

/** 断面の 1 点。y は惑星の中心から測り、along は太陽の向きへの成分 */
function point(o: Opt, x: number, y: number, along: number): Pt | null {
  const { R, hr, hm } = o.c,
    r = Math.hypot(x, y),
    h = Math.max(0, r - R),
    c = column(o.c, r, along / r),
    T = new Float64Array(N),
    s = new Float64Array(N);
  if (!c) return null;
  for (let i = 0; i < N; i++) {
    T[i] = straight(o, c, i);
    s[i] =
      T[i] * ((o.r[i] * Math.exp(-h / hr) * phaseR(0) * 4 * Math.PI) / hr + (o.m[i] * o.w[i] * Math.exp(-h / hm)) / hm);
  }
  return { x, y: y - R, T, s, k: lum(toRgb(s)) };
}

/** 太陽の高さ sun [°] の光の道すじ。沈んだ後は、目の真上の高さ over [km] を通る光 */
export function path(s: Shot, sun = s.sun, over: number = OVER.low, n = 90): Path {
  const { o } = sky(s.air),
    { R } = o.c,
    pts: Pt[] = [],
    add = (v: Pt | null): void => {
      if (v) pts.push(v);
    };
  if (s.h > SPACE && sun === s.sun) {
    /* 空気をかすめて宇宙へ抜ける光。いちばん低い所を原点にする */
    const g = graze(s);
    if (g && g.low > 0) {
      const L = Math.sqrt(Math.max(0, (R + TOP) ** 2 - (R + g.low) ** 2));
      for (let i = 0; i <= n; i++) {
        const x = L * (1 - (2 * i) / n);
        add(point(o, x, R + g.low, x));
      }
    }
    return { pts, mass: g ? (direct(o, g.h, g.mu)?.col[0] ?? null) : null };
  }
  const e = sun * RAD,
    h = sun < DARK ? (R + over) / Math.cos(e) - R : Math.min(s.h, OVER.low),
    r = R + h,
    mu = Math.sin(e),
    b = r * mu,
    q = b * b - r * r + (R + TOP) ** 2;
  /* 点は目の近くほど細かくとる */
  if (q > 0) {
    const far = -b + Math.sqrt(q);
    for (let i = 0; i <= n; i++) {
      const d = far * (1 - i / n) ** 1.5;
      add(point(o, d * Math.cos(e), r + d * mu, d + b));
    }
  }
  return { pts, mass: direct(o, s.h, mu)?.col[0] ?? null };
}
