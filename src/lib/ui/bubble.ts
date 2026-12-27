/**
 * 場所を取らない吹き出し（ページに重ねて出す。開いても閉じても下の行は動かない）。3 つの使い方がある。
 * - 行のメッセージ（rowNote）: マーク（.nt。値の欄の角に重ねるか、チップの行は項目名の横）を出し、操作に応じて出たときは 3 秒だけ開く。
 *   開いた直後や演奏中に出たものは開かない。マークを押すか指すと開く
 * - 省いた文字（initClip）: 1 行に収めて … で省く要素（CLIP）を指すか押すと、省いているときだけ全文を出す
 * - アイコンのボタンの名前（initTips）: data-tip を持つボタンを指すとすぐ、指で押し続けると名前を出す。ページが呼んだときだけ働く
 * 揺れの決まりは design/page.md の「動いても場所を変えない」
 */
import { perfNow } from '../num/clock';
import type { MsgKind } from './param';
import { TipHold } from './tip-hold';

/** 1 行に収めて … で省く要素。指すか押すと全文を出す */
const CLIP = '.clip, .prow.off .sc, .prow.off .c-off, .m dd, .m-sub, .m-note, .sbar > *, .tp-tm > *';
/** 出たときに開いておく長さ [ms] */
const AUTO = 3000;
/** マウスで指してから開くまで [ms] */
const HOVER = 200;
/** 操作から何 ms 以内に出たメッセージを、操作に応じたものとして開くか */
const AFTER_INPUT = 1500;
let lastInput = -Infinity;

let el: HTMLElement | null = null;
let anchor: Element | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function bubble(): HTMLElement {
  if (el) return el;
  el = document.createElement('div');
  el.className = 'desc fl';
  el.setAttribute('role', 'tooltip');
  el.hidden = true;
  document.body.append(el);
  document.addEventListener('click', (e) => {
    const n = e.target as Node;
    if (anchor && !anchor.contains(n) && !el?.contains(n)) hide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });
  addEventListener('resize', () => {
    if (anchor) place(anchor);
  });
  return el;
}

/** a の下に text を出す。ms を渡すとその時間で閉じる。マーク（.nt）なら行の下に出し、矢印をマークに向ける */
function show(a: Element, text: string, kind: MsgKind = '', ms = 0): void {
  const b = bubble();
  /* 全画面の間は、そのパネルの中に表示する（パネルの外はブラウザの全画面では描かれず、fixed の要素にも隠れる） */
  const host = document.querySelector<HTMLElement>('.fs-on') ?? document.body;
  if (b.parentElement !== host) host.append(b);
  b.classList.toggle('fx', host !== document.body);
  clearTimeout(timer);
  anchor = a;
  b.textContent = text;
  b.classList.toggle('er', kind === 'er');
  /* マーク（.nt）から開いた行のメッセージには、左に i・! を出す（site.css の .desc.fl.nb） */
  b.classList.toggle('nb', a.matches('.nt'));
  b.hidden = false;
  place(a);
  if (ms) timer = setTimeout(hide, ms);
}

/** 吹き出しを a（マークなら行、data-tip-box の中ならその要素）の下に合わせる（矢印は a の中央、画面の端から 16 px は空ける） */
function place(a: Element): void {
  const b = bubble(),
    r = a.getBoundingClientRect(),
    under = (a.matches('.nt') && a.closest('.prow')) || a.closest('[data-tip-box]') || a,
    w = b.offsetWidth,
    /* 全画面のパネルの中では fixed なので、スクロールの量を足さない */
    sx = b.classList.contains('fx') ? 0 : scrollX,
    sy = b.classList.contains('fx') ? 0 : scrollY,
    cx = r.left + r.width / 2 + sx;
  const left = Math.max(sx + 16, Math.min(cx - 24, sx + document.documentElement.clientWidth - 16 - w));
  b.style.left = `${left}px`;
  b.style.top = `${under.getBoundingClientRect().bottom + sy + 8}px`;
  b.style.setProperty('--ax', `${cx - left}px`);
}

export function hide(): void {
  clearTimeout(timer);
  anchor = null;
  if (el) el.hidden = true;
}

/** 行（.prow）のメッセージをマークと吹き出しに出す。text が空ならマークを消す。新しい文のときだけ吹き出しを開く */
export function rowNote(row: HTMLElement, text: string, kind: MsgKind = ''): void {
  const nt = row.querySelector<HTMLElement>(':scope > .c-val > .nt, :scope > .c-name > .nt');
  if (!nt) return;
  const was = nt.dataset.t ?? '';
  nt.dataset.t = text;
  nt.classList.toggle('on', !!text);
  nt.classList.toggle('er', kind === 'er');
  nt.title = text;
  if (!text) {
    if (anchor === nt) hide();
    return;
  }
  if (text !== was && perfNow() - lastInput < AFTER_INPUT && row.getClientRects().length) show(nt, text, kind, AUTO);
}

/** 省いた要素の全文（省いていなければ空） */
function clipped(t: Element): string {
  const v = t.matches('.sc') ? t.querySelector('.sc-v') : t;
  if (!v || v.scrollWidth <= v.clientWidth + 1) return '';
  return (v.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** マーク（.nt）と、省いた文字の吹き出しを有効にする。initToolPage から 1 度だけ呼ぶ */
export function initClip(): void {
  let touch = false;
  let hov: ReturnType<typeof setTimeout> | undefined;
  const target = (e: Event) => {
    const t = e.target as Element;
    const nt = t.closest?.('.nt.on');
    if (nt) return nt;
    if (t.closest?.('button, a, input, select, textarea, label')) return null;
    return t.closest?.(CLIP) ?? null;
  };
  const open = (t: Element) => {
    if (t.matches('.nt')) show(t, (t as HTMLElement).dataset.t ?? '', t.classList.contains('er') ? 'er' : '');
    else {
      const s = clipped(t);
      if (s) show(t, s);
    }
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      touch = e.pointerType !== 'mouse';
      lastInput = perfNow();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    () => {
      lastInput = perfNow();
    },
    true,
  );
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const t = target(e);
    clearTimeout(hov);
    if (t && t !== anchor) hov = setTimeout(() => open(t), HOVER);
  });
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType !== 'mouse') return;
    const t = target(e);
    if (!t || t.contains(e.relatedTarget as Node)) return;
    clearTimeout(hov);
    if (t === anchor) hide();
  });
  document.addEventListener('click', (e) => {
    const t = target(e);
    if (!t || (!touch && !t.matches('.nt'))) return;
    if (t === anchor) hide();
    else open(t);
  });
}

/** マウスで指してからアイコンのボタンの名前を出すまで [ms]。ブラウザの title より早く出す */
const TIP_HOVER = 90;
/** 指で押し続けてから名前を出すまで [ms]。動かしたら出さない */
const TIP_PRESS = 450;
/** 指を離してから名前を閉じるまで [ms] */
const TIP_KEEP = 1500;

/**
 * アイコンだけのボタンの名前（data-tip）を吹き出しに出す。マウスは指してすぐ、キーボードは移ったとき、指は押し続けたときに出す。
 * 読み上げの名前は aria-label に別に持つ（title は付けない。ブラウザの吹き出しと 2 重になるため）。
 * 指で押し続けて名前を出したときは、離したあとの click を 1 回だけ止め（ボタンの操作を走らせない）、名前を TIP_KEEP だけ残す。
 * data-tip-hold="off" の要素（押し続けると別の動きをするもの: 繰り返しのボタン・ドラッグで動かすブロック）は、指では出さない。
 * data-tip-tap の要素（説明を出すだけの項目名）は、押したときにも出し、ほかを押すと閉じる。
 * 名前を変えたボタンは、次に出すときに新しい名前を出す。今はリズムマシンと FM ラジオのページだけが呼ぶ
 */
export function initTips(root: ParentNode = document): void {
  let hov: ReturnType<typeof setTimeout> | undefined;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let keep: ReturnType<typeof setTimeout> | undefined;
  /** この仕組みで開いた吹き出しの元（ほかの吹き出しは閉じない） */
  let mine: Element | null = null;
  const hold = new TipHold();
  /** 最後に押したのが指か */
  let touch = false;
  const of = (e: Event) => (e.target as Element).closest?.<HTMLElement>('[data-tip]') ?? null;
  const open = (el: HTMLElement) => {
    const text = el.dataset.tip;
    if (!text || !el.isConnected || !root.contains(el)) return;
    clearTimeout(keep);
    show(el, text);
    mine = el;
  };
  const close = (el: Element | null = mine) => {
    if (!el || el !== mine) return;
    clearTimeout(keep);
    if (anchor === el) hide();
    mine = null;
  };
  root.addEventListener('pointerover', (e) => {
    const p = e as PointerEvent,
      el = of(e);
    if (p.pointerType !== 'mouse' || !el || p.buttons) return;
    clearTimeout(hov);
    hov = setTimeout(() => open(el), TIP_HOVER);
  });
  root.addEventListener('pointerout', (e) => {
    const p = e as PointerEvent,
      el = of(e);
    if (p.pointerType !== 'mouse' || !el || el.contains(p.relatedTarget as Node)) return;
    clearTimeout(hov);
    close(el);
  });
  root.addEventListener('pointerdown', (e) => {
    const p = e as PointerEvent,
      el = of(e);
    clearTimeout(hov);
    clearTimeout(wait);
    close();
    touch = p.pointerType !== 'mouse';
    if (!el || !touch || el.dataset.tipHold === 'off') return;
    hold.press(p.clientX, p.clientY);
    wait = setTimeout(() => {
      if (hold.due()) open(el);
    }, TIP_PRESS);
  });
  root.addEventListener('pointermove', (e) => {
    const p = e as PointerEvent;
    if (hold.move(p.clientX, p.clientY)) clearTimeout(wait);
  });
  const lift = (shown: boolean) => {
    clearTimeout(wait);
    if (!shown || !mine) return;
    const el = mine;
    keep = setTimeout(() => close(el), TIP_KEEP);
  };
  root.addEventListener('pointerup', () => lift(hold.lift(perfNow())));
  root.addEventListener('pointercancel', () => lift(hold.cancel()));
  /* 名前を読むために押し続けた指の click は、ボタンへ届く前に止める */
  root.addEventListener(
    'click',
    (e) => {
      if (!hold.click(perfNow())) return;
      e.stopPropagation();
      e.preventDefault();
    },
    true,
  );
  root.addEventListener('click', (e) => {
    const el = of(e);
    if (el?.dataset.tipTap !== undefined) open(el);
  });
  /* 押し続けたときの文脈メニュー（Android）を出さない */
  root.addEventListener('contextmenu', (e) => {
    if (touch && of(e)) e.preventDefault();
  });
  root.addEventListener('focusin', (e) => {
    const el = of(e);
    if (el?.matches(':focus-visible')) open(el);
  });
  root.addEventListener('focusout', (e) => close(of(e)));
}
