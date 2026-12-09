/** 式の構文解析のページの音。記録のコマから鳴らす音の高さを決める */

import type { LexFrame } from './lex';
import type { Trace } from './model';
import type { Frame } from './rec';

/** 音の高さの段: ペンタトニックの音階の番号 → 半音の数 */
const PENTA = [0, 2, 4, 7, 9];
export const semiOf = (deg: number): number => {
  const d = Math.max(0, Math.min(20, deg));
  return 12 * Math.floor(d / 5) + PENTA[d % 5];
};
/** 音の値の上限（lib の freqOf で 1 刻みが半音になる） */
export const TONE_VM = 49;
const toneOf = (deg: number): number => semiOf(deg) + 1;

/** 木の中の深さ（根が 0） */
function depthIn(tr: Trace, id: number): number {
  const up = new Map<number, number>();
  for (const n of tr.nodes) for (const k of n.kids) up.set(k, n.id);
  let d = 0,
    q = id;
  while (up.has(q)) {
    q = up.get(q) as number;
    d++;
  }
  return d;
}
/** 構文解析の 1 コマの音: スタックが深いほど高い。比較は 2 音、木に足すと下がる 2 音、戻ると低い音 */
export function parseTones(f: Frame): number[] {
  if (f.bad != null) return [toneOf(0), toneOf(0)];
  if (f.backed) return [toneOf(0)];
  const d = f.stk.length;
  if (f.r.length === 2) return [toneOf(d), toneOf(d + 1)];
  if (f.mk != null) return [toneOf(d + 2), toneOf(d)];
  return [toneOf(d)];
}
/** 字句解析の 1 コマの音: 右へ読むほど高い。できた字句の位置で鳴らす */
export const lexTones = (f: LexFrame, len: number): number[] => {
  if (f.bad) return [toneOf(0), toneOf(0)];
  if (f.hot < 0 || len < 1) return [];
  return [toneOf(Math.round((f.cj / len) * 10) + 4)];
};
/** 計算の 1 コマの音: 木の深い所ほど高い。根に近づくほど下がる */
export function calcTones(tr: Trace, f: Frame): number[] {
  if (f.hot == null) return [];
  const d = depthIn(tr, f.hot);
  return [toneOf(d * 2 + 4), toneOf(d * 2 + 6)];
}
