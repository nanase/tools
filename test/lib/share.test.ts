import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initShare, type SharePage, shareLinks, shareText } from '../../src/lib/page/share';

const P: SharePage = {
  title: 'ハロ（暈） | Tools + Simulators',
  description: '日暈と幻日を描きます',
  url: 'https://nanase.cc/tools/halo/',
};

describe('共有の本文とリンク', () => {
  it('本文はページ名・説明・URL を 1 行ずつ並べる', () => {
    expect(shareText(P)).toBe('ハロ（暈） | Tools + Simulators\n日暈と幻日を描きます\nhttps://nanase.cc/tools/halo/');
  });

  it('リンクの引数を戻すと、元のページ名と URL になる', () => {
    const l = shareLinks(P);
    const q = (u: string) => Object.fromEntries(new URL(u).searchParams);
    expect(q(l.x)).toEqual({ text: P.title, url: P.url });
    expect(q(l.line)).toEqual({ url: P.url });
    expect(q(l.hatena)).toEqual({ mode: 'confirm', url: P.url });
  });

  it('ページ名の + と & が欠けず、空白は %20 になる', () => {
    const u = shareLinks({ ...P, title: 'A&B + C' }).x;
    expect(u).toContain('text=A%26B%20%2B%20C');
  });
});

/** 使う属性とメソッドだけを持つ偽の要素 */
class El extends EventTarget {
  textContent = '';
  hidden = true;
  style: Record<string, unknown> = {
    setProperty(k: string, v: string) {
      this[k] = v;
    },
  };
  dataset: Record<string, string> = {};
  one: Record<string, El> = {};
  all: Record<string, El[]> = {};
  hidePopover = vi.fn();
  contains = (t: unknown) => t === this;
  querySelector = (s: string) => this.one[s] ?? null;
  querySelectorAll = (s: string) => this.all[s] ?? [];
  getBoundingClientRect = () => ({ bottom: 100, right: 380 });
}

function setup(nav: object) {
  const pop = new El(),
    btn = new El(),
    copy = new El(),
    copy2 = new El(),
    link = new El(),
    label = new El(),
    label2 = new El(),
    status = new El(),
    more = new El(),
    share = new El();
  label.textContent = 'リンクをコピー';
  copy.dataset.copy = P.url;
  copy.one['.shr-t'] = label;
  copy2.one['.shr-t'] = label2;
  more.dataset = { title: P.title, url: P.url };
  more.one.button = share;
  pop.one = { '[role="status"]': status, '.shr-more': more };
  pop.all = { '[data-copy]': [copy, copy2], a: [link] };
  const doc = new EventTarget(),
    win = new EventTarget();
  vi.stubGlobal('document', {
    addEventListener: doc.addEventListener.bind(doc),
    getElementById: (id: string) => ({ shr: pop, shareBtn: btn })[id] ?? null,
    documentElement: { clientWidth: 400 },
  });
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('scrollX', 0);
  vi.stubGlobal('scrollY', 50);
  initShare();
  return { pop, btn, copy, copy2, link, label, status, more, share, doc, win };
}

describe('共有のメニュー', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('開く前に、ボタンの下で右端をそろえる', () => {
    const { pop } = setup({});
    pop.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
    expect(pop.style).toMatchObject({ top: '156px', '--shr-r': '20px' });
  });

  it('開いている間に画面の幅が変わったら、位置を直す', () => {
    const { pop, btn, win } = setup({});
    pop.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
    btn.getBoundingClientRect = () => ({ bottom: 200, right: 300 });
    win.dispatchEvent(new Event('resize'));
    expect(pop.style).toMatchObject({ top: '256px', '--shr-r': '100px' });
  });

  it('フォーカスがメニューとボタンの外へ移ったときと、共有先を押したときに閉じる', () => {
    const { pop, btn, link, doc } = setup({});
    const focus = (target: unknown) =>
      doc.dispatchEvent(Object.defineProperty(new Event('focusin'), 'target', { value: target }));
    focus(null);
    expect(pop.hidePopover).not.toHaveBeenCalled();
    pop.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
    focus(pop);
    focus(btn);
    expect(pop.hidePopover).not.toHaveBeenCalled();
    focus(new El());
    expect(pop.hidePopover).toHaveBeenCalledTimes(1);
    link.dispatchEvent(new Event('click'));
    expect(pop.hidePopover).toHaveBeenCalledTimes(2);
  });

  it('コピーの結果を項目と読み上げに出し、しばらくして戻す', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const { copy, label, status } = setup({ clipboard: { writeText } });
    copy.dispatchEvent(new Event('click'));
    await vi.advanceTimersByTimeAsync(50);
    expect(writeText).toHaveBeenCalledWith(P.url);
    expect([label.textContent, status.textContent]).toEqual(['コピーしました', 'コピーしました']);
    await vi.advanceTimersByTimeAsync(1800);
    expect([label.textContent, status.textContent]).toEqual(['リンクをコピー', 'コピーしました']);
  });

  it('続けて押すと、読み上げの欄を空にしてから書き直す', async () => {
    const { copy, copy2, status } = setup({ clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    copy.dispatchEvent(new Event('click'));
    await vi.advanceTimersByTimeAsync(1000);
    copy2.dispatchEvent(new Event('click'));
    await vi.advanceTimersByTimeAsync(0);
    expect(status.textContent).toBe('');
    await vi.advanceTimersByTimeAsync(1000);
    expect(status.textContent).toBe('コピーしました');
  });

  it('クリップボードが使えないときも、できなかったと知らせる', async () => {
    const { copy, label } = setup({});
    copy.dispatchEvent(new Event('click'));
    await vi.advanceTimersByTimeAsync(0);
    expect(label.textContent).toBe('コピーできませんでした');
  });

  it('端末の共有は、使えるブラウザだけに出す', () => {
    expect(setup({}).more.hidden).toBe(true);
    const share = vi.fn().mockRejectedValue(new Error('やめた'));
    const s = setup({ share });
    expect(s.more.hidden).toBe(false);
    s.share.dispatchEvent(new Event('click'));
    expect(share).toHaveBeenCalledWith({ title: P.title, url: P.url });
    expect(s.pop.hidePopover).toHaveBeenCalled();
  });
});
