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

/** 関連ツール（#related）が 1 つあるページ。ResizeObserver の通知と、次のコマの処理を試験から起こす */
async function relatedPage(width: number) {
  const units = Array.from({ length: 4 }, () => ({ hidden: false }));
  const box = { clientWidth: width, querySelectorAll: (sel: string) => (sel === '.unit' ? units : []) };
  const notify: (() => void)[] = [];
  const frames: (() => void)[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(f: () => void) {
        notify.push(f);
      }
      observe() {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
  const other = fakeElement();
  vi.stubGlobal('document', {
    querySelector: (sel: string) => (sel === '.mini' ? null : other),
    querySelectorAll: () => [],
    getElementById: (id: string) => (id === 'related' ? box : null),
    addEventListener: () => undefined,
  });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  const { initToolPage } = await import('../../src/lib/page/tool-page');
  initToolPage();
  return {
    box,
    /** 表示している件数 */
    shown: () => units.filter((u) => !u.hidden).length,
    /** 幅を変えて、ResizeObserver の通知を起こす */
    resize: (w: number) => {
      box.clientWidth = w;
      for (const f of notify) f();
    },
    /** 次のコマ（requestAnimationFrame）の処理を流す */
    nextFrame: () => {
      for (const f of frames.splice(0)) f();
    },
  };
}

describe('関連ツールの件数', () => {
  it('初めの件数は、読み込みのときに決める（ResizeObserver の通知を待たない）', async () => {
    expect((await relatedPage(328)).shown()).toBe(3);
    expect((await relatedPage(1118)).shown()).toBe(4);
  });

  it('幅が変わったときは、通知の中ではなく次のコマで件数を変える（通知の中で高さを変えると ResizeObserver の警告が出る）', async () => {
    const p = await relatedPage(1118);
    p.resize(328);
    expect(p.shown()).toBe(4);
    p.nextFrame();
    expect(p.shown()).toBe(3);
  });

  it('幅が変わらない通知（件数を変えて高さだけが変わった通知）では、測り直さない', async () => {
    const p = await relatedPage(328);
    p.resize(328);
    p.nextFrame();
    expect(p.shown()).toBe(3);
    p.box.clientWidth = 1118;
    p.nextFrame();
    expect(p.shown()).toBe(3);
  });
});
