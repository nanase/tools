import { afterEach, describe, expect, it, vi } from 'vitest';
import { setHtml, setText, writeHtml, writeText } from '../../src/lib/ui/dom';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 要素の代わり。textContent と innerHTML への書き込みを writes に控える */
function fake(initial: string) {
  const writes: string[] = [];
  let value = initial;
  const prop = {
    get: () => value,
    set: (s: string) => {
      value = s;
      writes.push(s);
    },
  };
  const el = Object.defineProperties({}, { textContent: prop, innerHTML: prop }) as Element;
  return { el, writes };
}

/** セレクタ '#a' だけに el を返す document を置く */
function stubDocument(el: Element) {
  vi.stubGlobal('document', { querySelector: (s: string) => (s === '#a' ? el : null) });
}

describe.each([
  ['setText', setText],
  ['setHtml', setHtml],
])('%s', (_name, set) => {
  it('値が違うときだけ書く', () => {
    const { el, writes } = fake('x');
    set(el, 'x');
    expect(writes).toEqual([]);
    set(el, 'y');
    set(el, 'y');
    expect(writes).toEqual(['y']);
  });

  it('文字列はセレクタとして要素を取り、見つからなければ例外にする', () => {
    const { el, writes } = fake('x');
    stubDocument(el);
    set('#a', 'y');
    expect(writes).toEqual(['y']);
    expect(() => set('#b', 'y')).toThrow('element not found: #b');
  });

  it('null には何もしない', () => {
    expect(() => set(null, 'y')).not.toThrow();
  });
});

describe.each([
  ['writeText', writeText],
  ['writeHtml', writeHtml],
])('%s', (_name, write) => {
  it('同じ値でも毎回書く', () => {
    const { el, writes } = fake('x');
    write(el, 'x');
    write(el, 'x');
    expect(writes).toEqual(['x', 'x']);
  });

  it('文字列はセレクタとして要素を取り、見つからなければ例外にする', () => {
    const { el, writes } = fake('x');
    stubDocument(el);
    write('#a', 'y');
    expect(writes).toEqual(['y']);
    expect(() => write('#b', 'y')).toThrow('element not found: #b');
  });

  it('null には何もしない', () => {
    expect(() => write(null, 'y')).not.toThrow();
  });
});
