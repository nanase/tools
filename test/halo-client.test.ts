/**
 * ハロのページの、空の映像の準備と文脈の喪失。ページのエントリポイント（client.ts）はそのまま読み込み、
 * 描画（HaloRenderer）・入力の部品・画面の部品だけを偽物に替える
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GL_LOST } from '../src/lib/gfx/context-loss';
import { glLines } from '../src/lib/gfx/gl-art';
import { ContextLostError } from '../src/lib/gfx/gl-program';
import type { Fake } from './helpers/fake-element';
import { fakeElement } from './helpers/fake-element';
import type { fakeDom } from './helpers/fake-page';

const h = vi.hoisted(() => ({
  dom: null as null | ReturnType<typeof fakeDom>,
  /** 選択肢の行ごとの、選んだときの処理 */
  picks: new Map<string, (v: string) => void>(),
  /** 「設定と結果」で切り替える内容 */
  tabs: [] as { dataset: { tab: string }; off: boolean; classList: { toggle: (c: string, on: boolean) => void } }[],
  /** 「写真と比べる」を描き直した回数 */
  compared: 0,
  /** 映像を描いたときの、地平線の下を海にするか */
  seas: [] as boolean[],
  /** 作った HaloRenderer と、その ready を決める手段 */
  made: [] as { settle: { ok: () => void; ng: (e: Error) => void }; calls: string[] }[],
}));

vi.mock('../src/lib/ui/dom', async () => {
  h.dom = (await import('./helpers/fake-page')).fakeDom();
  return { ...h.dom, $$: (s: string) => (s === '[data-tab]' ? h.tabs : []), esc: (s: string) => s };
});
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/fullscreen', () => ({ initFullscreen: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/reset', () => ({ addRow: () => undefined, mark: () => undefined }));
vi.mock('../src/lib/ui/store', () => ({ store: () => undefined, forget: () => undefined, stored: () => undefined }));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    root = fakeElement();
    value: string;
    constructor(root: { sel: string }, f: (v: string) => void) {
      h.picks.set(root.sel, (v) => {
        this.value = v;
        f(v);
      });
      const first: Record<string, string> = {
        '#p-src': 'sun',
        '#p-mode': 'photo',
        '#p-mode2': 'photo',
        '#p-proj': 'fish',
        '#p-names': 'off',
        '#p-gnd': 'snow',
        '#p-hsel': '22',
        '#p-tab': 'ray',
      };
      this.value = first[root.sel] ?? '';
    }
    set(v: string) {
      this.value = v;
    }
  },
}));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    private v: Record<string, number>;
    constructor(defs: { k: string; v: number }[]) {
      this.v = Object.fromEntries(defs.map((d) => [d.k, d.v]));
    }
    get = (k: string) => this.v[k];
    on = () => undefined;
    update = () => undefined;
    set = () => undefined;
    setOff = () => undefined;
  },
}));
vi.mock('../src/tools/halo/compare', () => ({
  initCompare: () => () => {
    h.compared++;
  },
}));
vi.mock('../src/tools/halo/render', () => ({
  HaloRenderer: class {
    rays = 0;
    maxRays = 1e9;
    float32 = true;
    ready: Promise<void>;
    private calls: string[];
    constructor() {
      let settle!: { ok: () => void; ng: (e: Error) => void };
      this.ready = new Promise((ok, ng) => {
        settle = { ok, ng };
      });
      this.calls = [];
      h.made.push({ settle, calls: this.calls });
    }
    setSource() {}
    setCrystals() {}
    setCloud() {}
    traceRays(n: number) {
      this.calls.push('trace');
      this.rays += n;
    }
    finish() {}
    draw(v: { sea: boolean }) {
      this.calls.push('draw');
      h.seas.push(v.sea);
    }
  },
}));

const flush = () => new Promise((r) => setTimeout(r, 0));

/** ページを開き、画面の更新を 1 回進める手段と、キャンバスが文脈を失ったことを知らせる手段を返す */
async function openPage() {
  vi.resetModules();
  let tick: (() => void) | null = null;
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    tick = f;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    tick = null;
  });
  for (const name of ['ResizeObserver', 'IntersectionObserver'])
    vi.stubGlobal(
      name,
      class {
        observe() {}
      },
    );
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined, createElement: () => fakeElement() });
  await import('../src/tools/halo/client');
  const dom = h.dom as NonNullable<typeof h.dom>;
  const el = (s: string): Fake => dom.$(s);
  const classes = new Set<string>();
  el('#hv').classList = { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) };
  return {
    nogl: () => classes.has('nogl'),
    msg: () => el('#hv-msg'),
    busy: () => el('#hv-busy'),
    /** 画面の更新を 1 回進める（次の更新が頼まれていなければ false） */
    step: () => {
      const f = tick;
      tick = null;
      f?.();
      return !!f;
    },
    pending: () => tick !== null,
    lose: () => {
      let prevented = false;
      el('#hvc').fire('webglcontextlost', { preventDefault: () => (prevented = true) });
      return prevented;
    },
  };
}

beforeEach(() => {
  h.made.length = 0;
  h.seas.length = 0;
  h.compared = 0;
  h.tabs = ['ray', 'cry', 'cloud', 'view', 'out'].map((tab) => {
    const t = {
      dataset: { tab },
      off: tab !== 'ray',
      classList: {
        toggle: (c: string, on: boolean) => {
          if (c === 'hl-off') t.off = on;
        },
      },
    };
    return t;
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('地面の切り替え', () => {
  it('はじめは雪原で、選ぶと空の映像と写真の欄を描き直す', async () => {
    const p = await openPage();
    h.made[0].settle.ok();
    await flush();
    p.step();
    expect(h.seas.at(-1)).toBe(false);
    expect(h.compared).toBe(0);
    h.picks.get('#p-gnd')?.('sea');
    p.step();
    expect(h.seas.at(-1)).toBe(true);
    expect(h.compared).toBe(1);
  });
});

describe('設定と結果の切り替え', () => {
  it('選んだ内容だけを出す', async () => {
    await openPage();
    h.picks.get('#p-tab')?.('cloud');
    expect(h.tabs.filter((t) => !t.off).map((t) => t.dataset.tab)).toEqual(['cloud']);
    h.picks.get('#p-tab')?.('ray');
    expect(h.tabs.filter((t) => !t.off).map((t) => t.dataset.tab)).toEqual(['ray']);
  });
});

describe('空の映像の準備の後に文脈を失ったとき', () => {
  it('描くのをやめ、理由を出す', async () => {
    const p = await openPage();
    h.made[0].settle.ok();
    await flush();
    p.step();
    expect(h.made[0].calls).toContain('trace');
    expect(h.made[0].calls).toContain('draw');
    h.made[0].calls.length = 0;
    expect(p.lose()).toBe(true);
    expect(p.msg().hidden).toBe(false);
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
    /* 失ったあとの更新で、光線をためたり描いたりしない */
    for (let i = 0; i < 3; i++) p.step();
    expect(h.made[0].calls).toEqual([]);
  });

  it('続けて光線をためる更新を頼み続けない', async () => {
    const p = await openPage();
    h.made[0].settle.ok();
    await flush();
    p.step();
    p.lose();
    p.step();
    expect(p.pending()).toBe(false);
  });

  it('準備の途中に失ったら、準備が終わっても描き始めず、待ちの表示を消す', async () => {
    const p = await openPage();
    p.lose();
    expect(p.busy().hidden).toBe(true);
    h.made[0].settle.ok();
    await flush();
    for (let i = 0; i < 3; i++) p.step();
    expect(h.made[0].calls).toEqual([]);
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });

  it('準備の途中に失ったら、描いていないキャンバスが白く出ないように隠す（準備の失敗としても届く）', async () => {
    const p = await openPage();
    p.lose();
    expect(p.nogl()).toBe(true);
    h.made[0].settle.ng(new ContextLostError());
    await flush();
    expect(p.nogl()).toBe(true);
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });

  it('準備が終わっても 1 度も描かないうちに失ったら、キャンバスを隠す', async () => {
    const p = await openPage();
    h.made[0].settle.ok();
    await flush();
    p.lose();
    expect(p.nogl()).toBe(true);
  });

  it('映像を出したあとに失っても、空になったキャンバスを隠して線画に替える', async () => {
    const p = await openPage();
    h.made[0].settle.ok();
    await flush();
    p.step();
    expect(h.made[0].calls).toContain('draw');
    p.lose();
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
    expect(p.nogl()).toBe(true);
  });

  it('失ったあとに別の失敗が届いても、読み込み直しの頼みを消さない', async () => {
    const p = await openPage();
    p.lose();
    h.made[0].settle.ng(new Error('link log'));
    await flush();
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });
});

describe('空の映像の準備の失敗', () => {
  it('理由を出し、待ちの表示を消す', async () => {
    const p = await openPage();
    h.made[0].settle.ng(new Error('link log'));
    await flush();
    expect(p.msg().textContent).toBe('空を準備できませんでした（Error: link log）。');
    expect(p.busy().hidden).toBe(true);
  });
});
