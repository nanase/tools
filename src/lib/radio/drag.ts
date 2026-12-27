/** 図の上の横のドラッグとキーの操作（FM ラジオ・AM ラジオ） */
import { keySteps } from './keys';

/** 押した位置から横にこれだけ動くまでは、ドラッグとみなさない [px] */
const SLOP = 4;

export interface DragOptions {
  /** つかんだ位置からマークの中心まで [px]。null を返したら始めない */
  begin: (e: PointerEvent) => number | null;
  move: (e: PointerEvent, off: number) => void;
  /** 押した位置へすぐ動かす。指では縦のスクロールと見分けるため、その場で離したときに動かす */
  jump: boolean;
}
/** 横のドラッグ。縦のスクロールで値が変わらないように、横に動かしたときだけ move を呼ぶ */
export function drag(el: HTMLElement, { begin, move, jump }: DragOptions): void {
  let now: { id: number; off: number; x: number; y: number; on: boolean; still: boolean } | null = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const off = begin(e);
    if (off === null) return;
    const on = jump && e.pointerType !== 'touch';
    now = { id: e.pointerId, off, x: e.clientX, y: e.clientY, on, still: true };
    el.setPointerCapture(e.pointerId);
    if (on) move(e, off);
  });
  el.addEventListener('pointermove', (e) => {
    if (now?.id !== e.pointerId) return;
    const dx = Math.abs(e.clientX - now.x),
      dy = Math.abs(e.clientY - now.y);
    if (Math.max(dx, dy) >= SLOP) now.still = false;
    if (dx >= SLOP && dx > dy) now.on = true;
    if (now.on) move(e, now.off);
  });
  el.addEventListener('pointerup', (e) => {
    if (now?.id !== e.pointerId) return;
    if (jump && !now.on && now.still) move(e, now.off);
    now = null;
  });
  el.addEventListener('pointercancel', (e) => {
    if (now?.id === e.pointerId) now = null;
  });
}

/** キーで動かす。n は刻みの数（keys.ts） */
export function keys(el: HTMLElement, fn: (n: number) => void): void {
  el.addEventListener('keydown', (e) => {
    const n = keySteps(e);
    if (!n) return;
    e.preventDefault();
    fn(n);
  });
}
