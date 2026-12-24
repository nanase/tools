/** 「再生の状態」の値と、図の上の案内 */
import { fixed } from '@lib/num/format';
import { $, setText } from '@lib/ui/dom';
import type { Deck } from './deck';
import { SIDE, speedAt } from './disc';
import type { Table } from './table';
import { sway } from './worklet';

/** 音の高さの違い [半音] を文にする */
export function pitchText(rate: number): string {
  const c = 12 * Math.log2(Math.max(rate, 1e-3));
  if (Math.abs(c) < 0.05) return '元の高さ';
  return `${c > 0 ? '+' : '−'}${fixed(Math.abs(c), 1)} 半音`;
}
export const timeText = (sec: number): string =>
  `${Math.floor(sec / 60)} 分 ${String(Math.floor(sec % 60)).padStart(2, '0')} 秒`;

export function showState(deck: Deck, table: Table): void {
  const { down } = table,
    r = table.scene.r * 10,
    k = Math.abs(deck.rate),
    t = deck.now();
  setText($('#rd-n'), `${fixed((k * 100) / 3, 1)} 回転/分`);
  setText($('#rd-c'), down && k > 0.05 ? pitchText(k * sway(deck.play, r, t)) : '—');
  setText($('#rd-r'), down ? `${fixed(r, 1)} mm` : '—');
  setText($('#rd-v'), down ? `${fixed((speedAt(r) * k) / 1e6, 2)} m/s` : '—');
  setText($('#rd-t'), down ? timeText(Math.max(0, SIDE - t) / (table.target || 1)) : '—');
}
