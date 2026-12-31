/** 関数電卓: 1 つの式と履歴。必要な機能だけを後から足す */
import { initToolPage } from '@lib/page/tool-page';
import { widthQuery } from '@lib/ui/breakpoints';
import { initTips } from '@lib/ui/bubble';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { follow, forget, store, stored } from '@lib/ui/store';
import { storedString } from '@lib/ui/stored';
import { toast } from '@lib/ui/toast';
import {
  type Ans,
  fitAnswer,
  type PackedName,
  packRow,
  packVal,
  unpackName,
  unpackRow,
  unpackVal,
  uses,
  view,
} from './answer';
import { answers, face, mainRow, type Name, nameOf, type Tool } from './app';
import type { Val } from './calc';
import { circle } from './circle';
import { units } from './convert';
import { Desk } from './desk';
import { Dial } from './dial';
import { doc } from './edit';
import { html, type Mode, show } from './format';
import { forms } from './forms';
import { graph } from './graph';
import { KITS } from './kit';
import { type NamesHost, names } from './names';
import { DIGITS } from './params';
import { percent, ratio } from './ratio';
import { copy, cst, findRow, type Item, mapRows, num, type Row, ref } from './rows';
import { STATS, stat } from './stat';
import { parts } from './steps';
import { fromText, toText } from './text';
import type { Tile } from './tiles';
import { math, trim } from './view';

initToolPage();
initTips($('.sci-page'));
/* 式の欄の高さ。画面より高いときに留める位置を、style.css で決めるのに使う */
new ResizeObserver(([e]) => {
  const el = e.target as HTMLElement;
  el.style.setProperty('--sci-h', `${el.offsetHeight}px`);
}).observe($('.sci-main'));
interface Past {
  id: number;
  root: Row;
  v: Val;
  deg: boolean;
  trig: boolean;
  /** 式が使っていた名前と、そのときの式 */
  nm: PackedName[];
}
let hist: Past[] = [],
  now: Ans = { t: 'none' },
  peek: Ans | null = null,
  seq = 1,
  nseq = 0,
  ready = false,
  /** 大きな整数の全桁を出しているか */
  all = false,
  /** 答えの大きい字を、分数や根号の形にするか */
  swap = stored('swap') === true;
const MAX = 100;
const line = $('#sci-line'),
  ans = $('#sci-ans'),
  list = $('#sci-hist'),
  prev = $('#sci-prev');
const angle = new Choice<'deg' | 'rad'>($('#sci-angle'), () => desk.changed());
const mode = new Choice<Mode>($('#p-mode2'), () => desk.changed());
const P = new ParamGroup<'digits'>([DIGITS], () => {
  if (ready) desk.changed();
});
const regs = new Map<string, Val | (() => Item[])>();

/* ---------- 機能の出し入れ ---------- */
const all3 = KITS.flatMap((g) => g.l),
  kit = (k: string) => all3.find((q) => q.k === k);
const s1 = stored('kits');
let on = new Set<string>(Array.isArray(s1) ? (s1 as string[]).filter((k) => kit(k)) : []),
  /** 狭い画面で開いている機能 */
  tab = storedString('tab') ?? '';

const app: NamesHost = {
  get desk() {
    return desk;
  },
  names: [],
  extra: new Map(),
  get deg() {
    return angle.value === 'deg';
  },
  get ans() {
    return now;
  },
  get fmt() {
    return { digits: P.get('digits'), mode: mode.value };
  },
  reg(k, v) {
    regs.set(k, v);
    return k;
  },
  name(nm) {
    const n = app.names.find((q) => q.nm === nm);
    if (n) return n.key;
    /* 消した名前の番号は履歴に残る。ほかのタブとも重ならないように、時刻から番号を決める */
    nseq = Math.max(nseq + 1, Date.now());
    const key = `#${nseq}`;
    app.setNames([...app.names, { key, nm }]);
    return key;
  },
  keep: () => desk.keep(),
  open: (k) => toggle(k, true),
  save: () => save(),
  setNames(ns) {
    const box = $('#sci-n-list');
    for (const n of app.names)
      if (!ns.some((q) => q.key === n.key)) {
        box.querySelector(`[data-n="${CSS.escape(n.key)}"]`)?.remove();
        desk.lines.delete(n.key);
        if (desk.on === n.key) desk.on = 'main';
      }
    app.names = ns;
    ns.forEach((n, i) => {
      const li = box.querySelector(`[data-n="${CSS.escape(n.key)}"]`) ?? tools.names.row(n);
      if (box.children[i] !== li) box.insertBefore(li, box.children[i] ?? null);
    });
  },
  read(s) {
    const nms = new Map(app.names.map((n) => [n.nm, n.key])),
      single = [...'abcdfghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZαβγδεζηθικλμνξρστυφχψω'].filter(
        (c) => c !== 'P' && c !== 'C',
      ),
      q = fromText(s, new Set([...nms.keys(), ...single])),
      fix = (i: readonly Item[]): Item[] =>
        i.map((x) => {
          if (x.t === 'fn') return { ...x, a: x.a.map((r) => ({ ...r, i: fix(r.i) })) };
          if (x.t !== 'k' || !(nms.has(x.k) || single.includes(x.k))) return x;
          return { ...x, k: letter(x.k) };
        });
    return q && fix(q);
  },
};
/** 名前 nm を探し、なければ値を 1 として作る */
function letter(nm: string): string {
  const had = app.names.find((n) => n.nm === nm);
  if (had) return had.key;
  const k = app.name(nm),
    l = desk.lines.get(k);
  if (l) l.d = doc(num('1'));
  return k;
}
/** 式で文字を使う場面か。使わないときは、数の後ろの x を × とみなす */
const letters = (): boolean => on.has('names') || on.has('graph') || [...uses(mainRow(app))].some((k) => k[0] === '#');
const labelOf = (k: string): string | undefined =>
  k[0] === '#'
    ? `<span class="${/^[a-zA-Zα-ω]\d*$/.test(nameOf(app, k) ?? '') ? 'sci-let' : 'sci-tag'}">${face(nameOf(app, k) ?? '?')}</span>`
    : k[0] === '%'
      ? `<span class="sci-tag sci-st">${STATS.find((s) => s[0] === k)?.[1] ?? '?'}</span>`
      : undefined;

/** 数や関数を置く所にいるか。いれば、x は掛け算の記号ではない */
const starts = (): boolean => {
  const { root, pos } = desk.line.d,
    p = (findRow(root, pos.row) ?? root).i[pos.at - 1];
  return !p || p.t === 'op';
};

/* ---------- 保存 ---------- */
const packNames = (ks?: ReadonlySet<string>): PackedName[] =>
  app.names
    .filter((n) => !ks || ks.has(n.key))
    .map((n) => [n.key, n.nm, packRow((desk.lines.get(n.key) as { d: { root: Row } }).d.root)]);
/** 式がたどって使う名前 */
const deep = (r: Row, o = new Set<string>()): Set<string> => {
  for (const k of uses(r)) {
    const l = desk.lines.get(k);
    if (!l || o.has(k)) continue;
    o.add(k);
    deep(l.d.root, o);
  }
  return o;
};
function save(): void {
  if (!ready) return;
  /* 空なら保存から消す。リセットした後の保存を空にしておくため */
  const keep = (k: string, v: readonly unknown[]): void => (v.length ? store(k, v) : forget(k));
  keep(
    'hist',
    hist.map((h) => ({ s: packRow(h.root), v: packVal(h.v), deg: h.deg, trig: h.trig, nm: h.nm })),
  );
  keep('now', packRow(mainRow(app)));
  keep('names', packNames());
}

/* 一覧を開いているときの Esc は、式を消さずに一覧を閉じる */
addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || $('#sci-menu').hidden) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    menu(false);
    $('#sci-more').focus();
  },
  true,
);

/* ---------- 式 ---------- */
const desk = new Desk($('.sci-page'), {
  change: () => {
    peek = null;
    const as = answers(app);
    now = as.get('main') ?? { t: 'none' };
    for (const [id, l] of desk.lines) {
      const a = as.get(id);
      l.bad = a?.t === 'err' && a.at !== l.d.root.id ? a.at : undefined;
    }
    paint();
    draw();
    save();
  },
  drawn: () => {
    for (const [k, t] of Object.entries(tools) as [string, Tool][]) if (visible(k)) t.place?.();
  },
  preview: (l, r) => {
    if (r) {
      const d = l.d;
      l.d = { ...d, root: r };
      peek = answers(app).get('main') ?? null;
      l.d = d;
    } else peek = null;
    answer();
  },
  enter: (l) => {
    if (l.id !== 'main') {
      desk.select('main');
      desk.changed();
      return;
    }
    if (now.t !== 'ok' || now.part) {
      if (now.t === 'ok') toast('空欄に数値を入力してください。');
      return;
    }
    if (desk.fresh) return;
    desk.keep();
    const from = line.firstElementChild?.getBoundingClientRect(),
      face0 = line.firstElementChild?.outerHTML;
    hist = [
      { id: seq++, root: l.d.root, v: now.v, deg: app.deg, trig: now.trig, nm: packNames(deep(l.d.root)) },
      ...hist,
    ].slice(0, MAX);
    desk.changed();
    desk.fresh = true;
    desk.draw();
    paint();
    list.scrollTop = 0;
    if (from && face0) fly(from, face0);
  },
  ans: () => (hist[0] ? [ref(hist[0].v, '')] : []),
  ref: (k) => {
    if (k[0] === '#') return nameOf(app, k) === undefined ? null : { make: () => [cst(k)] };
    const g = regs.get(k);
    if (typeof g === 'function') return { make: g };
    const v =
      g ??
      (k === 'ans'
        ? hist[0]?.v
        : k === 'now'
          ? now.t === 'ok'
            ? now.v
            : undefined
          : hist.find((h) => h.id === Number(k))?.v);
    return v ? { make: () => [ref(v, '')] } : null;
  },
  label: labelOf,
  save: () => ({ hist, names: app.names, data: $<HTMLTextAreaElement>('#sci-s-data').value }),
  load: (s) => {
    const q = s as { hist: Past[]; names: Name[]; data: string },
      box = $<HTMLTextAreaElement>('#sci-s-data');
    hist = q.hist;
    app.setNames(q.names);
    if (box.value !== q.data) {
      box.value = q.data;
      store('data', q.data);
      tools.stat.load();
    }
  },
  paste: (s) => {
    const i = app.read(s);
    if (!i) toast('式として読み取れませんでした。');
    return i;
  },
  words: (w): Tile[] => {
    if (!letters() && !(w === 'x' && starts())) return [];
    const has = app.names
      .filter((n) => n.nm.startsWith(w) && n.key !== desk.on)
      .map((n): Tile => ({ k: n.key, h: face(n.nm), nm: '変数', c: 'val', w: [n.nm], make: () => [cst(n.key)] }));
    if (/^[a-df-zA-Z]$/.test(w) && !has.some((t) => t.w?.[0] === w))
      has.push({ k: w, h: face(w), nm: '新しい変数', c: 'val', w: [w], make: () => [cst(letter(w))] });
    return has;
  },
  /** 「10%」は 0.1 に直す。式の終わりの「+10%」と「−10%」は、手前までの答えの割り増しと割り引きにする */
  percent: () => {
    const d = percent(desk.line.d);
    if (d) desk.set(d);
    else toast('% は数値の後に入力してください。');
  },
});

/* ---------- 答え ---------- */
const dial = new Dial($<HTMLCanvasElement>('#sci-dial'));
let shown = '',
  size0 = 0;
/** 数字を 1 字ずつ包み、前と違う字だけを回して替える */
function roll(el: HTMLElement, up: boolean): void {
  const s = el.textContent ?? '',
    old = shown,
    at = (q: string): number => (q.includes('.') ? q.indexOf('.') : q.length);
  shown = s;
  if (RM.matches || desk.still || peek || !old || old === s) return;
  const d = at(old) - at(s);
  [...el.childNodes].forEach((n) => {
    if (n.nodeType !== 3) return;
    const f = document.createDocumentFragment();
    [...(n.textContent ?? '')].forEach((c, i) => {
      const b = document.createElement('i');
      b.textContent = c;
      f.append(b);
      if (old[i + d] !== c)
        b.animate(
          [
            { transform: `translateY(${up ? 55 : -55}%)`, opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 150 + Math.min(i, 10) * 14, easing: 'cubic-bezier(.2,.8,.3,1)' },
        );
    });
    n.replaceWith(f);
  });
}
function answer(): void {
  const q = peek ?? now;
  ans.classList.toggle('sci-peek', !!peek);
  ans.classList.toggle('sci-part', q.t === 'ok' && q.part);
  dial.set(q.t === 'ok' ? q.v : null, hist[desk.fresh ? 1 : 0]?.v ?? null);
  $('#sci-whole').hidden = true;
  if (q.t !== 'ok') {
    shown = '';
    ans.innerHTML =
      q.t === 'err'
        ? `<p class="sci-err">${q.msg}</p>`
        : peek
          ? ''
          : '<p class="sci-hint">ボタンを押して式を入力します。<span class="sci-kbd">ドラッグやキーボードでも入力できます。</span></p>';
    return;
  }
  const v = view(q.v, app.fmt),
    n = Number(`${q.v.b.m}e${q.v.b.e}`),
    big = swap && v.exact;
  ans.innerHTML = `<span class="sci-sg" ${v.q.eq || big ? '' : 'data-tip="近似値"'}>${big ? '=' : v.sign}</span><span class="sci-val sci-ref${big ? ' sci-exact' : ''}" data-ref="now">${big ? v.exact : v.h}</span>${v.exact ? `<button type="button" class="sci-ex" data-tip="答えの表示を切り替え">${big ? `<small>${v.sign}</small>${html(show(q.v, Math.min(9, app.fmt.digits), app.fmt.mode))}` : v.exact}</button>` : ''}${q.part ? '<small>入力途中の答え</small>' : ''}${v.whole && !peek ? `<button type="button" class="tg sci-all" aria-expanded="${all}">全桁</button>` : ''}`;
  if (!big) roll($('.sci-val', ans), n >= size0);
  else shown = '';
  size0 = n;
  fitAnswer(ans);
  if (all && !peek && v.whole) {
    $('#sci-whole').textContent = v.whole;
    $('#sci-whole').hidden = false;
  }
}
function paint(): void {
  answer();
  for (const [id, ok] of [
    ['undo', desk.canUndo],
    ['redo', desk.canRedo],
  ] as const)
    for (const b of $$<HTMLButtonElement>(`[data-act="${id}"]`)) b.disabled = !ok;
  for (const b of $$<HTMLButtonElement>('[data-ref="ans"]')) b.disabled = !hist.length;
  $<HTMLButtonElement>('#sci-copyf').disabled = !mainRow(app).i.length;
  $<HTMLButtonElement>('#sci-copy').disabled = now.t !== 'ok';
  /* 式が使っている名前の値。変数の欄が見えていれば出さない */
  const as = on.has('names') && (!narrow.matches || tab === 'names') ? null : answers(app),
    used = as ? app.names.filter((n) => uses(mainRow(app)).has(n.key)) : [];
  $('#sci-note').hidden = !used.length;
  $('#sci-note').innerHTML = used
    .slice(0, 6)
    .map((n) => {
      const a = as?.get(n.key);
      return `<span>${face(n.nm)} = ${a?.t === 'ok' ? html(show(a.v, 10, 'std')) : '?'}</span>`;
    })
    .join('');
  const look =
    (h: Past) =>
    (k: string): string | undefined => {
      const o = h.nm.find((q) => q[0] === k);
      return o
        ? `<span class="${o[1].length === 1 && o[1].charCodeAt(0) < 0x3000 ? 'sci-let' : 'sci-tag'}">${face(o[1])}</span>`
        : labelOf(k);
    };
  list.innerHTML = hist
    .map((h) => {
      const v = view(h.v, { ...app.fmt, digits: Math.min(app.fmt.digits, 12) });
      return `<li><button type="button" class="sci-hf" data-h="${h.id}" data-tip="式を呼び出す">${math(h.root, look(h))}${h.trig ? `<small>${h.deg ? '度' : 'ラジアン'}</small>` : ''}</button><span class="sci-hv"><i>${v.sign}</i><button type="button" class="sci-hb sci-ref" data-ref="${h.id}">${v.h}</button></span></li>`;
    })
    .join('');
  $('#sci-none').hidden = hist.length > 0;
  $<HTMLButtonElement>('#sci-wipe').disabled = !hist.length;
  const l = hist[desk.fresh ? 1 : 0];
  prev.innerHTML = l
    ? `${math(l.root, look(l))}<i>${view(l.v, app.fmt).sign}</i><button type="button" class="sci-hb sci-ref" data-ref="${l.id}">${view(l.v, { digits: 8, mode: 'std' }).h}</button>`
    : '';
  trim(list);
  for (const b of $$('.sci-hf', list)) b.classList.toggle('sci-cut', b.scrollWidth > b.clientWidth + 1);
  trim(prev);
}
/** 確定した式を、履歴へ飛ばす */
function fly(from: DOMRect, h: string): void {
  const to = (narrow.matches ? null : list.firstElementChild)?.getBoundingClientRect();
  list.firstElementChild?.classList.add('sci-new');
  if (!to || RM.matches || to.top > innerHeight) return;
  const g = document.createElement('div');
  g.className = 'sci-m sci-fly';
  g.innerHTML = h;
  g.style.cssText = `left:${from.x}px;top:${from.y}px;font-size:${getComputedStyle(line).fontSize}`;
  $('.sci-page').append(g);
  g.animate(
    [
      { transform: 'none', opacity: 0.9 },
      { transform: `translate(${to.x + 4 - from.x}px,${to.y + 8 - from.y}px) scale(.48)`, opacity: 0.35 },
    ],
    { duration: 300, easing: 'cubic-bezier(.4,.1,.3,1)' },
  ).onfinish = () => g.remove();
}

/* ---------- 追加の機能 ---------- */
const narrow = widthQuery('--not-pc');
const tools = {
  names: names(app),
  parts: parts(app),
  graph: graph(app),
  circle: circle(app),
  forms: forms(app),
  units: units(app),
  ratio: ratio(app),
  stat: stat(app, (m) => {
    app.extra = m;
  }),
};
const visible = (k: string): boolean => on.has(k) && (kit(k)?.at !== 'panel' || !narrow.matches || tab === k);
function draw(): void {
  for (const [k, t] of Object.entries(tools) as [string, Tool][]) if (visible(k)) t.draw();
}
function layout(): void {
  const host = $(narrow.matches ? '#sci-under' : '#sci-side');
  if ($('#sci-dock').parentElement !== host) host.append($('#sci-dock'), $('#sci-panels'));
  for (const q of all3) for (const el of $$(`[data-kit="${q.k}"]`)) el.hidden = !visible(q.k);
  const open = all3.filter((q) => on.has(q.k) && q.at === 'panel');
  $('#sci-tabs').innerHTML = open
    .map((q) => `<button type="button" class="chip" data-tab="${q.k}" aria-pressed="${q.k === tab}">${q.nm}</button>`)
    .join('');
  /* 狭い画面では、ボタンをいつも式の見出しに置く */
  const up = narrow.matches,
    more = $('#sci-more'),
    list0 = $('#sci-menu');
  if (up && more.parentElement !== $('#sci-angle').parentElement) {
    $('#sci-angle').before(more);
    $('.sci-well').before(list0);
  } else if (!up && !$('#sci-dock').contains(more)) {
    $('.sci-row').prepend(more);
    $('#sci-dock').append(list0);
  }
  $('#sci-dock').hidden = up && !open.length;
  const box = $('#sci-tabs'),
    cur = box.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (cur) box.scrollLeft = cur.offsetLeft - box.offsetLeft - 20;
  $('.sci-page').classList.toggle(
    'sci-any',
    open.some((q) => visible(q.k)),
  );
  for (const b of $$('#sci-menu [data-k]')) b.setAttribute('aria-pressed', String(on.has(b.dataset.k as string)));
}
const menu = (show1: boolean): void => {
  $('#sci-menu').hidden = !show1;
  $('#sci-more').setAttribute('aria-expanded', String(show1));
};
const storeTab = (): void => (tab ? store('tab', tab) : forget('tab'));
function toggle(k: string, want = !on.has(k)): void {
  const q = kit(k);
  if (!q) return;
  if (want) on.add(k);
  else on.delete(k);
  if (q.at === 'panel') tab = want ? k : tab === k ? ([...on].filter((z) => kit(z)?.at === 'panel').pop() ?? '') : tab;
  if (!want && k === 'names' && desk.on !== 'main') desk.select('main');
  if (on.size) store('kits', [...on]);
  else forget('kits');
  storeTab();
  layout();
  desk.changed();
  if (!want) return;
  menu(false);
  const el = $$(`[data-kit="${k}"]`)[0];
  if (!el) return;
  if (!RM.matches)
    el.animate(
      [
        { opacity: 0, transform: 'translateY(-10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
  const b = el.getBoundingClientRect(),
    still = RM.matches ? 'instant' : 'smooth';
  if (narrow.matches && q.at === 'panel')
    scrollBy({
      top: $('#sci-dock').getBoundingClientRect().top - 60 - $('.sci-well').offsetHeight - 8,
      behavior: still,
    });
  else if (b.bottom > innerHeight && q.at !== 'well')
    scrollBy({ top: Math.min(b.bottom - innerHeight + 12, b.top - 230), behavior: still });
}
$('#sci-more').addEventListener('click', () => menu(!!$('#sci-menu').hidden));
$('#sci-menu').addEventListener('click', (e) => {
  const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k;
  if (k) toggle(k);
});
$('.sci-page').addEventListener('click', (e) => {
  const t = e.target as Element,
    c = t.closest<HTMLElement>('[data-close]')?.dataset.close,
    b = t.closest<HTMLElement>('[data-tab]')?.dataset.tab,
    o = t.closest<HTMLElement>('[data-open]')?.dataset.open;
  if (c) toggle(c, false);
  if (o) toggle(o, true);
  if (b) {
    tab = tab === b ? '' : b;
    storeTab();
    if (tab !== 'names' && desk.on !== 'main') desk.select('main');
    layout();
    desk.changed();
  }
});
narrow.addEventListener('change', () => {
  layout();
  desk.changed();
});

/* ---------- ボタン ---------- */
ans.addEventListener('click', (e) => {
  const t = e.target as Element;
  if (t.closest('.sci-all')) all = !all;
  else if (t.closest('.sci-ex')) {
    swap = !swap;
    store('swap', swap);
  } else return;
  answer();
  if (!RM.matches && t.closest('.sci-ex'))
    $('.sci-val', ans).animate(
      [
        { transform: 'translateX(24px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 180, easing: 'ease-out' },
    );
});
$('#sci-g-eg').addEventListener('click', () => {
  desk.keep();
  desk.select('main');
  desk.line.d = doc(app.read('x^3-3*x') ?? []);
  desk.changed();
  tools.graph.show(-2.5, 2.5);
});
$('.sci-page').addEventListener('click', (e) => {
  if (!(e.target as Element).closest('[data-x-in]')) return;
  if (desk.on !== 'main') desk.select('main');
  desk.put({ make: () => [cst(letter('x'))] });
});
list.addEventListener('click', (e) => {
  const id = Number((e.target as Element).closest<HTMLElement>('[data-h]')?.dataset.h ?? 0),
    h = hist.find((q) => q.id === id);
  if (!h) return;
  desk.fresh = false;
  desk.keep();
  desk.select('main');
  /* 消した名前は、そのときの式で作り直す */
  const key = new Map<string, string>();
  for (const [k, nm] of h.nm)
    if (nameOf(app, k) === undefined) key.set(k, app.names.find((n) => n.nm === nm)?.key ?? app.name(nm));
  const fix = (r: Row): Row => {
    const q = mapRows(r, fix);
    return { ...q, i: q.i.map((x) => (x.t === 'k' && key.has(x.k) ? { ...x, k: key.get(x.k) as string } : x)) };
  };
  for (const [k, , s] of h.nm) {
    const l = desk.lines.get(key.get(k) ?? '');
    if (l && !l.d.root.i.length) l.d = doc(fix(unpackRow(s)).i);
  }
  desk.line.d = doc(copy(fix(h.root).i));
  if (h.trig) $(`#sci-angle [data-v="${h.deg ? 'deg' : 'rad'}"]`).click();
  desk.changed();
});
$('#sci-wipe').addEventListener('click', () => {
  desk.keep();
  hist = [];
  desk.changed();
});
const put = async (s: string, msg: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(s);
    toast(msg);
  } catch {
    toast('コピーできませんでした');
  }
};
const written = (r: Row): string =>
  toText(r)
    .replace(/#\d+/g, (k) => nameOf(app, k) ?? '?')
    .replace(/%([a-z]+)/g, (k) =>
      app.extra.has(k) ? `(${view(app.extra.get(k) as Val, { digits: 20, mode: 'std' }).plain})` : '0',
    );
$('#sci-copy').addEventListener('click', () => {
  if (now.t === 'ok') void put(view(now.v, app.fmt).plain, '答えをコピーしました');
});
$('#sci-copyf').addEventListener('click', () => {
  if (mainRow(app).i.length) void put(written(mainRow(app)), '式をコピーしました');
});
addEventListener('copy', (e) => {
  if (getSelection()?.toString() || (e.target as Element).closest?.('input,textarea') || now.t !== 'ok') return;
  e.clipboardData?.setData('text/plain', view(now.v, app.fmt).plain);
  e.preventDefault();
  toast('答えをコピーしました');
});

/* ---------- 前の状態に戻す ---------- */
const read = (k: string, f: (v: unknown) => void): void => {
  const v = stored(k);
  if (!Array.isArray(v)) return;
  for (const q of v) {
    try {
      f(q);
    } catch {
      /* 読めない記録は飛ばす */
    }
  }
};
desk.add('main', line);
const ns: [string, Row][] = [];
read('names', (q) => {
  const { key, nm, row } = unpackName(q);
  if (app.names.some((n) => n.key === key || n.nm === nm)) return;
  app.names = [...app.names, { key, nm }];
  ns.push([key, row]);
});
app.setNames(app.names);
for (const [k, r] of ns) {
  const l = desk.lines.get(k);
  if (l) l.d = doc(r.i);
}
const past = (): void => {
  hist = [];
  read('hist', (v) => {
    const q = v as { s: unknown; v: never; deg: unknown; trig: unknown; nm?: PackedName[] },
      nm = q.nm ?? [];
    for (const n of nm) unpackName(n);
    hist.push({
      id: seq++,
      root: unpackRow(q.s),
      v: unpackVal(q.v),
      deg: q.deg === true,
      trig: q.trig === true,
      nm,
    });
  });
};
past();
/* 2 つのタブで開いたとき、ほかのタブで足した履歴をこのタブの保存で消さない */
follow('hist', () => {
  past();
  paint();
});
const first = stored('now');
try {
  if (Array.isArray(first)) desk.line.d = doc(unpackRow(first).i);
} catch {
  /* 読めない式は捨てて、空の式で始める */
}
ready = true;
layout();
desk.changed();
/* マウスで動かした図には、キーボード用の囲みを出さない */
for (const el of $$<SVGElement & HTMLElement>('[data-own]')) {
  el.addEventListener('pointerdown', () => el.classList.add('sci-held'), true);
}
addEventListener(
  'keydown',
  () => {
    for (const el of $$('.sci-held')) el.classList.remove('sci-held');
  },
  true,
);
