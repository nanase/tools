/** 計算結果の欄 */
import { $, setText } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { FRAME, gapAt, type Run } from './sim';
import { type Events, events, stages } from './stages';

const BLOCKED = 'ジャックが抜けず、ハンマーは弦に押し付けられたままです。';
const ms = (t: number): string => `${(t * 1000).toFixed(1)} ms`;
const unit = (v: string, u: string): string => `${v}<span class="u">${u}</span>`;

/** 打弦の速さの横の注記。いちばん長い文は、スマホで値の下へ折り返すので、その高さを取っておく */
export function reserveResults(): void {
  reserveHeight($('#o-v').parentElement as HTMLElement, [`<span>—</span><span class="m-sub sans">${BLOCKED}</span>`], {
    html: true,
  });
}
function note(E: Events, miss: boolean, block: boolean): string {
  if (miss) return 'ハンマーが弦に届きません。';
  if (block) return BLOCKED;
  const { repress } = E;
  if (repress === null) return `弦に触れていた時間 ${ms(E.onString)}`;
  const s2 = E.strikes.find((x) => x.t > repress);
  return s2 ? `押し直しの打弦 ${s2.v.toFixed(2)} m/s` : '押し直しでは弦を打てません。';
}
/** 打鍵の記録 R の結果を出す。null なら、まだ弾いていない */
export function showResults(R: Run | null): void {
  if (!R) {
    for (const id of ['#o-v', '#o-ts', '#o-tf', '#o-ck']) setText(id, '—');
    setText('#o-vs', '鍵盤を押すと表示されます。');
    return;
  }
  const E = events(R),
    ids = new Set(stages(R, E).map((s) => s.id)),
    s1 = E.strikes.at(0),
    block = ids.has('block'),
    miss = !s1 || ids.has('miss') || ids.has('jam'),
    time = (id: string, t: number | null) => {
      $(id).innerHTML = t === null ? '—' : unit((t * 1000).toFixed(1), 'ms');
    };
  $('#o-v').innerHTML = miss || block ? '—' : unit(s1.v.toFixed(2), 'm/s');
  setText('#o-vs', note(E, miss, block));
  time('#o-ts', miss ? null : s1.t - E.move);
  time('#o-tf', miss || block || E.letoff === null ? null : s1.t - E.letoff);
  $('#o-ck').innerHTML =
    E.check === null ? '—' : unit((gapAt(R, Math.round((E.release - 5e-3) / FRAME)) * 1000).toFixed(1), 'mm');
}
