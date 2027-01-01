/**
 * ピアノのアクションの段階のコマ。エントリポイント（client.ts）と計算をそのまま読み込み、画面の部品だけを偽物にする
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Q_FIG } from '../src/lib/cards/shared/piano-action-geom';
import type { RegId } from '../src/tools/piano-action/fig';

const { page } = await vi.hoisted(async () => {
  const { fakeElement: fake } = await import('./helpers/fake-element');
  const { fakeDom } = await import('./helpers/fake-page');
  const dom = fakeDom();
  return {
    page: {
      fake,
      dom,
    },
  };
});

vi.mock('../src/lib/ui/dom', async (original) => ({ ...(await original<object>()), ...page.dom }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({
  reserveHeight: () => undefined,
}));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value: string;
    constructor(root: unknown) {
      this.value = root === page.dom.$('#p-touch') ? 'forte' : 'auto';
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
      list(k: string) {
        return REGS.find((d) => d.k === k)?.list ?? [];
      }
    },
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** エントリポイントを読み込み、最初の計算が終わるまで進める */
async function load(): Promise<void> {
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
  await vi.advanceTimersByTimeAsync(400);
}

describe('段階のコマ', () => {
  it('番号・名前・長さのバー・長さを段階の順に並べる', async () => {
    await load();
    const html = page.dom.$('#frames').innerHTML;
    expect([...html.matchAll(/<b>(.*?)<\/b>/g)].map((m) => m[1])).toEqual([
      '静止',
      '加速',
      'レットオフ',
      '打弦',
      'チェック',
      '戻り',
      '静止',
    ]);
    const w = [...html.matchAll(/<i style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));
    expect(w).toHaveLength(7);
    for (const x of w) expect(x).toBeGreaterThanOrEqual(3);
    for (const x of w) expect(x).toBeLessThanOrEqual(100);
    /* いちばん長いのはチェック、いちばん短いのはレットオフ */
    expect(w.indexOf(Math.max(...w))).toBe(4);
    expect(w.indexOf(Math.min(...w))).toBe(2);
  });

  it('標準の整調では、Worker を使えなくても表の答え（どの打鍵でも正常）を出す', () => {
    expect(page.dom.$('#rg-st').dataset.s).toBe('0');
  });

  it('コマの高さは、段階の数と名前の長さによらない（下の図が動かない）', () => {
    const css = readFileSync(new URL('../src/tools/piano-action/style.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.fr \.pa-asv\{height:42px\}/);
    expect(css).toMatch(/\.fr \.pa-asv\{height:96px\}/);
    expect(css).toMatch(/\.fr b\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
  });
});

describe('段階の再生', () => {
  it('先頭から再生を始め、押した時刻より前のフレームが届いても、図の座標が数になる', async () => {
    await load();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    page.dom.$('#tp-home').fire('click');
    page.dom.$('#tp-pp').fire('click');
    expect(frames).toHaveLength(1);
    const fig = page.dom.$('#a-svg').firstElementChild;
    fig.innerHTML = '';
    frames[0](performance.now() - 7);
    expect(fig.innerHTML).toContain('rotate(');
    expect(fig.innerHTML).not.toContain('NaN');
  });
});

describe('整調の値を指したときの強調', () => {
  /** 値 k を指した図の、強調した部品・台・寸法の名前 */
  async function lit(k: RegId | null) {
    const { ActionFig } = await import('../src/tools/piano-action/fig');
    const { REG0, rigOf } = await import('../src/tools/piano-action/model');
    const g = { innerHTML: '' },
      top = { innerHTML: '' },
      lab = { innerHTML: '' };
    const svg = { setAttribute() {}, innerHTML: '', firstElementChild: g, lastElementChild: top };
    const fig = new ActionFig(svg as unknown as SVGSVGElement, lab as unknown as HTMLElement);
    fig.setRig(rigOf(REG0, Q_FIG), Q_FIG, REG0);
    fig.draw({ q: Q_FIG, focus: ['jack'], on: [], hl: 0, reg: k, push: false, vel: null, ripples: [] });
    return {
      parts: [...g.innerHTML.matchAll(/class="pa-pt (\w+) em/g)].map((m) => m[1]),
      fixed: [...g.innerHTML.matchAll(/class="pa-fx pa-hi"/g)].length,
      names: [...lab.innerHTML.matchAll(/<span class="[^"]*pa-hi"[^>]*>([^<\d]*)/g)].map((m) => m[1].trim()),
    };
  }
  it.each([
    ['dip', ['key'], 1, ['鍵の深さ']],
    ['blow', ['hammer'], 1, ['打弦距離']],
    ['letoff', ['jack'], 1, ['レットオフ', 'レットオフボタン']],
    ['drop', ['rep'], 1, ['ドロップ', 'ドロップねじ']],
    ['check', ['key'], 0, ['バックチェック', 'バック']],
    ['spring', ['rep'], 0, []],
  ] as [RegId, string[], number, string[]][])('%s', async (k, parts, fixed, names) => {
    expect(await lit(k)).toEqual({ parts, fixed, names });
  });
  it('指していなければ、段階の強調のまま', async () => {
    expect(await lit(null)).toEqual({ parts: ['jack'], fixed: 0, names: [] });
  });
});
