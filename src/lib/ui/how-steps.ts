/**
 * 「しくみ」パネルの段（components/HowSteps.astro）を動かす。決まりは design/page.md の「しくみのパネル」。
 * - 図を押すと、その工程を再生中にする（li の data-on と button の aria-pressed）。再生は段ごとに 1 つで、
 *   別の図を押すと前の図は止まり、同じ図をもう一度押すと止まる。CSS の動き（styles/how.css の --how-k）は data-on で付き、
 *   canvas の図（lib/ui/how-anim.ts）は段に送る HOW_PLAY のメッセージを受けて描く
 * - 押した工程を段の中央へ送る。両端の工程はスクロールの端で止まる
 * - まだスクロールできる側にだけ、矢印と端のぼかし（data-more）を出す。矢印は隣の工程を中央へ送る
 * - マウスでは段を引いて送る。DRAG px 動くまでは押したとみなす
 * - 縦の段は、工程が 3 つ見えて 4 つめが PEEK だけのぞく高さにする。読み込んだときの高さは HowSteps.astro の
 *   script が描く前に同じ式で決め、ここでは幅が変わったときに決め直す
 * - 動きを減らす設定では図を押せなくし、スクロールは一度に動かす
 */
import { RM } from './motion';

/** 再生する工程が変わったとき段（ol）に送るメッセージ。detail は再生中の li、止めたら null */
export const HOW_PLAY = 'how-play';
/** これより動かしたら引いたとみなす [px] */
export const DRAG = 5;
/** 縦の段で 4 つめの工程がのぞく割合 */
export const PEEK = 0.3;
/** 矢印で送るとき、工程の長さのこの割合より近い止まる位置は飛ばす */
const SKIP = 0.4;

/** 画面上の始まりと長さ */
export interface Span {
  start: number;
  size: number;
}

export const isDrag = (dx: number, dy: number): boolean => Math.hypot(dx, dy) >= DRAG;

/** 工程の中央を段の中央に合わせるスクロール位置。pos はいまの位置で、0〜limit に収める（両端の工程は端で止まる） */
export function centerScroll(pos: number, row: Span, step: Span, limit: number): number {
  const p = pos + step.start + step.size / 2 - (row.start + row.size / 2);
  return Math.max(0, Math.min(limit, p));
}

/** 矢印で送る先。dir の向きで、いまの位置から min 以上離れた最初の止まる位置。無ければその向きの端 */
export function stepScroll(stops: readonly number[], pos: number, min: number, dir: 1 | -1, limit: number): number {
  const s = [...stops].sort((a, b) => a - b);
  return dir > 0 ? (s.find((v) => v >= pos + min) ?? limit) : (s.findLast((v) => v <= pos - min) ?? 0);
}

/** いちばん近い止まる位置 */
export const nearestStop = (stops: readonly number[], pos: number): number =>
  stops.reduce((a, v) => (Math.abs(v - pos) < Math.abs(a - pos) ? v : a));

/** 縦の段の高さ。tops は工程の上端、last は 4 つめの高さ、pad は段の上の余白。工程が 4 つ未満なら高さを決めない */
export function fitHeight(tops: readonly number[], last: number, pad: number): number | null {
  if (tops.length < 4) return null;
  return Math.round(tops[3] - tops[0] + last * PEEK + pad);
}

/** 端の矢印を出し入れした後のフォーカスの移り先。f はフォーカスのある矢印、s・e は前・次の矢印を出すか。
 * フォーカスのある矢印が消えるときは反対の矢印へ、それも無ければ段へ移す。移さなくてよければ null */
export function refocus(f: 'prev' | 'next' | null, s: boolean, e: boolean): 'prev' | 'next' | 'row' | null {
  if (f === 'prev' && !s) return e ? 'next' : 'row';
  if (f === 'next' && !e) return s ? 'prev' : 'row';
  return null;
}

/** 最後に始めた操作の後始末だけを通す。返す関数で包んだ処理は、そのあとにもう一度呼ばれると何もしない */
export function lastOnly(): (fn: () => void) => () => void {
  let n = 0;
  return (fn) => {
    const me = ++n;
    return () => {
      if (me === n) fn();
    };
  };
}

/** マウスで引く操作の動き */
export type DragMove =
  /** 押した指のイベントではない */
  | { t: 'skip' }
  /** ボタンが離れていた（段の外で離した） */
  | { t: 'end' }
  /** まだ押しただけ */
  | { t: 'press' }
  /** 引いている。pos はスクロール位置、first は引き始め */
  | { t: 'drag'; pos: number; first: boolean };

/** マウスで引く 1 回の操作。押した指（pointerId）のイベントだけを見て、DRAG px 動くまでは押したとみなす */
export class MouseDrag {
  #s: { id: number; x: number; y: number; p: number } | null = null;
  #dragged = false;

  get active(): boolean {
    return this.#s !== null;
  }

  /** 押した。p はそのときのスクロール位置 */
  down(id: number, x: number, y: number, p: number): void {
    this.#s = { id, x, y, p };
    this.#dragged = false;
  }

  /** 動いた。buttons は PointerEvent.buttons で、左のボタンが離れていれば終わりとみなす */
  move(id: number, x: number, y: number, buttons: number, vertical: boolean): DragMove {
    const s = this.#s;
    if (!s || id !== s.id) return { t: 'skip' };
    if (!(buttons & 1)) return { t: 'end' };
    const dx = x - s.x;
    const dy = y - s.y;
    const first = !this.#dragged;
    if (first && !isDrag(dx, dy)) return { t: 'press' };
    this.#dragged = true;
    return { t: 'drag', pos: s.p - (vertical ? dy : dx), first };
  }

  /** 押した指のイベントか */
  own(id: number): boolean {
    return this.#s?.id === id;
  }

  /** 終える。引いていたかを返す */
  end(): boolean {
    const d = this.#s !== null && this.#dragged;
    this.#s = null;
    this.#dragged = false;
    return d;
  }
}

const smooth = (): ScrollBehavior => (RM.matches ? 'instant' : 'smooth');

/** スクロールが止まってから fn を呼ぶ。scrollend の無いブラウザでは時間で待つ */
function afterScroll(el: HTMLElement, fn: () => void): void {
  if ('onscrollend' in el) el.addEventListener('scrollend', fn, { once: true });
  else setTimeout(fn, 600);
}

/** g は HowSteps.astro の .how-g（矢印と段を包む要素） */
export function mountHowSteps(g: HTMLElement): void {
  const row = g.querySelector<HTMLElement>(':scope > .how');
  const prev = g.querySelector<HTMLButtonElement>(':scope > .how-pv');
  const next = g.querySelector<HTMLButtonElement>(':scope > .how-nx');
  if (!row || !prev || !next) return;
  const steps = [...row.children] as HTMLElement[];
  const buttons = [...row.querySelectorAll<HTMLButtonElement>('.how-b')];

  const vertical = (): boolean => getComputedStyle(row).gridAutoFlow.startsWith('row');
  const limit = (): number => (vertical() ? row.scrollHeight - row.clientHeight : row.scrollWidth - row.clientWidth);
  const pos = (): number => (vertical() ? row.scrollTop : row.scrollLeft);
  const span = (r: DOMRect, v: boolean): Span =>
    v ? { start: r.top, size: r.height } : { start: r.left, size: r.width };
  const center = (li: HTMLElement): number => {
    const v = vertical();
    return centerScroll(pos(), span(row.getBoundingClientRect(), v), span(li.getBoundingClientRect(), v), limit());
  };
  const stops = (): number[] => [...new Set(steps.map((li) => Math.round(center(li))))];
  const scrollTo = (p: number): void => row.scrollTo({ [vertical() ? 'top' : 'left']: p, behavior: smooth() });

  /* 再生 */
  let on: HTMLElement | null = null;
  const play = (li: HTMLElement | null): void => {
    if (on === li) return;
    for (const s of steps) {
      s.toggleAttribute('data-on', s === li);
      s.querySelector('.how-b')?.setAttribute('aria-pressed', String(s === li));
    }
    on = li;
    row.dispatchEvent(new CustomEvent<HTMLElement | null>(HOW_PLAY, { detail: li }));
  };
  const syncRM = (): void => {
    /* 押せなくなる図のボタンにフォーカスがあれば、段へ移す（無効にするとフォーカスの行き場が無くなる） */
    if (RM.matches && buttons.some((b) => b === document.activeElement)) row.focus({ preventScroll: true });
    for (const b of buttons) b.disabled = RM.matches;
    if (RM.matches) play(null);
  };
  RM.addEventListener('change', syncRM);
  syncRM();
  for (const b of buttons) {
    b.addEventListener('click', () => {
      const li = b.closest<HTMLElement>('.how-s');
      if (!li) return;
      play(on === li ? null : li);
      scrollTo(center(li));
    });
  }

  /* 端の矢印とぼかし */
  const update = (): void => {
    const max = limit();
    const p = pos();
    const s = max > 1 && p > 1;
    const e = max > 1 && p < max - 1;
    row.dataset.more = [s ? 'start' : '', e ? 'end' : ''].join(' ').trim();
    const a = document.activeElement;
    prev.hidden = !s;
    next.hidden = !e;
    const to = refocus(a === prev ? 'prev' : a === next ? 'next' : null, s, e);
    if (to) ({ prev, next, row })[to].focus({ preventScroll: true });
  };
  const by = (dir: 1 | -1): void => {
    const li = steps[0];
    const min = (vertical() ? li.offsetHeight : li.offsetWidth) * SKIP;
    scrollTo(stepScroll(stops(), pos(), min, dir, limit()));
  };
  prev.addEventListener('click', () => by(-1));
  next.addEventListener('click', () => by(1));
  row.addEventListener('scroll', update, { passive: true });

  /* マウスで引いて送る。引いている間はスクロールのそろえを外し、離したら近い工程の中央に寄せる。
     段の外で離すこともあるので、押した後の動きと離したのは window で受ける */
  const drag = new MouseDrag();
  const turn = lastOnly();
  /** 寄せ終えたらそろえを戻す。次に引き始めたら、前の操作の分は戻さない */
  let restore = (): void => {};
  /** 引いたあとに来るクリックを捨てる */
  let swallow = false;
  const finish = (): void => {
    listen(false);
    if (!drag.end()) return;
    const to = nearestStop(stops(), pos());
    const done = restore;
    if (Math.abs(to - pos()) < 1) done();
    else {
      afterScroll(row, done);
      scrollTo(to);
    }
    swallow = true;
    setTimeout(() => {
      swallow = false;
    }, 0);
  };
  const onMove = (e: PointerEvent): void => {
    const m = drag.move(e.pointerId, e.clientX, e.clientY, e.buttons, vertical());
    if (m.t === 'end') finish();
    if (m.t !== 'drag') return;
    if (m.first) {
      restore = turn(() => row.classList.remove('how-drag'));
      row.setPointerCapture(e.pointerId);
      row.classList.add('how-drag');
      getSelection()?.removeAllRanges();
    }
    if (vertical()) row.scrollTop = m.pos;
    else row.scrollLeft = m.pos;
  };
  const onUp = (e: PointerEvent): void => {
    if (drag.own(e.pointerId)) finish();
  };
  const listen = (on: boolean): void => {
    if (on) {
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      window.addEventListener('blur', finish);
    } else {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', finish);
    }
  };
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.down(e.pointerId, e.clientX, e.clientY, pos());
    listen(true);
  });
  row.addEventListener(
    'click',
    (e) => {
      if (!swallow) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );

  /* 縦の段の高さ。幅が変わると工程の高さも変わるので決め直す */
  const sizeRow = (): void => {
    if (!row.clientWidth) return;
    const h = vertical()
      ? fitHeight(
          steps.map((li) => li.getBoundingClientRect().top),
          steps[3]?.getBoundingClientRect().height ?? 0,
          Number.parseFloat(getComputedStyle(row).paddingTop),
        )
      : null;
    row.style.maxHeight = h === null ? '' : `${h}px`;
  };
  new ResizeObserver(() => {
    sizeRow();
    update();
    row.classList.toggle('how-grab', limit() > 1);
  }).observe(row);
}

/** ページの段をすべて動かす。HowSteps.astro の script が呼ぶ */
export function mountAllHowSteps(): void {
  for (const g of document.querySelectorAll<HTMLElement>('.how-g')) mountHowSteps(g);
}
