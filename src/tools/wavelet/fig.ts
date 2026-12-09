/** 図の共通の部品: SVG の要素と折れ線、黒い地の表示窓の色、数の表記 */

import { minus } from '@lib/num/format';
import { svgEl } from '@lib/ui/dom';

/** SVG の要素を作る */
export function el(tag: string, at: Record<string, string | number> = {}, txt?: string): SVGElement {
  return svgEl(tag, at, null, txt);
}

/** 幅 w に n 点を並べた折れ線（y は中心 yc から上へ k 倍）。step なら階段 */
export function trace(y: ArrayLike<number>, x0: number, w: number, yc: number, k: number, step = false): string {
  const n = y.length;
  let s = '';
  for (let i = 0; i < n; i++) {
    const yy = (yc - k * y[i]).toFixed(1);
    if (step)
      s += `${i ? 'L' : 'M'}${(x0 + (w * i) / n).toFixed(1)} ${yy}L${(x0 + (w * (i + 1)) / n).toFixed(1)} ${yy}`;
    else s += `${i ? 'L' : 'M'}${(x0 + (w * (i + 0.5)) / n).toFixed(1)} ${yy}`;
  }
  return s;
}

export function maxAbs(a: ArrayLike<number>): number {
  let m = 1e-12;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]) > m) m = Math.abs(a[i]);
  return m;
}

/** 有効 d 桁ではなく小数 d 桁で、負の符号は − */
export const fx = (v: number, d = 1): string => minus(v.toFixed(d));

/** 0〜1 の t の色を d[o..o+3] に書く（dim で暗くする） */
export function paint(L: Uint8Array, t: number, d: Uint8ClampedArray, o: number, dim = 1): void {
  const q = Math.round((t > 1 ? 1 : t > 0 ? t : 0) * 255) * 3;
  d[o] = L[q] * dim;
  d[o + 1] = L[q + 1] * dim;
  d[o + 2] = L[q + 2] * dim;
  d[o + 3] = 255;
}
export const rgb = (L: Uint8Array, t: number): string => {
  const q = Math.round((t > 1 ? 1 : t > 0 ? t : 0) * 255) * 3;
  return `rgb(${L[q]},${L[q + 1]},${L[q + 2]})`;
};

/** 画面の点を SVG の座標へ */
export function svgPt(svg: SVGSVGElement, e: PointerEvent): [number, number] | null {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return [p.x, p.y];
}
