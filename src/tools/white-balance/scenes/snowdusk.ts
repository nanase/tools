/* 雪の夕暮れ: 光 1 は青空、光 2 は夕日。雪原を斜めに横切る影の内外で白を比べる */
import type { Scene } from '../scene';
import { surface } from './surface';

const clamp = (v: number) => Math.max(0, Math.min(1, v));

export const SCENE: Scene = {
  id: 'snowdusk',
  name: '雪の夕暮れ',
  pick: [566, 328],
  refs: [
    [335, 393, '日陰の雪'],
    [566, 328, '日なたの雪'],
  ],
  lights: ['shadow', 'candle'],
  emit: { sun: 1 },
  ...surface('snowdusk', { snow: 0.9, sun: 0.5 }, 0, (m, x, y, l, r) => {
    if ((x - 653) ** 2 + (y - 146) ** 2 < 18 ** 2 && l > 248) return m.sun;
    if (y > 226 && r < 10) return m.snow;
    return undefined;
  }),
  w(x, y) {
    // 地平線の上では夕日の周りだけが赤くなる。
    const glow = Math.exp(-(((x - 653) / 125) ** 2 + ((y - 146) / 73) ** 2));
    const ground = clamp((y - 202) / 24);
    const edge = 232 + 0.23 * x + 0.00029 * x * x;
    const lit = clamp((edge - y + 12) / 24);
    // 雪だるまの右縁には夕日が回り込む。
    const rim = clamp((x - 218 - 0.24 * (y - 200)) / 34) + clamp((118 - x) / 24);
    const sun = (1 - ground) * glow + ground * 0.52 * lit * rim;
    return [1 - sun, sun];
  },
};
