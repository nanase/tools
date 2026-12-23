import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PickMenu } from '../../src/lib/ui/pick-menu';

/** 使う属性とイベントだけを持つ要素の代わり */
class El {
  hidden = false;
  dataset: Record<string, string> = {};
  kids: El[] = [];
  attrs: Record<string, string> = {};
  on: Record<string, ((e: unknown) => void)[]> = {};
  classes = new Set<string>();
  classList = { toggle: (c: string, v: boolean) => (v ? this.classes.add(c) : this.classes.delete(c)) };
  addEventListener(k: string, f: (e: unknown) => void): void {
    this.on[k] = [...(this.on[k] ?? []), f];
  }
  fire(k: string, e: object = {}): void {
    for (const f of this.on[k] ?? []) f({ preventDefault() {}, stopPropagation() {}, ...e });
  }
  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  getAttribute(k: string): string | null {
    return this.attrs[k] ?? null;
  }
  focus(): void {
    doc.activeElement = this;
  }
  closest(): El {
    return this;
  }
  contains(o: El): boolean {
    return o === this || this.kids.some((k) => k.contains(o));
  }
}
const doc = Object.assign(new El(), { activeElement: null as El | null });

function made() {
  const root = new El(),
    btn = new El(),
    list = new El(),
    items: El[] = ['a', 'b', 'c'].map((v) => Object.assign(new El(), { dataset: { v } }));
  list.hidden = true;
  list.kids = items;
  root.kids = [btn, list];
  Object.assign(root, { querySelector: (s: string) => (s === '.pk-b' ? btn : list) });
  Object.assign(list, { querySelectorAll: () => items });
  const picked: string[] = [],
    menu = new PickMenu(root as unknown as HTMLElement, (v) => picked.push(v));
  menu.set('b');
  return { root, btn, list, items, picked, menu, key: (key: string) => root.fire('keydown', { key }) };
}

beforeEach(() => {
  Object.assign(doc, { on: {}, activeElement: null });
  vi.stubGlobal('document', doc);
});

describe('PickMenu', () => {
  it('ボタンで開いて選んでいる項目へ移り、選ぶと閉じてボタンへ戻る', () => {
    const m = made();
    m.btn.fire('click');
    expect([m.menu.open, m.btn.attrs['aria-expanded']]).toEqual([true, 'true']);
    expect(doc.activeElement).toBe(m.items[1]);
    m.list.fire('click', { target: m.items[2] });
    expect(m.picked).toEqual(['c']);
    expect(m.menu.open).toBe(false);
    expect(doc.activeElement).toBe(m.btn);
  });

  it('矢印・Home・End で端をまたいで移り、Esc で閉じる', () => {
    const m = made();
    m.key('ArrowDown');
    const at = (k: string) => {
      m.key(k);
      return m.items.indexOf(doc.activeElement as El);
    };
    expect(['ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End'].map(at)).toEqual([2, 0, 2, 0, 2]);
    m.key('Escape');
    expect(m.menu.open).toBe(false);
    expect(m.picked).toEqual([]);
  });

  it('隠した項目は飛ばして移る', () => {
    const m = made();
    m.items[2].hidden = true;
    m.key('ArrowDown');
    m.key('ArrowDown');
    expect(doc.activeElement).toBe(m.items[0]);
    m.key('End');
    expect(doc.activeElement).toBe(m.items[1]);
  });

  it('外を押すと閉じ、中を押しても閉じない', () => {
    const m = made();
    m.btn.fire('click');
    doc.fire('pointerdown', { target: m.items[0] });
    expect(m.menu.open).toBe(true);
    doc.fire('pointerdown', { target: new El() });
    expect(m.menu.open).toBe(false);
  });

  it('選んでいる項目と、ふだんと違う値の印を付ける', () => {
    const m = made();
    m.menu.set('c', true);
    expect(m.items.map((i) => i.attrs['aria-checked'])).toEqual(['false', 'false', 'true']);
    expect(m.root.classes.has('pk-on')).toBe(true);
    m.menu.set('a');
    expect(m.root.classes.has('pk-on')).toBe(false);
  });
});

describe('PickMenu.astro', () => {
  it('ページは、選択のメニューを手で書かずに部品を使う', () => {
    const pages = fileURLToPath(new URL('../../src/pages/', import.meta.url));
    const bad = readdirSync(pages)
      .filter((f) => f.endsWith('.astro'))
      .filter((f) => readFileSync(join(pages, f), 'utf8').includes('menuitemradio'));
    expect(bad).toEqual([]);
  });
});
