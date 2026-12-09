/**
 * 画面の位置（ポインタ・タッチ）を SVG の座標にする。getScreenCTM の逆行列で変える。
 * SVG がまだ描かれていないなどで行列が取れないときは null を返す。
 * 行列が取れないときに別の値を返す呼び出し（電気ギターの全体図は (0, 0)）は、null を受けてから呼び出し側で替える
 */

/** ポインタ・タッチの画面の位置 */
export interface ScreenPos {
  clientX: number;
  clientY: number;
}

/** 画面の位置を SVG の座標にする。行列が取れなければ null */
export function svgPt(svg: SVGSVGElement, e: ScreenPos): DOMPoint | null {
  const m = svg.getScreenCTM();
  return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null;
}

/** svgPt を [x, y] で返す */
export function svgXY(svg: SVGSVGElement, e: ScreenPos): [number, number] | null {
  const p = svgPt(svg, e);
  return p && [p.x, p.y];
}
