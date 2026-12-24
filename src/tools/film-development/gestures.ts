/** 図を引く・Ctrl を押したホイール（トラックパッドの 2 本指）・2 本指・ダブルクリック・キーの操作。指 1 本の縦の動きは、全体を見ている間はページのスクロールに使う */
import { clamp } from '@lib/num/clamp';

export interface GestureHooks {
  /** 引いた量 [px]。受け取ったら true を返す（ページは動かさない） */
  pan(dx: number, dy: number): boolean;
  /** 見る幅を k 倍にする。(x, y) は図の中の動かさない点 [px] */
  zoom(k: number, x: number, y: number): void;
}
const ARROWS: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [60, 0],
  ArrowRight: [-60, 0],
  ArrowUp: [0, 60],
  ArrowDown: [0, -60],
};
const ZOOMS: Partial<Record<string, number>> = { '+': 0.6, ';': 0.6, '=': 0.6, '-': 1 / 0.6 };

export function bindGestures(el: HTMLElement, on: GestureHooks): void {
  const at = new Map<number, readonly [number, number]>(),
    inside = (e: MouseEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    el.setPointerCapture(e.pointerId);
    at.set(e.pointerId, inside(e));
  });
  el.addEventListener('pointermove', (e) => {
    const p = at.get(e.pointerId);
    if (!p) return;
    const q = inside(e);
    if (at.size === 2) {
      const [, o] = [...at].find(([k]) => k !== e.pointerId) ?? [0, p],
        was = Math.hypot(p[0] - o[0], p[1] - o[1]),
        now = Math.hypot(q[0] - o[0], q[1] - o[1]);
      on.zoom(was / Math.max(1, now), (q[0] + o[0]) / 2, (q[1] + o[1]) / 2);
    } else on.pan(q[0] - p[0], q[1] - p[1]);
    at.set(e.pointerId, q);
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    el.addEventListener(type, (e) => {
      at.delete(e.pointerId);
    });
  el.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const d = e.deltaY * (e.deltaMode === 1 ? 20 : 1);
      on.zoom(Math.exp(clamp(d, -60, 60) * 0.004), ...inside(e));
    },
    { passive: false },
  );
  el.addEventListener('dblclick', (e) => {
    on.zoom(0.2, ...inside(e));
  });
  el.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const arrow = ARROWS[e.key],
      k = ZOOMS[e.key];
    if (arrow) {
      if (!on.pan(...arrow)) return;
    } else if (k) on.zoom(k, el.clientWidth / 2, el.clientHeight / 2);
    else return;
    e.preventDefault();
  });
}
