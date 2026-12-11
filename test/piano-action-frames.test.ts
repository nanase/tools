/**
 * ピアノのアクションの段階のコマの欄の高さ。ページの入口（client.ts）と計算をそのまま読み込み、画面の部品だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NAME } from '../src/tools/piano-action/stages';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  const els = new Map<string, ReturnType<typeof fake>>();
  return {
    page: {
      fake,
      el: (s: string) => {
        const e = els.get(s) ?? fake();
        els.set(s, e);
        return e;
      },
      /** reserveHeight に渡した候補（要素ごとに最後のもの） */
      held: new Map<unknown, readonly string[]>(),
    },
  };
});

vi.mock('../src/lib/ui/dom', async (original) => ({ ...(await original<object>()), $: page.el, $$: () => [] }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({
  reserveHeight: (el: unknown, v: readonly string[]) => page.held.set(el, v),
}));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value: string;
    constructor(root: unknown) {
      this.value = root === page.el('#p-touch') ? 'forte' : 'auto';
    }
  },
}));
vi.mock('../src/lib/ui/param', async () => {
  const { REGS } = await import('../src/tools/piano-action/params');
  return {
    ParamGroup: class {
      values() {
        return Object.fromEntries(REGS.map((d) => [d.k, d.v]));
      }
    },
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('段階のコマの欄の高さ', () => {
  it('どの段階の名前が 7 つ並んでも収まる高さを取っておく', async () => {
    vi.useFakeTimers();
    /* Worker を作れない環境として、主スレッドで計算させる */
    vi.stubGlobal('Worker', undefined);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    vi.stubGlobal('document', page.fake());
    vi.stubGlobal('addEventListener', () => undefined);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
    await import('../src/tools/piano-action/client');
    await vi.advanceTimersByTimeAsync(100);

    const variants = page.held.get(page.el('#frames')) ?? [];
    for (const name of Object.values(NAME))
      expect(
        variants.map((v) => v.split(`<b>${name}</b>`).length - 1),
        name,
      ).toContain(7);
  });
});
