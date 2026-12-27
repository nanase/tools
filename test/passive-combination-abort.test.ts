/**
 * 受動素子の組み合わせのページの「中止」。入力を変えた後に待っている探索も中止する。
 * ページのエントリポイント（client.ts）をそのまま読み込み、画面の部品と Worker だけを偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeWorker, stubFakeWorker } from './helpers/fake-worker';

/** 数値の行の値が変わったときの処理と、「中止」「もう一度探索」を兼ねるボタン */
const page = vi.hoisted(
  () =>
    ({ html: {} }) as {
      change: (v: { t: number }, k: 't') => void;
      $: (s: string) => never;
      html: Record<string, string>;
    },
);

vi.mock('../src/lib/ui/dom', async (original) => {
  const { $ } = (await import('./helpers/fake-page')).fakeDom();
  page.$ = $ as never;
  return {
    ...(await original<object>()),
    $,
    $$: () => [],
    setText: () => {},
    writeText: () => {},
    writeHtml: (s: string, h: string) => (page.html[s] = h),
  };
});
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/reset', () => ({ addRow: () => undefined, mark: () => undefined }));
vi.mock('../src/lib/ui/store', () => ({ store: () => undefined, stored: () => undefined }));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    note(): void {}
  },
}));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    constructor(_: unknown, f: typeof page.change) {
      page.change = f;
    }
    on(): void {}
    set(): void {}
    update(): void {}
  },
}));

type Btn = { dataset: { a: string }; style: { visibility: string }; fire: (type: string) => void };
const btn = (): Btn => page.$('#runBtn');
/** 作った Worker の数と、最後の依頼の目標 */
const runs = () => FakeWorker.all.length;
const target = () => (FakeWorker.all[runs() - 1].asked[0] as { t: number }).t;

/** 描き直しを溜める（既定はすぐ描く） */
let hold = false;
let held: (() => void)[] = [];

beforeEach(async () => {
  hold = false;
  held = [];
  vi.useFakeTimers();
  stubFakeWorker();
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    if (hold) held.push(f);
    else f();
    return hold ? 1 : 0;
  });
  vi.resetModules();
  await import('../src/tools/passive-combination/client');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('探索の中止', () => {
  it('入力を変えてすぐ中止すると、待っている探索も始まらない。その後に値を変えれば探索する', () => {
    expect([runs(), btn().dataset.a]).toEqual([1, 'stop']);
    page.change({ t: 2000 }, 't');
    vi.advanceTimersByTime(100);
    btn().fire('click');
    expect(FakeWorker.all[0].terminated).toBe(true);
    vi.advanceTimersByTime(1000);
    expect([runs(), btn().dataset.a]).toEqual([1, 'run']);
    page.change({ t: 3000 }, 't');
    vi.advanceTimersByTime(300);
    expect([runs(), target()]).toEqual([2, 3000]);
  });

  it('入力を変えてすぐ中止すると、変える前の条件で届いていた候補を残さない', () => {
    const list = [{ v: 1233, t: ['S', 1200, 33] }];
    for (const n of [2, 3]) FakeWorker.all[0].reply({ k: 'e', n, r: 'all', list });
    expect(page.html['#cmbw']).toContain('<svg');
    page.change({ t: 2000 }, 't');
    btn().fire('click');
    expect(page.html['#cmbw']).not.toContain('<svg');
    expect(page.html['#o-v']).toBe('—');
    /* 入力を変えていなければ、届いた候補は残す */
    btn().fire('click');
    FakeWorker.all[1].reply({ k: 'e', n: 3, r: 'all', list });
    btn().fire('click');
    expect(page.html['#cmbw']).toContain('<svg');
  });

  it('描き直す前に探索が終わっていたら、変えた後の値の探索は取りやめない', () => {
    for (const n of [2, 3, 4]) FakeWorker.all[0].reply({ k: 'e', n, r: 'all', list: [] });
    page.change({ t: 2000 }, 't');
    hold = true;
    FakeWorker.all[0].reply({ k: 'e', n: 5, r: 'all', list: [] });
    btn().fire('click');
    hold = false;
    for (const f of held) f();
    vi.advanceTimersByTime(300);
    expect([runs(), target()]).toEqual([2, 2000]);
  });

  it('中止の後に「もう一度探索」を押すと、変えた後の値で探索する', () => {
    page.change({ t: 2000 }, 't');
    btn().fire('click');
    btn().fire('click');
    expect([runs(), target(), btn().dataset.a]).toEqual([2, 2000, 'stop']);
    vi.advanceTimersByTime(1000);
    expect(runs()).toBe(2);
  });
});
