import { describe, expect, it, vi } from 'vitest';
import { mexp } from '../src/lib/page/mathml';
import { sci } from '../src/tools/guitar/view';

/* worker.ts は読み込むと Worker の受け口（self）を作るので、view.ts を読むテストでは差し替える */
vi.mock('../src/tools/guitar/worker', () => ({}));

const field = (c: string, e: string) => `${c}<span class="u">× 10<sup>${e}</sup></span>`;

describe('非調和性係数の欄', () => {
  it('仮数が丸めで 10 になるとき、指数を 1 つ上げる', () => {
    expect(sci(9.9999e-4)).toBe(field('1.00', '−3'));
    expect(sci(9.996e-5)).toBe(field('1.00', '−4'));
    expect(sci(0.999999)).toBe(field('1.00', '0'));
  });

  it('丸めても 10 に届かない値は、そのままの指数', () => {
    expect(sci(9.994e-4)).toBe(field('9.99', '−4'));
    expect(sci(1e-3)).toBe(field('1.00', '−3'));
    expect(sci(3.8e-5)).toBe(field('3.80', '−5'));
  });

  it('仮数と指数が、代入した式の mexp とそろう', () => {
    /* 10⁻⁵ から 10⁻² までを細かく刻み、繰り上がりの境目をまたぐ */
    for (let v = 1e-5; v < 1e-2; v *= 1.0001) {
      /* mexp の mn は、仮数・底の 10・指数の順 */
      const [c, , e] = [...mexp(v).matchAll(/<mn>([^<]*)<\/mn>/g)].map((m) => m[1]);
      expect(sci(v)).toBe(field(c, e));
    }
  });
});
