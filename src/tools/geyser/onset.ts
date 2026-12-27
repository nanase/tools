/**
 * 噴き始める瞬間の場面。時間を止めて、しぶきで重しが減り、沸点が下がり、下の水が一斉に沸くまでを順に見せる。
 * 沸点と水面は、モデルが保存した記録（Onset）の 3 つの時点の間を補う
 */
import { clamp } from '@lib/num/clamp';
import { NECK } from './conduit';
import type { Geyser, Moment, Onset } from './model';

/** 場面の長さと、2 つめ・3 つめの段の始まり [s] */
export const ONSET_S = 10.4;
export const SECOND = 2.6;
const THIRD = 6;
/** 段ごとの短い説明 */
const STAGES = ['しぶきで重しが減った', '沸点が下がり、沸き始める', '一斉に沸いて噴き上がる'] as const;
export const onsetTitle = (s: number): string => STAGES[s < SECOND ? 0 : s < THIRD ? 1 : 2];

const ease = (v: number): number => {
  const u = clamp(v, 0, 1);
  return u * u * (3 - 2 * u);
};
const mix = (a: Float32Array, b: Float32Array, k: number): Float32Array => a.map((v, i) => v + (b[i] - v) * k);

/** 場面の s 秒めの、縦穴の中 */
export function onsetMoment(g: Geyser, e: Onset, s: number): Moment {
  const drop = ease((s - 0.3) / 0.8),
    ease1 = ease((s - SECOND - 0.5) / 1.2),
    burst = ease((s - THIRD - 0.3) / 1.8),
    boil = burst > 0 ? mix(e.boil, e.boilBare, burst) : mix(e.boilBefore, e.boil, ease1),
    empty = NECK - 0.02;
  return {
    c: g.c,
    n: g.n,
    dz: g.dz,
    depth: g.depth,
    temp: e.temp,
    boil,
    bubbles: e.temp.map((t, i) => clamp((t - boil[i]) * 0.3 * burst, 0, 0.8)),
    fill: e.fill,
    phase: 'pre',
    level: burst > 0 ? e.level + (empty - e.level) * burst : e.levelBefore + (e.level - e.levelBefore) * drop,
    upperTemp: 93,
    lift: 0,
    steam: 0.05,
    inflow: 0,
    height: 0,
    t: g.t,
    splashAt: g.splashAt,
    slugAt: g.slugAt,
  };
}

/** 場面の段ごとの説明。沸点を最も上回る深さの値を引く */
export function onsetWords(g: Geyser, e: Onset, s: number): string {
  if (s < SECOND) return 'しぶきで重しの水が減り、水面が黄色の線より下がる';
  let k = 0;
  for (let i = 1; i < g.n; i++) if (g.depth[i] > 12 && e.temp[i] - e.boil[i] > e.temp[k] - e.boil[k]) k = i;
  const deg = (v: number): string => `${v.toFixed(1)} °C`;
  return s < THIRD
    ? `重しが減り、深さ ${Math.round(g.depth[k])} m の沸点が ${deg(e.boilBefore[k])} から ${deg(e.boil[k])} に下がる。水は ${deg(e.temp[k])} なので沸き始める`
    : `泡が残りの重しも押し出し、沸点は ${deg(e.boilBare[k])} まで下がる。下の水が一斉に沸いて噴き上がる`;
}
