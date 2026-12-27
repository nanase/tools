import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Keys } from '../src/tools/organ/keys';
import { FakeEl, installDom } from './snapshot/support';

/** 子を入れ替えられる要素 */
class El extends FakeEl {
  replaceChildren(): void {
    this.children.length = 0;
  }
  insertAdjacentHTML(): void {}
}
/** イベントを受け取れる図の要素 */
class Svg extends El {
  readonly on = new Map<string, ((e: object) => void)[]>();
  readonly parentElement = { scrollLeft: 0, scrollWidth: 0, clientWidth: 0 };
  override addEventListener(...a: unknown[]): void {
    const [type, f] = a as [string, (e: object) => void];
    this.on.set(type, [...(this.on.get(type) ?? []), f]);
  }
  fire(type: string, e: object = {}): void {
    for (const f of this.on.get(type) ?? []) f({ preventDefault: () => undefined, ...e });
  }
}

describe('矢印キーで選んだ鍵のマーク', () => {
  beforeAll(() => {
    installDom();
    Object.assign(document, { createElementNS: (_ns: string, tag: string) => new El(tag) });
    vi.stubGlobal('requestAnimationFrame', () => 1);
  });
  afterAll(() => vi.unstubAllGlobals());
  const make = () => {
    const svg = new Svg('svg'),
      keys = new Keys(svg as unknown as SVGSVGElement, { onKey: () => undefined, now: () => 0 }),
      cur = svg.children.find((c) => c.attrs.get('class') === 'og-cur') as FakeEl;
    return { svg, keys, cur, at: () => ['x', 'y'].map((k) => cur.attrs.get(k)).join() };
  };

  it('図の大きさが切り替わっても残り、同じ鍵の新しい位置へ移る', () => {
    const { svg, keys, cur, at } = make();
    svg.fire('focus');
    svg.fire('keydown', { key: 'ArrowRight' });
    const wide = at();
    keys.setCompact(true);
    expect(cur.style.display).toBe('');
    const narrow = at();
    expect(narrow).not.toBe(wide);
    keys.setCompact(false);
    expect(cur.style.display).toBe('');
    expect(at()).toBe(wide);
    /* 狭い図で同じ鍵を選んだときと同じ位置になる */
    const b = make();
    b.keys.setCompact(true);
    b.svg.fire('focus');
    b.svg.fire('keydown', { key: 'ArrowRight' });
    expect(narrow).toBe(b.at());
  });

  it('選んでいなければ、図の大きさが切り替わっても出ない', () => {
    const { svg, keys, cur } = make();
    keys.setCompact(true);
    expect(cur.style.display).toBe('none');
    svg.fire('focus');
    svg.fire('blur');
    keys.setCompact(false);
    expect(cur.style.display).toBe('none');
  });
});
