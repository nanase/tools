/** 割合: 答えの何 % かと、その分を足した値・引いた値 */
import { $ } from '@lib/ui/dom';
import { store, stored } from '@lib/ui/store';
import { type App, dec, type Tool } from './app';
import * as B from './big';
import { literal, type Val } from './calc';
import { type Doc, doc, splice } from './edit';
import type { Exact } from './exact';
import * as X from './exact';
import { html, show } from './format';
import { findRow, fn, type Item, num, op, row, setRow } from './rows';

/** 式の後ろに付ける計算 */
export const TAILS: Record<string, (p: string) => Item[]> = {
  of: (p) => [op('*'), ...num(p)],
  add: (p) => [op('*'), fn('par', row([...num('1'), op('+'), ...num(p)]))],
  sub: (p) => [op('*'), fn('par', row([...num('1'), op('-'), ...num(p)]))],
};
/** 小数で書ける p について、p % を小数で書く。小さくても指数を使わない */
export const point = (p: Exact): string => {
  const r = X.asRat(p);
  if (!r) return '0';
  const d = r.d * 100n;
  let k = 0;
  while ((r.n * B.p10(k)) % d) k++;
  const s = ((r.n * B.p10(k)) / d).toString().padStart(k + 1, '0');
  return k ? `${s.slice(0, -k)}.${s.slice(-k)}` : s;
};

export function ratio(app: App): Tool {
  const inp = $<HTMLInputElement>('#sci-r-p'),
    bar = $('#sci-r-bar'),
    el = $('#sci-r-list'),
    chips = $('#sci-r-chips');
  const s = stored('ratio');
  if (typeof s === 'string') inp.value = s;
  const pct = (): Exact | null =>
    /^(\d{1,9}(\.\d{0,9})?|\.\d{1,9})$/.test(inp.value.normalize('NFKC').trim())
      ? literal(inp.value.normalize('NFKC').trim())
      : null;
  const times = (v: Val, k: Exact): Val => {
    const x = v.x && X.mul(v.x, k);
    return x ? { x, b: X.toBig(x, 60) } : { x: null, b: B.mul(v.b, X.toBig(k, 60), 50) };
  };
  function draw(): void {
    const p = pct(),
      a = app.ans;
    inp.setAttribute('aria-invalid', String(!p));
    for (const b of chips.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.p === inp.value));
    if (!p) return;
    const f = Number(inp.value.normalize('NFKC')),
      v = a.t === 'ok' ? a.v : null,
      w = Math.min(100, f);
    bar.innerHTML = `<i style="width:${100 / (1 + w / 100)}%"><i style="width:${w}%"></i><b>答え</b></i><i class="sci-r-rest" style="width:${w / (1 + w / 100)}%"></i>`;
    const one = X.rat(1n),
      q = X.mul(p, X.rat(1n, 100n)) as Exact,
      more = X.add(one, q) as Exact,
      less = X.add(one, X.neg(q)) as Exact,
      P = html(show({ x: p, b: X.toBig(p, 40) }, 12, 'std')),
      rows: [string, string, Exact | null][] = [
        ['of', `答えの ${P}%`, q],
        ['add', `${P}% 増し`, more],
        ['sub', `${P}% 引き`, less],
        ['un', `${P}% を足す前の値`, X.inv(more)],
        ...(f < 100 ? [['ut', `${P}% を引く前の値`, X.inv(less)] as [string, string, Exact | null]] : []),
      ];
    for (const b of $('#sci-r-tail').querySelectorAll('button'))
      b.textContent = `${{ of: '×', add: '+', sub: '−' }[b.dataset.k as 'of']}${P}%`;
    el.innerHTML = rows
      .map(([k, nm, m]) => {
        const r = v && m && times(v, m),
          t = r && show(r, Math.min(10, app.fmt.digits), app.fmt.mode);
        return `<li><span>${nm}</span>${r && t ? `<button type="button" class="sci-ref sci-drag" data-new data-ref="${app.reg(`ratio-${k}`, r)}">${t.eq ? '' : '<i>≒</i>'}${html(t)}</button>` : '<b>−</b>'}</li>`;
      })
      .join('');
  }
  const put = (s: string): void => {
    inp.value = s;
    store('ratio', s);
    draw();
  };
  inp.addEventListener('input', () => put(inp.value));
  chips.addEventListener('click', (e) => {
    const p = (e.target as Element).closest<HTMLElement>('[data-p]')?.dataset.p;
    if (p) put(p);
  });
  $('#sci-r-tail').addEventListener('click', (e) => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k,
      p = pct();
    if (!k || !p) return;
    if (app.desk.on !== 'main') app.desk.select('main');
    app.desk.tail(TAILS[k](point(p)));
  });
  let on = false;
  const aim = (e: PointerEvent): void => {
    const b = bar.getBoundingClientRect(),
      full = bar.querySelector('i')?.getBoundingClientRect().width ?? b.width;
    put(dec(Math.max(0, Math.min(100, Math.round(((e.clientX - b.x) / full) * 100))), 1));
  };
  bar.addEventListener('pointerdown', (e) => {
    on = true;
    bar.setPointerCapture(e.pointerId);
    aim(e);
  });
  bar.addEventListener('pointermove', (e) => on && aim(e));
  for (const t of ['pointerup', 'pointercancel']) bar.addEventListener(t, () => (on = false));
  return { draw };
}

/** 「10%」を 0.1 に直した式。式の終わりの「+10%」と「−10%」は、手前までの答えの割り増しと割り引きにする。手前に数値がなければ null */
export function percent({ root, pos }: Doc): Doc | null {
  const r = findRow(root, pos.row) ?? root;
  let a = pos.at;
  while (r.i[a - 1]?.t === 'd') a--;
  const s = r.i
    .slice(a, pos.at)
    .map((x) => (x.t === 'd' ? x.c : ''))
    .join('');
  if (!/\d/.test(s)) return null;
  const p = point(literal(s)),
    o = r.i[a - 1],
    base = r.i.slice(0, a - 1),
    end = base[base.length - 1];
  if (r === root && pos.at === r.i.length && o?.t === 'op' && o.c !== '*' && end && end.t !== 'op')
    return doc([
      ...(base.some((x) => x.t === 'op' && x.c !== '*') ? [fn('par', row(base))] : base),
      ...TAILS[o.c === '+' ? 'add' : 'sub'](p),
    ]);
  return { root: setRow(root, r.id, splice(r.i, a, pos.at, num(p))), sel: null, pos: { row: r.id, at: a + p.length } };
}
