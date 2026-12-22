/** 温度の色。図の軌跡・点と、結晶の「温度の色」で同じ色を使う */
import { clamp } from '@lib/num/clamp';
import type { Moment } from './grower';
import type { RGB } from './ice-gl';
import { AGE_MAX } from './limb';

const STOPS: readonly (readonly [t: number, ...rgb: [number, number, number]])[] = [
  [0, 255, 158, 94],
  [-5, 255, 214, 120],
  [-10, 150, 230, 160],
  [-15, 70, 214, 236],
  [-18, 84, 128, 255],
  [-25, 150, 104, 250],
  [-35, 226, 120, 214],
];

/** 温度 [°C] の色（0〜255） */
export function tempColor(t: number): RGB {
  let i = 0;
  while (i < STOPS.length - 2 && t < STOPS[i + 1][0]) i++;
  const [ta, ...a] = STOPS[i],
    [tb, ...b] = STOPS[i + 1],
    k = clamp((t - ta) / (tb - ta), 0, 1),
    mix = (j: number): number => Math.round(a[j] + (b[j] - a[j]) * k);
  return [mix(0), mix(1), mix(2)];
}

export const tempCss = (t: number): string => `rgb(${tempColor(t).join(' ')})`;

/** 凍った順の番号（255 段に縮めたもの）ごとの、そのときの温度の色（RGBA） */
export function stampColors(history: readonly Moment[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(256 * 4),
    last = history.length - 1;
  for (let i = 0; i < 256; i++) {
    const m = history[Math.min(last, Math.round((i / 255) * AGE_MAX))];
    out.set([...tempColor(m.t), 255], i * 4);
  }
  return out;
}
