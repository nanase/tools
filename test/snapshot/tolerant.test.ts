import { describe, expect, it } from 'vitest';
import { headOf, mergeTolerant, numbersIn, skeleton } from './tolerant';

describe('数と骨格', () => {
  it('16 進のハッシュは数として読まず、骨格に残す', () => {
    expect(numbersIn('sha 5af322d03ccf x 1.5e-7 y -2 #80c8a999')).toEqual([1.5e-7, -2]);
    expect(skeleton('sha 5af322d03ccf x 1.5e-7 y -2')).toBe('sha 5af322d03ccf x # y #');
  });
  it('SVG の座標も数として読む', () => {
    expect(numbersIn('M1.5,2L-3 .25')).toEqual([1.5, 2, -3, 0.25]);
  });
  it('先頭は骨格の長さで切り、数の途中では切らない', () => {
    expect(headOf('a 1.2345 b 6.789', 5)).toBe('a 1.2345 b');
    expect(headOf('a 1.2 b 6.7', 5)).toBe('a 1.2 b');
  });
});

describe('許容誤差での照合', () => {
  it('許容内の数は期待値の字面にそろえる', () => {
    expect(mergeTolerant('## a\nx 0.123456789', '## a\nx 0.123456788')).toBe('## a\nx 0.123456789');
  });
  it('許容を超えた数は受け取った値のまま残す', () => {
    expect(mergeTolerant('## a\nx 0.1234 y 1', '## a\nx 0.1235 y 1')).toBe('## a\nx 0.1235 y 1');
  });
  it('骨格が違う行は受け取ったまま', () => {
    expect(mergeTolerant('## a\nx 1 y', '## a\nx 1.0000001 z')).toBe('## a\nx 1.0000001 z');
  });
  it('節は題で対応させ、行の数が違う節は受け取ったまま', () => {
    const exp = '## a\nx 1\n\n## b\ny 2\n',
      got = '## b\ny 2.0000001\n\n## a\nx 1.0000001\nz\n';
    expect(mergeTolerant(exp, got)).toBe('## b\ny 2\n\n## a\nx 1.0000001\nz\n');
  });
  it('数だけの配列では、0 に近い要素を配列の最大値に対して比べる', () => {
    expect(mergeTolerant('g [0.02, 1.2378822e-6]', 'g [0.02, 1.23788061e-6]')).toBe('g [0.02, 1.2378822e-6]');
    expect(mergeTolerant('s {min 0 max 2 mean 1e-12 rms 0.6}', 's {min 0 max 2 mean 3e-12 rms 0.6}')).toBe(
      's {min 0 max 2 mean 1e-12 rms 0.6}',
    );
  });
  it('Infinity になる字面は、数でなく文字として比べる', () => {
    expect(mergeTolerant('steps 12345678e901', 'steps 98765432e123')).toBe('steps 98765432e123');
  });
  it('キーや文字列の混ざる組では、配列の最大値を使わない', () => {
    const exp = '"{\\"N\\":20,\\"k\\":0.0000044}"',
      got = '"{\\"N\\":20,\\"k\\":0.0000045}"';
    expect(mergeTolerant(exp, got)).toBe(got);
  });
  it('節ごとに広げた許容は、その題の節にだけ当てる', () => {
    const exp = '## カオス\nλ [0.4, 0.5]\n\n## 周期\nλ [-0.4]\n',
      got = '## カオス\nλ [0.43, 0.5]\n\n## 周期\nλ [-0.43]\n';
    expect(mergeTolerant(exp, got, { カオス: 0.1 })).toBe('## カオス\nλ [0.4, 0.5]\n\n## 周期\nλ [-0.43]\n');
  });
  it('広げた許容でも、配列の最大値に対する差は同じ割合まで', () => {
    expect(mergeTolerant('## a\nq [0.001, 0.3]', '## a\nq [0.0025, 0.3]', { a: 0.01 })).toBe('## a\nq [0.001, 0.3]');
    expect(mergeTolerant('## a\nq [0.001, 0.3]', '## a\nq [0.005, 0.3]', { a: 0.01 })).toBe('## a\nq [0.005, 0.3]');
  });
  it('題が Object の持つ名前でも、既定の許容で比べる', () => {
    expect(mergeTolerant('## toString\nx 0.123456789', '## toString\nx 0.123456788', {})).toBe(
      '## toString\nx 0.123456789',
    );
  });
  it('相対と配列の最大に対する許容を別々に決められる', () => {
    const per = { a: { rel: 1e-5, group: 1e-6 } };
    expect(mergeTolerant('## a\nq [1, 0.5, 1e-7]', '## a\nq [1.000005, 0.5, 1.5e-7]', per)).toBe(
      '## a\nq [1, 0.5, 1e-7]',
    );
    expect(mergeTolerant('## a\nq [1, 0.5]', '## a\nq [1, 0.50001]', per)).toBe('## a\nq [1, 0.50001]');
  });
  it('広げた許容でも、整数の字面どうしはそのまま比べる', () => {
    expect(mergeTolerant('## a\nn 6201 t 0.1111', '## a\nn 6200 t 0.1112', { a: 0.01 })).toBe('## a\nn 6200 t 0.1111');
  });
});
