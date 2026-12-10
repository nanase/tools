/** コード進行のページの音の準備: AudioContext や AudioWorklet の無い環境で、例外にせず false を返す */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CpAudio } from '../src/tools/chord-progression/audio';
import { FakeAc, stubAudio } from './helpers/fake-audio';

/**
 * stubAudio() の AudioContext を、audioWorklet の addModule を引数の関数にしたものへ替える。
 * 引数を省くと、audioWorklet の無い AudioContext になる。返すのは、作られるたびに呼ぶ関数
 */
function stub(addModule?: () => Promise<void>) {
  const made = vi.fn();
  stubAudio();
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAc {
      constructor() {
        super();
        made();
        Object.assign(this, { audioWorklet: addModule && { addModule } });
      }
    },
  );
  return made;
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
    const made = stub(addModule);
    const a = new CpAudio();
    await expect(a.ready()).resolves.toBe(true);
    await expect(a.ready()).resolves.toBe(true);
    expect(made).toHaveBeenCalledTimes(1);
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
