/** 名前と値: 数や式に名前を付け、式の中で使う。値を変えると、使っている式の答えも変わる */
import { $ } from '@lib/ui/dom';
import { toast } from '@lib/ui/toast';
import { NAME, uses } from './answer';
import { type App, answers, bare, face, mainRow, type Name, nameOf, type Tool } from './app';
import type { Val } from './calc';
import { doc } from './edit';
import { html, show } from './format';
import { ICON } from './icons';
import { copy, cst, type Item, mapRows, type Row, ref } from './rows';
import { exact as known } from './tiles';

interface Set1 {
  names: [string, string][];
  main: string;
}
const SETS: Record<string, Set1> = {
  shop: {
    names: [
      ['単価', '1980'],
      ['個数', '12'],
      ['割引', '0.15'],
    ],
    main: '単価*個数*(1-割引)*1.1',
  },
  tri: {
    names: [
      ['a', '5'],
      ['b', '8'],
      ['θ', '60'],
    ],
    main: 'sqrt(a^2+b^2-2*a*b*cos(θ))',
  },
  loan: {
    names: [
      ['借入額', '30000000'],
      ['年利', '0.015'],
      ['年数', '35'],
      ['月利', '年利/12'],
      ['返済回数', '年数*12'],
    ],
    main: '借入額*月利/(1-(1+月利)^(-返済回数))',
  },
  grow: {
    names: [
      ['元金', '1000000'],
      ['年利', '0.05'],
      ['年数', '20'],
    ],
    main: '元金*(1+年利)^年数',
  },
};
export interface NamesHost extends App {
  /** 名前の並びを入れ替える */
  setNames(n: readonly Name[]): void;
  read(s: string): Item[] | null;
}
/** 式の中の名前 key を値 v に替える。lit は値を表す数字の並びで、隣とつながらない所だけに使う */
export const inline = (r: Row, key: string, v: Val | null, lit: readonly Item[] | null): Row => {
  const q = mapRows(r, (c) => inline(c, key, v, lit)),
    /** 数字になる部品か。隣も同じ名前なら、その部品も数字に替わる */
    dig = (x: Item | undefined): boolean => x?.t === 'd' || (x?.t === 'k' && x.k === key);
  return {
    ...q,
    i: q.i.flatMap((x, n) => {
      if (x.t !== 'k' || x.k !== key) return [x];
      if (lit && !dig(q.i[n - 1]) && !dig(q.i[n + 1])) return copy(lit);
      return v ? [ref(v, '')] : [];
    }),
  };
};

export function names(
  app: NamesHost,
): Tool & { row(n: Name): HTMLElement; valid(nm: string, key?: string): string | null; remove(key: string): void } {
  const list = $('#sci-n-list');
  /** 使えない名前なら、その理由 */
  const valid = (nm: string, key?: string): string | null =>
    !NAME.test(nm)
      ? '名前は文字で始めてください。記号は使えません。'
      : known(nm) || /^(e|pi|π)$/.test(nm)
        ? `「${nm}」は関数や定数の名前と重なるため使えません。`
        : app.names.some((n) => n.nm === nm && n.key !== key)
          ? '同じ名前の変数があります。'
          : null;
  const free = (): string => [...'abcdfghijklmnopqrstuvwxyz'].find((c) => !valid(c)) ?? `a${app.names.length}`;
  function row(n: Name): HTMLElement {
    const li = document.createElement('li');
    li.dataset.n = n.key;
    li.innerHTML = `<div class="sci-n-nm"><button type="button" class="sci-tag sci-ref" data-tip="式に入力" data-tip-hold="off"></button></div><i>=</i><div class="sci-line sci-n-line" role="group" data-tall></div><div class="sci-n-ans"></div><button type="button" class="sci-ib sci-n-m" aria-label="名前を変更" data-tip="名前を変更">${ICON.pen}</button><button type="button" class="sci-ib" data-x aria-label="削除" data-tip="削除">${ICON.trash}</button><input class="sci-n-in" maxlength="8" autocomplete="off" spellcheck="false" aria-label="名前" hidden>`;
    $('.sci-ref', li).dataset.ref = n.key;
    app.desk.add(n.key, $('.sci-line', li));
    const inp = $<HTMLInputElement>('input', li);
    $('.sci-n-m', li).addEventListener('click', () => {
      inp.hidden = false;
      inp.value = nameOf(app, n.key) ?? '';
      inp.focus();
      inp.select();
    });
    const end = (): void => {
      if (inp.hidden) return;
      inp.hidden = true;
      const v = inp.value.normalize('NFKC').trim(),
        no = v === nameOf(app, n.key) ? '' : valid(v, n.key);
      if (no) toast(no);
      else if (no === null) {
        app.keep();
        app.setNames(app.names.map((q) => (q.key === n.key ? { ...q, nm: v } : q)));
        app.desk.changed();
      }
    };
    inp.addEventListener('blur', end);
    inp.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') inp.value = nameOf(app, n.key) ?? '';
      if (e.key === 'Enter' || e.key === 'Escape') inp.blur();
    });
    $('[data-x]', li).addEventListener('click', () => {
      app.keep();
      remove(n.key);
      app.desk.changed();
    });
    return li;
  }
  /** 名前を消す。使っている式には、今の値を代わりに入れる */
  function remove(key: string): void {
    const a = answers(app).get(key),
      l0 = app.desk.lines.get(key),
      v = a?.t === 'ok' ? a.v : null,
      lit = l0 && bare(l0.d.root) && l0.d.root.i.every((x) => x.t === 'd') ? l0.d.root.i : null;
    for (const l of app.desk.lines.values())
      if (l.id !== key && uses(l.d.root).has(key)) {
        const root = inline(l.d.root, key, v, lit);
        l.d = { root, sel: null, pos: { row: root.id, at: root.i.length } };
      }
    app.setNames(app.names.filter((n) => n.key !== key));
  }
  $('#sci-n-add').addEventListener('click', () => {
    app.keep();
    const k = app.name(free());
    app.desk.select(k);
    app.desk.changed();
  });
  $('#sci-n-from').addEventListener('click', () => {
    const r = mainRow(app);
    if (!r.i.length || app.ans.t !== 'ok') {
      toast('式を入力してください。');
      return;
    }
    app.keep();
    const k = app.name(free()),
      l = app.desk.lines.get(k),
      m = app.desk.lines.get('main');
    if (!l || !m) return;
    l.d = doc(r.i);
    m.d = doc([cst(k)]);
    app.desk.fresh = false;
    app.desk.select('main');
    app.desk.changed();
    $<HTMLButtonElement>(`[data-n="${CSS.escape(k)}"] .sci-n-m`, list).click();
  });
  $('#sci-n-eg').addEventListener('click', (e) => {
    const s = SETS[(e.target as Element).closest<HTMLElement>('[data-s]')?.dataset.s ?? ''];
    if (!s) return;
    if (app.names.length) toast('元の変数には「取り消し」で戻せます。');
    app.keep();
    app.setNames([]);
    for (const [nm] of s.names) app.name(nm);
    s.names.forEach(([, v], i) => {
      const l = app.desk.lines.get(app.names[i].key);
      if (l) l.d = doc(app.read(v) ?? []);
    });
    const m = app.desk.lines.get('main');
    if (m) m.d = doc(app.read(s.main) ?? []);
    app.desk.fresh = false;
    app.desk.select('main');
    app.desk.changed();
  });
  function draw(): void {
    const as = answers(app);
    $('#sci-n-none').hidden = app.names.length > 0;
    for (const li of list.children as unknown as HTMLElement[]) {
      const k = li.dataset.n as string,
        l = app.desk.lines.get(k),
        a = as.get(k);
      li.classList.toggle('on', app.desk.on === k);
      $('.sci-tag', li).innerHTML = face(nameOf(app, k) ?? '');
      $('.sci-line', li).setAttribute('aria-label', `${nameOf(app, k)} の値`);
      const el = $('.sci-n-ans', li);
      el.innerHTML = '';
      li.classList.toggle('sci-two', !!l && !(bare(l.d.root) && a?.t === 'ok') && !!a && a.t !== 'none');
      if (!l || (bare(l.d.root) && a?.t === 'ok')) continue;
      if (a?.t === 'ok') {
        const s = show(a.v, 7, 'std');
        el.innerHTML = `${s.eq ? '=' : '≒'} ${html(s)}`;
      } else if (a?.t === 'err') el.innerHTML = `<small class="sci-err">${a.msg}</small>`;
    }
  }
  return { draw, row, valid, remove };
}
