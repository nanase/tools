/** フォーカシングマスクのページの映像の拡大・縮小と移動: ホイール、ボタン、ドラッグ、キー、ダブルクリック */

import { $ } from '@lib/ui/dom';
import { forget, store } from '@lib/ui/store';
import { BASE, ZMAX, ZMIN } from './cond';
import { nfftOf, V } from './state';

/** 拡大と移動が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ZoomCtx {
  view(): void;
  /** 見える範囲に合わせて像を作り直す */
  refresh(): void;
  rerun(whole: boolean): void;
}

export function bindZoom(hooks: ZoomCtx) {
  const svc = $<HTMLCanvasElement>('#sv-c');

  /**
   * 拡大を z にする。(fx, fy) は映像の上の割合（0〜1）で、その点が動かないように中心をずらす。
   * 見える範囲が変わったら、カメラの像を作り直す（×1 の点像の範囲より引くと、点像も広い範囲で作り直す）
   */
  function setZoom(z: number, fx = 0.5, fy = 0.5): void {
    const z1 = Math.max(ZMIN, Math.min(ZMAX, z)),
      sw0 = BASE / V.zoom,
      sw1 = BASE / z1,
      n0 = nfftOf(V.C);
    /* 指した点の、光軸からの位置（画素）を保つ */
    const px = V.vx + (fx - 0.5) * sw0,
      py = V.vy + (fy - 0.5) * sw0;
    V.vx = px - (fx - 0.5) * sw1;
    V.vy = py - (fy - 0.5) * sw1;
    V.zoom = z1;
    if (Math.abs(V.zoom - 1) < 1e-9) forget('zoom');
    else store('zoom', V.zoom);
    hooks.view();
    if (nfftOf(V.C) !== n0) {
      /* 点像の範囲だけが変わるので、少ない波長域の計算を飛ばす */
      hooks.rerun(true);
    } else hooks.refresh();
  }

  /* 拡大・縮小と移動: ホイール（指した点を中心に）、ボタン、ドラッグ、キー、ダブルクリック */
  {
    const at = (e: { clientX: number; clientY: number }) => {
      const b = svc.getBoundingClientRect();
      return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height] as const;
    };
    svc.addEventListener(
      'wheel',
      (e) => {
        if (!V.frame) return;
        e.preventDefault();
        /* 行単位のスクロールは 1 行を 40 画素とみなす。1 刻み（100 画素）で約 1.2 倍 */
        const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY,
          [fx, fy] = at(e);
        setZoom(V.zoom * Math.exp(-d * 0.0018), fx, fy);
      },
      { passive: false },
    );
    let drag: { x: number; y: number; vx: number; vy: number } | null = null;
    svc.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !V.frame) return;
      drag = { x: e.clientX, y: e.clientY, vx: V.vx, vy: V.vy };
      svc.setPointerCapture(e.pointerId);
    });
    svc.addEventListener('pointermove', (e) => {
      if (!drag || !V.frame) return;
      const k = BASE / V.zoom / svc.getBoundingClientRect().width;
      V.vx = drag.vx - (e.clientX - drag.x) * k;
      V.vy = drag.vy - (e.clientY - drag.y) * k;
      hooks.view();
      hooks.refresh();
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      svc.addEventListener(n, () => {
        drag = null;
      });
    svc.addEventListener('dblclick', () => {
      V.vx = V.vy = 0;
      setZoom(1);
    });
    svc.addEventListener('keydown', (e) => {
      const step = BASE / V.zoom / 10;
      if (e.key === '+' || e.key === '=') setZoom(V.zoom * 1.25);
      else if (e.key === '-' || e.key === '_') setZoom(V.zoom / 1.25);
      else if (e.key === '0') {
        V.vx = V.vy = 0;
        setZoom(1);
      } else if (e.key.startsWith('Arrow')) {
        if (e.key === 'ArrowLeft') V.vx -= step;
        else if (e.key === 'ArrowRight') V.vx += step;
        else if (e.key === 'ArrowUp') V.vy -= step;
        else V.vy += step;
        hooks.view();
        hooks.refresh();
      } else return;
      e.preventDefault();
    });
    $('#zm-in').addEventListener('click', () => setZoom(V.zoom * 1.5));
    $('#zm-out').addEventListener('click', () => setZoom(V.zoom / 1.5));
    $('#zm-v').addEventListener('click', () => {
      V.vx = V.vy = 0;
      setZoom(1);
    });
    if (typeof ResizeObserver !== 'undefined')
      new ResizeObserver(() => {
        hooks.view();
        hooks.refresh();
      }).observe(svc);
  }

  return { setZoom };
}
