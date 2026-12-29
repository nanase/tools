import { ease, gbDot, mod, P, r1 } from '../draw';

export const loop = 4;

const BODY =
  'M-15 0Q-15 -2 -12 -4.5Q-10 -6 -7 -5.5L-4 -4.5H4L7 -5.5Q10 -6 12 -4.5Q15 -2 15 0Q15 2 12 4.5Q10 6 7 5.5L4 4.5H-4L-7 5.5Q-10 6 -12 4.5Q-15 2 -15 0Z';

/** 茶・黒・赤・金の 1 kΩ の抵抗器 */
const resistor = (x: number): string =>
  `<g transform="translate(${x} 24) scale(.9 .94)">` +
  P('w1', BODY) +
  P('ka', 'M-11 -5H-8V5H-11Z') +
  P('pd', 'M-11 -5H-8V5H-11Z', ' opacity=".58"') +
  P('pd', 'M-6 -4.8H-3V4.8H-6Z') +
  P('fr', 'M-1 -4.5H2V4.5H-1Z') +
  P('fa', 'M8 -5.5H11V5.5H8Z') +
  P('pd', 'M-14 1.5Q0 3 14 1.5L11 5H7L4 4.5H-4L-8 5.5L-12 4Z', ' opacity=".22"') +
  P('pl', 'M-13 -1.5Q0 -4 13 -1.5H-13Z', ' opacity=".35"') +
  P('c t', BODY) +
  '</g>';

/** 横に寝かせた乾電池。左が正極 */
const CELL = 'M55 2H90C94 2 94 14 90 14H55C51 14 51 2 55 2Z';

const battery =
  /* 正極の突起 */
  P('sk', 'M49 5H55V11H49Z') +
  P('c t', 'M49 5H55V11H49Z') +
  /* 黄土色の外装と負極側の暗い外装 */
  P('sn', CELL) +
  P('pd', 'M79 2H90C94 2 94 14 90 14H79C76 14 76 2 79 2Z') +
  /* 両端の銀色の金具 */
  P('sk', 'M55 2C51 2 51 14 55 14H57C53 14 53 2 57 2ZM89 2C86 2 86 14 89 14H90C94 14 94 2 90 2Z') +
  P('pd', 'M53 9Q72 12 93 9Q93 14 90 14H55Q53 14 53 9Z', ' opacity=".32"') +
  P('pl', 'M54 5Q71 3 92 5L92 6H54Z', ' opacity=".32"') +
  P('c t', CELL);

export const art = (t: number): string => {
  const u = mod(t + 1, loop) - 1,
    on = u < 1,
    lift = ease((1.15 - Math.abs(u - 2)) * 2),
    x = r1(60 + 8 * lift),
    y = r1(24 + 16 * lift),
    pitch = 20,
    /* 導線をつないだ間は合成抵抗が半分、電流が 2 倍 */
    shift = Number((pitch / 2 + (100 / 3) * (u + Math.min(u, 1))).toFixed(6));

  let dots = '';

  /** 導線の上を進む粒。start は左の接点から測った道のり */
  const wire = (a: number, b: number, c: number, d: number, start: number): void => {
    const len = Math.hypot(c - a, d - b);
    for (let s = mod(shift - start, pitch); s < len; s += pitch) {
      const px = a + ((c - a) * s) / len,
        py = b + ((d - b) * s) / len;
      dots += gbDot('hd', px, py, 2.9) + gbDot('fa', px, py, 2.1);
    }
  };

  wire(72, 8, 28, 8, -64);
  wire(28, 8, 16, 24, -20);

  /* 迂回路と抵抗器を通る道の長さの差は、粒 2 個分 */
  if (on) {
    wire(16, 24, 4, 40, 0);
    wire(4, 40, 48, 40, 20);
    wire(48, 40, 60, 24, 64);
  } else {
    wire(16, 24, 60, 24, 0);
  }

  wire(60, 24, 104, 24, 44);
  wire(104, 24, 116, 8, 88);
  wire(116, 8, 72, 8, 108);

  const middle = 'M38 24H82';

  return (
    /* 高い電圧は青、低い電圧は灰。中間の電圧は両色を重ねる */
    P('b t', 'M72 8H28L16 24H38') +
    P('c t', 'M82 24H104L116 8H72') +
    P('c t', middle) +
    P('b t', middle, on ? '' : ' opacity=".35"') +
    P('b', `M16 24L4 40H48L${x} ${y}`) +
    dots +
    gbDot('fb', 16, 24, 3.1) +
    gbDot('fs', 60, 24, 3) +
    gbDot('fb', x, y, 2.4) +
    resistor(38) +
    resistor(82) +
    battery
  );
};
