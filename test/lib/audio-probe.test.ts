/** lib/audio/probe.ts: フィルタの試聴の出力（音量 → フィルタ → 解析ノード → 出力）の共通部分 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeProbe, playOrToast, probeMeter, setVolume } from '../../src/lib/audio/probe';

const toast = vi.fn();
vi.mock('../../src/lib/ui/toast', () => ({ toast: (m: string) => toast(m) }));

interface Fake {
  ctx: AudioContext;
  gain: { gain: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> } };
  an: { fftSize: number; connect: ReturnType<typeof vi.fn>; getFloatTimeDomainData: (b: Float32Array) => void };
  order: string[];
}

/** 作った順を記録する偽の AudioContext */
function fakeCtx(): Fake {
  const order: string[] = [];
  const gain = { gain: { value: 1, setTargetAtTime: vi.fn() } };
  const an = {
    fftSize: 0,
    connect: vi.fn(),
    getFloatTimeDomainData: (b: Float32Array) => b.fill(0.5),
  };
  const ctx = {
    currentTime: 1.5,
    destination: { id: 'dest' },
    createGain: () => {
      order.push('gain');
      return gain;
    },
    createAnalyser: () => {
      order.push('an');
      return an;
    },
  } as unknown as AudioContext;
  return { ctx, gain, an, order };
}

describe('makeProbe', () => {
  it('音量ノードと解析ノードを作り、解析ノードを出力につなぐ', () => {
    const f = fakeCtx();
    const p = makeProbe(f.ctx, -20);
    expect(f.order).toEqual(['gain', 'an']);
    expect(p.ctx).toBe(f.ctx);
    expect(p.an.fftSize).toBe(2048);
    expect(f.an.connect).toHaveBeenCalledWith((f.ctx as unknown as { destination: unknown }).destination);
    expect(p.buf).toHaveLength(2048);
  });

  it('音量は dB から振幅にして、すぐに入れる', () => {
    const f = fakeCtx();
    makeProbe(f.ctx, -20);
    expect(f.gain.gain.value).toBeCloseTo(0.1, 12);
    makeProbe(f.ctx, 0);
    expect(f.gain.gain.value).toBe(1);
  });
});

describe('setVolume', () => {
  it('今の時刻から 20 ms の時定数でなめらかに変える', () => {
    const f = fakeCtx();
    const p = makeProbe(f.ctx, -20);
    setVolume(p, -6);
    expect(f.gain.gain.setTargetAtTime).toHaveBeenCalledTimes(1);
    const [v, t, tc] = f.gain.gain.setTargetAtTime.mock.calls[0];
    expect(v).toBeCloseTo(10 ** (-6 / 20), 12);
    expect(t).toBe(1.5);
    expect(tc).toBe(0.02);
  });
});

let frames: Array<(t: number) => void> = [];
beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  toast.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('probeMeter', () => {
  it('鳴らしていなければ測らず、次のフレームも頼まない', () => {
    const m = probeMeter(() => null);
    m.start();
    for (const cb of frames.splice(0)) cb(0);
    expect(frames).toHaveLength(0);
  });

  it('鳴らしていれば、解析ノードの時間波形を読んで次のフレームも頼む', () => {
    const f = fakeCtx();
    const read = vi.spyOn(f.an, 'getFloatTimeDomainData');
    const bars = { setAttribute: vi.fn(), style: {}, textContent: '' };
    vi.stubGlobal('document', { querySelector: () => bars });
    const m = probeMeter(() => makeProbe(f.ctx, 0));
    m.start();
    for (const cb of frames.splice(0)) cb(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(1);
  });
});

describe('playOrToast', () => {
  const meter = { stop: vi.fn(), start: vi.fn(), clear: vi.fn() } as unknown as Parameters<typeof playOrToast>[2];

  it('再生装置を開けなければメッセージを出す', async () => {
    await playOrToast(true, { ctx: () => undefined, open: () => null, setPlaying: () => {} }, meter);
    expect(toast).toHaveBeenCalledWith('この環境では音を鳴らせません。');
  });

  it('止める側は再生装置が無くても知らせない', async () => {
    const btn = { setAttribute: vi.fn() };
    vi.stubGlobal('document', { querySelector: (q: string) => (q === '#playBtn' ? btn : null) });
    await playOrToast(false, { ctx: () => undefined, open: () => null, setPlaying: () => {} }, meter);
    expect(toast).not.toHaveBeenCalled();
    expect(btn.setAttribute).toHaveBeenCalledWith('aria-pressed', 'false');
  });

  it('鳴らす側は、開いた同じ操作の中で（最初の await より前に）resume を呼ぶ（iOS は操作の外の resume を受けない）', async () => {
    const btn = { setAttribute: vi.fn() };
    vi.stubGlobal('document', { querySelector: (q: string) => (q === '#playBtn' ? btn : null) });
    const log: string[] = [];
    let ctx: AudioContext | undefined;
    const host = {
      ctx: () => ctx,
      open: () => {
        log.push('open');
        ctx = {
          resume: () => {
            log.push('resume');
            return Promise.resolve();
          },
          suspend: () => Promise.resolve(),
        } as never;
        return ctx;
      },
      setPlaying: (on: boolean) => log.push(`playing=${on}`),
    };
    const done = playOrToast(true, host, meter);
    /* await する前（同じ呼び出しの中）の記録 */
    expect(log).toEqual(['open', 'playing=true', 'resume']);
    await done;
    expect(toast).not.toHaveBeenCalled();
  });
});
