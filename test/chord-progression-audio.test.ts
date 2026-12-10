/** コード進行のページの音の準備: AudioContext や AudioWorklet の無い環境で例外にせず、ギターを読めなくてもほかの音を鳴らす */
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

/** ギターの撥弦を予約して、ワークレットへ送る時刻を過ぎさせる。返すのは、ノードを作った回数を見る関数 */
function pluck(a: CpAudio) {
  const node = vi.fn(function (this: object) {
    Object.assign(this, { port: { postMessage: () => undefined }, connect: () => undefined });
  });
  vi.stubGlobal('AudioWorkletNode', node);
  a.note({ t: 0, m: 60, v: 'gtr', end: 1, vel: 1 }, 0, 1, a.bus() as GainNode);
  vi.advanceTimersByTime(100);
  return node;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined, removeEventListener: () => undefined });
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
    expect(a.noGuitar).toBe(false);
    expect(pluck(a)).toHaveBeenCalledTimes(1);
  });

  it('AudioWorklet の無い環境では、ギターだけを鳴らさずに true', async () => {
    stub();
    const a = new CpAudio();
    await expect(a.ready()).resolves.toBe(true);
    await expect(a.ready()).resolves.toBe(true);
    expect(a.noGuitar).toBe(true);
    expect(a.bus()).not.toBeNull();
    expect(pluck(a)).not.toHaveBeenCalled();
    /* 撥弦を送るタイマーは 1 つだけ */
    expect(vi.getTimerCount()).toBe(1);
  });

  it('AudioContext の無い環境では false', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    await expect(new CpAudio().ready()).resolves.toBe(false);
  });

  it('ワークレットの読み込みに失敗したらギターだけを鳴らさず、次に呼ぶと読み込み直す', async () => {
    const addModule = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new Error('offline'));
    stub(addModule);
    const a = new CpAudio();
    await expect(a.ready()).resolves.toBe(true);
    expect(a.noGuitar).toBe(true);
    await expect(a.ready()).resolves.toBe(true);
    expect(a.noGuitar).toBe(false);
    expect(addModule).toHaveBeenCalledTimes(2);
    expect(pluck(a)).toHaveBeenCalledTimes(1);
  });
});
