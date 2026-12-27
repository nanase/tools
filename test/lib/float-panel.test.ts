import { afterEach, describe, expect, it, vi } from 'vitest';

const PATH = '/tools/engine/';
const KEY = `settings:${PATH}`;

/** パネル・ボタン・メッセージの代わり。使う属性と押したときの処理だけを持つ */
function element() {
  const attrs = new Map<string, string>(),
    handlers: (() => void)[] = [];
  return {
    hidden: true,
    textContent: '',
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    addEventListener: (_t: string, f: () => void) => handlers.push(f),
    click: () => {
      for (const f of handlers) f();
    },
  };
}

/** ページを開いたときと同じく、保存（localStorage）と画面の幅を用意してから読み込む */
async function open(o: { wide: boolean; saved?: boolean }) {
  const mem = new Map<string, string>();
  if (o.saved !== undefined) mem.set(KEY, JSON.stringify({ 'en-float': o.saved }));
  const els: Record<string, ReturnType<typeof element>> = {
    '#en-fl': element(),
    '#en-fl-b': element(),
    '#en-fl-x': element(),
    '#en-fl-msg': element(),
  };
  vi.stubGlobal('location', { pathname: PATH });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  });
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('matchMedia', () => ({ matches: o.wide }));
  vi.stubGlobal('document', { querySelector: (s: string) => els[s] ?? null });
  vi.resetModules();
  const { bindFloatPanel } = await import('../../src/lib/ui/float-panel');
  const { flush } = await import('../../src/lib/ui/store');
  const msg = element();
  const panel = bindFloatPanel('en-fl', { key: 'en-float', msg: msg as unknown as HTMLElement });
  return {
    panel,
    msg,
    inner: els['#en-fl-msg'],
    btn: els['#en-fl-b'],
    x: els['#en-fl-x'],
    saved: () => {
      flush();
      return JSON.parse(mem.get(KEY) ?? '{}')['en-float'];
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('右下に浮かべるパネル', () => {
  it('保存がなければ、広い画面では開き、狭い画面では閉じておく', async () => {
    const wide = await open({ wide: true });
    expect(wide.panel.shown).toBe(true);
    expect(wide.btn.getAttribute('aria-pressed')).toBe('true');
    expect(wide.saved()).toBeUndefined();
    const narrow = await open({ wide: false });
    expect(narrow.panel.shown).toBe(false);
    expect(narrow.btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('保存した開閉を、画面の幅より優先する', async () => {
    expect((await open({ wide: true, saved: false })).panel.shown).toBe(false);
    expect((await open({ wide: false, saved: true })).panel.shown).toBe(true);
  });

  it('× で閉じ、ボタンで開閉し、そのたびに保存する', async () => {
    const p = await open({ wide: true });
    p.x.click();
    expect([p.panel.shown, p.btn.getAttribute('aria-pressed'), p.saved()]).toEqual([false, 'false', false]);
    p.btn.click();
    expect([p.panel.shown, p.btn.getAttribute('aria-pressed'), p.saved()]).toEqual([true, 'true', true]);
    p.btn.click();
    expect([p.panel.shown, p.saved()]).toEqual([false, false]);
  });

  it('show で開閉したときは保存しない', async () => {
    const p = await open({ wide: false });
    p.panel.show(true);
    expect([p.panel.shown, p.saved()]).toEqual([true, undefined]);
  });

  it('音のメッセージは、開いている間はパネルの中に、閉じたらページの側に出す', async () => {
    const p = await open({ wide: true });
    p.panel.say('この環境では音を鳴らせません。');
    expect([p.inner.textContent, p.msg.textContent]).toEqual(['この環境では音を鳴らせません。', '']);
    p.x.click();
    expect([p.inner.textContent, p.msg.textContent]).toEqual(['', 'この環境では音を鳴らせません。']);
  });
});
