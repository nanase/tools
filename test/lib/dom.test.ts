import { afterEach, describe, expect, it, vi } from 'vitest';
import { SVG_NS, setHtml, setText, svgEl, writeHtml, writeText } from '../../src/lib/ui/dom';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 要素の代わり。textContent と innerHTML への書き込みを writes に記録する */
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

describe('svgEl', () => {
  /** createElementNS の呼び出しを記録する document を置き、作った要素の代わりを返す */
  function stubSvg() {
    const calls: [string, string][] = [];
    const make = (tag: string) => {
      const attrs: Record<string, string> = {};
      const children: unknown[] = [];
      return {
        tag,
        attrs,
        children,
        textContent: '',
        setAttribute: (k: string, v: string) => {
          attrs[k] = v;
        },
        appendChild: (c: unknown) => children.push(c),
      };
    };
    vi.stubGlobal('document', {
      createElementNS: (ns: string, tag: string) => {
        calls.push([ns, tag]);
        return make(tag);
      },
    });
    return { calls, make };
  }

  it('SVG の名前空間で作り、属性を文字列にして付ける', () => {
    const { calls } = stubSvg();
    const e = svgEl('rect', { x: 1.5, class: 'a' }) as unknown as { attrs: Record<string, string> };
    expect(calls).toEqual([[SVG_NS, 'rect']]);
    expect(SVG_NS).toBe('http://www.w3.org/2000/svg');
    expect(e.attrs).toEqual({ x: '1.5', class: 'a' });
  });

  it('文字列と親があるときは、文字列にして親の末尾へ足す', () => {
    const { make } = stubSvg();
    const parent = make('g');
    const e = svgEl('text', {}, parent as unknown as Element, '0') as unknown as { textContent: string };
    expect(e.textContent).toBe('0');
    expect(parent.children).toEqual([e]);
  });

  it('親が null のときは足さない', () => {
    stubSvg();
    expect(() => svgEl('g', {}, null)).not.toThrow();
  });
});
