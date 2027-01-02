/**
 * WebGL を使うページのエントリポイント（client.ts）を読み込み、文脈を失ったときのメッセージと止め方を確認する。
 * 描画（render.ts の描画の部品）だけを偽物に替え、画面の部品は偽の要素（test/helpers/fake-page.ts）で受ける
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GL_LOST } from '../src/lib/gfx/context-loss';
import { glLines } from '../src/lib/gfx/gl-art';
import { type Fake, fakeElement } from './helpers/fake-element';
import type { fakeDom } from './helpers/fake-page';

/** ページごとの違い: 読み込む入口と、置き換える描画の部品、キャンバス・メッセージ・待ち・パネルのセレクタ */
interface Spec {
  name: string;
  client: string;
  render: string;
  cls: string;
  canvas: string;
  msg: string;
  busy: string;
  view: string;
  /** 描画の部品の ready を待つか（待たないページ — 準備を同期で終えるもの — は false） */
  async: boolean;
  /** 描いたとき（drawn になる）に呼ばれる部品の名前 */
  draw: string;
  /** 選択肢の群（Choice）の初めの値 */
  choices?: Record<string, string>;
  /** 描画の部品が持つプロパティと、戻り値のある呼び出し（既定は何もしない） */
  fields?: Record<string, unknown>;
  methods?: Record<string, () => unknown>;
  /** 準備を頼む呼び出しの名前（ready の代わりに、これの返す Promise を待つページ） */
  loads?: string;
  /** 描く部品を作れなくても、メッセージを出さずに 2D の円盤で代わるページ（文脈の喪失だけを知らせる） */
  silentNew?: boolean;
  /** 同じ部品の並び（惑星のセル）を持つページ */
  cells?: boolean;
  /** 線画を持たず、失ったあとも 2D のキャンバスへ写した絵を残すページ */
  mirror?: boolean;
  /** 偽の画面（大きさが 0）では描く区画ができず、失う前も描かないページ */
  noDraw?: boolean;
}

const SPECS: Spec[] = [
  {
    name: 'rolling-shutter',
    client: '../src/tools/rolling-shutter/client',
    render: '../src/tools/rolling-shutter/render',
    cls: 'RsRenderer',
    canvas: '#cv',
    msg: '#st-msg',
    busy: '#st-busy',
    view: '#st',
    async: true,
    draw: 'draw',
    choices: { '#p-sub': 'prop' },
  },
  {
    name: 'texture-filter',
    client: '../src/tools/texture-filter/client',
    render: '../src/tools/texture-filter/render',
    cls: 'DriveView',
    canvas: '#tf-cv',
    msg: '#tf-msg',
    busy: '#tf-busy',
    view: '#tf-view',
    async: true,
    draw: 'draw',
    loads: 'load',
    choices: { '#p-course': 'coast' },
    fields: { roadLevels: [] },
  },
  {
    name: 'raytracing',
    client: '../src/tools/raytracing/client',
    render: '../src/tools/raytracing/render',
    cls: 'PathRenderer',
    canvas: 'created',
    msg: '#st-msg',
    busy: '#st-busy',
    view: '#st',
    async: true,
    draw: 'step',
  },
  {
    name: 'normal-map',
    client: '../src/tools/normal-map/client',
    render: '../src/tools/normal-map/render',
    cls: 'PlateRenderer',
    canvas: '#nm-c0',
    msg: '#nm-msg',
    busy: '#nm-busy',
    view: '#nm-fig',
    async: true,
    draw: 'draw',
  },
  {
    name: 'shading',
    client: '../src/tools/shading/client',
    render: '../src/tools/shading/render',
    cls: 'ShadeRenderer',
    canvas: 'created',
    msg: '#st-msg',
    busy: '#sh-busy',
    view: '.sh-four',
    async: false,
    draw: 'draw',
    noDraw: true,
    choices: {
      '#p-shape': 'sphere',
      '#p-kind': 'dir',
      '#p-expo': 'q',
      '#p-norm': '1',
      '#p-scale': 'log',
      '#p-md': 'phong',
      '#p-set': 'mat',
      '#p-view': 'lob',
      '#p-ms': '1',
    },
  },
  {
    name: 'jupiter',
    client: '../src/tools/jupiter/client',
    render: '../src/lib/planet/render',
    cls: 'PlanetRenderer',
    canvas: '#pc',
    msg: '#v-msg',
    busy: '#v-busy',
    view: '#pview',
    async: false,
    draw: 'draw',
    methods: { load: () => new Promise(() => undefined) },
  },
  {
    name: 'saturn',
    client: '../src/tools/saturn/client',
    render: '../src/lib/planet/render',
    cls: 'PlanetRenderer',
    canvas: '#pc',
    msg: '#v-msg',
    busy: '#v-busy',
    view: '#pview',
    async: false,
    draw: 'draw',
    methods: { load: () => new Promise(() => undefined) },
    choices: {
      '#p-or': 'planet',
      '#p-nm': 'on',
      '#p-sh': 'on',
      '#p-tz': 'jst',
      '#p-wr': '1',
      '#p-ts': '2025',
      '#p-tr': 'near',
    },
  },
  {
    name: 'moon',
    client: '../src/tools/moon/client',
    render: '../src/tools/moon/render',
    cls: 'MoonRenderer',
    canvas: '#mc',
    msg: '#v-msg',
    busy: '#v-busy',
    view: '#mview',
    async: false,
    draw: 'draw',
    methods: { load: () => new Promise(() => undefined) },
  },
  {
    name: 'solar',
    mirror: true,
    client: '../src/tools/solar/client',
    render: '../src/lib/planet/render',
    cls: 'PlanetRenderer',
    canvas: 'created',
    msg: '#ss-msg',
    busy: '#ss-busy',
    view: '.ss-view',
    async: false,
    draw: 'icon',
    silentNew: true,
    cells: true,
    fields: { gl: { isContextLost: () => h.glLost } },
    methods: { texture: () => new Promise(() => undefined) },
  },
];

const h = vi.hoisted(() => ({
  /** 描画の部品の準備を同期に失敗させる */
  throwNew: null as null | Error,
  /** document.createElement で作られた偽の要素（WebGL のキャンバスを画面に置かないページ） */
  created: [] as unknown[],
  dom: null as null | ReturnType<typeof fakeDom>,
  made: [] as { settle: { ok: () => void; ng: (e: unknown) => void }; calls: string[] }[],
  /** 偽の描画の部品の名前（draw など）を、描いたとして数える */
  drawName: 'draw',
  /** 描く部品の WebGL の文脈が、失われているか（失ったことを受ける前に聞く isContextLost） */
  glLost: false,
}));

/** 呼んでも、new しても、偽の要素が返る部品 */
const stub = (): unknown =>
  new Proxy(class {}, {
    apply: () => fakeElement(),
    construct: () => fakeElement() as object,
    get: (_, k) => (k === 'then' ? undefined : fakeElement()),
  });
/** 元のモジュールと同じ名前の部品を、すべて偽物にしたモジュール */
const anything = async (orig: () => Promise<Record<string, unknown>>) =>
  Object.fromEntries(Object.keys(await orig()).map((k) => [k, stub()]));
/** 画面の部品として偽物にするモジュール（lib/ui の部品・音・ファイル入力・キャンバスの大きさ） */
const UI = [
  'ui/store',
  'ui/stored',
  'ui/toggle',
  'ui/fullscreen',
  'ui/keep-height',
  'ui/reset',
  'ui/device',
  'ui/motion',
  'imgfmt/file',
  'acoustics/engine/audio',
  'gfx/canvas',
];

const flush = () => new Promise((r) => setTimeout(r, 0));

async function openPage(s: Spec, fail: Error | null = null) {
  vi.resetModules();
  h.made.length = 0;
  h.throwNew = fail;
  h.glLost = false;
  h.created.length = 0;
  h.drawName = s.draw;
  h.dom = (await import('./helpers/fake-page')).fakeDom();
  const dom = h.dom;
  /* 7 惑星のセルのように、同じ部品が並ぶページは、同じ種類の部品の一覧に偽の要素を 9 つ返す */
  if (s.cells) (dom as { $$: () => Fake[] }).$$ = () => Array.from({ length: 9 }, () => fakeElement());
  vi.doMock('../src/lib/ui/dom', async (orig) => ({ ...(await anything(orig)), ...dom, esc: (x: string) => x }));
  vi.doMock('../src/lib/ui/choice', () => ({
    Choice: class {
      value: string;
      constructor(root: { sel: string }) {
        this.value = s.choices?.[root.sel] ?? '';
        // biome-ignore lint/correctness/noConstructorReturn: 知らない名前の呼び出しを受ける偽物にする
        return new Proxy(this, {
          get: (t, k) => (k in t ? (t as never)[k] : typeof k === 'symbol' ? undefined : () => undefined),
        });
      }
    },
  }));
  vi.doMock('../src/lib/ui/param', () => ({
    ParamGroup: class {
      private v: Record<string, number>;
      constructor(defs: { k: string; v: number }[]) {
        this.v = Object.fromEntries(defs.map((d) => [d.k, d.v]));
        // biome-ignore lint/correctness/noConstructorReturn: 知らない名前の呼び出しを受ける偽物にする
        return new Proxy(this, {
          get: (t, k) => (k in t ? (t as never)[k] : typeof k === 'symbol' ? undefined : () => undefined),
        });
      }
      values = () => ({ ...this.v });
      get = (k: string) => this.v[k];
    },
  }));
  for (const m of UI) vi.doMock(`../src/lib/${m}`, (orig) => anything(orig));
  /* 更新の頼み（requestAnimationFrame）ごとに 1 回だけ進める、frameLoop の簡単な代わり */
  vi.doMock('../src/lib/ui/frame-loop', () => ({
    frameLoop: (step: (dt: number, now: number) => boolean | undefined) => {
      let raf = 0;
      const start = (): void => {
        if (!raf)
          raf = requestAnimationFrame(() => {
            raf = 0;
            if (step(0.016, 16) !== false) start();
          });
      };
      return {
        start,
        rebase: () => undefined,
        resume: () => {
          start();
          return true;
        },
        reset: () => undefined,
        cancel: () => {
          cancelAnimationFrame(raf);
          raf = 0;
        },
      };
    },
  }));
  vi.doMock('../src/lib/page/tool-page', () => ({ addTip: () => undefined, initToolPage: () => undefined }));
  vi.doMock(s.render, async (orig) => ({
    ...(await orig<object>()),
    [s.cls]: class {
      ready: Promise<void>;
      calls: string[] = [];
      constructor() {
        if (h.throwNew) throw h.throwNew;
        let settle!: { ok: () => void; ng: (e: unknown) => void };
        this.ready = new Promise((ok, ng) => {
          settle = { ok: () => ok(), ng };
        });
        h.made.push({ settle, calls: this.calls });
        // biome-ignore lint/correctness/noConstructorReturn: 知らない名前の呼び出しを受ける偽物にする
        return new Proxy(this, {
          get: (t, k) => {
            if (k in t) return (t as never)[k];
            if (typeof k === 'symbol') return undefined;
            if (k === s.loads) return () => t.ready.then(() => true);
            if (s.fields && k in s.fields) return s.fields[k];
            const m = s.methods?.[String(k)];
            return (..._a: unknown[]) => {
              t.calls.push(String(k));
              return m?.();
            };
          },
        });
      }
    },
  }));
  let tick: (() => void) | null = null;
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    tick = f;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    tick = null;
  });
  for (const name of ['ResizeObserver', 'IntersectionObserver', 'MutationObserver'])
    vi.stubGlobal(
      name,
      class {
        observe() {}
      },
    );
  for (const name of ['addEventListener', 'removeEventListener']) vi.stubGlobal(name, () => undefined);
  vi.stubGlobal(
    'Worker',
    class {
      postMessage() {}
    },
  );
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal('document', {
    hidden: false,
    addEventListener: () => undefined,
    querySelector: () => fakeElement(),
    getElementById: () => fakeElement(),
    querySelectorAll: () => [],
    createElement: () => {
      const e = fakeElement();
      h.created.push(e);
      return e;
    },
  });
  await import(s.client);
  /* 入口が読み込んだものと同じクラス（resetModules のあとに読む） */
  const { ContextLostError } = await import('../src/lib/gfx/gl-program');
  const el = (sel: string) => dom.$(sel);
  const canvas = () => (s.canvas === 'created' ? (h.created[0] as ReturnType<typeof fakeElement>) : el(s.canvas));
  const classes = new Set<string>();
  el(s.view).classList = {
    add: (c: string) => classes.add(c),
    remove: (c: string) => classes.delete(c),
    toggle: (c: string, on?: boolean) => (on === false ? classes.delete(c) : classes.add(c)),
    contains: (c: string) => classes.has(c),
  };
  return {
    lostError: () => new ContextLostError(),
    classes,
    msg: () => el(s.msg),
    busy: () => el(s.busy),
    step: () => {
      const f = tick;
      tick = null;
      f?.();
      return !!f;
    },
    lose: () => {
      let prevented = false;
      canvas().fire('webglcontextlost', { preventDefault: () => (prevented = true) });
      return prevented;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  /* ページのエントリポイントが設定したタイマ（setTimeout）は、テストの後にも動く。そのとき落ちないよう、何を読んでも通るモックを残す */
  vi.stubGlobal('document', fakeElement());
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.doUnmock('../src/lib/ui/dom');
});

describe.each(SPECS)('$name の文脈の喪失', (s) => {
  it('失ったら、preventDefault して、メッセージを出して待ちの表示を消す', async () => {
    const p = await openPage(s);
    h.made[0].settle.ok();
    await flush();
    expect(p.lose()).toBe(true);
    expect(p.msg().hidden).toBe(false);
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
    expect(p.busy().hidden).toBe(true);
  });

  it('映像を 1 度も出さないうちに失ったら、描いていないキャンバスが白く出ないように隠す', async () => {
    const p = await openPage(s);
    p.lose();
    expect(p.classes.has('nogl')).toBe(true);
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });

  it.skipIf(s.mirror)('映像を出したあとに失っても、空になったキャンバスを隠して線画に替える', async () => {
    const p = await openPage(s);
    h.made[0].settle.ok();
    await flush();
    for (let i = 0; i < 3; i++) p.step();
    p.lose();
    expect(p.classes.has('nogl')).toBe(true);
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });

  it('失ったら、そのあとの更新で描かない', async () => {
    const p = await openPage(s);
    h.made[0].settle.ok();
    await flush();
    /* 失う前は描く（このあと描かないことが、描けない状態の見かけではないと分かる） */
    for (let i = 0; i < 3; i++) p.step();
    if (!s.noDraw) expect(h.made[0].calls).toContain(s.draw);
    p.lose();
    h.made[0].calls.length = 0;
    for (let i = 0; i < 3; i++) p.step();
    expect(h.made[0].calls.filter((c) => c === s.draw)).toEqual([]);
  });

  it.skipIf(s.silentNew)('描く部品を作れなかった理由は、WebGL2 が使えない知らせにする', async () => {
    const p = await openPage(s, new Error('webgl2'));
    expect(p.msg().hidden).toBe(false);
    expect(p.msg().textContent).not.toBe(glLines(GL_LOST));
    expect(p.busy().hidden).toBe(true);
  });

  it('描く部品を作れなかったあとに文脈の喪失が届いたら、文脈の喪失のメッセージにする（準備の途中に失ったとき）', async () => {
    const p = await openPage(s, new Error('shader'));
    p.lose();
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });
});

describe.each(SPECS.filter((s) => s.async))('$name の準備の結果', (s) => {
  it('準備の途中に失ったら、準備が終わっても描き始めない', async () => {
    const p = await openPage(s);
    p.lose();
    h.made[0].settle.ok();
    await flush();
    for (let i = 0; i < 3; i++) p.step();
    expect(h.made[0].calls.filter((c) => c === s.draw)).toEqual([]);
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });

  it('準備の失敗として文脈の喪失が届いても、同じメッセージにする', async () => {
    const p = await openPage(s);
    h.made[0].settle.ng(p.lostError());
    await flush();
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });

  it('失ったあとに別の失敗が届いても、読み込み直しの頼みを消さない', async () => {
    const p = await openPage(s);
    p.lose();
    h.made[0].settle.ng(new Error('link log'));
    await flush();
    expect(p.msg().textContent).toBe(glLines(GL_LOST));
  });

  it('文脈の喪失ではない準備の失敗は、WebGL2 が使えないメッセージにする', async () => {
    const p = await openPage(s);
    h.made[0].settle.ng(new Error('webgl2'));
    await flush();
    expect(p.msg().hidden).toBe(false);
    expect(p.msg().textContent).not.toBe(glLines(GL_LOST));
    expect(p.busy().hidden).toBe(true);
  });
});

describe('solar の惑星の絵', () => {
  const solar = SPECS.find((s) => s.name === 'solar') as Spec;

  it('失ったことを受ける前でも、文脈が失われていたら描き直さない（止まった最後の絵を空にしない）', async () => {
    const p = await openPage(solar);
    h.made[0].settle.ok();
    await flush();
    for (let i = 0; i < 3; i++) p.step();
    expect(h.made[0].calls).toContain('icon');
    h.made[0].calls.length = 0;
    h.glLost = true;
    for (let i = 0; i < 3; i++) p.step();
    expect(h.made[0].calls.filter((c) => c === 'icon')).toEqual([]);
  });

  it('失ったあとは、2D の円盤に切り替えず、描くのをやめる（止まった最後の絵が残る）', async () => {
    const p = await openPage(solar);
    h.made[0].settle.ok();
    await flush();
    for (let i = 0; i < 3; i++) p.step();
    /* 円盤を描くときは、2D の文脈を取る */
    const getContext = vi.fn();
    const cell = h.dom?.$('canvas') as Fake;
    cell.getContext = getContext;
    h.made[0].calls.length = 0;
    p.lose();
    for (let i = 0; i < 3; i++) p.step();
    expect(getContext).not.toHaveBeenCalled();
    expect(h.made[0].calls.filter((c) => c === 'icon')).toEqual([]);
  });
});
