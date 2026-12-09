/**
 * 波形の図（SVG の表示窓）の操作の補助。カーソルの追従とチャンネルの表示切替を結ぶ。表示窓そのものは scope.ts、
 * 画面の位置から SVG の座標への変換は svg-point.ts
 */

import { SW } from './scope';
import { storeToggle } from './store';
import { svgPt } from './svg-point';
import { Toggle } from './toggle';

/** 表示窓の上でカーソルを動かす（動かしたときと押したとき）。外へ出たら null を渡す */
export function bindCursor(svg: SVGSVGElement, at: (p: DOMPoint | null) => void): void {
  const move = (e: PointerEvent) => {
    const p = svgPt(svg, e);
    if (p) at(p);
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => at(null));
}

/** bindCursor の、SVG の x だけを渡す形 */
export function bindCursorX(svg: SVGSVGElement, at: (x: number | null) => void): void {
  bindCursor(svg, (p) => at(p ? p.x : null));
}

/** 表示窓（幅 SW・高さ h）の中だけでカーソルを動かす。fn には表示窓の x を渡す。窓の外へ出たら null を渡す */
export function bindWindowCursor(svg: SVGSVGElement, h: number, fn: (x: number | null) => void): void {
  svg.addEventListener('pointermove', (e) => {
    const p = svgPt(svg, e);
    if (!p) return;
    fn(p.x >= 0 && p.x <= SW && p.y >= 0 && p.y <= h ? p.x : null);
  });
  svg.addEventListener('pointerleave', () => fn(null));
}

/**
 * CH の表示の切替。押して入りなら表示窓（scope）の cls を外し、切りなら付ける。
 * save が true なら、続けて storeToggle で保存する（この呼び出しの中で、Toggle を作った直後に）。
 * 保存を別に呼ぶページは save を付けず、自分で storeToggle を呼ぶ
 */
export function bindChannel(btn: HTMLElement, scope: HTMLElement, cls: string, save = false): void {
  new Toggle(btn, { onChange: (on) => scope.classList.toggle(cls, !on) });
  if (save) storeToggle(btn);
}
