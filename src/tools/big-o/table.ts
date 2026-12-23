/** 式の比較の表。オーダーの小さい順に並べ、n が変わる間は値だけを書き換える */
import { $, $$, setHtml } from '@lib/ui/dom';
import { algoOf } from './algorithms';
import type { Conditions } from './chart';
import { type E, hasHole, str } from './expr';
import { fitMath } from './fit';
import { count, time, times } from './fmt';
import { maxN } from './limit';
import { order } from './order';
import { math, say } from './render';
import { type Item, onChange, removeItem, S, select } from './state';
import { cmp, lval } from './value';

const TWICE = Math.log10(2);

export function mountTable(get: () => Conditions): () => void {
  const body = $('#bo-rows');
  let key = '';

  const cells = (e: E): string[] => {
    if (hasHole(e)) return ['—', '—', '—', '—'];
    const { n, rate, limit } = get(),
      L = Math.log10(n),
      v = lval(e, L);
    return [count(v), time(v - rate), times(lval(e, L + TWICE) - v), maxN(e, limit + rate)];
  };
  const head = (it: Item, e: E): string => {
    const nm = e === it.e ? algoOf(it.algo, e)?.nm : undefined;
    return `<th scope="row"><button type="button" class="bo-f" aria-pressed="${it.id === S.sel}"><i class="bo-sw"></i>${nm ? `<span class="bo-two">${math(e)}<small class="bo-nm">${nm}</small></span>` : math(e)}</button></th>`;
  };
  /** 書き直した後に、同じ行の同じボタンへフォーカスを戻す */
  function refocus(at: Element | null): () => void {
    const id = at?.closest<HTMLElement>('tr')?.dataset.id,
      sel = at?.classList.contains('bo-rm') ? '.bo-rm' : '.bo-f';
    return () => {
      if (id) (body.querySelector<HTMLElement>(`[data-id="${id}"] ${sel}`) ?? $('.on .bo-f', body)).focus();
    };
  }
  function draw(): void {
    const all = S.items.map((it) => ({ it, e: it.id === S.sel && S.pv ? S.pv : it.e })),
      done = all.filter((q) => !hasHole(q.e)).map((q) => ({ ...q, o: order(q.e) })),
      rows = [
        ...done.sort((a, b) => cmp(a.o, b.o) || cmp(a.e, b.e) || a.it.id - b.it.id),
        ...all.filter((q) => hasHole(q.e)),
      ],
      k = rows.map(({ it, e }) => `${it.id}${it.algo ?? ''}:${str(e)}`).join() + S.sel;
    if (k !== key) {
      const back = refocus(body.contains(document.activeElement) ? document.activeElement : null);
      key = k;
      body.innerHTML = rows
        .map(
          ({ it, e }) =>
            `<tr class="${it.id === S.sel ? 'on' : ''}" data-id="${it.id}" style="--c:var(--bo-s${it.c})">${head(it, e)}<td></td><td></td><td></td><td></td><td><button type="button" class="bo-rm" aria-label="${say(e)} を外す"${S.items.length < 2 ? ' disabled' : ''}>×</button></td></tr>`,
        )
        .join('');
      fitMath(body, '.bo-f');
      back();
    }
    const trs = $$('tr', body);
    rows.forEach(({ e }, i) => {
      const td = $$('td', trs[i]);
      cells(e).forEach((h, j) => {
        setHtml(td[j], h);
      });
    });
  }
  body.addEventListener('click', (e) => {
    const t = e.target as Element,
      id = Number(t.closest<HTMLElement>('tr')?.dataset.id ?? 0);
    if (!id) return;
    if (t.closest('.bo-rm')) removeItem(id);
    else select(id);
  });
  const fit = (): void => fitMath(body, '.bo-f');
  addEventListener('resize', fit);
  document.fonts.ready.then(fit, fit);
  onChange(draw);
  draw();
  return draw;
}
