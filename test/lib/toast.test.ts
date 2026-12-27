import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../../src/lib/ui/toast';

/** #toast の代わり。文言と、非表示のフラグ（data-off）だけを持つ。初めは隠してある */
function stubToast() {
  const el = { textContent: '', dataset: { off: '' } as { off?: string } };
  vi.stubGlobal('document', { querySelector: (s: string) => (s === '#toast' ? el : null) });
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('toast', () => {
  it('文言を書いて隠している印を外し、2.6 秒たつと隠す', () => {
    const el = stubToast();
    toast('コピーしました');
    expect(el.textContent).toBe('コピーしました');
    expect(el.dataset.off).toBeUndefined();
    vi.advanceTimersByTime(2599);
    expect(el.dataset.off).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(el.dataset.off).toBe('');
  });

  it('出ている間にもう一度呼ぶと、文言を替えて消えるまでを数え直す', () => {
    const el = stubToast();
    toast('一つめ');
    vi.advanceTimersByTime(2000);
    toast('二つめ');
    expect(el.textContent).toBe('二つめ');
    vi.advanceTimersByTime(2000);
    expect(el.dataset.off).toBeUndefined();
    vi.advanceTimersByTime(600);
    expect(el.dataset.off).toBe('');
  });

  it('消えた後にもう一度呼ぶと、また出る', () => {
    const el = stubToast();
    toast('一つめ');
    vi.advanceTimersByTime(2600);
    expect(el.dataset.off).toBe('');
    toast('二つめ');
    expect(el.dataset.off).toBeUndefined();
    expect(el.textContent).toBe('二つめ');
  });

  it('置く先の要素がないときは例外にする', () => {
    vi.stubGlobal('document', { querySelector: () => null });
    expect(() => toast('x')).toThrow('#toast');
  });
});
