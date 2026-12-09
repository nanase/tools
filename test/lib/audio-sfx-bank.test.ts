import { describe, expect, it } from 'vitest';
import { SfxBank } from '../../src/lib/audio/sfx-bank';

/** createBuffer だけを持つ、AudioContext の代わり */
const fakeContext = (): AudioContext =>
  ({
    sampleRate: 48000,
    createBuffer: (n: number, len: number, fs: number) => {
      const ch = Array.from({ length: n }, () => new Float32Array(len));
      return { sampleRate: fs, length: len, getChannelData: (k: number) => ch[k] };
    },
  }) as unknown as AudioContext;

describe('SfxBank', () => {
  it('同じ種類は 1 度だけ作り、標本化周波数を渡す', () => {
    const ac = fakeContext();
    const bank = new SfxBank<string>();
    const made: number[] = [];
    const make = (fs: number) => {
      made.push(fs);
      return Float32Array.of(0.5, 0.25, 0.125);
    };
    const a = bank.get(ac, 'tick', make);
    expect(bank.get(ac, 'tick', make)).toBe(a);
    expect(made).toEqual([48000]);
    expect(Array.from(a.getChannelData(0))).toEqual([0.5, 0.25, 0.125]);
    expect(bank.get(ac, 'tock', make)).not.toBe(a);
    expect(made).toEqual([48000, 48000]);
  });
});
