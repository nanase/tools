/**
 * ピアノのアクションの段階のコマ。エントリポイント（client.ts）と計算をそのまま読み込み、画面の部品だけを偽物にする
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
  vi.stubGlobal('devicePixelRatio', 1);
  /* 図は WebGL2 を使えない環境として進める */
  page.dom.$('#gl').getContext = () => null;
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
    expect(css).toMatch(/\.fr \.fth\{[^}]*width:100%;aspect-ratio:26\/19/);
    expect(css).toMatch(/\.fr b\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
  });
});

describe('段階の再生', () => {
  it('先頭から再生を始め、押した時刻より前のフレームが届いても、再生の位置が数になる', async () => {
    await load();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    page.dom.$('#tp-home').fire('click');
    page.dom.$('#tp-pp').fire('click');
    expect(frames.length).toBeGreaterThan(0);
    frames[0](performance.now() - 7);
    const at = Number.parseFloat(page.dom.$('#tp-fill').style.width);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThanOrEqual(100);
  });
});

describe('WebGL を使えないとき', () => {
  it('理由を図の所に出し、段階の再生と計算結果は使える', async () => {
    await load();
    expect(page.dom.$('#pa-msg').hidden).toBe(false);
    expect(page.dom.$('#frames').innerHTML).toContain('レットオフ');
    expect(page.dom.$('#o-v').innerHTML).toContain('m/s');
  });
});
