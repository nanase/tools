/** 1 周期の電圧の波を繰り返す音（lib/audio/cycle-sound.ts） */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CycleSound, samples } from '../../src/lib/audio/cycle-sound';

const OPTS = { hz: 440, volume: -16.5 };

describe('1 周期のサンプル', () => {
  it('平均を 0 にそろえ、1 V を 1/4 の振幅にする', () => {
    const s = samples([3, 4, 3, 2]);
    expect(s).toHaveLength(100);
    expect(Math.abs(s.reduce((a, b) => a + b, 0) / s.length)).toBeLessThan(1e-6);
    expect(Math.max(...s)).toBeCloseTo(0.25, 6);
    expect(Math.min(...s)).toBeCloseTo(-0.25, 6);
  });
  it('変わらない電圧は無音になる', () => {
    expect([...samples([2, 2, 2])].every((v) => Math.abs(v) < 1e-9)).toBe(true);
  });
});

describe('音の装置', () => {
  /** 最小限の AudioContext。resume は go の結果を返す。作った音源は sources、音量は gains に入れる */
  const sources: { playbackRate: { value: number }; loop: boolean }[] = [],
    gains: { gain: { value: number } }[] = [];
  function install(go: () => Promise<void>): void {
    sources.length = gains.length = 0;
    const param = {
        value: 0,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      node = (): unknown =>
        new Proxy(
          { connect: (x: unknown) => x, disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() } as Record<string, unknown>,
          {
            get: (t, k: string) => (k in t ? t[k] : param),
            set: () => true,
          },
        );
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'suspended';
        currentTime = 0;
        sampleRate = 48000;
        destination = node();
        resume = go;
        suspend = (): Promise<void> => Promise.resolve();
        addEventListener = vi.fn();
        createGain = (): unknown => {
          const g = { gain: { ...param, value: 1 }, connect: (x: unknown) => x, disconnect: vi.fn() };
          gains.push(g);
          return g;
        };
        createBufferSource = (): unknown => {
          const s = {
            playbackRate: { value: 1 },
            loop: false,
            connect: (x: unknown) => x,
            start: vi.fn(),
            stop: vi.fn(),
          };
          sources.push(s);
          return s;
        };
        createConstantSource = node;
        createDynamicsCompressor = node;
        createBuffer = (): unknown => ({ copyToChannel: vi.fn(), getChannelData: () => new Float32Array(8) });
      },
    );
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn(), hidden: false });
    vi.stubGlobal('window', globalThis);
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('再開を断られたら知らせ、止めた後なら知らせない', async () => {
    install(() => Promise.reject(new Error('NotAllowedError')));
    const a = new CycleSound(OPTS),
      b = new CycleSound(OPTS);
    a.onFail = vi.fn();
    b.onFail = vi.fn();
    expect(a.start([0, 1, 0, -1])).toBe(true);
    b.start([0, 1, 0, -1]);
    b.stop();
    await Promise.resolve();
    await Promise.resolve();
    expect(a.onFail).toHaveBeenCalledOnce();
    expect(b.onFail).not.toHaveBeenCalled();
  });
  it('再開できれば知らせない', async () => {
    install(() => Promise.resolve());
    const a = new CycleSound(OPTS);
    a.onFail = vi.fn();
    expect(a.start([0, 1, 0, -1])).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(a.onFail).not.toHaveBeenCalled();
    expect(a.on).toBe(true);
  });
  it('渡した音量 [dB] を出力にかける', () => {
    install(() => Promise.resolve());
    for (const volume of [-20, -6]) {
      gains.length = 0;
      new CycleSound({ hz: 440, volume }).start([0, 1, 0, -1]);
      expect(gains.map((g) => g.gain.value)).toContain(10 ** (volume / 20));
    }
  });
  it('1 周期の 100 サンプルを、渡した高さになる速さで繰り返す', () => {
    install(() => Promise.resolve());
    new CycleSound({ hz: 880, volume: 0 }).start([0, 1, 0, -1]);
    expect(sources).toHaveLength(1);
    expect(sources[0].loop).toBe(true);
    expect(sources[0].playbackRate.value).toBeCloseTo((880 * 100) / 48000, 9);
  });
});
