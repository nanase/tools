/** クラスタリングのページのデータの「描画」: 色と太さを選んで図に点を打ち、消す。描いた点は保存する */

import { lcgNr } from '@lib/num/rng';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { store } from '@lib/ui/store';
import { P } from './compute';
import type { Data } from './core';
import { BOX } from './data';
import { boxMap, markerSvg, toBox } from './fig';
import { draw, MAX_DRAW } from './state';

/** 点を打つ操作が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface DrawInputCtx {
  mainCv: HTMLCanvasElement;
  booted(): boolean;
  isDrawing(): boolean;
  apply(restart: boolean): void;
  paint(): void;
}

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
function keepDraw(): void {
  draw.ver++;
  store('draw', { x: draw.x, y: draw.y, t: draw.t });
  for (const k of P.keys()) if (k.includes(':draw:')) P.delete(k);
}
/** データ d の点を下絵にする */
export function sketchFrom(d: Data): void {
  draw.x = Array.from(d.x, r4);
  draw.y = Array.from(d.y, r4);
  draw.t = Array.from(d.t, (q) => Math.max(0, q));
  keepDraw();
}

export function createDrawInput(c: DrawInputCtx) {
  const brushCh = new Choice<string>($('#cl-br'), (v) => {
    draw.brush = Number(v);
  });
  for (const b of $$('button[data-c]', $('#cl-br'))) b.innerHTML = markerSvg(Number(b.dataset.c), 13);
  const toolCh = new Choice<'draw' | 'play'>($('#cl-tool'), (v) => {
    draw.tool = v;
    c.apply(v === 'play');
  });
  {
    const size = $<HTMLInputElement>('#cl-size'),
      setSize = () => {
        draw.size = Number(size.value);
        size.style.setProperty('--p', String((draw.size - Number(size.min)) / (Number(size.max) - Number(size.min))));
      };
    /* ブラシの大きさを円で示す。マウスでは指す位置に出し、タッチでは描く間だけ出す。太さを変える間は図の中央に出す */
    const ring = $('#cl-ring');
    let hover: [number, number] | null = null,
      sizing = 0;
    const showRing = (px: number, py: number): void => {
      const d = 2 * draw.size * boxMap(c.mainCv.clientWidth, c.mainCv.clientHeight, 14).s;
      ring.style.width = ring.style.height = `${d}px`;
      ring.style.transform = `translate(${c.mainCv.offsetLeft + px - d / 2}px,${c.mainCv.offsetTop + py - d / 2}px)`;
      ring.style.setProperty('--ring', draw.brush < 0 ? '' : `var(--cl-${draw.brush})`);
      ring.classList.toggle('er', draw.brush < 0);
      ring.hidden = false;
    };
    const ringAt = (e: PointerEvent): void => {
      const b = c.mainCv.getBoundingClientRect();
      hover = [e.clientX - b.left, e.clientY - b.top];
      if (c.isDrawing()) showRing(...hover);
      else ring.hidden = true;
    };
    const hideRing = (): void => {
      hover = null;
      if (!sizing) ring.hidden = true;
    };
    size.addEventListener('input', () => {
      setSize();
      if (!c.booted() || !c.isDrawing()) return;
      if (hover) showRing(...hover);
      else {
        showRing(c.mainCv.clientWidth / 2, c.mainCv.clientHeight / 2);
        clearTimeout(sizing);
        sizing = window.setTimeout(() => {
          sizing = 0;
          if (!hover) ring.hidden = true;
        }, 900);
      }
    });
    setSize();
    c.mainCv.addEventListener('pointermove', ringAt);
    c.mainCv.addEventListener('pointerdown', ringAt);
    c.mainCv.addEventListener('pointerleave', hideRing);
    $('#cl-clear').addEventListener('click', () => {
      draw.x = [];
      draw.y = [];
      draw.t = [];
      keepDraw();
      c.paint();
    });
    const rnd = lcgNr(99);
    const box = (e: PointerEvent): [number, number] => {
      const b = c.mainCv.getBoundingClientRect();
      return toBox(b.width, b.height, e.clientX - b.left, e.clientY - b.top);
    };
    const dab = (x: number, y: number): void => {
      if (draw.brush < 0) {
        for (let i = draw.x.length - 1; i >= 0; i--)
          if (Math.hypot(draw.x[i] - x, draw.y[i] - y) < draw.size) {
            draw.x.splice(i, 1);
            draw.y.splice(i, 1);
            draw.t.splice(i, 1);
          }
        return;
      }
      for (let q = 0; q < 3 && draw.x.length < MAX_DRAW; q++) {
        const a = rnd() * 2 * Math.PI,
          u = draw.size * Math.sqrt(rnd()),
          px = x + u * Math.cos(a),
          py = y + u * Math.sin(a);
        if (px < 0.01 || px > BOX.w - 0.01 || py < 0.01 || py > BOX.h - 0.01) continue;
        draw.x.push(r4(px));
        draw.y.push(r4(py));
        draw.t.push(draw.brush);
      }
    };
    let on = false,
      lp: [number, number] = [0, 0];
    c.mainCv.addEventListener('pointerdown', (e) => {
      if (!c.isDrawing()) return;
      e.preventDefault();
      on = true;
      c.mainCv.setPointerCapture(e.pointerId);
      lp = box(e);
      dab(...lp);
      c.paint();
    });
    c.mainCv.addEventListener('pointermove', (e) => {
      if (!on) return;
      const q = box(e);
      if (Math.hypot(q[0] - lp[0], q[1] - lp[1]) > 0.012) {
        dab(...q);
        lp = q;
        c.paint();
      }
    });
    const end = (): void => {
      if (!on) return;
      on = false;
      keepDraw();
      c.paint();
    };
    c.mainCv.addEventListener('pointerup', end);
    c.mainCv.addEventListener('pointercancel', end);
  }

  return { brushCh, toolCh };
}
