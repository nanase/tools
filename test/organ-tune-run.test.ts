import { describe, expect, it, vi } from 'vitest';
import { runTuner } from '../src/tools/organ/tune-run';
import type { TuneIn, TuneOut } from '../src/tools/organ/tuner';

const msg: TuneIn = { spec: { temp: 'equal', a4: 440, voicing: {} }, fs: 48000, stops: ['p8'] };

/** 届いたものを手で返す偽の Worker */
function fake() {
  const w = {
    onmessage: null as ((e: MessageEvent<TuneOut>) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
    posted: [] as unknown[],
    terminated: 0,
    postMessage(m: unknown) {
      w.posted.push(m);
    },
    terminate() {
      w.terminated++;
    },
  };
  return w;
}
const handlers = () => ({ result: vi.fn(), fail: vi.fn() });

describe('オルガンの調律の Worker', () => {
  it('依頼を送り、返事を渡す', () => {
    const w = fake(),
      on = handlers();
    expect(runTuner(() => w as unknown as Worker, msg, on)).toBe(w);
    expect(w.posted).toEqual([msg]);
    const out: TuneOut = { stop: 'p8', pipes: [], done: 1, total: 1 };
    w.onmessage?.({ data: out } as MessageEvent<TuneOut>);
    expect(on.result).toHaveBeenCalledWith(out);
    expect(on.fail).not.toHaveBeenCalled();
  });

  it('Worker のファイルを読み込めなければ（onerror）、失敗を知らせて Worker を止める', () => {
    const w = fake(),
      on = handlers(),
      preventDefault = vi.fn();
    runTuner(() => w as unknown as Worker, msg, on);
    w.onerror?.({ preventDefault } as unknown as ErrorEvent);
    expect(on.fail).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalled();
    expect(w.terminated).toBe(1);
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
