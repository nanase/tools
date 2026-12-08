import { describe, expect, it } from 'vitest';
import { dynOf, keyAlt, slurs, upperNeighbor } from '../../src/lib/music/expression';
import type { FNote } from '../../src/lib/music/midi-file';
import { voicesOf } from '../../src/tools/violin/file';

const nt = (t: number, d: number, n: number, v = 80): FNote => ({ t, d, n, v });

describe('楽譜から演奏を組み立てる共通の規則', () => {
  it('すき間なく続く音を 1 拍の中でだけスラーでつなぐ', () => {
    const [v] = voicesOf([nt(0, 0.5, 67), nt(0.5, 0.5, 69), nt(1, 0.5, 71), nt(1.5, 0.5, 72)]);
    slurs(v);
    expect(v.map((x) => [x.slurOn, x.slurOff])).toEqual([
      [true, false],
      [false, true],
      [true, false],
      [false, true],
    ]);
  });
  it('すき間のある音はつながない', () => {
    const [v] = voicesOf([nt(0, 0.25, 67), nt(0.5, 0.5, 69)]);
    slurs(v);
    expect(v.map((x) => [x.slurOn, x.slurOff])).toEqual([
      [false, false],
      [false, false],
    ]);
  });
  it('ベロシティを最も近い強弱記号にする', () => {
    expect(dynOf(80)).toBe('mf');
    expect(dynOf(30)).toBe('pp');
    expect(dynOf(127)).toBe('fff');
  });
  it('トリルの上の音は調号に合わせる', () => {
    expect(upperNeighbor(69, keyAlt(1))).toBe(70);
    expect(upperNeighbor(69, keyAlt(-2))).toBe(71);
  });
});
