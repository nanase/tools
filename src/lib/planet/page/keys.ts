/**
 * 主な日時（#keys）: 押すとその日時へ移るボタンの並び。木星と土星の衝を探す
 */
import { $ } from '../../ui/dom';
import type { Ephem } from '../ephem';
import type { PageClock } from './clock';
import { wrap180 } from './format';

/** ボタンを押すと、そのボタンの日時（data-j）へ移る */
export function bindKeys(clock: PageClock): void {
  $('#keys').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.chip');
    if (!b) return;
    if (b.dataset.j) clock.setJd(Number(b.dataset.j));
  });
}

/** ボタンの並びを書き換える。前と同じなら触らない */
export function showKeys(html: string): void {
  const el = $('#keys');
  if (el.dataset.h !== html) {
    el.innerHTML = html;
    el.dataset.h = html;
  }
}

/** from より後の衝（地心の離角が 180°） */
export function opposition(E: Ephem, from: number): number {
  const f = (t: number) => wrap180(E.slow(t).elong - 180);
  let a = from,
    fa = f(a);
  for (let k = 0; k < 420; k += 2) {
    const b = from + k + 2,
      fb = f(b);
    if (fa < 0 !== fb < 0 && Math.abs(fb - fa) < 30) {
      let lo = a,
        hi = b;
      for (let i = 0; i < 30; i++) {
        const m = (lo + hi) / 2;
        if (f(m) < 0 === fa < 0) lo = m;
        else hi = m;
      }
      return (lo + hi) / 2;
    }
    a = b;
    fa = fb;
  }
  return from + 400;
}
