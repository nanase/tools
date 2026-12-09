import { mod, P, r1 } from '../draw';

/** 手書き文字認識の図柄: 9×9 の升目に 3 を描く順のマス・候補のバー（文字と長さ）・3×5 の数字 */
const HW_SEQ: readonly (readonly [number, number])[] = [
  [2, 1],
  [3, 0],
  [4, 0],
  [5, 0],
  [6, 1],
  [6, 2],
  [5, 3],
  [4, 4],
  [3, 4],
  [5, 4],
  [6, 5],
  [6, 6],
  [5, 7],
  [4, 8],
  [3, 8],
  [2, 8],
  [1, 7],
];

const HW_BARS: readonly (readonly [string, number])[] = [
  ['3', 48],
  ['8', 22],
  ['5', 12],
];

const HW_G3: Record<string, string> = { 3: '111001111001111', 5: '111100111001111', 8: '111101111101111' };

export const loop = 4;

/* 手書き文字認識: 升目に 3 をコマ送りで描き、右の候補のバー（3・8・5）を伸ばす。止まっている絵は描き終えた最後のコマ */
export function art(t: number): string {
  const f = t ? Math.floor(mod(t, 4) * 12) : 999,
    n = Math.min(HW_SEQ.length, f),
    p = Math.min(1, Math.max(0, Math.floor((f - HW_SEQ.length) / 1.5) / 4)),
    c = 4.2,
    x0 = 10,
    y0 = 5;
  let ink = '',
    gl = '',
    top = '',
    rest = '';
  for (let i = 0; i < n; i++) ink += `M${r1(x0 + HW_SEQ[i][0] * c)} ${r1(y0 + HW_SEQ[i][1] * c)}h${c}v${c}h-${c}Z`;
  HW_BARS.forEach(([l, w], i) => {
    const y = 6 + i * 13;
    for (let r = 0; r < 5; r++)
      for (let k = 0; k < 3; k++)
        if (HW_G3[l][r * 3 + k] === '1') gl += `M${r1(58 + k * 1.8)} ${r1(y + r * 1.8)}h1.8v1.8h-1.8Z`;
    if (!p) return;
    const d = `M68 ${y + 2}h${r1(w * p)}v5h-${r1(w * p)}Z`;
    if (i) rest += d;
    else top += d;
  });
  return P('c t', `M${x0} ${y0}h${9 * c}v${9 * c}h-${9 * c}Z`) + P('fc', ink + gl) + P('fa', top) + P('fc', rest);
}
