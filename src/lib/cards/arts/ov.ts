import { gbDot, P, r1, TAU } from '../draw';

/* 電柱の変圧器から 3 本の線が家の分電盤に届き、そのうちの 2 本がコンセントへ行く。電流は行き来し、電気スタンドが灯る */
export const loop = 3;

/** 垂れた電線の上の点。y は変圧器の端子の高さ、u は 0（変圧器）〜 1（分電盤） */
const at = (y: number, u: number): [number, number] => [26 + 28 * u, y + 2 * u + 16 * u * (1 - u)];
const wire = (c: string, y: number): string => P(c, `M26 ${y}Q40 ${y + 9} 54 ${y + 2}`);

const STILL =
  P('c', 'M4 45H116M9 45V4M4 8H20') +
  P('c t', 'M6 8V5M17 8V13M13.5 8V5') +
  P('fs', 'M12 13H26V28Q26 30 24 30H14Q12 30 12 28Z') +
  P('c', 'M9 17H12M9 26H12') +
  P('c t', 'M17 17V26M21 17V26') +
  P('c', 'M57 45V19L86 4L115 19V45');

export function art(t: number): string {
  const a = (TAU * 2 * t) / loop,
    v = Math.sin(a);
  let s =
    `${STILL}<g opacity="${r1(0.3 + 0.2 * Math.cos(a) ** 2)}">${P('fa', 'M95.5 45L98.5 31H107.5L110.5 45Z')}</g>` +
    wire('a', 15) +
    wire('c', 20) +
    wire('b', 25) +
    P('a', 'M62 17H83V22') +
    P('c', 'M62 21.5H75V24') +
    P('fs', 'M53 13H62V31H53Z') +
    P('c w', 'M57.5 18V25');
  for (const [c, y, d] of [
    ['fa', 15, 1],
    ['fc', 20, -1],
  ] as const)
    for (const k of [0.28, 0.7]) {
      const [x, h] = at(y, k + 0.17 * v * d);
      s += gbDot('hd', x, h, 2.6) + gbDot(c, x, h, 2);
    }
  return (
    s +
    P('fs', 'M69 22H89V41H69Z') +
    P('c', 'M75.5 27.5V35.5M82.5 28.5V34.5') +
    P('c t', 'M79 41Q82 43.5 102 43') +
    P('c', 'M103 31V44M99 44.5H107') +
    P('fa', 'M99.5 22H106.5L110 31H96Z')
  );
}
