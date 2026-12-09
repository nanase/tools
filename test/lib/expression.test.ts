import { describe, expect, it } from 'vitest';
import { arch, dynamics, dynOf, keyAlt, slurs, upperNeighbor } from '../../src/lib/music/expression';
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

  it('楽句の弧は 0 で 0、0.65 付近で最大 1、1 で 0 に戻り、範囲の外は端の値になる', () => {
    expect(arch(0)).toBe(0);
    expect(arch(1)).toBeCloseTo(0, 12);
    expect(arch(0.65)).toBeGreaterThan(0.999);
    expect(arch(-1)).toBe(arch(0));
    expect(arch(2)).toBe(arch(1));
    /* 移す前の式と同じ値（トランペットとヴァイオリンの perform.ts にあった式） */
    for (const x of [0.1, 0.25, 0.5, 0.65, 0.8, 0.95])
      expect(arch(x)).toBe(Math.sin(Math.PI * Math.min(1, Math.max(0, x)) ** 1.61));
  });

  describe('dynamics', () => {
    it('ピアノ: 楽譜のベロシティは、曲の中央の値を 1 として、比を縮めた倍率にする。ベロシティのない曲は null', () => {
      const n = (v?: number) => ({ t: 0, d: 1, n: 60, h: 0, ...(v === undefined ? {} : { v }) });
      expect(dynamics([n(), n()])).toBeNull();
      const k = dynamics([n(62), n(62), n(62), n(95), n(123)]) as Float64Array;
      expect(k[0]).toBe(1);
      expect(k[3]).toBeGreaterThan(1.5);
      expect(k[4]).toBeGreaterThan(k[3]);
      /* pp（62）と f（95）の打鍵の速さの比は、強弱の目安（0.8 と 4 m/s）の 5 倍より小さい */
      expect(k[3]).toBeLessThan(2.5);
    });
    it('ギター: MIDI のベロシティは、曲の中央の値を 1 として、弦を引く量の倍率にする。ベロシティのない曲は null', () => {
      const n = (v?: number) => ({ t: 0, d: 1, n: 60, s: 2, f: 5, ...(v === undefined ? {} : { v }) });
      expect(dynamics([n(), n(80)])).toBeNull();
      const k = dynamics([n(50), n(80), n(80), n(80), n(110)]) as Float64Array;
      expect(k[1]).toBe(1);
      expect(k[0]).toBeLessThan(0.6);
      expect(k[4]).toBeGreaterThan(1.5);
    });
  });
});
