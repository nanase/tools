/** クラスタリングのページの単独表示の計算結果: 結果の数値とクラスタの大きさの一覧 */

import { comma } from '@lib/num/format';
import { $ } from '@lib/ui/dom';
import type { Run } from './core';
import { markerSvg } from './fig';

export function syncResult(r: Run): void {
  const samp = $('#cl-samp');
  samp.hidden = !r.full;
  if (r.full) samp.textContent = `全 ${comma(r.full.n)} 点から ${comma(r.d.n)} 点を抽出して計算`;
  $('#o-ari').textContent = r.ari === null ? '–' : r.ari.toFixed(2);
  $('#o-nc').textContent = String(r.nc);
  $('#o-nz').textContent = String(r.noise);
  $('#o-it').textContent = comma(r.iters);
  $('#o-di').textContent = comma(r.dist);
  $('#m-sse').hidden = r.sse === undefined;
  $('#m-ll').hidden = r.ll === undefined;
  if (r.sse !== undefined) $('#o-sse').textContent = r.sse.toFixed(2);
  if (r.ll !== undefined) $('#o-ll').textContent = r.ll.toFixed(2);
  const cnt = new Map<number, number>();
  for (const v of r.labels) if (v >= 0) cnt.set(v, (cnt.get(v) ?? 0) + 1);
  const rows = [...cnt.entries()].sort((a, b) => a[0] - b[0]),
    show = rows.filter(([c]) => c < 8),
    rest = rows.filter(([c]) => c >= 8).reduce((s, x) => s + x[1], 0),
    max = Math.max(1, ...rows.map((x) => x[1]));
  $('#o-sz').innerHTML =
    show.map(([c, n]) => szRow(c, n / max, comma(n))).join('') + (rest ? szRow(-1, rest / max, comma(rest)) : '');
}
/** クラスタの大きさの 1 行（c < 0 はその他） */
export function szRow(c: number, f: number, n: string): string {
  return c < 0
    ? `<div class="cl-szr"><span class="cl-k dot" aria-hidden="true"></span><span>その他</span><i style="width:${f * 100}%;background:var(--screen-ink)"></i><span>${n}</span></div>`
    : `<div class="cl-szr">${markerSvg(c)}<span>クラスタ ${c + 1}</span><i style="width:${f * 100}%;background:var(--cl-${c})"></i><span>${n}</span></div>`;
}
