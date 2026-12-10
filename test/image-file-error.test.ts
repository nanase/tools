/**
 * デモザイクと画像の畳み込みで、画像として読めないファイルを選んだときの知らせ。
 * ページの入口（client.ts）をそのまま読み込み、画面の部品だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const { page } = vi.hoisted(() => {
  /**
   * 何を読んでも呼んでも通る偽の要素。書いた値は残り、読んでいない名前は同じ偽物を返す。
   * addEventListener で登録した処理は fire で呼ぶ
   */
  function fake(): Fake {
    const kept = new Map<PropertyKey, unknown>();
    const on = new Map<string, (e: unknown) => void>();
    const self: Fake = new Proxy((() => {}) as unknown as Fake, {
      get(_, k) {
        if (k === 'addEventListener') return (type: string, f: (e: unknown) => void) => on.set(type, f);
        if (k === 'fire') return (type: string, e?: unknown) => on.get(type)?.(e);
        if (k === Symbol.toPrimitive) return () => 0;
        if (k === Symbol.iterator) return [][Symbol.iterator].bind([]);
        if (k === 'then') return undefined;
        if (!kept.has(k)) kept.set(k, fake());
        return kept.get(k);
      },
      set(_, k, v) {
        kept.set(k, v);
        return true;
      },
      apply: () => fake(),
    });
    return self;
  }
  interface Fake {
    // biome-ignore lint/suspicious/noExplicitAny: 偽物はどの型の要素の代わりにもなる
    [k: string]: any;
    (...a: unknown[]): Fake;
  }
  const els = new Map<string, Fake>();
  const choices = new Map<Fake, (v: string) => void>();
  return {
    page: {
      fake,
      choices,
      el: (s: string): Fake => {
        let e = els.get(s);
        if (!e) {
          e = fake();
          e.textContent = '';
          e.selector = s;
          els.set(s, e);
        }
        return e;
      },
      clear: () => {
        els.clear();
        choices.clear();
      },
    },
  };
});

vi.mock('../src/lib/ui/dom', () => ({
  $: page.el,
  /* デモザイクの「画素の計算」の 5 × 5 の升だけは、数が要る */
  $$: (s: string) => (s === '.dm-c' ? Array.from({ length: 25 }, () => page.fake()) : []),
  esc: (s: string) => s,
  setText: () => undefined,
  setHtml: () => undefined,
  svgEl: () => page.fake(),
}));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/theme', () => ({ cssVars: () => () => '#000', onThemeChange: () => undefined }));
vi.mock('../src/lib/ui/frame-loop', () => ({ frameLoop: () => page.fake() }));
vi.mock('../src/lib/ui/motion', () => ({ RM: { matches: true, addEventListener: () => undefined } }));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    values = () => ({ n: 5, s: 1, kk: 1, m: 3 });
  },
}));
/** 初めに選んでいる値（ページの HTML と同じ） */
const { DEFAULTS } = vi.hoisted(() => ({
  DEFAULTS: {
    '#p-view': 'out',
    '#p-pat': 'RGGB',
    '#p-lp': 'off',
    '#p-med': 'off',
    '#p-m': 'ahd',
    '#p-edge': 'clamp',
    '#p-kn': 'gauss',
    '#p-op': 'conv',
  } as Record<string, string>,
}));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    constructor(root: ReturnType<typeof page.el>, onChange?: (v: string) => void) {
      if (onChange) page.choices.set(root, onChange);
      const c = page.fake();
      c.value = DEFAULTS[root.selector] ?? '';
      // biome-ignore lint/correctness/noConstructorReturn: どの操作も通る偽物を返す
      return c;
    }
  },
}));

/** 遅い失敗が届くまで [ms] */
const SLOW_MS = 100;

/** 読み込みに成功する名前は ok で始める。ほかは読めない画像で、slow で始まる名前は失敗が SLOW_MS 後に届く */
async function openPage(tool: 'demosaic' | 'image-convolution') {
  page.clear();
  vi.stubGlobal('document', {
    createElement: () => {
      const c = page.fake();
      c.getContext = () => {
        const g = page.fake();
        g.getImageData = (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(4 * w * h),
        });
        g.createImageData = (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) });
        return g;
      };
      return c;
    },
    createElementNS: () => page.fake(),
    addEventListener: () => undefined,
    documentElement: page.fake(),
    fonts: page.fake(),
  });
  vi.stubGlobal(
    'ImageData',
    class {
      data: Uint8ClampedArray;
      constructor(w: number, h: number) {
        this.data = new Uint8ClampedArray(4 * w * h);
      }
    },
  );
  let url = '';
  vi.stubGlobal(
    'URL',
    class extends URL {
      static override createObjectURL(f: File): string {
        url = f.name;
        return f.name;
      }
      static override revokeObjectURL(): void {}
    },
  );
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 8;
      naturalHeight = 8;
      onload?: () => void;
      onerror?: () => void;
      set src(s: string) {
        if (s !== url) return;
        const done = () => (s.startsWith('ok') ? this.onload?.() : this.onerror?.());
        if (s.startsWith('slow')) setTimeout(done, SLOW_MS);
        else queueMicrotask(done);
      }
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal('addEventListener', () => undefined);
  vi.useFakeTimers();
  vi.resetModules();
  await import(`../src/tools/${tool}/client.ts`);

  const input = page.el('#fileIn');
  return {
    msg: (): string => page.el('#m-file').textContent,
    /** 選択の窓でファイルを選ぶ */
    choose: async (name: string, type: string) => {
      input.files = [{ name, type }];
      input.fire('change');
      await new Promise<void>((ok) => queueMicrotask(ok));
      await Promise.resolve();
    },
    /** 遅れている失敗を届ける */
    wait: () => vi.advanceTimersByTimeAsync(SLOW_MS),
    /** 画像の種類のボタンで、手持ちの画像でないものを選ぶ */
    source: (v: string) => page.choices.get(page.el('#p-src'))?.(v),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(['demosaic', 'image-convolution'] as const)('%s の読めない画像', (tool) => {
  it('画像として復号できないファイルは、名前を添えて知らせる', async () => {
    const p = await openPage(tool);
    await p.choose('broken.png', 'image/png');
    expect(p.msg()).toBe('broken.png を画像として読めませんでした');
  });

  it('種類が画像でないファイルも知らせる', async () => {
    const p = await openPage(tool);
    await p.choose('memo.txt', 'text/plain');
    expect(p.msg()).toBe('memo.txt を画像として読めませんでした');
  });

  it('読める画像を選び直すと知らせを消す', async () => {
    const p = await openPage(tool);
    await p.choose('broken.png', 'image/png');
    expect(p.msg()).not.toBe('');
    await p.choose('ok.png', 'image/png');
    expect(p.msg()).toBe('');
  });

  it('次のファイルを選んだ後に届いた前の失敗は知らせない', async () => {
    const p = await openPage(tool);
    await p.choose('slow.png', 'image/png');
    await p.choose('ok.png', 'image/png');
    await p.wait();
    expect(p.msg()).toBe('');
  });

  it('手持ちの画像からほかの画像へ切り替えると知らせを消す', async () => {
    const p = await openPage(tool);
    await p.choose('ok.png', 'image/png');
    await p.choose('broken.png', 'image/png');
    expect(p.msg()).not.toBe('');
    p.source('chart');
    expect(p.msg()).toBe('');
  });
});
