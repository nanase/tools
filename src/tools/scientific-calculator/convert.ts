/** 単位の換算: 答えを選んだ単位の量とみなし、ほかの単位に直して並べる */
import { $ } from '@lib/ui/dom';
import { store, stored } from '@lib/ui/store';
import type { App, Tool } from './app';
import * as B from './big';
import type { Val } from './calc';
import * as X from './exact';
import { html, show } from './format';
import { convert, KINDS, type Kind, type Unit } from './units';

export const change = (v: Val, a: Unit, b: Unit): Val => {
  const { k, z } = convert(a, b),
    m = v.x && X.mul(v.x, k),
    x = m && X.add(m, z);
  return x ? { x, b: X.toBig(x, 60) } : { x: null, b: B.add(B.mul(v.b, X.toBig(k, 60), 60), X.toBig(z, 60), 50) };
};
export function units(app: App): Tool {
  const kind = $<HTMLSelectElement>('#sci-u-kind'),
    from = $<HTMLSelectElement>('#sci-u-from'),
    el = $('#sci-u-list');
  kind.innerHTML = KINDS.map((q) => `<option value="${q.k}">${q.nm}</option>`).join('');
  const s = (stored('unit') ?? {}) as { kind?: string; from?: Record<string, string> },
    pick: Record<string, string> = {
      len: 'cm',
      area: 'm2',
      vol: 'l',
      mass: 'kg',
      temp: 'c',
      speed: 'kmh',
      time: 'min',
      angle: 'deg',
      press: 'hpa',
      energy: 'kcal',
      power: 'w',
      data: 'mb',
      ...s.from,
    };
  if (KINDS.some((q) => q.k === s.kind)) kind.value = s.kind as string;
  const cur = (): Kind => KINDS.find((q) => q.k === kind.value) ?? KINDS[0];
  const fill = (): void => {
    const k = cur();
    from.innerHTML = k.u.map((q) => `<option value="${q.k}">${q.nm}</option>`).join('');
    from.value = k.u.some((q) => q.k === pick[k.k]) ? pick[k.k] : k.u[0].k;
  };
  fill();
  const set = (u?: string): void => {
    if (u) from.value = u;
    pick[cur().k] = from.value;
    store('unit', { kind: kind.value, from: pick });
    draw();
  };
  kind.addEventListener('change', () => {
    fill();
    set();
  });
  from.addEventListener('change', () => set());
  /* 押した値が新しい式になるので、元の単位もその単位に替える */
  el.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-u]');
    if (b) set(b.dataset.u);
  });
  function draw(): void {
    const a = app.ans,
      k = cur(),
      f = k.u.find((q) => q.k === from.value) ?? k.u[0],
      v = a.t === 'ok' ? a.v : { x: X.rat(1n), b: B.ONE };
    $('#sci-u-now').innerHTML = html(show(v, 8, 'std'));
    el.innerHTML = k.u
      .filter((q) => q !== f)
      .map((q) => {
        const r = change(v, f, q),
          t = show(r, Math.min(7, app.fmt.digits), B.isZero(r.b) || B.lead(r.b) > -4 ? 'std' : 'sci');
        return `<li><span>${q.nm}</span><button type="button" class="sci-ref sci-drag" data-new data-u="${q.k}" data-ref="${app.reg(`unit-${q.k}`, r)}">${t.eq ? '' : '<i>≒</i>'}${html(t)}</button></li>`;
      })
      .join('');
  }
  return { draw };
}
