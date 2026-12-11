/** クラスタリングのページの、階層の手法の切断線のドラッグ。線の高さでクラスタの数を選ぶ */

import type { Run } from './core';
import { cutHeight, dendroCut, dendroY, sideBox } from './fig';
import type { Mode } from './state';

/** 切断線のドラッグが読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface CutDragCtx {
  mainCv: HTMLCanvasElement;
  mode(): Mode;
  run(): Run | null;
  isDrawing(): boolean;
  setCut(k: number): void;
}

export function bindCutDrag(c: CutDragCtx): void {
  let dragging = false;
  const dendro = () => {
    const run = c.run();
    return c.mode() === 'one' && !c.isDrawing() && run?.side?.type === 'dendro' ? run.side : null;
  };
  const setK = (e: PointerEvent): void => {
    const sd = dendro();
    if (!sd) return;
    const b = c.mainCv.getBoundingClientRect(),
      k = Math.max(2, Math.min(12, dendroCut(sd, sideBox(b.width, b.height), e.clientY - b.top)));
    c.setCut(k);
  };
  c.mainCv.addEventListener('pointermove', (e) => {
    if (dragging) {
      setK(e);
      return;
    }
    const sd = dendro(),
      run = c.run();
    if (!sd || !run) {
      if (c.mainCv.style.cursor) c.mainCv.style.cursor = '';
      return;
    }
    const b = c.mainCv.getBoundingClientRect(),
      L = sideBox(b.width, b.height),
      y = dendroY(sd.hMax, L, cutHeight(sd, run.d.n));
    c.mainCv.style.cursor = e.clientX - b.left > L.sw && Math.abs(e.clientY - b.top - y) < 14 ? 'ns-resize' : '';
  });
  c.mainCv.addEventListener('pointerdown', (e) => {
    if (!dendro()) return;
    const b = c.mainCv.getBoundingClientRect();
    if (e.clientX - b.left <= sideBox(b.width, b.height).sw) return;
    dragging = true;
    c.mainCv.setPointerCapture(e.pointerId);
    setK(e);
  });
  const stop = (): void => {
    dragging = false;
  };
  c.mainCv.addEventListener('pointerup', stop);
  c.mainCv.addEventListener('pointercancel', stop);
}
