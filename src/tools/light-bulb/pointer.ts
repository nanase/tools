/** 図の上の操作。ホイール・ポインタ・キーを受け、開いている図へ渡す */
import type { FigureNotes, Pt } from '@lib/ui/figure-notes';
import { KEY_STEP, pinchStep, wheelStep } from '@lib/ui/zoom-steps';
import type { Prism } from './prism';
import type { Zoom } from './zoom';

/** 1 px・1 回のキーで変わる向き [rad] */
const DRAG = 0.005;
const PUSH = 0.12;
/** 押したとみなす、ポインタの動きの上限 [px] */
const STILL = 6;
const GROW: Record<string, number> = { '+': KEY_STEP, ';': KEY_STEP, '=': KEY_STEP, '-': -KEY_STEP };
const SIDE: Record<string, number> = { ArrowLeft: PUSH, ArrowRight: -PUSH };

export interface Hands {
  zoom: Zoom;
  prism: Prism;
  notes: FigureNotes;
  /** 「電球の拡大」を開いているか */
  zooming: () => boolean;
  redraw: () => void;
}

/** box は図の全体、hit は操作を受ける面 */
export function mountPointer(box: HTMLElement, hit: HTMLElement, o: Hands): void {
  const { zoom, prism, notes, redraw } = o;
  const point = (e: { clientX: number; clientY: number }): Pt => {
    const b = box.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  box.addEventListener(
    'wheel',
    (e) => {
      /* 解説の文の上では、ページのスクロールに使う */
      if (!o.zooming() || (e.target as Element).closest('.fnote-box')) return;
      const d = wheelStep(e);
      if (!d || (!e.ctrlKey && zoom.passes(d))) return;
      e.preventDefault();
      zoom.by(d);
      redraw();
    },
    { passive: false },
  );
  addEventListener('scroll', () => zoom.scrolled(), { passive: true });

  /** 触れている指（マウスでは押している間のポインタ）の位置 */
  const down = new Map<number, Pt>();
  let from: Pt = [0, 0];
  /** 初めに触れた指。温度計はこの指だけで動かす */
  let lead = -1;
  /** 2 本の指で触れた。指をすべて離すまで、回転と選択をしない */
  let pinched = false;
  const gap = (): number => {
    const [a, b] = [...down.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  /* 名前と目印のボタンに触れた指も、拡大縮小と回転に使う。マウスではボタンを押す操作を優先する */
  box.addEventListener('pointerdown', (e) => {
    const bare = e.target === hit;
    if (e.button || (!bare && (e.pointerType === 'mouse' || !(e.target as Element).closest('.fnote-mark')))) return;
    const p = point(e);
    if (!down.size) {
      [from, lead, pinched] = [p, e.pointerId, false];
      if (bare && !o.zooming()) prism.grab(p);
    } else pinched = true;
    down.set(e.pointerId, p);
    if (bare) hit.setPointerCapture(e.pointerId);
    redraw();
  });
  box.addEventListener('touchmove', (e) => o.zooming() && down.size > 1 && e.cancelable && e.preventDefault(), {
    passive: false,
  });
  /** 図の上にあるマウスの形 */
  const shape = (p: Pt): string => {
    if (!o.zooming()) return prism.over(p) ? 'slide' : notes.hover(p) ? 'note' : '';
    return notes.hover(p) ? 'note' : zoom.turns ? 'turn' : '';
  };
  box.addEventListener('pointermove', (e) => {
    const p = point(e);
    const old = down.get(e.pointerId);
    if (!old) {
      if (e.pointerType === 'mouse' && e.target === hit) hit.dataset.t = shape(p);
      return;
    }
    const was = down.size > 1 ? gap() : 0;
    down.set(e.pointerId, p);
    if (!o.zooming()) {
      if (e.pointerId === lead) prism.drag(p);
    } else if (was) zoom.by(pinchStep(was, gap()));
    else if (!pinched && zoom.turns) zoom.turn((old[0] - p[0]) * DRAG, (p[1] - old[1]) * DRAG);
    redraw();
  });
  hit.addEventListener('pointerleave', () => notes.hover(null));
  const lift = (e: PointerEvent): boolean => {
    if (e.pointerId === lead) prism.release();
    return down.delete(e.pointerId);
  };
  box.addEventListener('pointercancel', lift);
  box.addEventListener('pointerup', (e) => {
    const p = point(e);
    if (!lift(e) || pinched || e.target !== hit || Math.hypot(p[0] - from[0], p[1] - from[1]) > STILL) return;
    const id = notes.at(p);
    if (id) notes.show(id);
  });

  hit.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (!o.zooming()) {
      if (!prism.key(e.key)) return;
    } else if (GROW[e.key]) zoom.by(GROW[e.key]);
    else if (SIDE[e.key] && zoom.turns) zoom.turn(SIDE[e.key], 0);
    else return;
    e.preventDefault();
    redraw();
  });
}
