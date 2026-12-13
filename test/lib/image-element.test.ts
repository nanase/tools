/**
 * ファイルを <img> として読む loadImageElement: 大きさを持たない SVG への大きさの書き足しと、大きさが 0 の画像の失敗。
 * テストの環境に DOM の解析は無いので、根の要素の属性だけを読み書きする偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadImageElement } from '../../src/lib/imgfmt/file';

/** 根の開きタグだけを読む偽の DOMParser。閉じていない文書は parsererror にする */
class FakeParser {
  parseFromString(text: string) {
    const [, name = '', body = ''] = /<([\w-]+)([^>]*?)\/?>/.exec(text) ?? [];
    const attrs = new Map([...body.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    return {
      querySelector: () => (text.includes('</svg>') ? null : {}),
      documentElement: {
        localName: name,
        attrs,
        hasAttribute: (k: string) => attrs.has(k),
        getAttribute: (k: string) => attrs.get(k) ?? null,
        setAttribute: (k: string, v: string) => attrs.set(k, v),
      },
    };
  }
}
class FakeSerializer {
  serializeToString(el: { localName: string; attrs: Map<string, string> }): string {
    return `<${el.localName}${[...el.attrs].map(([k, v]) => ` ${k}="${v}"`).join('')}></${el.localName}>`;
  }
}

/** loadImageElement が <img> へ渡した中身を返す */
async function given(file: File, size = { w: 8, h: 8 }): Promise<Blob> {
  let blob: Blob | undefined;
  vi.stubGlobal('DOMParser', FakeParser);
  vi.stubGlobal('XMLSerializer', FakeSerializer);
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL(b: Blob): string {
        blob = b;
        return 'blob:x';
      }
      static override revokeObjectURL(): void {}
    },
  );
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = size.w;
      naturalHeight = size.h;
      onload?: () => void;
      set src(_: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  await loadImageElement(file);
  return blob as Blob;
}
const svg = (attrs: string) => new File([`<svg${attrs}></svg>`], 'a.svg', { type: 'image/svg+xml' });
const read = async (attrs: string) => (await given(svg(attrs))).text();

afterEach(() => vi.unstubAllGlobals());

describe('大きさを持たない SVG', () => {
  it('width・height・viewBox が無ければ、300 × 150 を書き足す', async () => {
    expect(await read('')).toBe('<svg width="300" height="150"></svg>');
  });

  it('割合と auto の大きさは、無いものとして置き換える', async () => {
    expect(await read(' width="100%" height="auto"')).toBe('<svg width="300" height="150"></svg>');
  });

  it('UTF-8 を宣言したファイルにも書き足す', async () => {
    const file = new File(['<?xml version="1.0" encoding="UTF-8"?><svg></svg>'], 'a.svg', { type: 'image/svg+xml' });
    expect(await (await given(file)).text()).toBe('<svg width="300" height="150"></svg>');
  });

  it('片方だけ無ければ、無い方だけを書き足す', async () => {
    expect(await read(' width="40"')).toBe('<svg width="40" height="150"></svg>');
    expect(await read(' height="2em"')).toBe('<svg height="2em" width="300"></svg>');
  });

  it.each([
    ['width と height がある', svg(' width="4" height="3"')],
    ['SVG として解析できない', new File(['<svg>'], 'a.svg', { type: 'image/svg+xml' })],
    ['SVG でない', new File(['<svg></svg>'], 'a.png', { type: 'image/png' })],
    [
      'UTF-8 でない文字コードを宣言した',
      new File(['<?xml version="1.0" encoding="Shift_JIS"?><svg></svg>'], 'a.svg', { type: 'image/svg+xml' }),
    ],
  ])('%sファイルは、そのまま渡す', async (_, file) => {
    expect(await given(file)).toBe(file);
  });
});

describe('viewBox だけを持つ SVG', () => {
  it('width と height が無ければ、viewBox の比で 300 × 150 に収まる大きさを書き足す', async () => {
    expect(await read(' viewBox="0 0 100 50"')).toBe('<svg viewBox="0 0 100 50" width="300" height="150"></svg>');
    expect(await read(' viewBox="0 0 4 3"')).toBe('<svg viewBox="0 0 4 3" width="200" height="150"></svg>');
    expect(await read(' viewBox="0 0 50 100"')).toBe('<svg viewBox="0 0 50 100" width="75" height="150"></svg>');
  });

  it('割合と auto の大きさは、無いものとして置き換える', async () => {
    expect(await read(' width="100%" height="auto" viewBox="0 0 100 50"')).toBe(
      '<svg width="300" height="150" viewBox="0 0 100 50"></svg>',
    );
  });

  it('viewBox の区切りはコンマでもよく、原点は大きさに関わらない', async () => {
    expect(await read(' viewBox="10,20,100,50"')).toBe('<svg viewBox="10,20,100,50" width="300" height="150"></svg>');
  });

  it('小数は 2 桁に丸める', async () => {
    expect(await read(' width="10" viewBox="0 0 3 7"')).toBe('<svg width="10" viewBox="0 0 3 7" height="23.33"></svg>');
  });

  it('width だけなら、高さを viewBox の比で決める', async () => {
    expect(await read(' width="40" viewBox="0 0 4 3"')).toBe('<svg width="40" viewBox="0 0 4 3" height="30"></svg>');
  });

  it('height だけなら、幅を viewBox の比で決める', async () => {
    expect(await read(' height="30px" viewBox="0 0 4 3"')).toBe(
      '<svg height="30px" viewBox="0 0 4 3" width="40"></svg>',
    );
  });

  it.each([
    ['もう片方が em で比にできない', ' width="2em" viewBox="0 0 4 3"'],
    ['viewBox の大きさが 0', ' viewBox="0 0 0 0"'],
    ['viewBox が数でない', ' viewBox="a b c d"'],
    ['viewBox が 4 つの数でない', ' viewBox="0 0 4"'],
    ['もう片方が 0 で比にできない', ' width="0" viewBox="0 0 4 3"'],
    ['比が極端で、大きさが 0 か指数表記になる', ' viewBox="0 0 1e9 1"'],
    ['width と height が 0', ' width="0" height="0" viewBox="0 0 4 3"'],
  ])('%sときは、そのまま渡す', async (_, attrs) => {
    const file = svg(attrs);
    expect(await given(file)).toBe(file);
  });
});

describe('大きさが 0 の画像', () => {
  it.each([
    { w: 0, h: 150 },
    { w: 300, h: 0 },
  ])('$w × $h は、読めない画像にする', async (size) => {
    await expect(given(svg(' width="4" height="3"'), size)).rejects.toThrow('画像として読めません');
  });
});
