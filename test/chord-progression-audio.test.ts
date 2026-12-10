/** コード進行のページの音の準備: AudioContext や AudioWorklet の無い環境で、例外にせず false を返す */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CpAudio } from '../src/tools/chord-progression/audio';
import { FakeAc, stubAudio } from './helpers/fake-audio';

/** 音の経路を作るのに要るノードを足した AudioContext の代わりを置く。addModule は引数の関数にする */
function stub(addModule?: () => Promise<void>): { acs: FakeAc[] } {
  const { acs } = stubAudio();
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAc {
      createConvolver = this.createGain;
      constructor() {
        super();
        Object.assign(this, { audioWorklet: addModule ? { addModule } : undefined });
        acs.push(this);
      }
    },
  );
  return { acs };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CpAudio.ready', () => {
  it('ワークレットを読み込めたら true で、2 度目は読み込み直さない', async () => {
    const addModule = vi.fn(() => Promise.resolve());
    const { acs } = stub(addModule);
    const a = new CpAudio();
    await expect(a.ready()).resolves.toBe(true);
    await expect(a.ready()).resolves.toBe(true);
    expect(acs).toHaveLength(1);
    expect(addModule).toHaveBeenCalledTimes(1);
    expect(a.bus()).not.toBeNull();
  });

  it('AudioWorklet の無い環境では、何度呼んでも false', async () => {
    stub();
    const a = new CpAudio();
    await expect(a.ready()).resolves.toBe(false);
    await expect(a.ready()).resolves.toBe(false);
    expect(a.bus()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('AudioContext の無い環境では false', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    await expect(new CpAudio().ready()).resolves.toBe(false);
  });

  it('ワークレットの読み込みに失敗したら false で、次に呼ぶと読み込み直す', async () => {
    const addModule = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new Error('offline'));
    stub(addModule);
    const a = new CpAudio();
    await expect(a.ready()).resolves.toBe(false);
    await expect(a.ready()).resolves.toBe(true);
    expect(addModule).toHaveBeenCalledTimes(2);
  });
});
