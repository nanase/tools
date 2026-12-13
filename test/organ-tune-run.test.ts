import { describe, expect, it, vi } from 'vitest';
import { runTuner } from '../src/tools/organ/tune-run';
import type { TuneIn, TuneOut } from '../src/tools/organ/tuner';
import { FakeWorker } from './helpers/fake-worker';

const msg: TuneIn = { spec: { temp: 'equal', a4: 440, voicing: {} }, fs: 48000, stops: ['p8'] };

const handlers = () => ({ result: vi.fn(), fail: vi.fn() });

describe('オルガンの調律の Worker', () => {
  it('依頼を送り、返事を渡す', () => {
    const w = new FakeWorker(),
      on = handlers();
    expect(runTuner(() => w as unknown as Worker, msg, on)).toBe(w);
    expect(w.asked).toEqual([msg]);
    const out: TuneOut = { stop: 'p8', pipes: [], done: 1, total: 1 };
    w.reply(out);
    expect(on.result).toHaveBeenCalledWith(out);
    expect(on.fail).not.toHaveBeenCalled();
  });

  it('Worker のファイルを読み込めなければ（onerror）、失敗を知らせて Worker を止める', () => {
    const w = new FakeWorker(),
      on = handlers();
    runTuner(() => w as unknown as Worker, msg, on);
    w.fail();
    expect(on.fail).toHaveBeenCalledTimes(1);
    expect(w.terminated).toBe(true);
  });

  it('Worker を作れなければ、失敗を知らせて null を返す', () => {
    const on = handlers();
    expect(
      runTuner(
        () => {
          throw new Error('SecurityError');
        },
        msg,
        on,
      ),
    ).toBeNull();
    expect(on.fail).toHaveBeenCalledTimes(1);
  });
});
