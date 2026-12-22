/** 雪の結晶: 斜めから見た樹枝状の結晶が、六角の板から育つ */
import { clamp } from '../../num/clamp';
import { mod, P, TAU } from '../draw';
import { arms, hexagon, place, type Side } from '../shared/snow-card';

const SIDES: readonly Side[] = [
  [0.4, 0.24],
  [0.6, 0.28],
  [0.8, 0.15],
];
const M = place(60, 23.4, 38, 22, TAU / 24),
  /** 板の下の面。厚みの分だけ下へずらす */
  LOW = place(60, 25.4, 38, 22, TAU / 24);

export const loop = 5;

/* 斜めから見た樹枝状の結晶。六角の板の角から 6 本の枝が伸び、枝から横枝が出る。
   止まっているときは育ち切った形。動かすと消えて、板から育ち直す */
export function art(t: number): string {
  const u = mod(t, loop),
    fade = clamp((u - 0.5) / 0.4, 0, 1),
    k = u < 0.9 ? 1 : clamp((u - 0.9) / 3.6, 0, 1),
    r = 0.18 * clamp(k / 0.2, 0.12, 1),
    tip = 0.2 + 0.8 * clamp((k - 0.17) / 0.83, 0, 1),
    s =
      P('b', arms(M, 0.18, tip, SIDES)) +
      P('hd', hexagon(LOW, r)) +
      P('a', hexagon(LOW, r)) +
      P('hd', hexagon(M, r)) +
      P('fb', hexagon(M, r), ' opacity=".28"') +
      P('a', hexagon(M, r));
  return u > 0.5 && u < 0.9 ? `<g opacity="${Math.round((1 - fade) * 100) / 100}">${s}</g>` : s;
}
