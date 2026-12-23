/**
 * 写真と比べる欄の、計算した空の準備。描画（HaloRenderer）は偽物に替え、準備が終わる前・失敗したときの動きを見る。
 * 画面の部品は lib/ui/dom の偽物で置く
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GL_LOST } from '../src/lib/gfx/context-loss';
import { PHOTOS } from '../src/tools/halo/photos';
import type { Fake } from './helpers/fake-element';
import type { fakeDom } from './helpers/fake-page';

const h = vi.hoisted(() => ({
  dom: null as null | ReturnType<typeof fakeDom>,
  /** 作った HaloRenderer と、その ready を決める手段、呼ばれた描画の関数 */
  made: [] as { settle: { ok: () => void; ng: (e: Error) => void } }[],
  calls: [] as string[],
  /** 次に作るとき、コンストラクタで投げるもの */
  throwOnNew: null as Error | null,
}));

vi.mock('../src/lib/ui/dom', async () => {
  h.dom = (await import('./helpers/fake-page')).fakeDom();
  return { ...h.dom, esc: (s: string) => s };
});
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/store', () => ({ store: () => undefined, stored: () => undefined }));
vi.mock('../src/tools/halo/render', () => ({
  HaloRenderer: class {
    rays = 0;
    ready: Promise<void>;
    constructor() {
      if (h.throwOnNew) throw h.throwOnNew;
      let settle!: { ok: () => void; ng: (e: Error) => void };
      this.ready = new Promise((ok, ng) => {
        settle = { ok, ng };
      });
      h.made.push({ settle });
    }
    setSource() {
      h.calls.push('setSource');
    }
    setCrystals() {
      h.calls.push('setCrystals');
    }
    setCloud() {
      h.calls.push('setCloud');
    }
  },
}));

const flush = () => new Promise((r) => setTimeout(r, 0));

/** 欄を作り、開く操作と写真を選ぶ操作を返す */
async function setup() {
  vi.resetModules();
  const { initCompare } = await import('../src/tools/halo/compare');
  const dom = h.dom as NonNullable<typeof h.dom>;
  const det = dom.$('#details') as Fake;
  dom.$('#phs').closest = () => det;
  initCompare(() => false);
  return {
    scap: () => String(dom.$('#ph-scap').textContent),
    /** キャンバスが文脈を失ったことを知らせ、既定の動作を止めたかを返す */
    lose: () => {
      let prevented = false;
      dom.$('#ph-sim').fire('webglcontextlost', { preventDefault: () => (prevented = true) });
      return prevented;
    },
    open: () => {
      det.open = true;
      det.fire('toggle');
    },
    pick: (i: number) =>
      dom.$('#phs').fire('click', { target: { closest: () => ({ dataset: { id: PHOTOS[i].id } }) } }),
  };
}

beforeEach(() => {
  h.made.length = 0;
  h.calls.length = 0;
  h.throwOnNew = null;
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('計算した空の準備', () => {
  it('準備が終わるまでは、光源や結晶を渡さない', async () => {
    const p = await setup();
    p.open();
    p.pick(1);
    await flush();
    expect(h.made).toHaveLength(1);
    expect(h.calls).toEqual([]);
    h.made[0].settle.ok();
    await flush();
    expect(h.calls).toEqual(['setSource', 'setCrystals', 'setCloud']);
  });

  it('準備を待つ間に開き直しても、描画を 1 つしか作らない', async () => {
    const p = await setup();
    p.open();
    p.open();
    expect(h.made).toHaveLength(1);
  });

  it('準備に失敗したら理由を出し、写真を替えても消さない', async () => {
    const p = await setup();
    p.open();
    h.made[0].settle.ng(new Error('link log'));
    await flush();
    expect(p.scap()).toBe('計算した空を描く準備ができませんでした（Error: link log）');
    p.pick(1);
    p.open();
    expect(p.scap()).toContain('準備ができませんでした');
    expect(h.made).toHaveLength(1);
    expect(h.calls).toEqual([]);
  });

  it('コンパイルの記録に float の語があっても、WebGL2 の未対応とは言わない', async () => {
    const p = await setup();
    p.open();
    h.made[0].settle.ng(new Error("0:3: 'float' : precision qualifier"));
    await flush();
    expect(p.scap()).toContain('準備ができませんでした');
    expect(p.scap()).not.toContain('WebGL2');
  });

  it('WebGL2 が使えないときはその旨を出し、写真を替えても消さない', async () => {
    h.throwOnNew = new Error('webgl2');
    const p = await setup();
    p.open();
    expect(p.scap()).toContain('WebGL2');
    p.pick(1);
    expect(p.scap()).toContain('WebGL2');
  });

  it('準備の途中に文脈を失ったら、失ったと分かる知らせを出す', async () => {
    const p = await setup();
    /* setup が読み込み直すので、見分けに使うクラスも読み込み後のものを使う */
    const { ContextLostError } = await import('../src/lib/gfx/gl-program');
    p.open();
    h.made[0].settle.ng(new ContextLostError());
    await flush();
    expect(p.scap()).toBe(GL_LOST);
  });
});

describe('準備の後の文脈の喪失', () => {
  it('失ったら理由を出して描くのをやめ、写真を替えても消さない', async () => {
    const p = await setup();
    p.open();
    h.made[0].settle.ok();
    await flush();
    h.calls.length = 0;
    expect(p.lose()).toBe(true);
    expect(p.scap()).toBe(GL_LOST);
    p.pick(1);
    expect(p.scap()).toBe(GL_LOST);
    expect(h.calls).toEqual([]);
  });

  it('準備が終わる前に失っていたら、終わっても描き始めない', async () => {
    const p = await setup();
    p.open();
    p.lose();
    h.made[0].settle.ok();
    await flush();
    expect(p.scap()).toBe(GL_LOST);
    expect(h.calls).toEqual([]);
  });

  it('失ったあとに別の失敗が届いても、読み込み直しの頼みを消さない', async () => {
    const p = await setup();
    p.open();
    p.lose();
    h.made[0].settle.ng(new Error('link log'));
    await flush();
    expect(p.scap()).toBe(GL_LOST);
  });
});
