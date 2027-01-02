import { gbDot, P, r1, TAU } from '../draw';

/* 電柱の変圧器から家へ 3 本の線が来て、そのうちの 2 本が壁のコンセントへ行く。電流は行き来し、電気スタンドが灯る */
export const loop = 3;

/** 垂れた電線の上の点。a は変圧器の端子、b は家の壁での高さ、u は 0（変圧器）〜 1（家の壁） */
const at = (a: number, b: number, u: number): [number, number] => [24 + 26 * u, a + (b - a) * u + 12 * u * (1 - u)];
const wire = (c: string, a: number, b: number): string => P(c, `M24 ${a}Q37 ${(a + b) / 2 + 6} 50 ${b}`);
const grain = (c: string, x: number, y: number): string => gbDot('hd', x, y, 2.5) + gbDot(c, x, y, 1.9);

const SHADE = 'M96.5 18H105.5L109.5 27.5H92.5Z';
const STILL =
  P('c', 'M2 45H118') +
  P('c w', 'M7.5 45V3') +
  P('c', 'M2 7H18') +
  P('c t', 'M15 7V13M21 13V9L18 7') +
  P('fs', 'M12 14.5Q12 13 18 13T24 14.5V29Q24 31 18 31T12 29Z') +
  P('c', 'M7.5 18H12M7.5 26H12') +
  P('c t', 'M16 17V27.5M20 17V27.5') +
  wire('a', 16, 21) +
  wire('c', 21.5, 26) +
  wire('b', 27, 31) +
  P('c', 'M50 45V19L83 3.5L116 19V45') +
  P('b', 'M50 31H57') +
  P('a', 'M50 21H80V31') +
  P('c', 'M50 26H76V31') +
  gbDot('fb', 57, 31, 2);
/** コンセントと、電気スタンドへのコード */
const OUTLET =
  P('c t', 'M78 40Q78 44 97 44') +
  P('fs', 'M74.5 30.5H81.5V39.5H74.5Z') +
  P('c', 'M76.7 33.5V36.5') +
  P('a', 'M79.3 33.5V36.5');

export function art(t: number): string {
  /* v は粒の位置のずれ。0 のときに粒が最も速く、電流が最大なので、明かりも最も明るい。
     座標を丸める境目で、環境ごとの Math.sin の誤差が絵に出ないように桁をそろえる */
  const v = Number(Math.sin((TAU * 2 * t) / loop).toFixed(6)),
    lit = 1 - 0.25 * v * v;
  let s = STILL;
  for (const [c, p, q, d] of [
    ['fa', 16, 21, 1],
    ['fc', 21.5, 26, -1],
  ] as const) {
    for (const k of [0.3, 0.75]) s += grain(c, ...at(p, q, k + 0.15 * v * d));
    s += grain(c, 64 + 4 * v * d, q);
  }
  return (
    s +
    OUTLET +
    `<g opacity="${r1(0.35 * lit)}">${P('fa', 'M94 27.5H108L111.5 45H90.5Z')}</g>` +
    P('c', 'M101 27.5V44M97 44.5H105') +
    P('fs', SHADE) +
    `<g opacity="${r1(0.15 + 0.85 * lit)}">${P('fa', SHADE)}</g>`
  );
}
