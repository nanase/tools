import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PATH = '/tools/timer555/';
const KEY = `settings:${PATH}`;

class Mem {
  readonly m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
}

/** ページを開いたときと同じく、保存（localStorage）を用意してから store.ts を読み込む */
async function open(saved?: string) {
  const ls = new Mem(),
    reload = vi.fn();
  if (saved != null) ls.setItem(KEY, saved);
  vi.stubGlobal('location', { pathname: PATH, reload });
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.resetModules();
  const m = await import('../../src/lib/ui/store');
  const read = () => {
    const s = ls.getItem(KEY);
    return s == null ? null : JSON.parse(s);
  };
  return { m, ls, read, reload };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('設定の保存', () => {
  it('開いたときに保存した値を読む', async () => {
    const { m } = await open(JSON.stringify({ 'p:r1': 4700, 'c:p-x': 'a' }));
    expect(m.stored('p:r1')).toBe(4700);
    expect(m.stored('c:p-x')).toBe('a');
    expect(m.stored('p:r2')).toBeUndefined();
  });

  it('値は少し待ってまとめて書く', async () => {
    const { m, read } = await open(JSON.stringify({ 'p:r1': 4700 }));
    m.store('p:r2', 1000);
    m.store('m:g-in', true);
    expect(read()).toEqual({ 'p:r1': 4700 });
    vi.advanceTimersByTime(300);
    expect(read()).toEqual({ 'p:r1': 4700, 'p:r2': 1000, 'm:g-in': true });
  });

  it('既定値に戻した項目は保存から消す。空になればキーごと消す', async () => {
    const { m, read, ls } = await open(JSON.stringify({ 'p:r1': 4700, 'c:p-x': 'a' }));
    m.forget('p:r1');
    expect(m.stored('p:r1')).toBeUndefined();
    vi.advanceTimersByTime(300);
    expect(read()).toEqual({ 'c:p-x': 'a' });
    m.forget('c:p-x');
    vi.advanceTimersByTime(300);
    expect(ls.getItem(KEY)).toBeNull();
  });

  it('保存していない項目を消しても書き直さない', async () => {
    const { m, ls } = await open(JSON.stringify({ 'p:r1': 4700 }));
    const set = vi.spyOn(ls, 'setItem');
    m.forget('p:r2');
    vi.advanceTimersByTime(300);
    expect(set).not.toHaveBeenCalled();
  });

  it('壊れた保存は無視して既定値で動く', async () => {
    const { m } = await open('{"p:r1":');
    expect(m.stored('p:r1')).toBeUndefined();
    const b = await open('[1, 2]');
    expect(b.m.stored('0')).toBeUndefined();
  });

  it('ページ見出しの ↺ はすべて消して読み込み直す', async () => {
    const { m, ls, reload } = await open(JSON.stringify({ 'p:r1': 4700 }));
    m.store('p:r2', 1000);
    m.resetAll();
    expect(ls.getItem(KEY)).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(300);
    expect(ls.getItem(KEY)).toBeNull();
  });

  it('flush は待っている値を今すぐ書く。待っていなければ書かない', async () => {
    const { m, ls, read } = await open();
    const set = vi.spyOn(ls, 'setItem');
    m.flush();
    expect(set).not.toHaveBeenCalled();
    m.store('p:r1', 1000);
    m.flush();
    expect(read()).toEqual({ 'p:r1': 1000 });
    vi.advanceTimersByTime(300);
    expect(set).toHaveBeenCalledOnce();
  });

  it('↺ の直後は、読み込み直しを待つ間の store と forget を書かない', async () => {
    const { m, ls } = await open(JSON.stringify({ 'p:r1': 4700 }));
    m.resetAll();
    m.store('p:r2', 1000);
    m.forget('p:r2');
    m.store('p:r3', 1);
    vi.advanceTimersByTime(300);
    expect(ls.getItem(KEY)).toBeNull();
  });

  it('↺ の読み込み直しが止められてページに残ったら、10 秒後に保存を再開し、待たせた値も書く', async () => {
    const { m, read, ls } = await open(JSON.stringify({ 'p:r1': 4700 }));
    m.resetAll();
    m.store('p:r2', 1000);
    vi.advanceTimersByTime(9999);
    expect(ls.getItem(KEY)).toBeNull();
    vi.advanceTimersByTime(1);
    expect(read()).toEqual({ 'p:r2': 1000 });
  });

  it('import しただけでは保存を読まず、pagehide も登録しない。初めて使うときに 1 度だけ行う', async () => {
    const ls = new Mem();
    ls.setItem(KEY, JSON.stringify({ 'p:r1': 4700 }));
    const get = vi.spyOn(ls, 'getItem'),
      on = vi.fn();
    vi.stubGlobal('location', { pathname: PATH, reload: vi.fn() });
    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('addEventListener', on);
    vi.resetModules();
    const m = await import('../../src/lib/ui/store');
    expect(get).not.toHaveBeenCalled();
    expect(on).not.toHaveBeenCalled();
    expect(m.stored('p:r1')).toBe(4700);
    m.store('p:r2', 1);
    expect(get).toHaveBeenCalledTimes(4);
    expect(on.mock.calls.map(([t]) => t).sort()).toEqual(['pagehide', 'pageshow', 'storage']);
    expect(on).toHaveBeenCalledWith('pagehide', expect.any(Function));
  });

  it('location の無い Node でも import でき、保存せずに動く', async () => {
    vi.resetModules();
    const m = await import('../../src/lib/ui/store');
    m.store('p:r1', 1);
    expect(m.stored('p:r1')).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('localStorage を使えない環境でも例外を出さない', async () => {
    const { m, ls } = await open();
    vi.spyOn(ls, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    m.store('p:r1', 1);
    expect(() => vi.advanceTimersByTime(300)).not.toThrow();
    expect(m.stored('p:r1')).toBe(1);
  });

  it('follow は、ほかのタブが書いた値を取り込み、次の保存で古い値に戻さない', async () => {
    const { m, ls, read } = await open('{"a":1,"song":"古い"}'),
      got = vi.fn();
    m.follow('song', got);
    const [, hear] = vi
      .mocked(addEventListener)
      .mock.calls.filter(([t]) => t === 'storage')
      .at(-1) as unknown as [string, (e: { key: string | null }) => void];
    ls.setItem(KEY, '{"a":1,"song":"新しい"}');
    hear({ key: 'ほかのキー' });
    expect(got).not.toHaveBeenCalled();
    hear({ key: KEY });
    hear({ key: KEY });
    expect(got.mock.calls).toEqual([['新しい']]);
    m.store('a', 2);
    vi.advanceTimersByTime(1000);
    expect(read()).toEqual({ a: 2, song: '新しい' });
    ls.removeItem(KEY);
    hear({ key: null });
    expect(got).toHaveBeenLastCalledWith(undefined);
    expect(m.stored('song')).toBeUndefined();
  });
  it('一括操作の印が変わったら、イベント前でも古い控えを書かない', async () => {
    const { m, ls } = await open('{"song":"古い"}');
    m.store('p:r1', 1);
    ls.setItem('saved-data:revision:/tools/timer555/', 'changed');
    ls.setItem(KEY, '{"song":"新しい"}');
    vi.advanceTimersByTime(300);
    m.store('p:r2', 2);
    m.flush();
    expect(ls.getItem(KEY)).toBe('{"song":"新しい"}');
    expect(m.stored('song')).toBeUndefined();
  });
  it('一括操作を通知し、古い状態でもリセットを実行する', async () => {
    const { m, ls, reload } = await open('{"song":"古い"}');
    const notice = vi.fn();
    const off = m.onStale(notice);
    m.store('p:r1', 1);
    ls.setItem('saved-data:revision:/tools/timer555/', 'changed');
    ls.setItem(KEY, '{"song":"新しい"}');
    vi.advanceTimersByTime(300);
    expect(notice).toHaveBeenCalledOnce();
    m.store('p:r2', 2);
    expect(notice).toHaveBeenCalledOnce();
    off();
    m.resetAll();
    expect(ls.getItem(KEY)).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });
  it('「戻る」で復元されたとき、離れている間に一括操作があれば知らせる', async () => {
    const { m, ls } = await open('{"song":"古い"}');
    const notice = vi.fn();
    m.onStale(notice);
    m.stored('song');
    const [, show] = vi.mocked(addEventListener).mock.calls.find(([t]) => t === 'pageshow') as unknown as [
      string,
      (e: { persisted: boolean }) => void,
    ];
    show({ persisted: true });
    expect(notice).not.toHaveBeenCalled();
    ls.setItem('saved-data:revision:/tools/timer555/', 'changed');
    show({ persisted: false });
    expect(notice).not.toHaveBeenCalled();
    show({ persisted: true });
    expect(notice).toHaveBeenCalledOnce();
    expect(m.stored('song')).toBeUndefined();
  });
});
