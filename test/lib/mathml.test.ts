import { describe, expect, it } from 'vitest';
import { sq, zi } from '../../src/lib/dsp/mathml';
import * as m from '../../src/lib/page/mathml';

const I = '<mi>x</mi>',
  N = '<mn>2</mn>';

describe('MathML の部品の出力', () => {
  it('葉: mi・mn・mo・bold・mathBold', () => {
    expect(m.mi('x')).toBe('<mi>x</mi>');
    expect(m.mi('x', true)).toBe('<mi mathvariant="normal">x</mi>');
    expect(m.mn(2)).toBe('<mn>2</mn>');
    expect(m.mo('+')).toBe('<mo>+</mo>');
    expect(m.bold('x')).toBe('<mi mathvariant="bold">x</mi>');
    expect(m.mathBold('A')).toBe('<mi>\u{1d400}</mi>');
    expect(m.mathBold('a')).toBe('<mi>\u{1d41a}</mi>');
  });

  it('mn は先頭の - を − に直し、それ以外は直さない', () => {
    expect(m.mn('-1.5')).toBe('<mn>−1.5</mn>');
    expect(m.mn(-3)).toBe('<mn>−3</mn>');
    expect(m.mn('1-2')).toBe('<mn>1-2</mn>');
    expect(m.mn('−1')).toBe('<mn>−1</mn>');
  });

  it('mexp の正の値は指数表記（ピアノ・ギターの計算結果の式にあった写しと同じ）', () => {
    const legacy = (v: number, d = 2) => {
      const e = Math.floor(Math.log10(Math.abs(v)));
      return `<mrow><mn>${(v / 10 ** e).toFixed(d)}</mn><mo>×</mo><msup><mn>10</mn><mn>${String(e).replace(/^-/, '−')}</mn></msup></mrow>`;
    };
    expect(m.mexp(3.8e-4)).toBe('<mrow><mn>3.80</mn><mo>×</mo><msup><mn>10</mn><mn>−4</mn></msup></mrow>');
    expect(m.mexp(12345, 3)).toBe('<mrow><mn>1.234</mn><mo>×</mo><msup><mn>10</mn><mn>4</mn></msup></mrow>');
    for (const v of [3.8e-4, 1.234e7, 1])
      for (const d of [1, 2, 3]) expect(m.mexp(v, d)).toBe(legacy(v, d));
  });

  it('mexp は負の仮数も − にする', () => {
    expect(m.mexp(-2.5e-3)).toBe('<mrow><mn>−2.50</mn><mo>×</mo><msup><mn>10</mn><mn>−3</mn></msup></mrow>');
    expect(m.mexp(-12345, 3)).toBe('<mrow><mn>−1.234</mn><mo>×</mo><msup><mn>10</mn><mn>4</mn></msup></mrow>');
  });

  it('mexp は 0 を指数表記にせず 0 と出す', () => {
    for (const v of [0, -0]) expect(m.mexp(v, 3)).toBe('<mn>0</mn>');
  });

  it('mexp は仮数が丸めで 10 になるとき、指数を 1 つ上げる', () => {
    const ten = (c: string, e: string) => `<mrow><mn>${c}</mn><mo>×</mo><msup><mn>10</mn><mn>${e}</mn></msup></mrow>`;
    expect(m.mexp(9.9999e-5)).toBe(ten('1.00', '−4'));
    expect(m.mexp(-9.9999e-5)).toBe(ten('−1.00', '−4'));
    expect(m.mexp(0.999999, 3)).toBe(ten('1.000', '0'));
    /* 丸めても 10 に届かない値は、そのままの指数 */
    expect(m.mexp(9.994e-5)).toBe(ten('9.99', '−5'));
    expect(m.mexp(9.9999e-5, 4)).toBe(ten('9.9999', '−5'));
  });

  it('記号と定数', () => {
    expect([m.EQ, m.MI, m.PL]).toEqual(['<mo>=</mo>', '<mo>−</mo>', '<mo>+</mo>']);
    expect(m.DOT).toBe('<mo>&#x22C5;</mo>');
    expect(m.APPROX).toBe('<mo>&#x2248;</mo>');
    expect(m.SLASH).toBe('<mo lspace="0" rspace="0">/</mo>');
    expect(m.FN).toBe('<mo>&#x2061;</mo>');
    expect(m.CM).toBe('<mo>,</mo><mspace width="1em"/>');
    expect([m.one, m.two]).toEqual(['<mn>1</mn>', '<mn>2</mn>']);
  });

  it('並べる・括る', () => {
    expect(m.row(I, N)).toBe(`<mrow>${I}${N}</mrow>`);
    expect(m.par(I)).toBe(`<mrow><mo>(</mo>${I}<mo>)</mo></mrow>`);
    expect(m.parFixed(I)).toBe(`<mo stretchy="false">(</mo>${I}<mo stretchy="false">)</mo>`);
    expect(m.brk(I)).toBe(`<mrow><mo>[</mo>${I}<mo>]</mo></mrow>`);
    expect(m.brkFixed(I)).toBe(`<mo stretchy="false">[</mo>${I}<mo stretchy="false">]</mo>`);
    expect(m.absFixed(I)).toBe(`<mo stretchy="false">|</mo>${I}<mo stretchy="false">|</mo>`);
    expect(m.floorFlat(I)).toBe(`<mo>⌊</mo>${I}<mo>⌋</mo>`);
    expect(m.fnPar('f', I)).toBe(`<mi>f</mi><mo stretchy="false">(</mo>${I}<mo stretchy="false">)</mo>`);
    expect(m.fnBrk('f', I)).toBe(`<mi>f</mi><mo stretchy="false">[</mo>${I}<mo stretchy="false">]</mo>`);
    expect(m.fnSpace('f', I)).toBe(`<mi>f</mi><mo>⁡</mo><mspace width="0.17em"/>${I}`);
  });

  it('分数・根・和・ハット', () => {
    expect(m.frac(I, N)).toBe(`<mfrac>${I}${N}</mfrac>`);
    expect(m.fracRow(I, N)).toBe(`<mfrac><mrow>${I}</mrow><mrow>${N}</mrow></mfrac>`);
    expect(m.sqrt(I)).toBe(`<msqrt>${I}</msqrt>`);
    expect(m.sumI('k')).toBe('<munder><mo>∑</mo><mi>k</mi></munder>');
    expect(m.hat('x')).toBe('<mover><mi>x</mi><mo>^</mo></mover>');
  });

  it('上付き', () => {
    expect(m.sup(I, N)).toBe(`<msup>${I}${N}</msup>`);
    expect(m.supRow(I, N)).toBe(`<msup>${I}<mrow>${N}</mrow></msup>`);
    expect(m.square(I)).toBe(`<msup>${I}<mn>2</mn></msup>`);
    expect(m.squareRow(I)).toBe(`<msup><mrow>${I}</mrow><mn>2</mn></msup>`);
  });

  it('下付き: 底が MathML の 5 通り', () => {
    expect(m.sub(I, N)).toBe(`<msub>${I}${N}</msub>`);
    expect(m.subRow(I, N)).toBe(`<msub>${I}<mrow>${N}</mrow></msub>`);
    expect(m.subMi(I, 'k')).toBe(`<msub>${I}<mi>k</mi></msub>`);
    expect(m.subMn(I, '2')).toBe(`<msub>${I}<mn>2</mn></msub>`);
    expect(m.subUp(I, 'k')).toBe(`<msub>${I}<mi mathvariant="normal">k</mi></msub>`);
  });

  it('下付き: 底が文字の 5 通り', () => {
    expect(m.symRow('f', N)).toBe(`<msub><mi>f</mi><mrow>${N}</mrow></msub>`);
    expect(m.symMi('f', 'k')).toBe('<msub><mi>f</mi><mi>k</mi></msub>');
    expect(m.symMn('f', 2)).toBe('<msub><mi>f</mi><mn>2</mn></msub>');
    expect(m.symUp('f', 's')).toBe('<msub><mi>f</mi><mi mathvariant="normal">s</mi></msub>');
    expect(m.symText('f', '秒')).toBe('<msub><mi>f</mi><mtext>秒</mtext></msub>');
  });

  it('外枠', () => {
    expect(m.blk(I)).toBe(`<math display="block">${I}</math>`);
    expect(m.blk(I, ' hidden')).toBe(`<math display="block" hidden>${I}</math>`);
    expect(m.inl(I)).toBe(`<math>${I}</math>`);
  });

  it('デジタルフィルタの式: z の −k 乗と x[n − k]', () => {
    expect(zi(2)).toBe('<msup><mi>z</mi><mrow><mo>−</mo><mn>2</mn></mrow></msup>');
    expect(sq('x')).toBe('<mrow><mi>x</mi><mo stretchy="false">[</mo><mi>n</mi><mo stretchy="false">]</mo></mrow>');
    expect(sq('y', 1)).toBe(
      '<mrow><mi>y</mi><mo stretchy="false">[</mo><mi>n</mi><mo>−</mo><mn>1</mn><mo stretchy="false">]</mo></mrow>',
    );
  });
});
