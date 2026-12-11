import { describe, expect, it } from 'vitest';
import { prod, prodUnder, sosFrac, sum, sumUnder } from '../../src/lib/dsp/mathml';
import { polyMul } from '../../src/lib/dsp/poly';
import { type Biquad, sosImpulse } from '../../src/lib/dsp/sos';

describe('多項式の積', () => {
  it('(1 + 2x)(1 + 3x) = 1 + 5x + 6x²', () => {
    expect(polyMul([1, 2], [1, 3])).toEqual([1, 5, 6]);
  });
  it('(1 + 2x)(1 − 2x) = 1 − 4x²', () => {
    expect(polyMul([1, 2], [1, -2])).toEqual([1, 0, -4]);
  });
});

describe('双2次の縦続のインパルス応答', () => {
  /** y[n] = x[n] + 2 y[n − 1] */
  const grow: Biquad = { b: [1, 0, 0], a: [1, -2, 0] };
  /** y[n] = x[n] + x[n − 1] */
  const sum2: Biquad = { b: [1, 1, 0], a: [1, 0, 0] };

  it('段を順に通す', () => {
    expect(Array.from(sosImpulse([grow, sum2], 5))).toEqual([1, 3, 6, 12, 24]);
  });
  it('limit を渡すと、段の出力をその大きさで頭打ちにする', () => {
    expect(Array.from(sosImpulse([grow], 5, 5))).toEqual([1, 2, 4, 5, 5]);
  });
  it('長さ 0 は空', () => {
    expect(sosImpulse([grow], 0)).toHaveLength(0);
  });
});

describe('和・積と縦続の分数の MathML', () => {
  it('範囲つきの和・積は、下に i = a、上に b を置く', () => {
    const lim = '<mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>N</mi>';
    expect(sum('i', '<mn>1</mn>', '<mi>N</mi>')).toBe(`<munderover><mo>&#x2211;</mo>${lim}</munderover>`);
    expect(prod('i', '<mn>1</mn>', '<mi>N</mi>')).toBe(`<munderover><mo>&#x220F;</mo>${lim}</munderover>`);
  });
  it('下の添字だけの和・積', () => {
    expect(sumUnder('k')).toBe('<munder><mo>&#x2211;</mo><mi>k</mi></munder>');
    expect(prodUnder('i')).toBe('<munder><mo>&#x220F;</mo><mi>i</mi></munder>');
  });
  it('縦続の分数の係数は、分子が b0i・b1i・b2i、分母が 1・a1i・a2i', () => {
    const subs = [...sosFrac().matchAll(/<msub><mi>([ab])<\/mi><mrow><mn>(\d)<\/mn><mi>i<\/mi><\/mrow><\/msub>/g)];
    expect(subs.map((m) => m[1] + m[2])).toEqual(['b0', 'b1', 'b2', 'a1', 'a2']);
  });
});
