/**
 * 経路探索の再生の始まり。エントリポイント（client.ts）と街のデータ・探索をそのまま使い、画面の部品と地図だけを偽物にする
 */
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  const { fakeDom } = await import('./helpers/fake-page');
  return { page: { fake, dom: fakeDom(), texts: new Map<string, string>(), painted: [] as number[] } };
});

vi.mock('../src/lib/ui/dom', () => ({ ...page.dom, setText: (s: string, v: string) => page.texts.set(s, v) }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/page/data', () => ({
  fetchJson: async (url: string) =>
    JSON.parse(readFileSync(new URL(`../public/route-finding/${url.split('/').at(-1)}`, import.meta.url), 'utf8')),
}));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/theme', () => ({ onThemeChange: () => undefined, cssVars: () => () => '#000000' }));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value: string;
    constructor(root: unknown) {
      this.value = root === page.dom.$('#rtf-how') ? 'dijkstra' : 'dist';
    }
  },
}));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    values() {
      return { w: 1 };
    }
    setOff() {}
  },
}));
vi.mock('../src/lib/ui/pick-menu', () => ({
  PickMenu: class {
    btn = {};
    set() {}
  },
}));
vi.mock('../src/tools/route-finding/thumbs', () => ({
  Thumbs: class {
    draw() {}
    select() {}
  },
}));
vi.mock('../src/tools/route-finding/map-view', () => ({
  MapView: class {
    fit() {}
    over() {}
    toPx() {
      return [0, 0];
    }
    spread() {
      return { open: [], to: (n: number) => page.painted.push(n) };
    }
  },
}));

afterEach(() => vi.unstubAllGlobals());

it('再生を押した時刻より前のフレームが届いても、調べた交差点の数は 0 から増える', async () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => frames.splice(0));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal('document', Object.assign(page.fake(), { fonts: undefined }));
  await import('../src/tools/route-finding/client');
  await vi.waitFor(() => expect(frames).toHaveLength(1));

  /* 開いた直後の再生を最後まで進める */
  for (let t = performance.now(); frames.length; t += 50) frames.splice(0)[0](t);
  expect(page.texts.get('#rtf-count')).not.toBe('0');

  page.painted.length = 0;
  page.dom.$('#rtf-play').fire('click');
  expect(frames).toHaveLength(1);
  const now = performance.now();
  frames.splice(0)[0](now - 7);
  expect(page.texts.get('#rtf-count')).toBe('0');
  for (const t of [now + 20, now + 60]) frames.splice(0)[0](t);
  expect(page.painted[0]).toBe(0);
  expect(page.painted[2]).toBeGreaterThan(page.painted[1]);
});
