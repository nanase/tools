/** フォーカシングマスクのページのピントの位置の操作: 目盛りのドラッグとキー、よく使う値のボタン */

import { $ } from '@lib/ui/dom';
import { forget, store } from '@lib/ui/store';
import { FSC, fscValue } from './plot';
import { V } from './state';

/** ピントの位置の操作が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface FocusCtx {
  drawStatic(): void;
  rerun(whole: boolean): void;
}

export function bindFocus(hooks: FocusCtx): void {
  const fsc = $<SVGSVGElement>('#fsc'),
    focB = $('#foc-b');
  function setDz(v: number, commit = true): void {
    const r = Math.round(Math.max(-V.C.R, Math.min(V.C.R, v)));
    if (r === V.dz) return;
    V.dz = r;
    if (commit) {
      if (V.dz === 100) forget('dz');
      else store('dz', V.dz);
    }
    hooks.drawStatic();
    hooks.rerun(false);
  }
  const xOf = (e: PointerEvent) => {
    const b = fsc.getBoundingClientRect();
    return ((e.clientX - b.left) / b.width) * FSC.w;
  };
  let dragging = false;
  fsc.addEventListener('pointerdown', (e) => {
    dragging = true;
    fsc.setPointerCapture(e.pointerId);
    setDz(fscValue(xOf(e), V.C.R));
  });
  fsc.addEventListener('pointermove', (e) => {
    if (dragging) setDz(fscValue(xOf(e), V.C.R));
  });
  for (const n of ['pointerup', 'pointercancel'] as const)
    fsc.addEventListener(n, () => {
      dragging = false;
    });
  fsc.addEventListener('keydown', (e) => {
    const step = V.C.R / 40,
      big = V.C.R / 4;
    const d: Record<string, number> = {
      ArrowLeft: -step,
      ArrowDown: -step,
      ArrowRight: step,
      ArrowUp: step,
      PageDown: -big,
      PageUp: big,
    };
    if (e.key in d) setDz(V.dz + d[e.key]);
    else if (e.key === 'Home') setDz(-V.C.R);
    else if (e.key === 'End') setDz(V.C.R);
    else return;
    e.preventDefault();
  });
  focB.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-v]');
    if (b) setDz(Number(b.dataset.v));
  });
}
