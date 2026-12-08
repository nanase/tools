import { describe, expect, it } from 'vitest';
import type { FNote } from '../src/lib/music/midi-file';
import { voicesOf } from '../src/tools/violin/file';

const nt = (t: number, d: number, n: number, v = 80): FNote => ({ t, d, n, v });

describe('ヴァイオリンの MIDI ファイル', () => {
  it('強弱の変わる音にだけ記号を付ける', () => {
    const [v] = voicesOf([nt(0, 1, 67, 80), nt(1, 1, 69, 82), nt(2, 1, 71, 112)]);
    expect(v.map((x) => x.dyn)).toEqual(['mf', undefined, 'ff']);
  });
  it('同時に始まる音は和音にし、伸ばした音の上で始まる音は 2 つ目の声部にする', () => {
    const vs = voicesOf([nt(0, 2, 55), nt(0, 2, 62), nt(1, 1, 71), nt(2, 1, 69)]);
    expect(vs.map((v) => v.map((x) => [x.t, x.n]))).toEqual([
      [
        [0, [55, 62]],
        [2, [69]],
      ],
      [[1, [71]]],
    ]);
  });
  it('3 つ目の重なりでは前の音を次の音の始まりで切る', () => {
    const vs = voicesOf([nt(0, 4, 55), nt(1, 3, 62), nt(2, 1, 71)]);
    expect(vs[0].map((x) => [x.t, x.d, x.n])).toEqual([
      [0, 2, [55]],
      [2, 1, [71]],
    ]);
  });
});
