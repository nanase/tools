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
  dataset: Record<string, string> = {};
  one: Record<string, El> = {};
  all: Record<string, El[]> = {};
  hidePopover = vi.fn();
  style = { top: '', setProperty: vi.fn() };
  getBoundingClientRect = () => ({ bottom: 100, right: 380 });
  querySelector = (s: string) => this.one[s] ?? null;
  querySelectorAll = (s: string) => this.all[s] ?? [];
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
  vi.stubGlobal('document', {
    addEventListener: vi.fn(),
    documentElement: { clientWidth: 400 },
    getElementById: (id: string) => ({ shr: pop, shareBtn: btn })[id] ?? null,
  });
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('scrollX', 0);
  vi.stubGlobal('scrollY', 0);
  initShare();
  return { pop, copy, copy2, link, label, status, more, share };
}

describe('共有のメニュー', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('開く前に位置が決まる', () => {
    const { pop } = setup({});
    pop.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
    expect(pop.style.top).toBe('106px');
  });

  it('共有先を押すと閉じる', () => {
    const { pop, link } = setup({});
    link.dispatchEvent(new Event('click'));
    expect(pop.hidePopover).toHaveBeenCalledTimes(1);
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
    expect(label.textContent).toBe('コピーできませんでした。');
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
