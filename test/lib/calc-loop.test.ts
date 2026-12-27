import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALC_FAIL, CALC_GONE } from '../../src/lib/audio/calc-fail';
import { CalcLoop } from '../../src/lib/audio/calc-loop';

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('../../src/lib/ui/toast', () => ({ toast }));

/** `#ls-busy` の代わり。document.querySelector だけを使う */
const spin = { hidden: true };

/** Worker の代わり。送られたものを記録し、応答は onmessage へ直接渡す */
function workerOf() {
  const w = {
    posted: [] as unknown[],
    onmessage: null as ((e: { data: unknown }) => void) | null,
    onerror: null as ((e: { message?: string; preventDefault: () => void }) => void) | null,
    postMessage(j: unknown) {
      w.posted.push(j);
    },
    /** 応答を渡す。id を省くと、最後に送った依頼の応答 */
    reply: (v: string, id = (w.posted.at(-1) as { id: number }).id) => w.onmessage?.({ data: { id, v } }),
    /** 計算の例外（message のある ErrorEvent） */
    fail: () => w.onerror?.({ message: 'Uncaught Error: boom', preventDefault: () => {} }),
    /** スクリプトを読み込めない（素の Event） */
    gone: () => w.onerror?.({ preventDefault: () => {} }),
  };
  return w;
}

function make(has = true) {
  const input = { has },
    w = workerOf(),
    sent: Worker[] = [],
    done: unknown[] = [],
    empty = vi.fn(),
    forget = vi.fn();
  const calc = new CalcLoop<{ id: number }, { id: number; v: string }>({
    worker: w as unknown as Worker,
    source: {
      send: (x) => {
        sent.push(x);
        return input.has;
      },
      has: () => input.has,
      forget,
    },
    job: (id) => ({ id }),
    empty,
    done: (o) => done.push(o.v),
  });
  return { input, w, sent, done, empty, forget, calc };
}

beforeEach(() => {
  vi.useFakeTimers();
  spin.hidden = true;
  toast.mockClear();
  vi.stubGlobal('document', { querySelector: () => spin });
  vi.stubGlobal('window', globalThis);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CalcLoop', () => {
  it('続けて頼んでも 20 ms ためて 1 回だけ頼み、計算中の表示を出す', () => {
    const { w, calc } = make();
    calc.run();
    calc.run();
    vi.advanceTimersByTime(19);
    expect(w.posted).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(w.posted).toEqual([{ id: 1 }]);
    expect(spin.hidden).toBe(false);
  });
  it('結果が届いたら表示を消して done へ渡す', () => {
    const { w, calc, done } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.reply('a');
    expect(done).toEqual(['a']);
    expect(spin.hidden).toBe(true);
  });
  it('計算中に頼まれたら、届いた結果は渡さず、最新の条件で 1 度だけ頼み直す', () => {
    const { w, calc, done } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    calc.run();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }]);
    w.reply('old');
    expect(done).toEqual([]);
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    w.reply('new');
    expect(done).toEqual(['new']);
  });
  it('音源がまだなければ頼まず、empty を呼ぶ', () => {
    const { w, calc, empty } = make(false);
    calc.run();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([]);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(spin.hidden).toBe(true);
  });
  it('計算中に音源のない入力へ切り替えたら、応答を待たずに計算中の表示を消して empty を呼び、前の応答は渡さない', () => {
    const { input, w, calc, done, empty } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    input.has = false;
    calc.run();
    vi.advanceTimersByTime(20);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(spin.hidden).toBe(true);
    w.reply('old');
    expect(w.posted).toEqual([{ id: 1 }]);
    expect(done).toEqual([]);
    expect(spin.hidden).toBe(true);
  });
  it('音源のない入力を通って音源のある入力へ戻したら、前の応答は渡さず、計算中を出して頼み直す', () => {
    const { input, w, calc, done } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    input.has = false;
    calc.run();
    vi.advanceTimersByTime(20);
    expect(spin.hidden).toBe(true);
    input.has = true;
    calc.run();
    vi.advanceTimersByTime(20);
    expect(spin.hidden).toBe(false);
    w.reply('old', 1);
    expect(done).toEqual([]);
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    w.reply('new');
    expect(done).toEqual(['new']);
  });
  it('条件を変えて頼みをためている間に届いた結果は渡さず、最新の条件で頼み直す', () => {
    const { w, calc, done } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    calc.run();
    w.reply('old');
    expect(done).toEqual([]);
    expect(spin.hidden).toBe(false);
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    w.reply('new');
    expect(done).toEqual(['new']);
  });
  it('頼み直した直後に残っていたためている分は、重ねて頼まない', () => {
    const { w, calc, done } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    calc.run();
    vi.advanceTimersByTime(20);
    calc.run();
    w.reply('old');
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    w.reply('new');
    expect(done).toEqual(['new']);
  });
  it('Worker の計算が落ちたら、計算中の表示と前の結果を消して知らせ、次の依頼は頼める', () => {
    const { w, calc, done, empty, forget } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.fail();
    expect(spin.hidden).toBe(true);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(forget).toHaveBeenCalledTimes(1);
    calc.run();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    w.reply('new');
    expect(done).toEqual(['new']);
  });
  it('落ちた依頼の応答が後から届いても、渡さない', () => {
    const { w, calc, done } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.fail();
    w.reply('late');
    expect(done).toEqual([]);
  });
  it('落ちた依頼の後に条件が変わっていれば、知らせず、最新の条件で頼み直す', () => {
    const { w, calc, done, empty } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    calc.run();
    vi.advanceTimersByTime(20);
    w.fail();
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    expect(toast).not.toHaveBeenCalled();
    expect(empty).not.toHaveBeenCalled();
    expect(spin.hidden).toBe(false);
    w.reply('late', 1);
    expect(done).toEqual([]);
    w.reply('new');
    expect(done).toEqual(['new']);
  });
  it('Worker を読み込めなかったら、計算中の表示と前の結果を消して知らせ、以後は頼まずに知らせる', () => {
    const { w, calc, empty } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.gone();
    expect(spin.hidden).toBe(true);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenLastCalledWith(CALC_GONE);
    calc.run();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }]);
    expect(spin.hidden).toBe(true);
    expect(empty).toHaveBeenCalledTimes(2);
    expect(toast).toHaveBeenCalledTimes(2);
  });
  it('頼む前に読み込みの失敗が届いても、頼まずに計算中を出さない', () => {
    const { w, calc, empty } = make();
    calc.run();
    w.gone();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([]);
    expect(spin.hidden).toBe(true);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenLastCalledWith(CALC_GONE);
  });
  it('message も filename も空の ErrorEvent は、読み込みの失敗として扱い、filename のあるものは計算の例外として扱う', () => {
    const { w, calc } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.onerror?.({ message: '', preventDefault: () => {} });
    calc.run();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }]);
    expect(toast).toHaveBeenLastCalledWith(CALC_GONE);
  });
  it('message が空でも filename のある ErrorEvent は計算の例外で、次の依頼は頼める', () => {
    const { w, calc } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.onerror?.({ message: '', filename: 'worker.js', preventDefault: () => {} } as never);
    expect(toast).toHaveBeenLastCalledWith(CALC_FAIL);
    calc.run();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
  });
});
