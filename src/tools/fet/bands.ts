/** ゲート側の電源電圧の欄を、遮断領域・飽和領域・線形領域の 3 色で塗る。今の値は三角の印だけで示し、領域の範囲は読み上げに入れる */
import { posOf } from '@lib/ui/param-core';
import type { Mode } from './mos';

export const MODES: Record<Mode, string> = { off: '遮断領域', sat: '飽和領域', lin: '線形領域' };
/** 値の並びの、同じ領域が続く範囲 */
export interface Span {
  from: number;
  to: number;
  mode: Mode;
}
export function spans(list: readonly number[], mode: (v: number) => Mode): Span[] {
  const out: Span[] = [];
  for (const v of list) {
    const m = mode(v),
      last = out.at(-1);
    if (last?.mode === m) last.to = v;
    else out.push({ from: v, to: v, mode: m });
  }
  return out;
}
/** 範囲ごとの色を並べた背景。隣の範囲との中央で色を切り替える */
export function gradient(list: readonly number[], ss: readonly Span[]): string {
  const at = (v: number): number => posOf(list, (y) => y, v) * 100,
    edge = (k: number): string => {
      if (k === 0) return '0%';
      return k === ss.length ? '100%' : `${((at(ss[k - 1].to) + at(ss[k].from)) / 2).toFixed(2)}%`;
    };
  return `linear-gradient(90deg,${ss.map((s, k) => `var(--fet-${s.mode}) ${edge(k)} ${edge(k + 1)}`).join()})`;
}

let key = '',
  kept: Span[] = [];
/** 欄 sc を塗る。which が前と同じ間は計算し直さない。読み上げの文は値が変わるたびに戻るので、そのたびに呼ぶ */
export function paint(
  sc: HTMLElement,
  which: string,
  list: readonly number[],
  v: number,
  mode: (v: number) => Mode,
): void {
  if (key !== which) {
    key = which;
    kept = spans(list, mode);
    sc.style.setProperty('--fet-zone', gradient(list, kept));
    sc.classList.add('fet-sc');
  }
  const m = mode(v),
    s = kept.find((q) => q.mode === m),
    now = (sc.getAttribute('aria-valuetext') ?? '').split('、')[0],
    say = `${now}、${MODES[m]}${s ? `（${s.from}〜${s.to} V）` : ''}`;
  if (sc.getAttribute('aria-valuetext') !== say) sc.setAttribute('aria-valuetext', say);
}
