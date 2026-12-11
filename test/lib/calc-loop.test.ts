import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalcLoop } from '../../src/lib/audio/calc-loop';

const { toast } = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock('../../src/lib/ui/toast', () => ({ toast }));

/** `#ls-busy` の代わり。document.querySelector だけを使う */
const spin = { hidden: true };

/** Worker の代わり。送られたものを控え、返事は onmessage へ直接渡す */
function workerOf() {
  const w = {
    posted: [] as unknown[],
    onmessage: null as ((e: { data: unknown }) => void) | null,
    onerror: null as ((e: { preventDefault: () => void }) => void) | null,
    postMessage(j: unknown) {
      w.posted.push(j);
    },
    reply: (data: unknown) => w.onmessage?.({ data }),
    fail: () => w.onerror?.({ preventDefault: () => {} }),
  };
  return w;
}

function make(has = true) {
  const input = { has },
    w = workerOf(),
    sent: Worker[] = [],
    done: unknown[] = [],
    empty = vi.fn(),
    fail = vi.fn(),
    forget = vi.fn();
  const calc = new CalcLoop<{ id: number }, string>({
    worker: w as unknown as Worker,
    source: {
      send: (x) => {
        sent.push(x);
        return input.has;
      },
      forget,
    },
    job: (id) => ({ id }),
    empty,
    fail,
    done: (o) => done.push(o),
  });
  return { input, w, sent, done, empty, fail, forget, calc };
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
  it('計算中に音源のない入力へ切り替えたら、頼み直さず、計算中の表示を消して empty を呼ぶ', () => {
    const { input, w, calc, done, empty } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    input.has = false;
    calc.run();
    vi.advanceTimersByTime(20);
    w.reply('old');
    expect(w.posted).toEqual([{ id: 1 }]);
    expect(done).toEqual([]);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(spin.hidden).toBe(true);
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
  it('Worker の計算が落ちたら、計算中の表示を消して知らせ、次の依頼は頼める', () => {
    const { w, calc, done, fail, forget } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.fail();
    expect(spin.hidden).toBe(true);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(fail).toHaveBeenCalledTimes(1);
    expect(forget).toHaveBeenCalledTimes(1);
    calc.run();
    vi.advanceTimersByTime(20);
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    w.reply('new');
    expect(done).toEqual(['new']);
  });
  it('落ちた依頼の返事が後から届いても、渡さない', () => {
    const { w, calc, done } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    w.fail();
    w.reply('late');
    expect(done).toEqual([]);
  });
  it('落ちた依頼の後に条件が変わっていれば、知らせず、最新の条件で頼み直す', () => {
    const { w, calc, fail } = make();
    calc.run();
    vi.advanceTimersByTime(20);
    calc.run();
    vi.advanceTimersByTime(20);
    w.fail();
    expect(w.posted).toEqual([{ id: 1 }, { id: 2 }]);
    expect(toast).not.toHaveBeenCalled();
    expect(fail).not.toHaveBeenCalled();
    expect(spin.hidden).toBe(false);
  });
});
