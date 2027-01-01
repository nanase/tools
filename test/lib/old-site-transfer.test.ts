import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class Memory implements Storage {
  data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  key(i: number): string | null {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}
async function setup(storage = new Memory()) {
  const peer = { postMessage: vi.fn(), close: vi.fn() },
    handlers = new Map<string, Set<(e: never) => void>>();
  const frame = { hidden: false, src: '', contentWindow: peer, remove: vi.fn() },
    append = vi.fn(),
    reload = vi.fn();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('location', { origin: 'https://tools.nanase.cc', pathname: '/', reload });
  vi.stubGlobal('crypto', { randomUUID: () => 'test-nonce' });
  vi.stubGlobal('window', { open: vi.fn(() => peer) });
  vi.stubGlobal('document', { readyState: 'complete', createElement: () => frame, body: { append } });
  vi.stubGlobal('addEventListener', (name: string, fn: (e: never) => void) => {
    if (!handlers.has(name)) handlers.set(name, new Set());
    handlers.get(name)?.add(fn);
  });
  vi.stubGlobal('removeEventListener', (name: string, fn: (e: never) => void) => handlers.get(name)?.delete(fn));
  vi.resetModules();
  const m = await import('../../src/lib/ui/old-site-transfer');
  const send = (name: string, event: object = {}) => {
    for (const fn of [...(handlers.get(name) ?? [])]) fn(event as never);
  };
  const message = (origin: string, source: unknown, data: object) => send('message', { origin, source, data });
  const data = (file: object, invalid = false) =>
    message('https://nanase.cc', peer, {
      type: 'tools-transfer-data',
      nonce: 'test-nonce',
      file: JSON.stringify(file),
      invalid,
    });
  return { m, storage, peer, frame, append, reload, send, message, data };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('旧サイトからの引き継ぎ', () => {
  it('空の iframe は empty とし、次から自動で開かない。別窓は開ける', async () => {
    const { m, peer, append, data } = await setup();
    m.autoTransferFromOldSite();
    expect(append).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    data({ version: 1, pages: {} });
    expect(m.transferStatus()).toBe('empty');
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    expect(append).toHaveBeenCalledOnce();
    const pending = m.transferFromOldWindow();
    data({ version: 1, pages: {} });
    expect(await pending).toEqual({ status: 'empty' });
    expect(peer.close).toHaveBeenCalled();
  });
  it('自動失敗は 3 回までで、手動は試せる', async () => {
    const { m, append } = await setup();
    for (let i = 0; i < 4; i++) {
      m.autoTransferFromOldSite();
      vi.advanceTimersByTime(8000);
    }
    expect(append).toHaveBeenCalledTimes(3);
    expect(m.transferStatus()).toBe('failed');
    const pending = m.transferFromOldWindow();
    vi.advanceTimersByTime(8000);
    expect(await pending).toEqual({ status: 'failed', reason: 'incomplete' });
  });
  it('許可相手以外を拒否し、一部破損は success として一度だけ再読み込みする', async () => {
    const { m, peer, storage, message, data, reload, append } = await setup();
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    message('https://attacker.invalid', peer, { type: 'tools-transfer-ready' });
    message('https://nanase.cc', {}, { type: 'tools-transfer-ready' });
    expect(peer.postMessage).not.toHaveBeenCalled();
    message('https://nanase.cc', peer, { type: 'tools-transfer-ready' });
    expect(peer.postMessage).toHaveBeenCalledWith(
      { type: 'tools-transfer-request', nonce: 'test-nonce' },
      'https://nanase.cc',
    );
    data({ version: 1, pages: { index: { settings: { x: 1 } }, bad: { settings: [] } } }, true);
    expect(m.transferStatus()).toBe('success');
    expect(m.transferSkipped()).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    const { deleteSaved } = await import('../../src/lib/ui/saved-data');
    expect(deleteSaved(storage, '/').ok).toBe(true);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    expect(append).toHaveBeenCalledOnce();
    expect(storage.getItem('settings:/')).toBeNull();
  });
  it('配色だけなら反映し、別のページの変更で再読み込みしない', async () => {
    const { m, data, reload } = await setup();
    const theme = vi.fn();
    m.setTransferThemeReload(theme);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    data({ version: 1, theme: 'dark', pages: { timer555: { settings: { x: 1 } } } });
    expect(theme).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });
  it('操作後の現在ページへの取り込みは再読み込みせず通知する', async () => {
    const { m, send, data, reload } = await setup();
    const store = await import('../../src/lib/ui/store');
    const notice = vi.fn();
    store.stored('x');
    store.onStale(notice);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    send('pointerdown');
    data({ version: 1, pages: { index: { settings: { x: 1 } } } });
    expect(reload).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledOnce();
  });
  it('別窓が開けない場合と途中で閉じた場合を区別する', async () => {
    const { m, peer } = await setup();
    vi.mocked(window.open).mockReturnValueOnce(null);
    expect(await m.transferFromOldWindow()).toEqual({ status: 'failed', reason: 'blocked' });
    const pending = m.transferFromOldWindow();
    Object.assign(peer, { closed: true });
    vi.advanceTimersByTime(250);
    expect(await pending).toEqual({ status: 'failed', reason: 'incomplete' });
  });
  it('別窓の成功時に件数を返す', async () => {
    const { m, data } = await setup();
    const pending = m.transferFromOldWindow();
    data({ version: 1, pages: { index: { settings: { x: 1 } } } }, true);
    expect(await pending).toEqual({ status: 'success', settings: 1, songs: 0, theme: false, skipped: 1 });
  });
  it('すでにあるものだけなら 0 件、配色だけなら theme を返す', async () => {
    const { m, data } = await setup();
    const file = { version: 1, pages: { index: { settings: { x: 1 } } } };
    let pending = m.transferFromOldWindow();
    data(file);
    await pending;
    pending = m.transferFromOldWindow();
    data(file);
    expect(await pending).toEqual({ status: 'success', settings: 0, songs: 0, theme: false, skipped: 0 });
    pending = m.transferFromOldWindow();
    data({ version: 1, theme: 'dark', pages: {} });
    expect(await pending).toEqual({ status: 'success', settings: 0, songs: 0, theme: true, skipped: 0 });
  });
  it('自動でも手動でも、引き継いだ後に知らせる。失敗では知らせない', async () => {
    const { m, data } = await setup();
    const fn = vi.fn();
    m.onTransferred(fn);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(8000);
    expect(fn).not.toHaveBeenCalled();
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    data({ version: 1, pages: { timer555: { settings: { x: 1 } } } });
    expect(fn).toHaveBeenCalledOnce();
    const pending = m.transferFromOldWindow();
    data({ version: 1, pages: {} });
    await pending;
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it.each([
    ['success', { index: { settings: { x: 1 } } }],
    ['empty', {}],
  ])('%s の後に手動で失敗しても、自動の引き継ぎは再開しない', async (status, pages) => {
    const { m, storage, append, data } = await setup();
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    data({ version: 1, pages });
    storage.removeItem('settings:/');
    vi.mocked(window.open).mockReturnValueOnce(null);
    expect(await m.transferFromOldWindow()).toEqual({ status: 'failed', reason: 'blocked' });
    const pending = m.transferFromOldWindow();
    vi.advanceTimersByTime(8000);
    expect(await pending).toEqual({ status: 'failed', reason: 'incomplete' });
    expect(m.transferStatus()).toBe(status);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    expect(append).toHaveBeenCalledOnce();
    expect(storage.getItem('settings:/')).toBeNull();
  });
  it('開いただけで保存される既定値より、以前の設定を優先する', async () => {
    const { m, storage, data, reload } = await setup();
    const store = await import('../../src/lib/ui/store');
    store.store('x', 0);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(1000);
    expect(storage.getItem('settings:/')).toBeNull();
    data({ version: 1, pages: { index: { settings: { x: 1 } } } });
    expect(storage.getItem('settings:/')).toBe('{"x":1}');
    expect(reload).toHaveBeenCalledOnce();
  });
  it('待たせた既定値は、引き継ぐものがなければ書き、失敗したら次の引き継ぎまで書かない', async () => {
    const { m, storage, data } = await setup();
    const store = await import('../../src/lib/ui/store');
    store.store('x', 0);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(9000);
    expect(m.transferStatus()).toBe('failed');
    expect(storage.getItem('settings:/')).toBeNull();
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    data({ version: 1, pages: {} });
    vi.advanceTimersByTime(300);
    expect(storage.getItem('settings:/')).toBe('{"x":0}');
  });
  it('応答の直前に利用者が変えた設定を残す', async () => {
    const { m, storage, send, data, reload } = await setup();
    const store = await import('../../src/lib/ui/store');
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    send('input');
    store.store('x', 2);
    data({ version: 1, pages: { index: { settings: { x: 1 } } } });
    expect(storage.getItem('settings:/')).toBe('{"x":2}');
    expect(reload).not.toHaveBeenCalled();
    store.store('x', 3);
    vi.advanceTimersByTime(300);
    expect(storage.getItem('settings:/')).toBe('{"x":3}');
  });
  it('待つ間に別のタブで済んでいたら、遅れて届いた内容を取り込まない', async () => {
    const { m, storage, frame, data, reload } = await setup();
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    storage.setItem('old-site-transfer:status', 'success');
    data({ version: 1, pages: { index: { settings: { x: 1 } } } });
    expect(storage.getItem('settings:/')).toBeNull();
    expect(m.transferStatus()).toBe('success');
    expect(frame.remove).toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
  it('待つ間に別のタブが保存した設定を、待たせた既定値で上書きしない', async () => {
    const { m, storage, data } = await setup();
    const store = await import('../../src/lib/ui/store');
    store.store('x', 0);
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(400);
    storage.setItem('settings:/', '{"x":5}');
    data({ version: 1, pages: {} });
    vi.advanceTimersByTime(300);
    expect(storage.getItem('settings:/')).toBe('{"x":5}');
  });
  it('待つ間でも「初期設定に戻す」で保存した設定を消す', async () => {
    const { m, storage, reload } = await setup();
    const store = await import('../../src/lib/ui/store');
    m.autoTransferFromOldSite();
    vi.advanceTimersByTime(0);
    storage.setItem('settings:/', '{"x":5}');
    store.resetAll();
    expect(storage.getItem('settings:/')).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  });
});
