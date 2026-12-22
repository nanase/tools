/** 図の色。図は配色の設定によらず夜の景色なので、色も固定する。CSS の凡例は style.css の --dop-* が同じ値を持つ */

export type RGB = [r: number, g: number, b: number];

/** #rrggbb を 0〜1 の 3 つの数にする */
export function hex(h: string): RGB {
  const n = Number.parseInt(h.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const HIGH = '#62a4ff',
  LOW = '#ff9440',
  SAME = '#9aa7b2',
  CONE = '#f2c230',
  SKY = '#0a0f1c',
  PANEL = '#0d1424',
  EDGE = '#26314a',
  GRID = '#1b2539',
  INK = '#e6e8e4',
  INK2 = '#aab3b8';

const high = hex(HIGH),
  low = hex(LOW),
  same = hex(SAME);

/** 元の音より低い（−1）〜同じ（0）〜高い（1）の色 */
export function pitchRGB(k: number): RGB {
  const a = Math.min(1, Math.abs(k)) ** 0.7,
    to = k > 0 ? high : low;
  return [0, 1, 2].map((i) => same[i] + (to[i] - same[i]) * a) as RGB;
}
export const pitchCss = (k: number, alpha = 1): string =>
  `rgb(${pitchRGB(k)
    .map((v) => Math.round(v * 255))
    .join(' ')} / ${alpha})`;

/** 聞こえる周波数の比から、元の音より高い（1）・同じ（0）・低い（−1） */
export function pitchSign(ratio: number): -1 | 0 | 1 {
  const q = Math.abs(ratio);
  return q > 1.0015 ? 1 : q < 0.9985 ? -1 : 0;
}
