import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LevelMeter, levelDb, playWithMeter, whiteNoiseLoop } from '../../src/lib/audio/level';
import { setRandomSource } from '../../src/lib/num/rng';

describe('levelDb（AES17 の値）', () => {
  it('振幅 a の正弦波は 20 log10 a、フルスケールで 0 dBFS', () => {
    const sine = (a: number) =>
      Float32Array.from({ length: 2048 }, (_, i) => a * Math.sin((2 * Math.PI * 16 * i) / 2048));
    expect(levelDb(sine(1))).toBeCloseTo(0, 6);
    expect(levelDb(sine(0.5))).toBeCloseTo(-6.0206, 4);
    expect(levelDb(sine(0.01))).toBeCloseTo(-40, 4);
  });

  it('直流は 3.01 dB 高く出る（実効値の √2 倍が基準）', () => {
    expect(levelDb(new Float32Array(2048).fill(1))).toBeCloseTo(3.0103, 4);
  });

  it('無音は −∞', () => {
    expect(levelDb(new Float32Array(2048))).toBe(-Infinity);
  });
});

/** 予約された requestAnimationFrame を手で進める */
let frames: Array<(t: number) => void> = [];
const step = (): void => {
  const f = frames;
  frames = [];
  for (const cb of f) cb(0);
};
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    if (id > 0) frames[id - 1] = () => {};
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  setRandomSource(null);
});

describe('LevelMeter', () => {
  it('上がるときは測った値のまま、下がるときは 1 フレームに 0.6 dB まで', () => {
    const seq = [-20, -10, -40, -40, -5];
    const shown: number[] = [];
    const m = new LevelMeter(
      () => seq.shift() ?? null,
      (v) => shown.push(v),
    );
    m.start();
    for (let i = 0; i < 5; i++) step();
    expect(shown.map((v) => Number(v.toFixed(1)))).toEqual([-20, -10, -10.6, -11.2, -5]);
  });

  it('read が null なら描かず、次のフレームも予約しない', () => {
    const shown: number[] = [];
    const m = new LevelMeter(
      () => null,
      (v) => shown.push(v),
    );
    m.start();
    step();
    expect(shown).toEqual([]);
    expect(frames).toHaveLength(0);
  });

  it('始まっているときの start は、ループを増やさない', () => {
    const shown: number[] = [];
    const m = new LevelMeter(
      () => -3,
      (v) => shown.push(v),
    );
    m.start();
    m.start();
    step();
    expect(shown).toEqual([-3]);
    m.stop();
    step();
    expect(shown).toEqual([-3]);
  });

  it('stop で予約を取り消し、clear で減衰の値も表示も空に戻す', () => {
    const shown: number[] = [];
    const m = new LevelMeter(
      () => -3,
      (v) => shown.push(v),
    );
    m.start();
    step();
    m.stop();
    step();
    expect(shown).toEqual([-3]);
    m.clear();
    expect(shown).toEqual([-3, -Infinity]);
    m.start();
    step();
    expect(shown.at(-1)).toBe(-3);
  });
});

describe('whiteNoiseLoop', () => {
  it('2 秒ぶんの [-1, 1) の一様乱数を、繰り返す音源にする', () => {
    let k = 0;
    setRandomSource(() => [0, 0.25, 0.5, 0.75][k++ % 4]);
    const data = new Float32Array(8);
    const src = { buffer: null as unknown, loop: false };
    const made: number[] = [];
    const c = {
      sampleRate: 4,
      createBuffer: (ch: number, n: number, rate: number) => {
        made.push(ch, n, rate);
        return { getChannelData: () => data };
      },
      createBufferSource: () => src,
    } as unknown as AudioContext;
    expect(whiteNoiseLoop(c)).toBe(src);
    expect(made).toEqual([1, 8, 4]);
    expect(Array.from(data)).toEqual([-1, -0.5, 0, 0.5, -1, -0.5, 0, 0.5]);
    expect(src.loop).toBe(true);
    expect(src.buffer).not.toBeNull();
  });
});

describe('playWithMeter', () => {
  const btn = { setAttribute: vi.fn() };
  beforeEach(() => {
    btn.setAttribute.mockClear();
    vi.stubGlobal('document', {
      querySelector: (s: string) => (s === '#playBtn' ? btn : null),
    });
  });

  const host = (log: string[], ctx: AudioContext | undefined, opens = true) => ({
    ctx: () => ctx,
    open: () => {
      log.push('open');
      return opens;
    },
    setPlaying: (on: boolean) => log.push(`playing=${on}`),
  });
  const ac = (log: string[]) =>
    ({
      resume: async () => void log.push('resume'),
      suspend: async () => void log.push('suspend'),
    }) as unknown as AudioContext;

  it('鳴らす: 開いてから resume し、そのあとでレベル計を始める', async () => {
    const log: string[] = [];
    let c: AudioContext | undefined;
    const h = {
      ...host(log, undefined),
      ctx: () => c,
      open: () => {
        c = ac(log);
        log.push('open');
        return true;
      },
    };
    const m = new LevelMeter(
      () => -3,
      () => log.push('draw'),
    );
    expect(await playWithMeter(true, h, m)).toBe(true);
    expect(log).toEqual(['open', 'playing=true', 'resume']);
    expect(btn.setAttribute).toHaveBeenCalledWith('aria-pressed', 'true');
    step();
    expect(log.at(-1)).toBe('draw');
  });

  it('止める: suspend してから表示を空にする', async () => {
    const log: string[] = [];
    const m = new LevelMeter(
      () => -3,
      (v) => log.push(`draw(${v})`),
    );
    await playWithMeter(false, host(log, ac(log)), m);
    expect(log).toEqual(['playing=false', 'suspend', 'draw(-Infinity)']);
    expect(btn.setAttribute).toHaveBeenCalledWith('aria-pressed', 'false');
  });

  it('開けなければ何も変えず、false を返す', async () => {
    const log: string[] = [];
    const m = new LevelMeter(
      () => -3,
      () => log.push('draw'),
    );
    expect(await playWithMeter(true, host(log, undefined, false), m)).toBe(false);
    expect(log).toEqual(['open']);
    expect(btn.setAttribute).not.toHaveBeenCalled();
  });
});
