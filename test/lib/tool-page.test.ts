import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeElement } from '../helpers/fake-element';

vi.mock('../../src/lib/page/site', () => ({ initSite: () => undefined }));
vi.mock('../../src/lib/ui/bubble', () => ({ initClip: () => undefined }));

/** 開閉できる枠（details.clps）が 1 つだけあるページ。閉じる動きの終わりは finish で起こす */
async function page() {
  const clicks: ((e: unknown) => void)[] = [];
  const anim = { onfinish: null as (() => void) | null };
  const summary = { addEventListener: (_t: string, f: (e: unknown) => void) => clicks.push(f) };
  const body = { offsetHeight: 100, classList: { add: () => undefined, remove: () => undefined }, animate: () => anim };
  const box = {
    open: true,
    dataset: {} as Record<string, string>,
    querySelector: (sel: string) => (sel === 'summary' ? summary : body),
    addEventListener: () => undefined,
  };
  const other = fakeElement();
  vi.stubGlobal('document', {
    querySelector: (sel: string) => (sel === '.mini' ? null : other),
    querySelectorAll: (sel: string) => (sel === 'details.clps' ? [box] : []),
    getElementById: () => null,
    addEventListener: () => undefined,
  });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  const { initToolPage } = await import('../../src/lib/page/tool-page');
  initToolPage();
  return {
    box,
    click: () => {
      for (const f of clicks) f({ preventDefault: () => undefined });
    },
    finish: () => anim.onfinish?.(),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('開閉できる枠の見出しのクリック', () => {
  it('閉じる動きの間は data-closing を付け、閉じたら外す', async () => {
    const p = await page();
    p.click();
    expect(p.box.open).toBe(true);
    expect(p.box.dataset.closing).toBe('1');
    p.finish();
    expect(p.box.open).toBe(false);
    expect(p.box.dataset.closing).toBeUndefined();
  });

  it('開く動きの間は data-closing を付けない', async () => {
    const p = await page();
    p.box.open = false;
    p.click();
    expect(p.box.open).toBe(true);
    expect(p.box.dataset.closing).toBeUndefined();
  });
});
