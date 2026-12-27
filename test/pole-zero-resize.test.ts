/**
 * 極と零点のページの、画面の幅が変わったときの式の欄（#geo-eq）の高さ。
 * 初期化のコード（client.ts）をそのまま読み込み、画面の部品・音・ResizeObserver だけを偽物にする
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Fake } from './helpers/fake-element';
import { fakeDom } from './helpers/fake-page';

vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/audio/gesture', () => ({ onPick: () => undefined, pickAct: () => 'none' }));
vi.mock('../src/lib/audio/level', () => ({
  LevelMeter: class {
    start(): void {}
    stop(): void {}
    clear(): void {}
  },
}));
vi.mock('../src/lib/audio/level-meter', () => ({ drawLv: () => undefined }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => undefined }));
vi.mock('../src/lib/ui/scope-input', () => ({ bindChannel: () => undefined }));
vi.mock('../src/lib/ui/store', () => ({
  store: () => undefined,
  stored: () => null,
  storeToggle: () => undefined,
}));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value: string;
    constructor(root: { sel: string }) {
      const first: Record<string, string> = {
        '#p-km': 'one',
        '#p-ch2': 'ph',
        '#p-fx': 'lin',
        '#p-len': '64',
        '#p-src': 'noise',
      };
      this.value = first[root.sel] ?? '';
    }
    set(v: string): void {
      this.value = v;
    }
  },
}));
vi.mock('../src/lib/ui/param', () => ({
  ParamGroup: class {
    v: Record<string, number>;
    constructor(defs: { k: string; v: number }[]) {
      this.v = Object.fromEntries(defs.map((d) => [d.k, d.v]));
    }
    get(k: string): number {
      return this.v[k];
    }
    set(k: string, v: number): void {
      this.v[k] = v;
    }
    def(k: string): { v: number } {
      return { v: this.v[k] };
    }
    update(): void {}
    setOff(): void {}
  },
}));
vi.mock('../src/tools/pole-zero/audio', () => ({
  PzAudio: class {
    rate = 0;
    vol(): void {}
    source(): void {}
    filter(): void {}
  },
}));

/** 式の欄の幅と、中身だけで決まる高さ。広い画面では式の字が大きく高い */
const WIDE = { width: 630, height: 175 };
const NARROW = { width: 328, height: 159 };
const HIDDEN = { width: 0, height: 0 };

/** 偽の式の欄の今の大きさ */
let box = WIDE;
let eq: Fake;
/** 大きさの変化を知らせる（ResizeObserver の通知と、そのあとに頼まれたコマ） */
let resize: (to: typeof box) => void;

async function openPage(): Promise<void> {
  const dom = fakeDom();
  vi.doMock('../src/lib/ui/dom', () => ({
    ...dom,
    writeText: (s: string, v: string) => {
      dom.$(s).textContent = v;
    },
    writeHtml: (s: string, v: string) => {
      dom.$(s).innerHTML = v;
    },
  }));
  const style = { minHeight: '' };
  eq = dom.$('#geo-eq');
  eq.style = style;
  eq.getBoundingClientRect = () => ({
    width: box.width,
    height: box.width ? Math.max(box.height, Number.parseFloat(style.minHeight) || 0) : 0,
  });
  const watched: { el: unknown; notify: () => void }[] = [];
  const frames = new Map<number, () => void>();
  let id = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private f: () => void) {}
      observe(el: unknown): void {
        watched.push({ el, notify: this.f });
      }
    },
  );
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    frames.set(++id, f);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
  vi.stubGlobal('document', { fonts: { addEventListener: () => undefined } });
  resize = (to) => {
    box = to;
    for (const w of watched) if (w.el === eq) w.notify();
    const now = [...frames.values()];
    frames.clear();
    for (const f of now) f();
  };
  await import('../src/tools/pole-zero/client');
}

describe('画面の幅を変えたときの式の欄の高さ', () => {
  beforeEach(() => {
    vi.resetModules();
    box = WIDE;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('狭くすると、狭い幅で測り直す', async () => {
    await openPage();
    expect(eq.style.minHeight).toBe('175px');
    resize(NARROW);
    expect(eq.style.minHeight).toBe('159px');
  });

  it('広くすると、広い幅で測り直す', async () => {
    box = NARROW;
    await openPage();
    resize(WIDE);
    expect(eq.style.minHeight).toBe('175px');
  });

  it('枠を閉じている間は高さを手放し、開き直した幅で測る', async () => {
    await openPage();
    resize(HIDDEN);
    expect(eq.style.minHeight).toBe('');
    resize(NARROW);
    expect(eq.style.minHeight).toBe('159px');
  });
});
