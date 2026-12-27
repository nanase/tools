/** 図のドラッグ・ホイール・2 本指・キーの操作を、動いた量と倍率の変化にして渡す */
interface Point {
  x: number;
  y: number;
}
export interface GestureHooks {
  /** 1 本の指かマウスで押したとき */
  start(): void;
  /** 押した位置からのずれ [px] */
  drag(dx: number, dy: number, touch: boolean): void;
  /** 縮尺の対数の変化。受け取ったら true を返す（ページは動かさない） */
  zoom(by: number): boolean;
  /** 矢印キー。向きは画面の右・下が正。受け取ったら true を返す（ページは動かさない） */
  arrow(dx: number, dy: number): boolean;
  /** 視点を元に戻す */
  home(): void;
}
const ARROWS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const ZOOM_KEYS: Partial<Record<string, number>> = { '+': 0.5, ';': 0.5, '=': 0.5, '-': -0.5 };

export function bindGestures(el: HTMLElement, on: GestureHooks): { readonly held: boolean } {
  const ptrs = new Map<number, Point>();
  let from: Point | null = null,
    gap = 0;
  const spread = (): number => {
    const [a, b] = [...ptrs.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    el.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      from = { x: e.clientX, y: e.clientY };
      on.start();
    } else if (ptrs.size === 2) {
      /* 2 本目の指が触れたら、拡大に替える */
      from = null;
      gap = spread();
    }
  });
  el.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (from) on.drag(p.x - from.x, p.y - from.y, e.pointerType === 'touch');
    else if (ptrs.size === 2) {
      const d = spread();
      if (gap > 0 && d > 0) on.zoom(Math.log(d / gap));
      gap = d;
    }
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    el.addEventListener(type, (e) => {
      ptrs.delete(e.pointerId);
      from = null;
    });
  el.addEventListener(
    'wheel',
    (e) => {
      if (on.zoom(-e.deltaY * 0.003)) e.preventDefault();
    },
    { passive: false },
  );
  el.addEventListener('dblclick', () => on.home());
  el.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const arrow = ARROWS[e.key],
      zoom = ZOOM_KEYS[e.key];
    if (arrow) {
      if (!on.arrow(...arrow)) return;
    } else if (zoom) on.zoom(zoom);
    else if (e.key === 'Home') on.home();
    else return;
    e.preventDefault();
  });
  return {
    get held() {
      return ptrs.size > 0;
    },
  };
}
