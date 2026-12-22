import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AudioIn as In } from '../../src/lib/audio-input/capture';

/** 番号がそのまま値になる音 */
const FS = 48000;
const ramp = (n: number, fs = FS) => {
  const x = Float32Array.from({ length: n }, (_, i) => i);
  return {
    length: n,
    sampleRate: fs,
    duration: n / fs,
    numberOfChannels: 1,
    getChannelData: () => x,
  } as unknown as AudioBuffer;
};
const node = () => ({ connect() {}, disconnect() {}, start() {}, stop() {} });
const ac = {
  state: 'running',
  currentTime: 0,
  outputLatency: 0,
  sampleRate: FS,
  destination: {},
  resume: async () => {},
  createChannelSplitter: node,
  createAnalyser: () => ({ ...node(), getFloatTimeDomainData() {} }),
  createGain: () => ({ ...node(), gain: { value: 0, setTargetAtTime() {} } }),
  createBufferSource: node,
};

async function setup(): Promise<{ a: In; PAD: number }> {
  Object.assign(ac, { state: 'running', currentTime: 10, outputLatency: 0 });
  vi.resetModules();
  vi.stubGlobal(
    'AudioContext',
    class {
      constructor() {
        // biome-ignore lint/correctness/noConstructorReturn: 時刻をテストが進められるよう、同じ物を渡す
        return ac;
      }
    },
  );
  const { AudioIn, DRAIN_PAD } = await import('../../src/lib/audio-input/capture');
  return { a: new AudioIn(), PAD: DRAIN_PAD };
}
afterEach(() => vi.unstubAllGlobals());

describe('AudioIn.drain', () => {
  it('ファイルの標本を、抜けも重なりもなく続けて渡す', async () => {
    const { a, PAD } = await setup();
    await a.load(ramp(FS), '見本');
    expect(a.playing).toBe(true);
    expect(a.monOn).toBe(true);
    expect(a.drain()).toBeNull();
    let next = 0;
    for (const dt of [0.01, 0.0173, 0.02]) {
      ac.currentTime += dt;
      const s = a.drain();
      expect(s).not.toBeNull();
      if (!s) return;
      expect(s.L).toHaveLength(s.n + 2 * PAD + 1);
      expect(s.L[PAD]).toBe(next % FS);
      next += s.n;
      expect(s.L[PAD + s.n]).toBe(next);
      expect(s.R[PAD]).toBe(s.L[PAD]);
    }
  });
  it('音が耳に届くまでの遅れのぶん、描くのを待つ', async () => {
    const { a } = await setup();
    ac.outputLatency = 0.05;
    await a.load(ramp(FS), '見本');
    ac.currentTime += 0.04;
    expect(a.drain()).toBeNull();
    ac.currentTime += 0.02;
    expect(a.drain()?.n).toBeCloseTo(0.01 * FS, -1);
  });
  it('終わりから先頭へは続けて渡し、頭出しの後は新しい位置から始める', async () => {
    const { a, PAD } = await setup();
    await a.load(ramp(1000), '短い音');
    ac.currentTime += 990 / FS + 1e-7;
    a.drain();
    ac.currentTime += 20 / FS;
    const s = a.drain();
    expect(s?.L[PAD]).toBe(990);
    expect(s?.L[PAD + 20]).toBe(10);
    a.seek(500 / FS);
    ac.currentTime += 10 / FS + 1e-7;
    expect(a.drain()?.L[PAD]).toBe(500);
  });
  it('画面が止まっていた間のぶんは捨て、最後の 0.1 秒だけを渡す', async () => {
    const { a, PAD } = await setup();
    await a.load(ramp(FS), '見本');
    ac.currentTime += 0.5 + 1e-7;
    const s = a.drain();
    expect(s?.n).toBe(4800);
    expect(s?.L[PAD + 4800]).toBe(24000);
  });
  it('元の周波数の音があれば、その周波数で渡す', async () => {
    const { a } = await setup();
    await a.load(ramp(FS), '見本');
    a.raw = ramp(4 * FS, 4 * FS);
    ac.currentTime += 0.01;
    const s = a.drain();
    expect(s?.fs).toBe(4 * FS);
    expect(s?.n).toBeCloseTo(0.04 * FS, -1);
  });
  it('止まっている間は渡さない', async () => {
    const { a } = await setup();
    await a.load(ramp(FS), '見本');
    await a.toggle();
    ac.currentTime += 0.1;
    expect(a.playing).toBe(false);
    expect(a.drain()).toBeNull();
  });
  it('動かせない AudioContext では、曲を持つだけにして再生を待つ', async () => {
    const { a } = await setup();
    ac.state = 'suspended';
    await a.load(ramp(FS), '見本');
    expect([a.src, a.playing, a.pos, a.file]).toEqual(['file', false, 0, '見本']);
  });
});
