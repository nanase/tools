import { fx, gbDot, mod, P, r1, TAU } from '../draw';

export const loop = 4;

/* AM ラジオ: 変調度 75 % の単音を送る。搬送波は山と谷が見えるよう音の 5 倍の周波数に縮めた。
   上側の包絡線から直流分を除いた音に合わせて、受信機の右の弧が揺れる */
export function art(t: number): string {
  const u = mod(t, loop) / loop,
    phase = (x: number): number => TAU * ((x - 37.5) / 40 - u),
    amplitude = (x: number): number => 8 + 6 * Math.cos(phase(x)),
    signal = (x: number): number => amplitude(x) * Math.cos(5 * phase(x)),
    audio = Math.cos(phase(87.5));

  return (
    P('c', 'M3 43H117') +
    P('c', 'M10 43L15 9L20 43') +
    P('c t', 'M13.2 20H16.8M12 28H18M11 35H19M13.2 20L18 28L11 35M16.8 20L12 28L19 35') +
    P('b', 'M19 6Q22 9 19 12M22 4Q26 9 22 14') +
    P(
      'b',
      fx((x) => 21 - signal(x), 27.5, 87.5, 180),
    ) +
    P(
      'a',
      fx((x) => 21 + amplitude(x), 27.5, 87.5, 40),
    ) +
    P(
      'a',
      fx((x) => 21 - amplitude(x), 27.5, 87.5, 40),
    ) +
    P('hd', 'M91 33.5h15v9h-15Z') +
    P('c', 'M92 34.5h13v8h-13ZM94 34.5l-3 -5.5') +
    gbDot('ka', 101, 38.5, 2.2) +
    P('a', 'M108.5 34Q111.7 37 108.5 40M111.9 32Q115.1 36.5 111.9 41', ` transform="translate(${r1(audio)} 0)"`)
  );
}
