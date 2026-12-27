/**
 * 法線マップの画像の模様: 読めないファイルのメッセージ、選び直し、読み込みの順。
 * ページのエントリポイント（client.ts）をそのまま読み込み、画面の部品と WebGL だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  type Fake = ReturnType<typeof fake>;
  const els = new Map<string, Fake>();
  const choices = new Map<Fake, (v: string) => void>();
  /** 外から選び直した値（Choice の set） */
  const selected = new Map<string, string>();
  /** 板へ送った模様のキー（古い順） */
  const keys: string[] = [];
  return {
    page: {
      fake,
      choices,
      selected,
      keys,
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
        keys.length = 0;
      },
    },
  };
});

vi.mock('../src/lib/ui/dom', () => ({
  $: page.el,
  $$: () => [],
  esc: (s: string) => s,
  setText: () => undefined,
  setHtml: () => undefined,
  svgEl: () => page.fake(),
}));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/frame-loop', () => ({ frameLoop: () => page.fake() }));
vi.mock('../src/lib/ui/motion', () => ({ RM: { matches: true, addEventListener: () => undefined } }));
vi.mock('../src/lib/ui/fullscreen', () => ({ initFullscreen: () => undefined }));
vi.mock('../src/tools/normal-map/how', () => ({ mountHow: () => undefined }));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    values = () => ({ el: 40, hs: 1 });
  },
}));
vi.mock('../src/tools/normal-map/render', () => ({
  AZ: 0,
  LIGHT_Y: 0.5,
  fitCamera: () => ({}),
  pickLight: () => null,
  PlateRenderer: class {
    pat = '';
    ready = Promise.resolve();
    setPattern(key: string): void {
      page.keys.push(key);
      this.pat = key;
    }
    resize(): void {}
    draw(): void {}
  },
}));
/** 初めに選んでいる値（ページの HTML と同じ） */
const { DEFAULTS } = vi.hoisted(() => ({
  DEFAULTS: {
    '#p-pat': 'brick',
    '#nm-mode': 'one',
    '#p-nm': '1',
    '#p-col': '1',
    '#p-rgh': '1',
    '#p-inv': 'light',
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

/** 読み込みに成功する名前は ok か slow-ok で始める。ほかは読めない画像。slow で始まる名前は結果が SLOW_MS 後に届く */
async function openPage() {
  page.clear();
  vi.stubGlobal('document', {
    createElement: () => {
      const c = page.fake();
      c.getContext = () => {
        const g = page.fake();
        g.getImageData = (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(4 * w * h),
        });
        return g;
      };
      return c;
    },
    addEventListener: () => undefined,
  });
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
        const done = () => (/^(slow-)?ok/.test(s) ? this.onload?.() : this.onerror?.());
        if (s.startsWith('slow')) setTimeout(done, SLOW_MS);
        else queueMicrotask(done);
      }
    },
  );
  /* 計算の模様は、頼まれたらすぐ返す */
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (e: { data: unknown }) => void;
      postMessage({ id }: { id: string }): void {
        queueMicrotask(() =>
          this.onmessage?.({
            data: { id, h: new Float32Array(1), nm: new Uint8Array(1), col: new Uint8Array(1) },
          }),
        );
      }
    },
  );
  for (const k of ['ResizeObserver', 'IntersectionObserver'])
    vi.stubGlobal(
      k,
      class {
        observe(): void {}
      },
    );
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal('devicePixelRatio', 1);
  vi.useFakeTimers();
  vi.resetModules();
  await import('../src/tools/normal-map/client.ts');
  await vi.advanceTimersByTimeAsync(0);

  const input = page.el('#nm-file');
  /** 模様のボタンを押す。すでに選んでいるボタン（chosen）を押しても、選択肢の部品は通知を送らない */
  const press = (v: string, chosen = false) => {
    if (!chosen) page.choices.get(page.el('#p-pat'))?.(v);
    page.el('#p-pat').fire('click', { target: { closest: () => ({ dataset: { v } }) } });
  };
  return {
    /** 板へ送った画像の模様の数 */
    images: (): number => page.keys.filter((k) => k.startsWith('image:')).length,
    /** 模様の選択肢で、外から選び直した値 */
    selected: (): string | undefined => page.selected.get('#p-pat'),
    msg: (): string => page.el('#m-file').textContent,
    name: (): string => page.el('#nm-imgname').textContent,
    busy: (): boolean => !page.el('#nm-busy').hidden,
    /** 選択の窓でファイルを選ぶ */
    choose: async (name: string, type = 'image/png') => {
      input.files = [{ name, type }];
      input.fire('change');
      await vi.advanceTimersByTimeAsync(0);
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

describe('法線マップの読めない画像', () => {
  it('画像として復号できないファイルは、名前を添えて知らせる', async () => {
    const p = await openPage();
    await p.choose('broken.png');
    expect(p.msg()).toBe('broken.png を画像として読み込めませんでした。');
  });

  it('読めなかったときは、前の画像の名前のまま、板も変えない', async () => {
    const p = await openPage();
    await p.choose('ok.png');
    const before = { name: p.name(), images: p.images() };
    expect(before).toEqual({ name: 'ok.png', images: 1 });
    await p.choose('broken.png');
    expect(p.name()).toBe('ok.png');
    expect(p.images()).toBe(1);
  });

  it('読めなかったら、準備中の表示を消す', async () => {
    const p = await openPage();
    await p.choose('broken.png');
    expect(p.busy()).toBe(false);
  });

  it('読める画像を選び直すと知らせを消す', async () => {
    const p = await openPage();
    await p.choose('broken.png');
    expect(p.msg()).not.toBe('');
    await p.choose('ok.png');
    expect(p.msg()).toBe('');
  });

  it('次のファイルを選んだ後に届いた前の失敗は知らせない', async () => {
    const p = await openPage();
    await p.choose('slow.png');
    await p.choose('ok.png');
    await p.wait();
    expect(p.msg()).toBe('');
  });

  it('画像でない模様へ切り替えると知らせを消す', async () => {
    const p = await openPage();
    await p.choose('broken.png');
    expect(p.msg()).not.toBe('');
    p.press('cobble');
    expect(p.msg()).toBe('');
  });
});

describe('法線マップの画像の選び直し', () => {
  it('読み込めた画像を板へ送り、画像の模様にする', async () => {
    const p = await openPage();
    await p.choose('ok.png');
    expect(p.images()).toBe(1);
    expect(p.name()).toBe('ok.png');
    expect(p.selected()).toBe('image');
  });

  it('読み込み中に別の模様を選んだら、遅れて届いた画像で模様を切り替えない', async () => {
    const p = await openPage();
    await p.choose('slow-ok.png');
    p.press('cobble');
    await p.wait();
    expect(p.images()).toBe(0);
    expect(p.selected()).toBeUndefined();
    expect(p.name()).toBe('');
  });

  it('読み込み中に別の模様を選んだら、遅れて届いた失敗を知らせない', async () => {
    const p = await openPage();
    await p.choose('slow.png');
    p.press('cobble');
    await p.wait();
    expect(p.msg()).toBe('');
  });

  it('読み込み中に、選んでいる模様を押し直したら、遅れて届いた画像を表示しない', async () => {
    const p = await openPage();
    await p.choose('slow-ok.png');
    p.press('brick', true);
    await p.wait();
    expect(p.images()).toBe(0);
    expect(p.selected()).toBeUndefined();
  });

  it('読み込み中に、選んでいる模様を押し直しても、準備中の表示は残さない', async () => {
    const p = await openPage();
    await p.choose('slow-ok.png');
    expect(p.busy()).toBe(true);
    p.press('brick', true);
    expect(p.busy()).toBe(false);
  });

  it('続けて選んだら、先の画像が後から届いても最後に選んだ画像が残る', async () => {
    const p = await openPage();
    await p.choose('slow-ok.png');
    await p.choose('ok-last.png');
    await p.wait();
    expect(p.images()).toBe(1);
    expect(p.name()).toBe('ok-last.png');
  });

  it('画像の模様を押しても、読み込み中の画像は取り消さない', async () => {
    const p = await openPage();
    await p.choose('slow-ok.png');
    p.press('image');
    await p.wait();
    expect(p.name()).toBe('slow-ok.png');
  });
});
