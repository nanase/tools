/**
 * 波形（wave）とスカログラムの塗り（paintGrid）を、client.ts と同じ試しの音から描く。
 * スカログラムの行の数は worker.ts（import すると self.onmessage を書く）の SC_F と同じ作り方で求める。
 * sgLut は要素を $ で引くので、場面の間だけ document.querySelector を差し替える。svgPt（DOMPoint）は DOM に頼るため外した
 */

import { sgLut } from '../../../src/lib/plot/colormap';
import { addNoise, clip } from '../../../src/tools/wavelet-denoise/clips';
import { el, fx, paintGrid, wave } from '../../../src/tools/wavelet-denoise/fig';
import { freqs } from '../../../src/tools/wavelet-denoise/live';
import { canvas, dumpEl, FakeEl as El, type FakeEl, type Scenes } from '../support';

const LO = -90,
  /* worker.ts は import で self.onmessage を書くので読めない。SC_F と同じ作り方で行の数を得る */
  R = freqs(50, 12000, 8).length;

const withLut = <T>(f: (lut: Uint8Array) => T): T => {
  const d = document as unknown as { querySelector: () => unknown };
  const orig = d.querySelector;
  d.querySelector = () => new El('div');
  try {
    return f(sgLut('#wd'));
  } finally {
    d.querySelector = orig;
  }
};

export default (): Scenes => ({
  waves: () => {
    const x = clip('pluck', 8000, 1),
      [noisy] = addNoise(x, 'white', 10);
    wave(canvas(500, 100), []);
    wave(canvas(500, 100), [
      { x, color: '#999999' },
      { x: noisy, color: '#3366cc' },
    ]);
    wave(canvas(320, 80), [{ x: clip('drums', 8000, 1), color: '#cc3333' }]);
    return { n: noisy.length };
  },
  scalogram: () =>
    withLut((lut) => {
      const cols = 40,
        d = new Float32Array(R * cols);
      /* 低い周波数ほど強く、時間とともに弱まる山 */
      for (let r = 0; r < R; r++)
        for (let q = 0; q < cols; q++) d[r * cols + q] = -10 - r * 1.1 - q * 1.5 + 8 * Math.sin(q / 3 + r);
      paintGrid(canvas(cols, R), lut, d, R, cols, LO);
      paintGrid(canvas(cols, R), lut, new Float32Array(0), R, 0, LO);
      return { rows: R };
    }),
  svg: () => {
    const g = el('g', { class: 'gl' }) as unknown as FakeEl;
    g.appendChild(el('text', { x: -6, y: 4, 'text-anchor': 'end' }, '1k') as unknown as FakeEl);
    g.appendChild(el('rect', { class: 'gb', x: 0, y: 0, width: 400, height: 200 }) as unknown as FakeEl);
    return { svg: dumpEl(g), fx: [fx(-2.345), fx(Number.NaN), fx(12, 0)] };
  },
});
