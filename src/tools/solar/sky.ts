/** 地球から見た姿の視野に重ねる空の色（「空の明るさ」が入のとき） */
import { mix, type RGB, smooth } from './blend';
import type { Look } from './model';

const NIGHT: RGB = [7, 10, 20];
const DUSK: RGB = [84, 54, 56];
const DAWN: RGB = [34, 62, 96];
const DAY: RGB = [58, 90, 124];

/** 空の色。太陽に近いほど昼の空に近づき、離れると夕方か明け方から夜の色になる（角度は見た目の目安） */
export function skyOf(L: Look): string {
  const twilight = L.st.geo.elong < 180 ? DUSK : DAWN;
  const dark = mix(twilight, NIGHT, smooth(100, 126, L.elong));
  return `rgb(${mix(dark, DAY, 1 - smooth(9, 21, L.elong))
    .map(Math.round)
    .join(' ')})`;
}
