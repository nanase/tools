import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { renderTransfer } from '../../scripts/lib/tools-transfer';
import { ORIGIN } from '../../src/data/site-url';

describe('旧サイトの引き渡しページ', () => {
  it('許可した相手へ正常なキーを渡し、壊れた JSON だけ飛ばす', () => {
    const template = readFileSync(new URL('../../scripts/tools-transfer.template.html', import.meta.url), 'utf8');
    const html = renderTransfer(template);
    const file = new URL('../../handoff/tools-transfer/index.html', import.meta.url);
    if (existsSync(file)) expect(readFileSync(file, 'utf8')).toBe(html);
    const code = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    expect(code).toBeTruthy();
    const values = new Map([
      ['settings:/tools/bad/', '{'],
      ['settings:/tools/good/', '{"x":1}'],
    ]);
    const peer = { postMessage: vi.fn() };
    let handler: (e: object) => void = () => {};
    const storage = {
      length: values.size,
      key: (i: number) => [...values.keys()][i],
      getItem: (k: string) => values.get(k) ?? null,
    };
    const window = {
      opener: peer,
      parent: null,
      addEventListener: (_: string, fn: (e: object) => void) => {
        handler = fn;
      },
    };
    runInNewContext(code ?? '', {
      window,
      localStorage: storage,
      document: { querySelector: () => ({}) },
      Object,
      Set,
      JSON,
    });
    peer.postMessage.mockClear();
    handler({ origin: 'https://wrong.invalid', source: peer, data: { type: 'tools-transfer-request', nonce: 'n' } });
    expect(peer.postMessage).not.toHaveBeenCalled();
    handler({ origin: ORIGIN, source: peer, data: { type: 'tools-transfer-request', nonce: 'n' } });
    const [message, target] = peer.postMessage.mock.calls[0];
    expect(target).toBe(ORIGIN);
    expect(message.invalid).toBe(true);
    expect(JSON.parse(message.file).pages.good.settings).toEqual({ x: 1 });
  });
});
