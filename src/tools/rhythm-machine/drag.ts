/**
 * ブロックのドラッグ: 棚のパターンを曲の並びへ置く・差し込む・使うフィルにする。並びのブロックを動かす・並びの外へ出して外す。
 * マウスは 6 px 動かしてからドラッグにする（それまでは押しただけ）。
 * 指は HOLD だけ押し続けてからドラッグにする。それより前に動かせば、ページや並びのスクロールに回す
 * （ドラッグを始めたあとは touchmove の既定の動きを止めて、スクロールさせない）。
 * 並びのブロックの両端とブロックの間のすき間に落とすと差し込み、真ん中に落とすと置き換える。
 * 長い並びは、ドラッグ中に並びの左右の端へ寄せると送る
 */
import { byId, MAX_SONG } from './song';
import { A } from './state';
import { ghostOf } from './view';

/** 落とした先 */
export type Target = { op: 'rep' | 'ins'; at: number } | { op: 'move'; at: number } | { op: 'rm' } | { op: 'fill' };

export interface Dragged {
  from: 'shelf' | 'song';
  pid: number;
  /** 並びの中の位置（棚から出したときは NaN） */
  slot: number;
}

/** マウスでドラッグを始めるまでに動かす距離 [px] */
const START = 6;
/** 指でドラッグを始めるまで押し続ける時間 [ms] */
const HOLD = 300;
/** 指を押し続ける間に、これより動かしたらスクロールとみなす [px] */
const SLOP = 8;
/** 並びのブロックの両端のこの割合に落とすと、置き換えずに差し込む */
const EDGE = 0.25;
/** 並びの端からこの幅に寄せると送る [px] と、1 コマに送る量 [px] */
const SCROLL_EDGE = 28;
const SCROLL_STEP = 8;

interface Drag extends Dragged {
  el: HTMLElement;
  x: number;
  y: number;
  /** 最後の指・マウスの位置 */
  lx: number;
  ly: number;
  id: number;
  touch: boolean;
  hold: ReturnType<typeof setTimeout> | undefined;
  ghost: HTMLElement | null;
  t: (Target & { el?: Element; cls?: string }) | null;
}

let cancel: () => void = () => undefined;
/** ドラッグをやめる（取り消し・プリセットの切り替えで、棚や並びを組み直す前に呼ぶ） */
export function cancelDrag(): void {
  cancel();
}

export function initDrag(drop: (t: Target, d: Dragged) => void): void {
  let dnd: Drag | null = null,
    dragEnd = -1e9;
  const tls = document.querySelector('#rm-tls') as HTMLElement;

  const clearMarks = () => {
    for (const el of document.querySelectorAll('.rm-rep, .rm-il, .rm-ir, .drop'))
      el.classList.remove('rm-rep', 'rm-il', 'rm-ir', 'drop');
  };

  /** 並びの中で、x より右にある最初のブロックの位置（ブロックの間のすき間に落としたときの差し込み先） */
  function gapAt(x: number): number {
    const blocks = [...document.querySelectorAll<HTMLElement>('#rm-song .rm-blk')];
    const j = blocks.findIndex((b) => {
      const r = b.getBoundingClientRect();
      return r.left + r.width / 2 > x;
    });
    return j < 0 ? blocks.length : j;
  }
  /** 差し込み先 k の目印を付けるブロックとクラス（k のブロックの左端か、末尾なら最後のブロックの右端） */
  function insMark(k: number): { el?: Element; cls: string } {
    const blocks = document.querySelectorAll('#rm-song .rm-blk');
    return k < blocks.length ? { el: blocks[k], cls: 'rm-il' } : { el: blocks[blocks.length - 1], cls: 'rm-ir' };
  }

  function target(d: Drag): void {
    clearMarks();
    const x = d.lx,
      el = document.elementFromPoint(x, d.ly),
      b = el?.closest<HTMLElement>('#rm-song .rm-blk'),
      add = el?.closest('#rm-add'),
      gap = !b && !add && el?.closest('#rm-song'),
      fs = el?.closest('#rm-fslot'),
      inTl = el?.closest('#rm-tls'),
      len = A.s.song.length;
    let t: Drag['t'] = null;
    if (d.from === 'shelf') {
      if (b) {
        const r = b.getBoundingClientRect(),
          f = (x - r.left) / r.width,
          j = Number(b.dataset.slot);
        if (len < MAX_SONG && f < EDGE) t = { op: 'ins', at: j, el: b, cls: 'rm-il' };
        else if (len < MAX_SONG && f > 1 - EDGE) t = { op: 'ins', at: j + 1, el: b, cls: 'rm-ir' };
        else t = { op: 'rep', at: j, el: b, cls: 'rm-rep' };
      } else if (gap && len < MAX_SONG) {
        const k = gapAt(x);
        t = { op: 'ins', at: k, ...insMark(k) };
      } else if (add && len < MAX_SONG) t = { op: 'ins', at: len, el: add, cls: 'drop' };
      else if (fs && byId(A.s, d.pid)?.fill) t = { op: 'fill', el: fs, cls: 'drop' };
    } else if (b || gap) {
      let k: number, mark: { el?: Element; cls: string };
      if (b) {
        const r = b.getBoundingClientRect(),
          j = Number(b.dataset.slot),
          left = (x - r.left) / r.width < 0.5;
        k = left ? j : j + 1;
        mark = { el: b, cls: left ? 'rm-il' : 'rm-ir' };
      } else {
        k = gapAt(x);
        mark = insMark(k);
      }
      if (k !== d.slot && k !== d.slot + 1) t = { op: 'move', at: k, ...mark };
    } else if (add) {
      if (d.slot !== len - 1) t = { op: 'move', at: len, el: add, cls: 'drop' };
    } else if (!inTl && !fs && len > 1) t = { op: 'rm' };
    if (t?.el && t.cls) t.el.classList.add(t.cls);
    d.ghost?.classList.toggle('rm-x', t?.op === 'rm');
    d.t = t;
  }

  function begin(d: Drag): void {
    d.ghost = ghostOf(d.el);
    /* ページの CSS は main の中だけに適用されるので、複製も main に置く（位置は画面に固定） */
    (d.el.closest('main') ?? document.body).append(d.ghost);
    if (d.from === 'song') d.el.classList.add('gone');
    document.body.style.cursor = 'grabbing';
    place(d);
    requestAnimationFrame(() => roll(d));
  }
  function place(d: Drag): void {
    if (!d.ghost) return;
    d.ghost.style.transform = `translate(${d.lx - 30}px,${d.ly - 26}px)`;
    target(d);
  }
  /** 並びの左右の端に寄せている間は、並びを送り続ける */
  function roll(d: Drag): void {
    if (dnd !== d || !d.ghost) return;
    const r = tls.getBoundingClientRect();
    if (d.ly > r.top - 20 && d.ly < r.bottom + 20 && tls.scrollWidth > tls.clientWidth) {
      const dx = d.lx < r.left + SCROLL_EDGE ? -SCROLL_STEP : d.lx > r.right - SCROLL_EDGE ? SCROLL_STEP : 0;
      if (dx) {
        const was = tls.scrollLeft;
        tls.scrollLeft += dx;
        if (tls.scrollLeft !== was) target(d);
      }
    }
    requestAnimationFrame(() => roll(d));
  }

  function finish(apply: boolean): void {
    const d = dnd;
    dnd = null;
    if (!d) return;
    clearTimeout(d.hold);
    if (!d.ghost) return;
    clearMarks();
    d.ghost.remove();
    d.el.classList.remove('gone');
    document.body.style.cursor = '';
    dragEnd = performance.now();
    if (apply && d.t) drop(d.t, d);
  }
  cancel = () => finish(false);

  document.addEventListener('pointerdown', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('#rm-shelf .rm-blk, #rm-song .rm-blk');
    if (!el || e.button !== 0 || !e.isPrimary) return;
    finish(false);
    const d: Drag = {
      el,
      from: el.closest('#rm-song') ? 'song' : 'shelf',
      pid: Number(el.dataset.pid),
      slot: el.dataset.slot === undefined ? Number.NaN : Number(el.dataset.slot),
      x: e.clientX,
      y: e.clientY,
      lx: e.clientX,
      ly: e.clientY,
      id: e.pointerId,
      touch: e.pointerType !== 'mouse',
      hold: undefined,
      ghost: null,
      t: null,
    };
    dnd = d;
    if (d.touch)
      d.hold = setTimeout(() => {
        if (dnd === d && !d.ghost) begin(d);
      }, HOLD);
  });
  document.addEventListener(
    'pointermove',
    (e) => {
      const d = dnd;
      if (!d || e.pointerId !== d.id) return;
      d.lx = e.clientX;
      d.ly = e.clientY;
      if (!d.ghost) {
        const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
        if (d.touch) {
          /* 押し続ける前に動かした: スクロールに回す */
          if (dist > SLOP) finish(false);
          return;
        }
        if (dist < START) return;
        begin(d);
      }
      e.preventDefault();
      place(d);
    },
    { passive: false },
  );
  /* 指でドラッグしている間は、ページと並びをスクロールさせない */
  document.addEventListener(
    'touchmove',
    (e) => {
      if (dnd?.ghost) e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener('contextmenu', (e) => {
    if (dnd?.touch) e.preventDefault();
  });
  document.addEventListener('pointerup', (e) => {
    if (dnd && e.pointerId === dnd.id) finish(true);
  });
  document.addEventListener('pointercancel', () => finish(false));
  /* ドラッグを終えた直後の click は、ブロックを押したことにしない */
  document.addEventListener(
    'click',
    (e) => {
      if (performance.now() - dragEnd < 80) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
}
