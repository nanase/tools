import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindTitlePop } from '../../src/lib/page/title-pop';
import { initToolPage } from '../../src/lib/page/tool-page';
import { resetAll } from '../../src/lib/ui/store';
import { fakeElement } from '../helpers/fake-element';

vi.mock('../../src/lib/page/site', () => ({ initSite: () => undefined }));
vi.mock('../../src/lib/ui/bubble', () => ({ initClip: () => undefined }));
vi.mock('../../src/lib/ui/store', () => ({ resetAll: vi.fn(), store: vi.fn(), stored: vi.fn(), forget: vi.fn() }));

/** 使う属性とメソッドだけを持つ偽の要素 */
class El extends EventTarget {
  style: Record<string, unknown> = {
    setProperty(k: string, v: string) {
      this[k] = v;
    },
  };
  rect = { bottom: 100, right: 380 };
  child: El | null = null;
  hidePopover = vi.fn();
  contains = (t: unknown) => t === this;
  querySelector = () => this.child;
  getBoundingClientRect = () => this.rect;
}

function setup(ids: Record<string, El> = {}) {
  const doc = new EventTarget(),
    win = new EventTarget();
  const other = fakeElement();
  vi.stubGlobal('document', {
    querySelector: () => other,
    querySelectorAll: () => [],
    addEventListener: doc.addEventListener.bind(doc),
    getElementById: (id: string) => ids[id] ?? null,
    documentElement: { clientWidth: 400 },
  });
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal('scrollX', 0);
  vi.stubGlobal('scrollY', 50);
  const focus = (target: unknown) =>
    doc.dispatchEvent(Object.defineProperty(new Event('focusin'), 'target', { value: target }));
  return { focus, win };
}
const open = (pop: El) => pop.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(resetAll).mockClear();
});

describe('見出しのポップアップ', () => {
  const bind = () => {
    const pop = new El(),
      btn = new El(),
      env = setup();
    bindTitlePop(pop as unknown as HTMLElement, btn as unknown as HTMLElement);
    return { pop, btn, ...env };
  };

  it('開く前に、ボタンの下で右端をそろえる', () => {
    const { pop } = bind();
    open(pop);
    expect(pop.style).toMatchObject({ top: '156px', '--tp-r': '20px' });
  });

  it('開いている間に画面の幅が変わったら、位置を直す', () => {
    const { pop, btn, win } = bind();
    open(pop);
    btn.rect = { bottom: 200, right: 300 };
    win.dispatchEvent(new Event('resize'));
    expect(pop.style).toMatchObject({ top: '256px', '--tp-r': '100px' });
  });

  it('フォーカスがポップアップとボタンの外へ移ったら閉じる', () => {
    const { pop, btn, focus } = bind();
    focus(new El());
    expect(pop.hidePopover).not.toHaveBeenCalled();
    open(pop);
    focus(pop);
    focus(btn);
    expect(pop.hidePopover).not.toHaveBeenCalled();
    focus(new El());
    expect(pop.hidePopover).toHaveBeenCalledTimes(1);
  });
});

describe('設定をもとに戻す', () => {
  it('見出しのボタンでは消さず、ポップアップの「リセット」で消す', () => {
    const rstq = new El(),
      resetBtn = new El(),
      go = new El();
    rstq.child = go;
    setup({ rstq, resetBtn });
    initToolPage();
    resetBtn.dispatchEvent(new Event('click'));
    open(rstq);
    expect(resetAll).not.toHaveBeenCalled();
    go.dispatchEvent(new Event('click'));
    expect(rstq.hidePopover).toHaveBeenCalledTimes(1);
    expect(resetAll).toHaveBeenCalledTimes(1);
  });

  it('保存する設定がないページでは何もしない', () => {
    setup();
    expect(() => initToolPage()).not.toThrow();
  });
});
