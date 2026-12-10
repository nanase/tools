import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalcLoop } from '../../src/lib/audio/calc-loop';

/** `#ls-busy` の代わり。document.querySelector だけを使う */
const spin = { hidden: true };

/** Worker の代わり。送られたものを控え、返事は onmessage へ直接渡す */
function workerOf() {
  const w = {
    posted: [] as unknown[],
    onmessage: null as ((e: { data: unknown }) => void) | null,
    postMessage(j: unknown) {
      w.posted.push(j);
    },
    reply: (data: unknown) => w.onmessage?.({ data }),
  };
  return w;
}

function make(has = true) {
  const input = { has },
    w = workerOf(),
    sent: Worker[] = [],
    done: unknown[] = [],
    empty = vi.fn();
  const calc = new CalcLoop<{ id: number }, string>({
    worker: w as unknown as Worker,
    source: {
      send: (x) => {
        sent.push(x);
        return input.has;
      },
    },
    job: (id) => ({ id }),
    empty,
    done: (o) => done.push(o),
  });
  return { input, w, sent, done, empty, calc };
}

beforeEach(() => {
  vi.useFakeTimers();
  spin.hidden = true;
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
});
