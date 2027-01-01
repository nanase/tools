/**
 * ドラムセットのページの操作。キーの判定と、ビート・フィル・ペダルで設定と URL が変わらないことを確認する。
 * エントリポイント（client.ts）と保存（lib/ui/store.ts）はそのまま読み込み、画面の部品・図・音だけを偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Key } from '../src/tools/drum-kit/keys';
import type { Fake } from './helpers/fake-element';
import { fakeDom } from './helpers/fake-page';

/** キーの出来事。target と preventDefault の結果を読めるようにする */
class KeyEv extends Event {
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey = false;
  readonly altKey = false;
  constructor(
    type: string,
    code: string,
    o: { key?: string; repeat?: boolean; ctrlKey?: boolean; target?: object } = {},
  ) {
    super(type, { cancelable: true });
    this.code = code;
    this.key = o.key ?? code;
    this.repeat = !!o.repeat;
    this.ctrlKey = !!o.ctrlKey;
    Object.defineProperty(this, 'target', { value: o.target ?? body });
  }
}
/** 要素の代わり。within は、中にあるとみなすセレクタ */
const node = (within = '') => ({ closest: (s: string) => (within && s.includes(within) ? {} : null) });
const body = node(),
  button = node(),
  list = node(),
  input = node('input');

describe('キーの判定', () => {
  let win: EventTarget,
    log: string[] = [];
  beforeEach(async () => {
    vi.resetModules();
    const { bindKeys } = await import('../src/tools/drum-kit/input');
    win = new EventTarget();
    log = [];
    bindKeys(
      win,
      {
        hit: (q: Key) => log.push(q.name),
        press: (k) => log.push(`press ${k}`),
        release: (k) => log.push(`release ${k}`),
        fill: () => log.push('fill'),
        fills: () => true,
        show: () => undefined,
      },
      (t) => (t as object) === body,
      (t) => (t as object) === list,
    );
  });
  const down = (code: string, o = {}): KeyEv => {
    const e = new KeyEv('keydown', code, o);
    win.dispatchEvent(e);
    return e;
  };
  const up = (code: string, o = {}): KeyEv => {
    const e = new KeyEv('keyup', code, o);
    win.dispatchEvent(e);
    return e;
  };

  it('キーの位置で判定するので、日本語入力がオンでも鳴る', () => {
    down('KeyG', { key: 'Process' });
    down('KeyH', { key: 'く' });
    expect(log).toEqual(['G', 'H']);
  });
  it('同時に押したキーは、どれも 1 回ずつ鳴る', () => {
    for (const k of ['KeyS', 'KeyV', 'Space']) down(k);
    for (const k of ['KeyS', 'KeyV', 'Space']) down(k, { repeat: true });
    expect(log).toEqual(['S', 'V', 'Space']);
  });
  it('スペースキーはページを動かさず、マウスで押したボタンに残ったフォーカスにも使わない', () => {
    expect(down('Space').defaultPrevented).toBe(true);
    win.dispatchEvent(new Event('pointerdown'));
    expect(down('Space', { target: button }).defaultPrevented).toBe(true);
    expect(up('Space', { target: button }).defaultPrevented).toBe(true);
    expect(log.filter((x) => x === 'Space')).toHaveLength(2);
  });
  it('Tab キーで移ったボタンでは、スペースキーと Enter キーをボタンの操作に使い、ほかのキーは演奏に使う', () => {
    down('Tab', { key: 'Tab' });
    for (const k of ['Space', 'Enter']) {
      expect(down(k, { target: button }).defaultPrevented).toBe(false);
      expect(up(k, { target: button }).defaultPrevented).toBe(false);
    }
    expect(log.filter((x) => !x.startsWith('release'))).toEqual([]);
    down('KeyM', { target: button });
    down('KeyM', { target: list });
    expect(log.filter((x) => x === 'M')).toHaveLength(1);
    down('Space');
    expect(log.at(-1)).toBe('Space');
  });
  it('文字を入力する欄と、Ctrl キーとの組み合わせでは鳴らさない', () => {
    expect(down('Space', { target: input }).defaultPrevented).toBe(false);
    expect(down('KeyC', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(log).toEqual([]);
  });
  it('ペダルは、離したときとページを離れたときに戻る', () => {
    down('KeyZ');
    up('KeyZ');
    down('KeyZ');
    win.dispatchEvent(new Event('blur'));
    expect(log).toEqual(['press KeyZ', 'release KeyZ', 'press KeyZ', 'release KeyZ']);
  });
});

/* ---------- ページ全体 ---------- */
const PATH = 'settings:/tools/drum-kit/';
interface Row {
  value: string;
  sets: string[];
  change: (v: string) => void;
}
const shared = vi.hoisted(() => ({
  hits: [] as { id: string; v: number; at?: number }[],
  rows: new Map<string, Row>(),
  views: [] as { open: number }[],
  cuts: [] as (string | undefined)[],
  tunes: null as null | { set: (k: string, x: number) => void },
  /** 音の準備が終わるまでの時間 [ms] */
  wait: 0,
}));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/gfx/context-loss', () => ({ watchGLLoss: () => ({ lost: false, fail: () => undefined }) }));
vi.mock('../src/lib/music/auto-pause', () => ({ autoPause: () => undefined, lookahead: (s: number) => s }));
vi.mock('../src/lib/ui/frame-loop', () => ({ frameLoop: () => ({ resume: () => undefined }) }));
vi.mock('../src/lib/ui/motion', () => ({ RM: { matches: false } }));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    readonly v: Record<string, number>;
    constructor(
      defs: { k: string; v: number }[],
      readonly f: (v: Record<string, number>, k?: string) => void,
    ) {
      this.v = Object.fromEntries(defs.map((d) => [d.k, d.v]));
      if (defs.length > 1) shared.tunes = this;
      f(this.v);
    }
    values = () => this.v;
    get = (k: string) => this.v[k];
    set(k: string, x: number): void {
      this.v[k] = x;
      this.f(this.v, k);
    }
    setOff = () => undefined;
  },
}));
vi.mock('../src/tools/drum-kit/sound', async (orig) => ({
  ...(await orig<object>()),
  KitSound: class {
    get now() {
      return performance.now() / 1000;
    }
    start(): void {}
    cut(own?: string): void {
      shared.cuts.push(own);
    }
    damp(): void {}
    vol(): void {}
    restore(): void {}
    retune = async () => true;
    prepare = () => undefined;
    ready = () => new Promise((ok) => setTimeout(() => ok({}), shared.wait));
    hit(id: string, _r: number, v: number, at?: number): boolean {
      shared.hits.push({ id, v, at });
      return true;
    }
  },
}));
vi.mock('../src/tools/drum-kit/view', () => ({
  SLOW: 260,
  holeOf: () => 0,
  KitView: class {
    open = 0;
    cam = { vp: [], w: 1, h: 1 };
    rods = [];
    slow = null;
    zoom = 0;
    constructor() {
      shared.views.push(this);
    }
    init = async () => undefined;
    strike(): void {}
    cut(): void {}
    leave(): void {}
    pick = () => null;
    onPedal = () => true;
  },
}));

describe('ページの操作', () => {
  let el: (s: string) => Fake,
    win: EventTarget,
    saved: Map<string, string>,
    urls = 0;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    shared.hits.length = 0;
    shared.rows.clear();
    shared.views.length = 0;
    shared.cuts.length = 0;
    shared.wait = 0;
    saved = new Map();
    urls = 0;
    win = new EventTarget();
    const dom = fakeDom();
    el = dom.$;
    vi.doMock('../src/lib/ui/dom', () => ({ ...dom, svgEl: () => el('line') }));
    /* 選んだ値を保存し、外から変えた値を記録する Choice */
    vi.doMock('../src/lib/ui/choice', async () => {
      const { store } = await import('../src/lib/ui/store');
      return {
        Choice: class {
          value = '';
          sets: string[] = [];
          constructor(
            root: { sel: string },
            readonly onChange: (v: string) => void,
          ) {
            shared.rows.set(root.sel, this);
          }
          change(v: string): void {
            this.value = v;
            store(`c:${this.sets.length}`, v);
            this.onChange(v);
          }
          set(v: string): void {
            this.sets.push(v);
          }
          choose(v: string): void {
            this.sets.push(v);
          }
          reset(): void {
            if (this.value) this.change('1');
          }
        },
      };
    });
    vi.stubGlobal('window', win);
    vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
    vi.stubGlobal('document', { hidden: false, body, createElement: () => el('i') });
    vi.stubGlobal('location', { pathname: '/tools/drum-kit/', href: 'https://example.com/tools/drum-kit/' });
    vi.stubGlobal('history', { replaceState: () => urls++, pushState: () => urls++ });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => saved.set(k, v),
      removeItem: (k: string) => saved.delete(k),
    });
    for (const k of ['ResizeObserver', 'IntersectionObserver'])
      vi.stubGlobal(
        k,
        class {
          observe(): void {}
        },
      );
    await import('../src/tools/drum-kit/client');
    await vi.advanceTimersByTimeAsync(10);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const key = (type: 'keydown' | 'keyup', code: string): void => {
    win.dispatchEvent(new KeyEv(type, code));
  };
  const row = (k: string): Row => {
    const r = shared.rows.get(k);
    if (!r) throw new Error(k);
    return r;
  };
  const view = () => shared.views[0];
  /** 「ビート」のボタンの状態 */
  const lit = (): string => el('#drm-play').now ?? 'false';
  const play = (): void => {
    const b = el('#drm-play');
    b.now ??= 'false';
    b.setAttribute = (_: string, v: string) => {
      b.now = v;
    };
    b.getAttribute = () => b.now;
    b.fire('click');
  };

  it('再生・フィル・ペダルでハイハットの開き具合が動いても、選んだ値・保存・URL は変わらない', async () => {
    const open = row('#p-open');
    open.change('2');
    await vi.advanceTimersByTimeAsync(1000);
    const before = saved.get(PATH),
      url = location.href,
      seen = new Set<number>();
    expect(before).toBeTruthy();
    expect(view().open).toBe(2);

    play();
    for (let i = 0; i < 60; i++) {
      await vi.advanceTimersByTimeAsync(200);
      if (i === 20) key('keydown', 'Enter');
      if (i === 40) key('keydown', 'KeyZ');
      if (i === 44) key('keyup', 'KeyZ');
      /* ペダルを踏む前だけを見る */
      if (i < 40) seen.add(view().open);
    }
    expect(shared.hits.length).toBeGreaterThan(50);
    expect(shared.hits.some((h) => h.id === 'hp')).toBe(true);
    /* シンバルは譜面に合わせて動いている */
    expect(seen).toEqual(new Set([0, 2]));
    expect(open.sets).toEqual([]);
    expect(open.value).toBe('2');
    expect(saved.get(PATH)).toBe(before);
    expect(location.href).toBe(url);
    expect(urls).toBe(0);

    /* 手で叩くハイハットは、再生中も選んだ開き具合で鳴る */
    shared.hits.length = 0;
    key('keydown', 'KeyS');
    expect(shared.hits[0]).toMatchObject({ id: 'ho', at: undefined });
    expect(view().open).toBe(2);
  });
  it('ペダルを踏んでいる間だけ閉じ、離すと選んだ開き具合に戻る', () => {
    row('#p-open').change('1');
    key('keydown', 'KeyZ');
    expect(view().open).toBe(0);
    expect(shared.hits.map((h) => h.id)).toEqual(['hp']);
    key('keydown', 'KeyS');
    expect(shared.hits.at(-1)?.id).toBe('hc');
    key('keyup', 'KeyZ');
    expect(view().open).toBe(1);
    key('keyup', 'KeyS');
    key('keydown', 'KeyS');
    expect(shared.hits.at(-1)?.id).toBe('hh');
  });
  it('映像のペダルも、押している間だけ閉じる', () => {
    row('#p-open').change('2');
    const at = {
      button: 0,
      offsetX: 1,
      offsetY: 1,
      pointerId: 5,
      pointerType: 'touch',
      preventDefault: () => undefined,
    };
    /* 立体図の準備が終わってから押せる */
    el('#drm-face').fire('pointerdown', at);
    expect(view().open).toBe(0);
    el('#drm-face').fire('pointerup', at);
    expect(view().open).toBe(2);
  });
  it('停止中にフィルを押すと、ビートを始めずにフィルだけを叩く', async () => {
    key('keydown', 'Enter');
    await vi.advanceTimersByTimeAsync(8000);
    const n = shared.hits.length;
    expect(n).toBeGreaterThan(2);
    expect(shared.hits.filter((h) => h.id === 'cr')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(shared.hits).toHaveLength(n);
  });
  it('音の準備を待つ間に種類を続けて選んでも、「ビート」のボタンは入ったままになる', async () => {
    shared.wait = 300;
    play();
    await vi.advanceTimersByTimeAsync(100);
    el('#drm-next').fire('click');
    await vi.advanceTimersByTimeAsync(100);
    el('#drm-next').fire('click');
    await vi.advanceTimersByTimeAsync(1500);
    expect(shared.hits.length).toBeGreaterThan(0);
    expect(lit()).toBe('true');
    el('#drm-play').fire('click');
    const n = shared.hits.length;
    await vi.advanceTimersByTimeAsync(1500);
    expect(lit()).toBe('false');
    expect(shared.hits).toHaveLength(n);
  });
  it('ビートの再生中にペダルを踏むと、予約したオープンも、その後のオープンも閉じた音になる', async () => {
    const select = el('#drm-beat');
    select.value = 'four';
    select.fire('change');
    await vi.advanceTimersByTimeAsync(3000);
    expect(shared.hits.some((h) => h.id === 'ho')).toBe(true);
    shared.hits.length = 0;
    key('keydown', 'KeyZ');
    expect(shared.cuts.at(-1)).toBe('hat');
    await vi.advanceTimersByTimeAsync(3000);
    expect(shared.hits.filter((h) => h.id === 'ho')).toEqual([]);
    expect(shared.hits.filter((h) => h.id === 'hc' && h.at !== undefined).length).toBeGreaterThan(4);
  });
  it('ハイハットを使わないビートに切り替えると、選んだ開き具合に戻る', async () => {
    const select = el('#drm-beat');
    select.value = 'half';
    select.fire('change');
    await vi.advanceTimersByTimeAsync(2000);
    expect(view().open).toBe(1);
    select.value = 'tribal';
    select.fire('change');
    await vi.advanceTimersByTimeAsync(2000);
    expect(view().open).toBe(0);
  });
  it('すべての楽器の設定を戻すと、選んでいる楽器だけが 1 回鳴る', async () => {
    const ring = async (): Promise<string[]> => {
      shared.hits.length = 0;
      await vi.advanceTimersByTimeAsync(500);
      return shared.hits.map((h) => h.id);
    };
    shared.tunes?.set('ten-snare', 2);
    shared.tunes?.set('dur-kick', 0.5);
    row('#p-wire').change('0');
    expect(await ring()).toEqual(['sno', 'k22']);
    el('#drm-all').fire('click');
    expect(await ring()).toEqual(['sn']);
    /* 選んでいない楽器だけを変えていたら、何も鳴らさない */
    shared.tunes?.set('dur-kick', 0.5);
    await ring();
    row('#p-wire').value = '';
    el('#drm-all').fire('click');
    expect(await ring()).toEqual([]);
  });
});
