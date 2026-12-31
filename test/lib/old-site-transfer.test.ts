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
async function setup() {
  const storage = new Memory(),
    peer = { postMessage: vi.fn(), close: vi.fn() },
    handlers = new Set<(e: MessageEvent) => void>();
  const frame = { hidden: false, src: '', contentWindow: peer, remove: vi.fn() };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('location', { origin: 'https://tools.nanase.cc' });
  vi.stubGlobal('crypto', { randomUUID: () => 'test-nonce' });
  vi.stubGlobal('window', { open: vi.fn(() => peer) });
  vi.stubGlobal('document', { createElement: () => frame, body: { append: vi.fn() } });
  vi.stubGlobal('addEventListener', (_: string, fn: (e: MessageEvent) => void) => handlers.add(fn));
  vi.stubGlobal('removeEventListener', (_: string, fn: (e: MessageEvent) => void) => handlers.delete(fn));
  vi.resetModules();
  const m = await import('../../src/lib/ui/old-site-transfer');
  const send = (origin: string, source: unknown, data: object) => {
    for (const fn of [...handlers]) fn({ origin, source, data } as MessageEvent);
  };
  return { m, storage, peer, frame, send };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('旧サイトからの引き継ぎ', () => {
  it('許した相手だけを受け付け、設定を残して曲を取り込む', async () => {
    const { m, peer, storage, send } = await setup();
    m.autoTransferFromOldSite();
    send('https://attacker.invalid', peer, { type: 'tools-transfer-ready' });
    send('https://nanase.cc', {}, { type: 'tools-transfer-ready' });
    expect(peer.postMessage).not.toHaveBeenCalled();
    send('https://nanase.cc', peer, { type: 'tools-transfer-ready' });
    expect(peer.postMessage).toHaveBeenCalledWith(
      { type: 'tools-transfer-request', nonce: 'test-nonce' },
      'https://nanase.cc',
    );
    send('https://nanase.cc', peer, { type: 'tools-transfer-data', nonce: 'bad', file: '{}' });
    expect(m.transferStatus()).toBe('pending');
    send('https://nanase.cc', peer, {
      type: 'tools-transfer-data',
      nonce: 'test-nonce',
      file: JSON.stringify({ version: 1, pages: { index: { settings: { x: 1 } } } }),
    });
    expect(m.transferStatus()).toBe('success');
    expect([...storage.data.keys()].some((k) => k.startsWith('settings:'))).toBe(true);
  });
  it('空の iframe は未確定とし、別窓で空を確認する', async () => {
    const { m, peer, send } = await setup();
    m.autoTransferFromOldSite();
    send('https://nanase.cc', peer, {
      type: 'tools-transfer-data',
      nonce: 'test-nonce',
      file: '{"version":1,"pages":{}}',
    });
    expect(m.transferStatus()).toBe('uncertain');
    const pending = m.transferFromOldWindow();
    send('https://nanase.cc', peer, {
      type: 'tools-transfer-data',
      nonce: 'test-nonce',
      file: '{"version":1,"pages":{}}',
    });
    expect(await pending).toBe('empty');
  });
  it('応答がなければ失敗を記録する', async () => {
    const { m } = await setup();
    const pending = m.transferFromOldWindow();
    vi.advanceTimersByTime(8000);
    expect(await pending).toBe('failed');
    expect(m.transferStatus()).toBe('failed');
  });
});
