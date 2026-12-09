import { describe, expect, it } from 'vitest';
import { OneShot } from '../../src/lib/audio/one-shot';
import { SfxBank } from '../../src/lib/audio/sfx-bank';

/** 呼ばれた順を残す、AudioContext の代わり */
function fakeContext() {
  const log: string[] = [];
  const sources: { stopAt: number | null; onended: (() => void) | null }[] = [];
  const gains: { gain: { value: number; ramps: [number, number][]; targets: number[] } }[] = [];
  const ac = {
    currentTime: 1,
    sampleRate: 48000,
    createBuffer: (n: number, len: number, fs: number) => {
      log.push(`buffer ${n} ${len} ${fs}`);
      const ch = Array.from({ length: n }, () => new Float32Array(len));
      return {
        sampleRate: fs,
        length: len,
        getChannelData: (k: number) => ch[k],
        copyToChannel: (x: Float32Array, k: number) => {
          log.push(`copy ${k}`);
          ch[k].set(x);
        },
      };
    },
    createBufferSource: () => {
      const s = {
        stopAt: null as number | null,
        onended: null as (() => void) | null,
        buffer: null,
        connect: (d: unknown) => {
          log.push('source.connect');
          return d;
        },
        start: (...a: number[]) => log.push(`start ${a.join(' ')}`),
        stop: (t: number) => {
          s.stopAt = t;
        },
      };
      sources.push(s);
      return s;
    },
    createGain: () => {
      const g = {
        gain: {
          value: 1,
          ramps: [] as [number, number][],
          targets: [] as number[],
          cancelScheduledValues: () => {},
          setValueAtTime: () => {},
          linearRampToValueAtTime: (v: number, t: number) => g.gain.ramps.push([v, t]),
          setTargetAtTime: (v: number) => g.gain.targets.push(v),
        },
        connect: () => log.push('gain.connect'),
      };
      gains.push(g);
      return g;
    },
  };
  return { ac: ac as unknown as AudioContext, log, sources, gains };
}

describe('OneShot', () => {
  it('波形を音量を通して流し、前の音を絞って止める', () => {
    const { ac, log, sources, gains } = fakeContext();
    const shot = new OneShot(0.05);
    const dest = {} as AudioNode;
    shot.play(ac, [new Float32Array([1, 2]), new Float32Array([3, 4])], 44100, dest, 0.5, 2);
    expect(log).toEqual(['buffer 2 2 44100', 'copy 0', 'copy 1', 'source.connect', 'gain.connect', 'start 2']);
    expect(gains[0].gain.value).toBe(0.5);
    shot.play(ac, [new Float32Array([1])], 44100, dest, 1, 3, 0.25);
    /* 作ったあとで前の音を止める */
    expect(sources[0].stopAt).toBeCloseTo(1 + 0.05 + 0.01, 12);
    expect(gains[0].gain.ramps).toEqual([[0, 1.05]]);
    expect(log.at(-1)).toBe('start 3 0.25');
    expect(log.indexOf('buffer 1 1 44100')).toBeLessThan(log.indexOf('copy 0', 4));
  });
  it('鳴り終えた音は持たない', () => {
    const { ac, sources, gains } = fakeContext();
    const shot = new OneShot(0.05);
    shot.play(ac, [new Float32Array(1)], 48000, {} as AudioNode, 1, 0);
    sources[0].onended?.();
    shot.stop(ac);
    expect(sources[0].stopAt).toBeNull();
    expect(gains[0].gain.ramps).toEqual([]);
  });
  it('stop は時間を渡せる。文脈が無ければ何もしない', () => {
    const { ac, sources } = fakeContext();
    const shot = new OneShot(0.05);
    shot.play(ac, [new Float32Array(1)], 48000, {} as AudioNode, 1, 0);
    shot.stop(null, 0.5);
    expect(sources[0].stopAt).toBeNull();
    shot.stop(ac, 0.005);
    expect(sources[0].stopAt).toBeCloseTo(1.015, 12);
  });
  it('鳴っている音の大きさを変える', () => {
    const { ac, gains } = fakeContext();
    const shot = new OneShot(0.05);
    shot.play(ac, [new Float32Array(1)], 48000, {} as AudioNode, 1, 0);
    shot.setGain(ac, 0.3);
    expect(gains[0].gain.targets).toEqual([0.3]);
    shot.setGain(null, 0.1);
    expect(gains[0].gain.targets).toEqual([0.3]);
  });
});

describe('SfxBank', () => {
  it('同じ種類は 1 度だけ作り、標本化周波数を渡す', () => {
    const { ac } = fakeContext();
    const bank = new SfxBank<string>();
    const made: number[] = [];
    const make = (fs: number) => {
      made.push(fs);
      return Float32Array.from([0.1, 0.2, 0.3]);
    };
    const a = bank.get(ac, 'tick', make);
    expect(bank.get(ac, 'tick', make)).toBe(a);
    expect(made).toEqual([48000]);
    expect(Array.from(a.getChannelData(0))).toEqual([
      Float32Array.of(0.1)[0],
      Float32Array.of(0.2)[0],
      Float32Array.of(0.3)[0],
    ]);
    expect(bank.get(ac, 'tock', make)).not.toBe(a);
    expect(made).toEqual([48000, 48000]);
  });
});
