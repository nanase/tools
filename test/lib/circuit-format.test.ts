/** 図とグラフに出す電圧・電流の文字（lib/circuit/format.ts） */
import { expect, it } from 'vitest';
import { ampText, voltText } from '../../src/lib/circuit/format';

it('電圧は小数の桁数を指定でき、丸めて 0 になる値に − を付けない', () => {
  expect([voltText(5.96), voltText(-1.25, 2), voltText(-0.04), voltText(-0.004, 2)]).toEqual([
    '6.0 V',
    '−1.25 V',
    '0.0 V',
    '0.00 V',
  ]);
});
it('電流は大きさに合わせて単位と桁数を変える', () => {
  expect([0, 4e-8, 1.23e-6, 2.5e-5, 2.34e-3, -4.27e-2, 0.123].map(ampText)).toEqual([
    '0 mA',
    '0 mA',
    '1.2 µA',
    '25 µA',
    '2.34 mA',
    '−42.7 mA',
    '123 mA',
  ]);
});
