/**
 * デモザイクと画像の畳み込みの手持ちの画像: 読めないファイルの知らせ、選び直し、読み込みの順。
 * ページの入口（client.ts）をそのまま読み込み、画面の部品だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  type Fake = ReturnType<typeof fake>;
  const els = new Map<string, Fake>();
  const choices = new Map<Fake, (v: string) => void>();
  /** 選択肢の群を外から選び直した値（Choice の set） */
  const selected = new Map<string, string>();
  return {
    page: {
      fake,
      choices,
      selected,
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
        selected.clear();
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
      c.set = (v: string) => page.selected.set(root.selector, v);
      // biome-ignore lint/correctness/noConstructorReturn: どの操作も通る偽物を返す
      return c;
    }
  },
}));

/** 遅い読み込みの結果が届くまで [ms] */
const SLOW_MS = 100;

/** 読み込みに成功する名前は ok か slow-ok で始める。ほかは読めない画像。slow で始まる名前は結果が SLOW_MS 後に届き、zero を含む名前は大きさが 0 */
async function openPage(tool: 'demosaic' | 'image-convolution') {
  page.clear();
  /** 図の画像にするために描いた画像の名前（古い順） */
  const drawn: string[] = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const c = page.fake();
      c.getContext = () => {
        const g = page.fake();
        g.getImageData = (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(4 * w * h),
        });
        g.drawImage = (im: { name?: unknown }) => {
          if (typeof im?.name === 'string') drawn.push(im.name);
        };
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
      naturalWidth = url.includes('zero') ? 0 : 8;
      naturalHeight = url.includes('zero') ? 0 : 8;
      onload?: () => void;
      onerror?: () => void;
      name?: string;
      set src(s: string) {
        if (s !== url) return;
        this.name = s;
        const done = () => (/^(slow-)?ok/.test(s) ? this.onload?.() : this.onerror?.());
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
  const dialog = vi.fn();
  input.click = dialog;
  /** 画像の種類のボタンを押す。すでに選んでいるボタン（chosen）を押しても、選択肢の部品は知らせを送らない */
  const press = (v: string, chosen = false) => {
    if (v === 'own') page.el('#p-src button[data-v="own"]').fire('click');
    if (!chosen) page.choices.get(page.el('#p-src'))?.(v);
    page.el('#p-src').fire('click', { target: { closest: () => ({ dataset: { v } }) } });
  };
  return {
    drawn,
    /** 選択の窓を開いた回数 */
    opened: (): number => dialog.mock.calls.length,
    /** 画像の種類で、外から選び直した値 */
    selected: (): string | undefined => page.selected.get('#p-src'),
    msg: (): string => page.el('#m-file').textContent,
    /** 選択の窓でファイルを選ぶ */
    choose: async (name: string, type: string) => {
      input.files = [{ name, type }];
      input.fire('change');
      await new Promise<void>((ok) => queueMicrotask(ok));
      await Promise.resolve();
    },
    /** 遅れている読み込みの結果を届ける */
    wait: () => vi.advanceTimersByTimeAsync(SLOW_MS),
    press,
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

  it('大きさが 0 の画像は、読めた画像にせずに知らせる', async () => {
    const p = await openPage(tool);
    await p.choose('ok-zero.png', 'image/png');
    expect(p.msg()).toBe('ok-zero.png を画像として読めませんでした');
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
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
    p.press('chart');
    expect(p.msg()).toBe('');
  });
});

describe.each(['demosaic', 'image-convolution'] as const)('%s の手持ちの画像の選び直し', (tool) => {
  it('ほかの画像を表示している間に「ファイル」を押すと、選択の窓を 1 回開く', async () => {
    const p = await openPage(tool);
    p.press('own');
    expect(p.opened()).toBe(1);
  });

  it('手持ちの画像を表示している間に「ファイル」を押しても、選択の窓を開く', async () => {
    const p = await openPage(tool);
    await p.choose('ok.png', 'image/png');
    p.press('own', true);
    expect(p.opened()).toBe(1);
  });

  it('読み込み中に種類を切り替えたら、遅れて届いた画像を表示しない', async () => {
    const p = await openPage(tool);
    await p.choose('slow-ok.png', 'image/png');
    p.press('chart');
    await p.wait();
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
  });

  it('読み込み中に種類を切り替えたら、遅れて届いた失敗を知らせない', async () => {
    const p = await openPage(tool);
    await p.choose('slow.png', 'image/png');
    p.press('chart');
    await p.wait();
    expect(p.msg()).toBe('');
  });

  it('続けて選んだら、先の画像が後から届いても最後に選んだ画像が残る', async () => {
    const p = await openPage(tool);
    await p.choose('slow-ok.png', 'image/png');
    await p.choose('ok.png', 'image/png');
    await p.wait();
    expect(p.drawn).toEqual(['ok.png']);
  });

  it('読み込み中に、選んでいる種類を押し直したら、遅れて届いた画像を表示しない', async () => {
    const p = await openPage(tool);
    await p.choose('slow-ok.png', 'image/png');
    p.press('chart', true);
    await p.wait();
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
  });

  it('読み込み中に、選んでいる種類を押し直したら、遅れて届いた失敗を知らせない', async () => {
    const p = await openPage(tool);
    await p.choose('slow.png', 'image/png');
    p.press('chart', true);
    await p.wait();
    expect(p.msg()).toBe('');
  });

  it('選んでいる種類を押し直すと、読み込み失敗の知らせを消す', async () => {
    const p = await openPage(tool);
    await p.choose('broken.png', 'image/png');
    expect(p.msg()).not.toBe('');
    p.press('chart', true);
    expect(p.msg()).toBe('');
  });

  it('「ファイル」を押して選択の窓を閉じただけなら、読み込み中の画像を表示する', async () => {
    const p = await openPage(tool);
    await p.choose('slow-ok.png', 'image/png');
    p.press('own');
    await p.wait();
    expect(p.drawn).toEqual(['slow-ok.png']);
    expect(p.selected()).toBe('own');
  });
});
