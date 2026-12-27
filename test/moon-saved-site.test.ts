/**
 * 月のページが保存した観測地を読み戻すとき。ページのエントリポイント（client.ts）と lib/ui/store.ts をそのまま読み込み、
 * 画面の部品だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOKYO } from '../src/lib/geo/site';

const KEY = 'settings:/tools/moon/';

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
    later(): void {}
  },
}));

/** site を保存した状態で月のページを開く。site は JSON の文字列で渡す（1e999 のような値も書けるように） */
async function openPage(site: string) {
  page.clear();
  page.rows = {};
  const m = new Map([[KEY, `{"site":${site}}`]]);
  vi.stubGlobal('location', { pathname: '/tools/moon/' });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
    removeItem: (k: string) => m.delete(k),
  });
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
  vi.resetModules();
  await import('../src/tools/moon/client');
  const store = await import('../src/lib/ui/store');
  store.flush();
  return {
    name: (): string => page.el('#loc-name').textContent,
    coord: (): string => page.el('#loc-coord').textContent,
    height: () => page.rows.h,
    saved: (): unknown => JSON.parse(m.get(KEY) ?? '{}').site,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const SAPPORO = '"name":"札幌市","sub":"北海道","lat":43.0621,"lon":141.3544';

describe('月のページの保存した観測地', () => {
  it('標高が数なら、その地点を開く', async () => {
    const p = await openPage(`{${SAPPORO},"h":1000}`);
    expect(p.name()).toBe('札幌市（北海道）');
    expect(p.coord()).toBe('43.062°N 141.354°E');
    expect(p.height()).toBe('1000');
    expect(p.saved()).toEqual(JSON.parse(`{${SAPPORO},"h":1000}`));
  });

  it.each([
    ['無い', `{${SAPPORO}}`],
    ['null（NaN を保存した形）', `{${SAPPORO},"h":null}`],
    ['数の文字列', `{${SAPPORO},"h":"1000"}`],
    ['数でない文字列', `{${SAPPORO},"h":"abc"}`],
    ['無限大', `{${SAPPORO},"h":1e999}`],
  ])('標高が%sなら、東京を開く', async (_, site) => {
    const p = await openPage(site);
    expect(p.name()).toBe('東京（東京都庁）');
    expect(p.coord()).toBe('35.690°N 139.692°E');
    expect(p.height()).toBe('0');
    expect(p.saved()).toEqual(TOKYO);
  });
});
