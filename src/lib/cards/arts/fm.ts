import { fx, P, TAU } from '../draw';

export const loop = 4;

/* 4 オペレータの FM 音源の結線図（1→2 と 3→4 の 2 組を足すアルゴリズム 4）。1 には帰還がある。
   箱の中は各オペレータの出力の波、右は 2 と 4 の和。変調の深さ I が周期的に変わると、2・4・和の形が変わる */
const box = (c: string, x: number, y: number): string =>
  `<rect class="${c}" x="${x}" y="${y}" width="23" height="15" rx="2"/>`;
export function art(t: number): string {
  const I = 1.3 + 0.8 * Math.sin((TAU * t) / loop),
    o1 = (p: number): number => Math.sin(p + 0.5 * Math.sin(p)),
    o2 = (p: number): number => Math.sin(p + I * o1(p)),
    o3 = (p: number): number => Math.sin(2 * p),
    o4 = (p: number): number => Math.sin(p + 0.8 * I * o3(p)),
    ph = (TAU * t) / 2,
    wave = (f: (p: number) => number, x: number, y: number, w: number, h: number, n: number, m: number): string =>
      fx((v) => y - h * f((TAU * n * (v - x)) / w - ph), x, x + w, m);
  return (
    P('c', 'M35.5 15V3.5H4.5V15H8.5M31.5 15H41.5M31.5 36H41.5M64.5 15H73V21M64.5 36H73V29M77 25H80.5') +
    box('b', 8.5, 7.5) +
    box('b', 8.5, 28.5) +
    box('a', 41.5, 7.5) +
    box('a', 41.5, 28.5) +
    P('b', wave(o1, 11.5, 15, 17, 4.6, 1, 20) + wave(o3, 11.5, 36, 17, 4.6, 1, 30)) +
    P('a', wave(o2, 44.5, 15, 17, 4.6, 1, 28) + wave(o4, 44.5, 36, 17, 4.6, 1, 28)) +
    '<circle class="c" cx="73" cy="25" r="4"/>' +
    P('c t', 'M71 25H75M73 23V27') +
    P(
      'a',
      wave((p) => (o2(p) + o4(p)) / 2, 82, 25, 34, 18, 2, 90),
    )
  );
}
