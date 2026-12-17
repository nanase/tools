/**
 * しくみの枠の段（components/HowSteps.astro）を動かす。決まりは design/page.md の「しくみの枠」。
 * - 図を押すと、その工程を再生中にする（li の data-on と button の aria-pressed）。再生は段ごとに 1 つで、
 *   別の図を押すと前の図は止まり、同じ図をもう一度押すと止まる。CSS の動き（styles/how.css の --how-k）は data-on で付き、
 *   canvas の図（lib/ui/how-anim.ts）は段に送る HOW_PLAY の知らせを受けて描く
 * - 押した工程を段の中央へ送る。両端の工程はスクロールの端で止まる
 * - まだスクロールできる側にだけ、矢印と端のぼかし（data-more）を出す。矢印は隣の工程を中央へ送る
 * - マウスでは段を引いて送る。DRAG px 動くまでは押したとみなす
 * - 縦の段は、工程が 3 つ見えて 4 つめが PEEK だけのぞく高さにする。読み込んだときの高さは HowSteps.astro の
 *   script が描く前に同じ式で決め、ここでは幅が変わったときに決め直す
 * - 動きを減らす設定では図を押せなくし、スクロールは一度に動かす
 */
import { RM } from './motion';

/** 再生する工程が変わったとき段（ol）に送る知らせ。detail は再生中の li、止めたら null */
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
    /* 押した矢印が端で隠れるときは、反対の矢印へ移す */
    const f = document.activeElement;
    prev.hidden = !s;
    next.hidden = !e;
    if (f === prev && !s && e) next.focus({ preventScroll: true });
    if (f === next && !e && s) prev.focus({ preventScroll: true });
  };
  const by = (dir: 1 | -1): void => {
    const li = steps[0];
    const min = (vertical() ? li.offsetHeight : li.offsetWidth) * SKIP;
    scrollTo(stepScroll(stops(), pos(), min, dir, limit()));
  };
  prev.addEventListener('click', () => by(-1));
  next.addEventListener('click', () => by(1));
  row.addEventListener('scroll', update, { passive: true });

  /* マウスで引いて送る。引いている間はスクロールのそろえを外し、離したら近い工程の中央に寄せる */
  let start: { x: number; y: number; p: number; id: number } | null = null;
  let dragged = false;
  row.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY, p: pos(), id: e.pointerId };
    dragged = false;
  });
  row.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!dragged) {
      if (!isDrag(dx, dy)) return;
      dragged = true;
      row.setPointerCapture(e.pointerId);
      row.classList.add('how-drag');
      getSelection()?.removeAllRanges();
    }
    if (vertical()) row.scrollTop = start.p - dy;
    else row.scrollLeft = start.p - dx;
  });
  const end = (): void => {
    if (!start) return;
    start = null;
    if (!dragged) return;
    const to = nearestStop(stops(), pos());
    const restore = (): void => row.classList.remove('how-drag');
    if (Math.abs(to - pos()) < 1) restore();
    else {
      afterScroll(row, restore);
      scrollTo(to);
    }
    /* 引いたあとに来るクリックを捨ててから戻す */
    setTimeout(() => {
      dragged = false;
    }, 0);
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', end);
  row.addEventListener(
    'click',
    (e) => {
      if (!dragged) return;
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
