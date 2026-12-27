import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/ui/bubble', () => ({ hide: () => undefined }));
vi.mock('../../src/lib/ui/store', () => ({ stored: () => undefined, store: () => undefined }));

/** 親子の付け替えだけを持つ偽の要素 */
class El {
  parent: El | null = null;
  children: El[] = [];
  className = '';
  hidden = false;
  readonly dataset: Record<string, string> = {};
  readonly classes = new Set<string>();
  readonly handlers: (() => void)[] = [];
  readonly classList = {
    add: (c: string) => this.classes.add(c),
    remove: (c: string) => this.classes.delete(c),
    contains: (c: string) => this.classes.has(c),
    toggle: (c: string, on: boolean) => (on ? this.classes.add(c) : this.classes.delete(c)),
  };
  get firstChild(): El | null {
    return this.children[0] ?? null;
  }
  set innerHTML(_: string) {
    this.append(new El());
  }
  append(...els: El[]): void {
    for (const e of els) {
      e.remove();
      e.parent = this;
      this.children.push(e);
    }
  }
  before(e: El): void {
    const p = this.parent as El;
    e.remove();
    e.parent = p;
    p.children.splice(p.children.indexOf(this), 0, e);
  }
  replaceWith(e: El): void {
    this.before(e);
    this.remove();
  }
  replaceChildren(): void {
    for (const e of [...this.children]) e.remove();
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  addEventListener(_: string, f: () => void): void {
    this.handlers.push(f);
  }
  setAttribute(): void {}
  focus(): void {}
  click(): void {
    for (const f of this.handlers) f();
  }
}

/** 全画面の図と、その外の「音」のパネル（ボタンとメッセージ） */
async function page(withMsg: boolean) {
  const root = new El(),
    btn = new El(),
    panel = new El(),
    snd = new El(),
    note = new El(),
    after = new El();
  panel.append(snd, note, after);
  vi.stubGlobal('document', {
    createElement: () => new El(),
    createComment: () => new El(),
    documentElement: new El(),
    fullscreenElement: null,
    addEventListener: () => undefined,
  });
  vi.stubGlobal('scrollY', 0);
  vi.stubGlobal('scrollTo', () => undefined);
  const { initFullscreen } = await import('../../src/lib/ui/fullscreen');
  const fs = initFullscreen({
    root: root as unknown as HTMLElement,
    btn: btn as unknown as HTMLButtonElement,
    pop: () => [snd as unknown as HTMLElement],
    msg: withMsg ? () => note as unknown as HTMLElement : undefined,
  });
  /** 浮かべるパネルと、その本体（見出しの次） */
  const pop = () => ({ box: root.children[0], body: root.children[0]?.children[1] });
  return { fs, root, panel, snd, note, after, pop };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('全画面の浮かべるパネルのメッセージ', () => {
  it('開くと、メッセージはパネルの本体の外（畳んでも見える所）へ移る', async () => {
    const p = await page(true);
    p.fs.open();
    const { box, body } = p.pop();
    expect(p.note.parent).toBe(box);
    expect(box?.children.at(-1)).toBe(p.note);
    expect(p.snd.parent).toBe(body);
  });

  it('閉じると元の場所へ戻り、開き直しても同じ位置になる', async () => {
    const p = await page(true);
    for (let i = 0; i < 2; i++) {
      p.fs.open();
      expect(p.pop().box?.children.at(-1)).toBe(p.note);
      p.fs.close();
      expect(p.panel.children.filter((e) => [p.snd, p.note, p.after].includes(e))).toEqual([p.snd, p.note, p.after]);
    }
  });

  it('メッセージを渡さなければ、移すのは pop の要素だけ', async () => {
    const p = await page(false);
    p.fs.open();
    expect(p.note.parent).toBe(p.panel);
  });
});
