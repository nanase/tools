import { describe, expect, it, vi } from 'vitest';

describe('全ページ共通の動き', () => {
  it('document の無い Node でも import でき、import しただけでは何も起きない', async () => {
    vi.resetModules();
    const m = await import('../../src/lib/page/site');
    expect(typeof m.initSite).toBe('function');
  });
});
