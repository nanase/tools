/** 式の編集欄。部品をドラッグするか押して、式の空欄・横・右上・上にはめる */
import { $, $$ } from '@lib/ui/dom';
import { bump, type Entry, entered, places, press } from './entry';
import { type E, find, hasHole, hole, kids, remove, swap } from './expr';
import { lineHtml } from './line';
import { measure, nearest, type Spot, showMarks } from './marks';
import { kept, order, plain } from './order';
import { TILES, type Tile } from './parts';
import { type Held, heldTile, type Kind, place, sites, without } from './place';
import { math, numT } from './render';
import { canUndo, cur, edit, emit, onChange, S, undo } from './state';

/** 欄の字の大きさと、長い式を縮めるときの下限 [px] */
const FONT = 32,
  FONT_MIN = 15;
/** ドラッグとみなす動き・指で隠れないように部品を持ち上げる高さ [px] */
const SLOP = 6,
  LIFT = 54;
/** ドラッグ中と押したときに、場所を拾う距離 [px] */
const REACH = 70;

const span = (s: string): string => `<span>${s}</span>`;
const TIPS = ['横に置くと掛け算', '右上なら累乗', '外なら消去'].map(span).join('');
const tileOf = new Map(TILES.flatMap((g) => g.t).map((t) => [t.k, t]));

const walk = (e: E, f: (e: E) => void): void => {
  f(e);
  for (const c of kids(e)) walk(c, f);
};
const firstHole = (e: E): E | null => {
  if (e.t === 'hole') return e;
  for (const c of kids(e)) {
    const h = firstHole(c);
    if (h) return h;
  }
  return null;
};
const idAt = (t: EventTarget | null): number =>
  Number((t as Element | null)?.closest<HTMLElement>('[data-id]')?.dataset.id ?? 0);

export function mountEditor(): void {
  const root = $('#bo-ed'),
    well = $('#bo-well'),
    line = $('#bo-line'),
    marks = $('#bo-marks'),
    res = $('#bo-res'),
    bUndo = $<HTMLButtonElement>('#bo-undo'),
    bDel = $<HTMLButtonElement>('#bo-del'),
    bClear = $<HTMLButtonElement>('#bo-clear'),
    stepper = $('#bo-num'),
    value = $<HTMLButtonElement>('#bo-val'),
    pal = $('#bo-pal'),
    keys = $('#bo-keys'),
    tiles = $$<HTMLButtonElement>('[data-t]', pal);

  let held: Held | null = null,
    heldKey = '',
    spots: Spot[] = [],
    /** ポインタの位置のマーク。'out' は、離すと式から外れる位置 */
    hot = '',
    /** 選んだ部品の id。0 なら選んでいない */
    pick = 0,
    /** 欄に出している式の id */
    shown = 0,
    /** 数字の入力。null なら部品を並べている */
    entry: Entry | null = null,
    /** 選んだ小数の、− と + で動かす桁 */
    dp = 0;

  const picked = (): E | null => (pick ? find(cur().e, pick) : null);

  /* ---------- 描く ---------- */
  function render(): void {
    const it = cur();
    if (shown !== it.id) {
      shown = it.id;
      pick = 0;
      drop();
    }
    if (!picked()) pick = 0;
    if (!pick) entry = null;
    const p = picked(),
      n = p?.t === 'num' ? p : null,
      /* 書き直すとフォーカスが外れるので、同じ部品か欄の先頭に戻す */
      active = document.activeElement,
      had = line.contains(active),
      focus = idAt(active);
    line.innerHTML = lineHtml(it.e, pick, entry && { id: pick, s: entry.s });
    if (had)
      (line.querySelector<HTMLElement>(`[data-id="${focus}"]`) ?? $('[data-id]', line)).focus({ preventScroll: true });
    well.style.setProperty('--c', `var(--bo-s${it.c})`);
    line.style.fontSize = '';
    const room = well.clientWidth - 24;
    if (line.scrollWidth > room) line.style.fontSize = `${Math.max(FONT_MIN, (FONT * room) / line.scrollWidth)}px`;
    if (!pick) line.querySelector('.bo-h')?.classList.add('bo-next');
    stepper.classList.toggle('bo-off', !n);
    for (const b of $$<HTMLButtonElement>('button', stepper)) b.disabled = !n;
    value.textContent = n ? (entry?.s ?? numT(n.v)) : '';
    value.setAttribute('aria-pressed', String(!!entry));
    pal.hidden = !!entry;
    keys.hidden = !entry;
    bDel.disabled = !p || (p.t === 'hole' && it.e.id === pick);
    bUndo.disabled = !entry && !canUndo();
    bClear.disabled = it.e.t === 'hole';
    /* 押したボタンが隠れるか押せなくなったら、フォーカスを続きの操作へ移す */
    if (pal.hidden && pal.contains(active)) value.focus({ preventScroll: true });
    else if (keys.hidden && keys.contains(active)) tiles[0].focus({ preventScroll: true });
    else if (active instanceof HTMLButtonElement && active.disabled && root.contains(active))
      $('[data-id]', line).focus({ preventScroll: true });
    result();
  }
  /** 欄の下の 1 行。はめた後の式・整理した式・次にできる操作のどれかを出す */
  function hint(): string {
    if (S.pv) return span('はめると') + math(S.pv);
    const e = cur().e;
    if (hasHole(e)) return span(held ? 'はめる場所を選んでください。' : '空欄に部品をはめてください。');
    if (held) return heldKey ? span('はめる場所を選んでください。') : TIPS;
    if (entry) return span('数字を入力してください。');
    const p = plain(e);
    if (p) return span('計算すると') + math(p);
    if (!kept(e)) return span('定数倍と小さい項を除くと') + math(order(e));
    return picked()?.t === 'num' ? span('− と + の間の数を押すと、数字で入力できます。') : TIPS;
  }
  let last = '';
  function result(): void {
    const h = hint();
    if (h !== last) res.innerHTML = last = h;
  }

  /* ---------- 数字の入力 ---------- */
  function open(): void {
    const p = picked();
    if (p?.t !== 'num') return;
    entry = { s: p.v === Math.E ? '' : String(p.v), fresh: true };
    emit();
  }
  function type(k: string): void {
    const p = picked();
    if (!entry || p?.t !== 'num') return;
    if (k === 'ok') {
      commit();
      /* 選んだままにすると、次に押した部品が今の数を包む */
      pick = 0;
      return;
    }
    entry = press(entry, k);
    const v = entered(entry.s);
    S.pv = v && v !== p.v ? swap(cur().e, pick, { ...p, v }) : null;
    emit();
  }
  /** 入力を確定する。空や 0 なら元の数に戻す */
  function commit(): void {
    const p = picked();
    if (!entry || p?.t !== 'num') return;
    const v = entered(entry.s);
    close();
    if (!v) return;
    dp = places(v);
    edit(swap(cur().e, pick, { ...p, v }));
  }
  function close(): void {
    entry = null;
    S.pv = null;
    emit();
  }
  keys.addEventListener('click', (e) => {
    const k = (e.target as Element).closest<HTMLElement>('[data-n]')?.dataset.n;
    if (k) type(k);
  });
  value.addEventListener('click', () => (entry ? commit() : open()));
  stepper.addEventListener('click', (e) => {
    const d = Number((e.target as Element).closest<HTMLElement>('[data-d]')?.dataset.d ?? 0);
    if (!d) return;
    commit();
    const p = picked();
    if (p?.t === 'num') edit(swap(cur().e, pick, { ...p, v: bump(p.v, d, dp) }));
  });

  /* ---------- 持つ・はめる ---------- */
  function take(h: Held, key: string): void {
    held = h;
    heldKey = key;
    spots = measure(line, sites(cur().e, h), h.plus);
    showMarks(marks, spots);
    well.classList.add('bo-holding');
    result();
  }
  function drop(): void {
    held = null;
    heldKey = '';
    spots = [];
    hot = '';
    S.pv = null;
    marks.textContent = '';
    well.classList.remove('bo-holding');
    for (const t of tiles) t.setAttribute('aria-pressed', 'false');
  }
  /** (x, y) に最も近い場所。持っている間にスクロールしても合うように、そのつど測り直す */
  function locate(x: number, y: number): Spot | null {
    if (held) spots = measure(line, sites(cur().e, held), held.plus);
    return nearest(spots, x, y, REACH);
  }
  /** 手を離すとはまる場所 s を示し、はめた後の式を見本にする。out なら、離すと式から外れる */
  function aim(s: Spot | null, out = false): void {
    const at = s ? s.k + s.id : out ? 'out' : '';
    if (!held || at === hot) return;
    hot = at;
    [...marks.children].forEach((m, i) => {
      m.classList.toggle('bo-hot', spots[i] === s);
    });
    const e = cur().e;
    S.pv = s && s.k !== 'back' ? place(e, held, s) : out && held.from ? without(e, held) : null;
    result();
    emit();
  }
  /** はめた式にする。「好きな数」をはめたら、そのまま数字の入力に移る */
  function put(e: E, key: string): void {
    const old = new Set<number>();
    walk(cur().e, (q) => old.add(q.id));
    pick = 0;
    edit(e);
    if (key === 'num')
      walk(cur().e, (q) => {
        if (q.t === 'num' && !old.has(q.id)) pick = q.id;
      });
    if (pick) open();
  }

  /* ---------- ドラッグ ---------- */
  interface Drag {
    id: number;
    x: number;
    y: number;
    touch: boolean;
    key: string;
    /** 持つ部品とその見た目。入力中の数を確定した後の値を使うため、ドラッグを始めてから作る */
    make: () => readonly [h: Held, face: string];
    ghost: HTMLElement | null;
  }
  let g: Drag | null = null;
  const down = (e: PointerEvent, key: string, make: Drag['make']): void => {
    if (e.button || g) return;
    g = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      touch: e.pointerType === 'touch',
      key,
      make,
      ghost: null,
    };
  };
  pal.addEventListener('pointerdown', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-t]'),
      t = tileOf.get(b?.dataset.t ?? '');
    if (b && t) down(e, t.k, () => [heldTile(t), t.h]);
  });
  line.addEventListener('pointerdown', (e) => {
    const id = idAt(e.target);
    if (!id) return;
    down(e, '', () => {
      const x = find(cur().e, id) ?? cur().e;
      return [{ e: x, w: false, plus: false, from: x.id }, x.t === 'hole' ? '<i class="bo-e"></i>' : math(x, false)];
    });
  });
  function lift(d: Drag): HTMLElement {
    commit();
    drop();
    const [h, face] = d.make();
    take(h, '');
    const q = document.createElement('div');
    q.className = 'bo-ghost';
    q.innerHTML = face;
    root.append(q);
    if (h.from) line.querySelector(`[data-id="${h.from}"]`)?.classList.add('bo-lift');
    return q;
  }
  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    /* 画面の外で離すと、離したことが伝わらない */
    if (!e.buttons) {
      up(true);
      return;
    }
    if (!g.ghost && Math.hypot(e.clientX - g.x, e.clientY - g.y) < SLOP) return;
    g.ghost ??= lift(g);
    const x = e.clientX,
      y = e.clientY - (g.touch ? LIFT : 0),
      w = well.getBoundingClientRect(),
      inside = x > w.left - 10 && x < w.right + 10 && y > w.top - 24 && y < w.bottom + 24,
      s = inside ? locate(x, y) : null,
      out = !inside && !!held?.from;
    g.ghost.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    g.ghost.classList.toggle('bo-del', out);
    g.ghost.classList.toggle('bo-ok', !!s);
    aim(s, out);
  });
  const stop = (e: Event): void => {
    e.stopPropagation();
    e.preventDefault();
  };
  function up(cancel: boolean): void {
    if (!g) return;
    const d = g,
      pv = S.pv;
    g = null;
    if (!d.ghost) return;
    d.ghost.remove();
    line.querySelector('.bo-lift')?.classList.remove('bo-lift');
    drop();
    pick = 0;
    if (pv && !cancel) put(pv, d.key);
    emit();
    /* ドラッグの後の click で選ばない */
    addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', stop, { capture: true }), 0);
  }
  addEventListener('pointerup', (e) => {
    if (e.pointerId === g?.id) up(false);
  });
  addEventListener('pointercancel', (e) => {
    if (e.pointerId === g?.id) up(true);
  });

  /* ---------- 押す ---------- */
  function tap(b: HTMLButtonElement, t: Tile): void {
    /* ドラッグ中に、別の指で押したとき */
    if (g?.ghost) return;
    const on = b.getAttribute('aria-pressed') === 'true',
      e = cur().e,
      p = picked();
    drop();
    emit();
    if (on) return;
    if (t.k === 'num' && p?.t === 'num' && !hasHole(e)) {
      open();
      return;
    }
    /* 選んだ空欄か最初の空欄に入れる。空欄がなければ、選んだ部品を置き換えるか包む */
    const to = p?.t === 'hole' ? p : (firstHole(e) ?? p);
    if (to) {
      put(place(e, heldTile(t), { k: to.t === 'hole' ? 'fill' : 'on', id: to.id }), t.k);
      return;
    }
    b.setAttribute('aria-pressed', 'true');
    take(heldTile(t), t.k);
  }
  pal.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-t]'),
      t = tileOf.get(b?.dataset.t ?? '');
    if (b && t) tap(b, t);
  });
  well.addEventListener('pointermove', (e) => {
    if (held && !g && e.pointerType === 'mouse') aim(locate(e.clientX, e.clientY));
  });
  well.addEventListener('pointerleave', () => {
    if (held && !g) aim(null);
  });
  well.addEventListener('click', (e) => {
    if (g?.ghost) return;
    if (held) {
      const s = locate(e.clientX, e.clientY),
        h = held,
        key = heldKey;
      drop();
      if (s) put(place(cur().e, h, s), key);
      emit();
      return;
    }
    const id = idAt(e.target);
    commit();
    choose(id);
  });
  /** 持っている部品を、キーで選んだ部品にはめる。包める部品は包み、ほかは右に掛ける */
  function dropOn(id: number): void {
    if (!held) return;
    const h = held,
      key = heldKey,
      all = sites(cur().e, h),
      kinds: Kind[] = h.plus ? ['fill', 'R', 'on'] : h.w ? ['fill', 'on', 'R'] : ['fill', 'R', 'L', '^'],
      s = kinds.map((k) => all.find((q) => q.k === k && q.id === id)).find(Boolean);
    if (!s) return;
    drop();
    put(place(cur().e, h, s), key);
    emit();
  }
  /** 部品を選ぶ。選んである部品なら選択をやめる */
  function choose(id: number): void {
    pick = pick === id ? 0 : id;
    const p = picked();
    dp = p?.t === 'num' && p.v !== Math.E ? places(p.v) : 0;
    emit();
  }
  /* 欄の外を押したら入力を確定する。押した先がほかの式を選ぶより前に行う */
  document.addEventListener(
    'click',
    (e) => {
      if (entry && !root.contains(e.target as Node)) commit();
    },
    true,
  );
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.isConnected) return;
    if (held && !well.contains(t) && !pal.contains(t)) {
      drop();
      emit();
    }
  });

  /* ---------- キーボード ---------- */
  line.addEventListener('keydown', (e) => {
    const id = idAt(e.target);
    if (!id || entry) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (held) dropOn(id);
      else choose(id);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      drop();
      edit(remove(cur().e, id));
    }
  });
  addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest('input,textarea,select')) return;
      if (e.key === 'Escape' && (entry || held)) {
        up(true);
        drop();
        close();
        return;
      }
      const digit = /^[0-9.]$/.test(e.key);
      if (!entry && digit && picked()?.t === 'num') open();
      if (!entry) return;
      const k = digit ? e.key : e.key === 'Backspace' ? 'back' : e.key === 'Enter' ? 'ok' : '';
      /* 数字のボタンの上の Enter では、そのボタンを押す */
      if (!k || (k === 'ok' && (e.target as Element).closest('button'))) return;
      stop(e);
      type(k);
    },
    true,
  );

  /* ---------- 選んだ部品と式の操作 ---------- */
  const act = (b: HTMLButtonElement, f: (id: number) => void): void => {
    b.addEventListener('click', () => {
      if (g?.ghost) return;
      const id = pick;
      drop();
      pick = 0;
      entry = null;
      f(id);
      emit();
    });
  };
  act(bDel, (id) => edit(remove(cur().e, id)));
  act(bClear, () => edit(hole()));
  bUndo.addEventListener('click', () => {
    if (g?.ghost) return;
    drop();
    /* 入力中なら、その入力だけをやめる */
    if (entry) {
      close();
      return;
    }
    pick = 0;
    undo();
  });

  let width = innerWidth;
  addEventListener('resize', () => {
    /* スマートフォンでは、スクロールで高さだけが変わる */
    if (g?.ghost || innerWidth === width) return;
    width = innerWidth;
    drop();
    render();
  });
  onChange(() => {
    if (!g?.ghost && !held) render();
  });
  render();
}
