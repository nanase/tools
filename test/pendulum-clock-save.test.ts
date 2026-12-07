/**
 * 振り子時計のページを離れるときの保存。ページの入口（client.ts）と lib/page/store.ts をそのまま読み込み、
 * 画面の部品だけを偽物にする。pagehide の処理は、ブラウザと同じく登録した順に走る
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Clock } from '../src/tools/pendulum-clock/model';

const KEY = 'settings:/tools/pendulum-clock/';
const T0 = Date.UTC(2026, 11, 6, 3, 0, 0);

const { el } = vi.hoisted(() => ({
  el: () => ({ addEventListener: () => undefined, setAttribute: () => undefined }),
}));
vi.mock('../src/lib/ui/dom', () => ({ $: el, $$: () => [], esc: (s: string) => s }));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/ui/fullscreen', () => ({ initFullscreen: () => undefined }));
vi.mock('../src/lib/ui/choice', () => ({
  Choice: class {
    value = 'off';
  },
}));
vi.mock('../src/lib/ui/param', async (original) => ({ ...(await original<object>()), ParamGroup: class {} }));

/** 2 秒前の保存が残っているページを開く */
async function openPage() {
  const m = new Map<string, string>();
  m.set(KEY, JSON.stringify({ 'pc-clock': { ...new Clock('recoil', T0).save(), wall: T0 - 2000 } }));
  const win = new EventTarget(),
    doc = Object.assign(new EventTarget(), { hidden: false, documentElement: {} });
  vi.stubGlobal('location', { pathname: '/tools/pendulum-clock/', reload: () => undefined });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
    removeItem: (k: string) => m.delete(k),
  });
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('document', doc);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined }));
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.resetModules();
  await import('../src/tools/pendulum-clock/client');
  const store = await import('../src/lib/page/store');
  return {
    store,
    /** 保存した時計の状態を書いた時刻 */
    wall: (): number | undefined => JSON.parse(m.get(KEY) ?? '{}')['pc-clock']?.wall,
    leave: () => win.dispatchEvent(new Event('pagehide')),
    hide: () => {
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('振り子時計の状態の保存', () => {
  it('ページを離れると、待たずに離れる時点の状態を書く', async () => {
    const page = await openPage();
    page.leave();
    expect(page.wall()).toBe(T0);
  });

  it('画面が隠れると、待たずにその時点の状態を書く', async () => {
    const page = await openPage();
    page.hide();
    expect(page.wall()).toBe(T0);
  });

  it('隠れたまま後で閉じても、隠れた時点の状態を残す', async () => {
    const page = await openPage();
    page.hide();
    vi.setSystemTime(T0 + 3600_000);
    page.leave();
    expect(page.wall()).toBe(T0);
  });

  it('↺ で消した後は、ページを離れても時計の状態を書き戻さない', async () => {
    const page = await openPage();
    page.store.resetAll();
    page.leave();
    page.hide();
    vi.advanceTimersByTime(300);
    expect(page.wall()).toBeUndefined();
  });
});
