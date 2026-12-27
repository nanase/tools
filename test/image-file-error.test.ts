/**
 * デモザイクと画像の畳み込みで、ユーザーが選んだ画像: 読めないファイルのメッセージ、選び直し、読み込みの順。
 * ページのエントリポイント（client.ts）をそのまま読み込み、画面の部品だけをモックにする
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
  /* デモザイクの「画素の計算」の 5 × 5 のマスだけは、数値が必要 */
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

/** ファイルでない画像のうち、ページを開いたときに選んでいるもの */
const SCENE = { demosaic: 'street', 'image-convolution': 'chart' } as const;

/** 遅い読み込みの結果が届くまで [ms] */
const SLOW_MS = 100;

/** 読み込みに成功する名前は ok か slow-ok で始める。ほかは読めない画像。slow で始まる名前は結果が SLOW_MS 後に届き、zero を含む名前は大きさが 0 */
async function openPage(
  tool: 'demosaic' | 'image-convolution',
  moon: 'none' | 'ok' | 'fail' | 'late-fail' = 'none',
  chart: 'none' | 'ok' | 'fail' | 'late-fail' = 'none',
) {
  page.clear();
  /** 図の画像にするために描いた画像の名前（古い順） */
  const drawn: string[] = [];
  /** 読み込みを始めたテスト画像の名前（古い順）と、結果を待っているもの */
  const asked: string[] = [];
  const scenes: { name: string; ok: () => void; fail: () => void }[] = [];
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
        /* テスト画像と月面の画像（画像の畳み込みだけ）。none は届かないまま */
        if (s.endsWith('/chart.webp')) {
          if (chart === 'ok') queueMicrotask(() => this.onload?.());
          if (chart === 'fail') queueMicrotask(() => this.onerror?.());
          if (chart === 'late-fail') setTimeout(() => this.onerror?.(), SLOW_MS);
          return;
        }
        if (s.endsWith('/moon.jpg')) {
          if (moon === 'ok') queueMicrotask(() => this.onload?.());
          if (moon === 'fail') queueMicrotask(() => this.onerror?.());
          if (moon === 'late-fail') setTimeout(() => this.onerror?.(), SLOW_MS);
          return;
        }
        /* デモザイクのテスト画像。届くのは p.scene を呼んだとき */
        const sc = /\/demosaic\/(\w+)\.webp$/.exec(s)?.[1];
        if (sc) {
          this.name = sc;
          asked.push(sc);
          scenes.push({ name: sc, ok: () => this.onload?.(), fail: () => this.onerror?.() });
          return;
        }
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
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal('addEventListener', () => undefined);
  vi.useFakeTimers();
  vi.resetModules();
  await import(`../src/tools/${tool}/client.ts`);

  const input = page.el('#fileIn');
  const dialog = vi.fn();
  input.click = dialog;
  /** 画像の種類のボタンを押す。すでに選んでいるボタン（chosen）を押しても、選択肢の部品はメッセージを送らない */
  const press = (v: string, chosen = false) => {
    if (v === 'own') page.el('#p-src button[data-v="own"]').fire('click');
    if (!chosen) page.choices.get(page.el('#p-src'))?.(v);
    page.el('#p-src').fire('click', { target: { closest: () => ({ dataset: { v } }) } });
  };
  return {
    drawn,
    asked,
    /** 待っているテスト画像の結果を届ける */
    scene: (name: string, r: 'ok' | 'fail') => {
      const i = scenes.findIndex((x) => x.name === name);
      scenes.splice(i, 1)[0][r]();
    },
    /** 読み込み中のマークが見えているか */
    busy: () => !page.el('#cv-busy').hidden,
    /** 結果の CPSNR の表示 */
    psnr: (): string => page.el('#s-ps').textContent,
    /** 押した画素の表示 */
    spot: (): string => page.el('#o-px').textContent,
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
    /** 手描きの筆（pick は移動）を選ぶ */
    brush: (v: 'pick' | 'w' | 'k') => page.choices.get(page.el('#p-brush'))?.(v),
    /** 図を押す（手描きの筆が白か黒なら、画素を塗る） */
    pointer: () => page.el('#cv').fire('pointerdown', { pointerId: 1, clientX: 40, clientY: 40 }),
    /** 「最初に戻す」を押す */
    reset: () => page.el('#b-clear').fire('click'),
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
    expect(p.msg()).toBe('broken.png を画像として読めませんでした。');
  });

  it('種類が画像でないファイルも知らせる', async () => {
    const p = await openPage(tool);
    await p.choose('memo.txt', 'text/plain');
    expect(p.msg()).toBe('memo.txt を画像として読めませんでした。');
  });

  it('大きさが 0 の画像は、読めた画像にせずに知らせる', async () => {
    const p = await openPage(tool);
    await p.choose('ok-zero.png', 'image/png');
    expect(p.msg()).toBe('ok-zero.png を画像として読めませんでした。');
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
  });

  it('読める画像を選び直すとメッセージを消す', async () => {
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

  it('ユーザーが選んだ画像からほかの画像へ切り替えるとメッセージを消す', async () => {
    const p = await openPage(tool);
    await p.choose('ok.png', 'image/png');
    await p.choose('broken.png', 'image/png');
    expect(p.msg()).not.toBe('');
    p.press(SCENE[tool]);
    expect(p.msg()).toBe('');
  });
});

describe.each(['demosaic', 'image-convolution'] as const)('%s のユーザーが選んだ画像の選び直し', (tool) => {
  it('ほかの画像を表示している間に「ファイル」を押すと、選択の窓を 1 回開く', async () => {
    const p = await openPage(tool);
    p.press('own');
    expect(p.opened()).toBe(1);
  });

  it('ユーザーが選んだ画像を表示している間に「ファイル」を押しても、ファイル選択のダイアログを開く', async () => {
    const p = await openPage(tool);
    await p.choose('ok.png', 'image/png');
    p.press('own', true);
    expect(p.opened()).toBe(1);
  });

  it('読み込み中に種類を切り替えたら、遅れて届いた画像を表示しない', async () => {
    const p = await openPage(tool);
    await p.choose('slow-ok.png', 'image/png');
    p.press(SCENE[tool]);
    await p.wait();
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
  });

  it('読み込み中に種類を切り替えたら、遅れて届いた失敗を知らせない', async () => {
    const p = await openPage(tool);
    await p.choose('slow.png', 'image/png');
    p.press(SCENE[tool]);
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

  it('読み込み中に、選んでいる種類をもう一度押したら、遅れて届いた画像を表示しない', async () => {
    const p = await openPage(tool);
    await p.choose('slow-ok.png', 'image/png');
    p.press(SCENE[tool], true);
    await p.wait();
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
  });

  it('読み込み中に、選んでいる種類をもう一度押したら、遅れて届いた失敗を知らせない', async () => {
    const p = await openPage(tool);
    await p.choose('slow.png', 'image/png');
    p.press(SCENE[tool], true);
    await p.wait();
    expect(p.msg()).toBe('');
  });

  it('選んでいる種類をもう一度押すと、読み込み失敗のメッセージを消す', async () => {
    const p = await openPage(tool);
    await p.choose('broken.png', 'image/png');
    expect(p.msg()).not.toBe('');
    p.press(SCENE[tool], true);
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

describe('デモザイクのテスト画像の読み込み', () => {
  it('開いたときは街角だけを読み、机の上は選んだときに 1 回だけ読む', async () => {
    const p = await openPage('demosaic');
    expect(p.asked).toEqual(['street']);
    p.scene('street', 'ok');
    expect(p.busy()).toBe(false);
    p.press('desk');
    expect(p.busy()).toBe(true);
    p.scene('desk', 'ok');
    expect(p.busy()).toBe(false);
    p.press('street');
    p.press('desk');
    expect(p.asked).toEqual(['street', 'desk']);
  });

  it('画像ごとに、押した画素の位置を覚える', async () => {
    const p = await openPage('demosaic');
    p.scene('street', 'ok');
    expect(p.spot()).toContain('(22, 183)');
    p.press('desk');
    p.scene('desk', 'ok');
    expect(p.spot()).toContain('(49, 192)');
    p.press('street');
    expect(p.spot()).toContain('(22, 183)');
  });

  it('読めなければ前の画像に戻して知らせ、もう一度押すと読み直す', async () => {
    const p = await openPage('demosaic');
    p.scene('street', 'ok');
    p.press('desk');
    p.scene('desk', 'fail');
    expect(p.busy()).toBe(false);
    expect(p.selected()).toBe('street');
    expect(p.msg()).toContain('テスト画像を読み込めませんでした');
    p.press('desk');
    expect(p.msg()).toBe('');
    p.scene('desk', 'ok');
    expect(p.selected()).toBe('desk');
  });

  it('最初の画像を読めないときも、選んでいるボタンをもう一度押すと読み直す', async () => {
    const p = await openPage('demosaic');
    p.scene('street', 'fail');
    expect(p.msg()).toContain('テスト画像を読み込めませんでした');
    p.press('street', true);
    expect(p.asked).toEqual(['street', 'street']);
    p.scene('street', 'ok');
    expect(p.busy()).toBe(false);
  });

  it('続けて選んだら、先の画像が後から届いても最後に選んだ画像が残る', async () => {
    const p = await openPage('demosaic');
    p.press('desk');
    p.scene('desk', 'ok');
    p.scene('street', 'ok');
    expect(p.selected()).toBe('desk');
    expect(p.spot()).toContain('(49, 192)');
  });

  it('テスト画像の読み込み中にファイルを表示したら、遅れて届いたテスト画像に替えない', async () => {
    const p = await openPage('demosaic');
    await p.choose('ok.png', 'image/png');
    p.scene('street', 'ok');
    expect(p.selected()).toBe('own');
  });

  it('先に選んだ画像が届いた後で、選び直した画像を読めなければ、届いた画像を出す', async () => {
    const p = await openPage('demosaic');
    p.press('desk');
    p.scene('street', 'ok');
    expect(p.busy()).toBe(true);
    p.scene('desk', 'fail');
    expect(p.selected()).toBe('street');
    expect(p.psnr()).not.toBe('');
    expect(p.msg()).toContain('テスト画像を読み込めませんでした');
  });

  it('読み込み中に表示中の画像をもう一度押したら、遅れて届いた画像に替えない', async () => {
    const p = await openPage('demosaic');
    p.scene('street', 'ok');
    p.press('desk');
    p.press('own');
    p.press('street', true);
    expect(p.busy()).toBe(false);
    p.scene('desk', 'ok');
    expect(p.selected()).toBe('street');
    expect(p.spot()).toContain('(22, 183)');
  });

  it('ファイルを読む間にテスト画像の失敗が届いても、ファイルを表示したらメッセージを消す', async () => {
    const p = await openPage('demosaic');
    await p.choose('slow-ok.png', 'image/png');
    p.scene('street', 'fail');
    expect(p.msg()).not.toBe('');
    await p.wait();
    expect(p.selected()).toBe('own');
    expect(p.msg()).toBe('');
  });

  it('画像が届く前に並びを変えても、押した画素の色を書き直す', async () => {
    const p = await openPage('demosaic');
    expect(p.spot()).toContain('G の画素');
    page.choices.get(page.el('#p-pat'))?.('GRBG');
    expect(p.spot()).toContain('B の画素');
  });

  it('画像が届く前に操作しても落ちない', async () => {
    const p = await openPage('demosaic');
    expect(() => {
      p.pointer();
      page.choices.get(page.el('#p-m'))?.('vng');
      page.choices.get(page.el('#p-pat'))?.('BGGR');
    }).not.toThrow();
  });
});

describe('画像の畳み込みの手描きと読み込み', () => {
  it('手描きで描いたら、読み込み中の画像が後から届いても、手描きのまま表示する', async () => {
    const p = await openPage('image-convolution');
    p.press('draw');
    p.brush('w');
    await p.choose('slow-ok.png', 'image/png');
    p.pointer();
    await p.wait();
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
  });

  it('手描きの「最初に戻す」を押したら、読み込み中の画像を表示しない', async () => {
    const p = await openPage('image-convolution');
    p.press('draw');
    await p.choose('slow-ok.png', 'image/png');
    p.reset();
    await p.wait();
    expect(p.drawn).toEqual([]);
    expect(p.selected()).toBeUndefined();
  });

  it('手描きでも、画素を選ぶだけなら、読み込み中の画像を表示する', async () => {
    const p = await openPage('image-convolution');
    p.press('draw');
    p.brush('pick');
    await p.choose('slow-ok.png', 'image/png');
    p.pointer();
    await p.wait();
    expect(p.drawn).toEqual(['slow-ok.png']);
    expect(p.selected()).toBe('own');
  });

  it('手描きでなければ、図を押しても、読み込み中の画像を表示する', async () => {
    const p = await openPage('image-convolution');
    await p.choose('slow-ok.png', 'image/png');
    p.pointer();
    await p.wait();
    expect(p.drawn).toEqual(['slow-ok.png']);
  });
});

describe('画像の畳み込みの月面の画像', () => {
  const NOTE = '月面の画像を取得できませんでした。代わりにテスト画像を表示しています。';

  it('取得に失敗した後に月面を選ぶと、テスト画像で代えていると知らせる', async () => {
    const p = await openPage('image-convolution', 'fail');
    await vi.advanceTimersByTimeAsync(0);
    expect(p.msg()).toBe('');
    p.press('moon');
    expect(p.msg()).toBe(NOTE);
  });

  it('月面を選んでいる間に失敗が届いたら、知らせる', async () => {
    const p = await openPage('image-convolution', 'late-fail');
    p.press('moon');
    expect(p.msg()).toBe('');
    await p.wait();
    expect(p.msg()).toBe(NOTE);
  });

  it('月面を選んでいない間に失敗が届いても、知らせない', async () => {
    const p = await openPage('image-convolution', 'late-fail');
    await p.wait();
    expect(p.msg()).toBe('');
  });

  it('ほかの画像へ切り替えると、メッセージを消す', async () => {
    const p = await openPage('image-convolution', 'fail');
    await vi.advanceTimersByTimeAsync(0);
    p.press('moon');
    expect(p.msg()).toBe(NOTE);
    p.press('chart');
    expect(p.msg()).toBe('');
  });

  it('取得できたときは知らせない', async () => {
    const p = await openPage('image-convolution', 'ok');
    await vi.advanceTimersByTimeAsync(0);
    p.press('moon');
    expect(p.msg()).toBe('');
  });
});

describe('画像の畳み込みのテスト画像', () => {
  it('選んだファイルを読めなかったメッセージは、後から届いた取得の失敗で消さない', async () => {
    const p = await openPage('image-convolution', 'none', 'late-fail');
    await p.choose('memo.txt', 'text/plain');
    await p.wait();
    expect(p.msg()).toBe('memo.txt を画像として読めませんでした。');
  });

  it('取得に失敗したら、点と線の絵で代えていると知らせる', async () => {
    const p = await openPage('image-convolution', 'ok', 'fail');
    await vi.advanceTimersByTimeAsync(0);
    expect(p.msg()).toBe('テスト画像を取得できませんでした。代わりに点と線の絵を表示しています。');
    p.press('moon');
    expect(p.msg()).toBe('');
    p.press('chart');
    expect(p.msg()).toBe('テスト画像を取得できませんでした。代わりに点と線の絵を表示しています。');
  });

  it('月面の画像も取得できなければ、月面でも点と線の絵で代えていると知らせる', async () => {
    const p = await openPage('image-convolution', 'fail', 'fail');
    await vi.advanceTimersByTimeAsync(0);
    p.press('moon');
    expect(p.msg()).toBe('月面の画像を取得できませんでした。代わりに点と線の絵を表示しています。');
  });

  it('取得できたときは知らせない', async () => {
    const p = await openPage('image-convolution', 'none', 'ok');
    await vi.advanceTimersByTimeAsync(0);
    expect(p.msg()).toBe('');
  });
});
