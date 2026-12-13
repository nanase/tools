/**
 * 月のページの地名（features.json）の読み込み。Safari は失敗した import() を覚えて取り直せないので、
 * import() が失敗したら Worker（tools/moon/features-worker.ts）に読ませる。
 * ページの入口（client.ts）をそのまま読み込み、画面の部品だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  type Fake = ReturnType<typeof fake>;
  const els = new Map<string, Fake>();
  return {
    page: {
      fake,
      el: (s: string): Fake => {
        let e = els.get(s);
        if (!e) {
          e = fake();
          els.set(s, e);
        }
        return e;
      },
      /** 入力の行に出した文字列 */
      rows: {} as Record<string, string>,
      clear: () => els.clear(),
      later: () => {},
    },
  };
});

vi.mock('../src/lib/ui/dom', async (original) => ({ ...(await original<object>()), $: page.el, $$: () => [] }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/fullscreen', () => ({ initFullscreen: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/zoom', () => ({
  PanZoom: class {
    z = 1;
    x = 0;
    y = 0;
  },
}));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value = '';
  },
}));
vi.mock('../src/lib/ui/param', async () => {
  const { PARAMS } = await import('../src/tools/moon/params');
  return {
    /* 本物の行と同じく、値を定義の書き方で文字にする（数でない値はここで例外になる） */
    ParamGroup: class {
      set(k: string, v: number) {
        const input = PARAMS.find((p) => p.k === k)?.format?.input;
        if (input) page.rows[k] = input(v);
      }
    },
  };
});
vi.mock('../src/lib/planet/page/clock', () => ({
  nowJd: () => 2461383.5,
  clockPicker: () => page.fake(),
  PageClock: class {
    jd = 2461383.5;
    live = true;
    later(): void {
      page.later();
    }
  },
}));

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { preventDefault: () => void }) => void) | null = null;
  terminated = false;
  constructor(readonly url: URL) {
    FakeWorker.all.push(this);
  }
  postMessage(): void {}
  terminate(): void {
    this.terminated = true;
  }
}
const tick = () => new Promise((r) => setTimeout(r, 10));

/** features.json の import() が失敗する状態で、月のページを開く。ページが clock.later() を呼んだ回数を返す関数を返す */
async function openPage() {
  page.clear();
  page.rows = {};
  let laters = 0;
  page.later = () => laters++;
  FakeWorker.all = [];
  vi.stubGlobal('location', { pathname: '/tools/moon/' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('document', Object.assign(page.fake(), { querySelector: page.el }));
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
  vi.stubGlobal('Worker', FakeWorker);
  vi.doMock('../src/tools/moon/features.json', () => {
    throw new Error('Importing a module script failed.');
  });
  vi.resetModules();
  await import('../src/tools/moon/client');
  await tick();
  return () => laters;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('../src/tools/moon/features.json');
});

describe('月のページの地名の読み直し', () => {
  it('import() が失敗したら Worker に読ませ、読めたら描き直す', async () => {
    const laters = await openPage();
    expect(FakeWorker.all).toHaveLength(1);
    expect(FakeWorker.all[0].url.pathname).toMatch(/features-worker\.ts$/);
    const before = laters();
    FakeWorker.all[0].onmessage?.({ data: { ok: true, data: [['Tycho', 'Tycho', -43.3, -11.2, 85, 'crater']] } });
    await tick();
    expect(laters()).toBeGreaterThan(before);
    expect(FakeWorker.all[0].terminated).toBe(true);
  });

  it('Worker でも読めなければ、地名なしのまま描き直さない', async () => {
    const laters = await openPage(),
      before = laters();
    FakeWorker.all[0].onerror?.({ preventDefault: () => {} });
    await tick();
    expect(laters()).toBe(before);
  });
});

describe('月の地名の Worker', () => {
  it('ページと同じ地名を返す', async () => {
    vi.resetModules();
    let done = (_: unknown) => {};
    const self = {
      onmessage: null as null | ((e: { data: null }) => void),
      postMessage: (m: unknown) => done(structuredClone(m)),
    };
    vi.stubGlobal('self', self);
    await import('../src/tools/moon/features-worker');
    const reply = await new Promise((resolve) => {
      done = resolve;
      self.onmessage?.({ data: null });
    });
    expect(reply).toEqual({ ok: true, data: (await import('../src/tools/moon/features.json')).default });
  });
});
