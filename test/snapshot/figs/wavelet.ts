/**
 * wavelet/fig.ts は部品（SVG の要素・折れ線の d・色の表）だけで、キャンバスや SVG に描くのは各ビュー（plane-view・
 * principle-view・views）にあり、どれも ID で要素を引く初期化関数なので外した。ここでは部品を固定する。
 * sgLut は要素を $ で引くので、場面の間だけ document.querySelector を差し替える。svgPt（DOMPoint）は DOM に頼るため外した
 */
import { sgLut } from '../../../src/lib/plot/colormap';
import { el, fx, maxAbs, paint, rgb, trace } from '../../../src/tools/wavelet/fig';
import { SIGS, sample } from '../../../src/tools/wavelet/signals';
import { dumpEl, FakeEl as El, type FakeEl, roundNums, type Scenes, str } from '../support';

const withLut = <T>(f: (lut: Uint8Array) => T): T => {
  const d = document as unknown as { querySelector: () => unknown };
  const orig = d.querySelector;
  d.querySelector = () => new El('div');
  try {
    return f(sgLut('.x'));
  } finally {
    d.querySelector = orig;
  }
};

export default (): Scenes => {
  const out: Scenes = {};
  for (const [id] of SIGS)
    out[`trace-${id}`] = () => {
      const x = sample(id, 256);
      return {
        max: maxAbs(x),
        line: str(roundNums(trace(x, 10, 380, 60, 8))),
        step: str(roundNums(trace(x.subarray(20, 52), 10, 380, 60, 8, true))),
      };
    };
  out.lut = () =>
    withLut((lut) => {
      const d = new Uint8ClampedArray(16);
      paint(lut, 0.5, d, 0, 0.5);
      paint(lut, 2, d, 4);
      paint(lut, -1, d, 8);
      paint(lut, 0.2, d, 12);
      return { lut: lut, px: d, css: [0, 0.1, 0.5, 0.9, 1, 3].map((t) => rgb(lut, t)) };
    });
  out.svg = () => {
    const g = el('g', { class: 'gl' }) as unknown as FakeEl;
    g.appendChild(el('line', { x1: 0, y1: 1.23456, x2: 10, y2: 20 }) as unknown as FakeEl);
    g.appendChild(el('text', { x: 3, y: 4, 'text-anchor': 'end' }, 'ラベル') as unknown as FakeEl);
    return { svg: dumpEl(g), fx: [fx(-2.345), fx(0.04, 2), fx(12, 0)] };
  };
  return out;
};
