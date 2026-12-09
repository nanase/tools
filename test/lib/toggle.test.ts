import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PATH = '/tools/i2c/';
const KEY = `settings:${PATH}`;

class Mem {
  readonly m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
}

/** 押せるボタンの代わり。aria-pressed と、中の .led の class を持つ */
function button(pressed: boolean, led = true) {
  const attrs = new Map<string, string>([['aria-pressed', String(pressed)]]);
  const classes = new Set<string>();
  const handlers: (() => void)[] = [];
  const ledEl = {
    classList: {
      toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)),
      has: (c: string) => classes.has(c),
    },
  };
  const el = {
    id: 'ch1',
    click: () => {
      for (const f of handlers) f();
    },
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    querySelector: (s: string) => (led && s === '.led' ? ledEl : null),
    addEventListener: (_t: string, f: () => void) => handlers.push(f),
  } as unknown as HTMLElement;
  return {
    el,
    attrs,
    classes,
    click: () => {
      for (const f of handlers) f();
    },
  };
}

/** ページを開いたときと同じく、保存（localStorage）を用意してから読み込む */
async function open(saved?: Record<string, unknown>) {
  const ls = new Mem();
  if (saved) ls.setItem(KEY, JSON.stringify(saved));
  vi.stubGlobal('location', { pathname: PATH, reload: vi.fn() });
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.resetModules();
  const { Toggle } = await import('../../src/lib/ui/toggle');
  const { storeToggle } = await import('../../src/lib/page/store');
  const read = () => {
    vi.advanceTimersByTime(300);
    const s = ls.getItem(KEY);
    return s == null ? null : JSON.parse(s);
  };
  return { Toggle, storeToggle, read };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Toggle', () => {
  it('押すたびに aria-pressed を入れ替え、入れ替えた後の値で onChange を呼ぶ', async () => {
    const { Toggle } = await open();
    const b = button(false);
    const seen: [boolean, string | undefined][] = [];
    new Toggle(b.el, { onChange: (on) => seen.push([on, b.attrs.get('aria-pressed')]) });
    b.click();
    b.click();
    expect(seen).toEqual([
      [true, 'true'],
      [false, 'false'],
    ]);
  });

  it('初めの状態はマークアップの aria-pressed で、on で読める', async () => {
    const { Toggle } = await open();
    expect(new Toggle(button(true).el).on).toBe(true);
    expect(new Toggle(button(false).el).on).toBe(false);
  });

  it('set は aria-pressed だけを合わせ、onChange を呼ばない', async () => {
    const { Toggle } = await open();
    const b = button(false);
    const onChange = vi.fn();
    const t = new Toggle(b.el, { onChange });
    t.set(true);
    expect(t.on).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('key がなければ保存しない', async () => {
    const { Toggle, read } = await open();
    const b = button(false);
    new Toggle(b.el);
    b.click();
    expect(read()).toBeNull();
  });

  it('key があれば、入のときだけ true を保存し、切に戻すと消す', async () => {
    const { Toggle, read } = await open({ other: 1 });
    const b = button(false);
    new Toggle(b.el, { key: 'v:both' });
    b.click();
    expect(read()).toEqual({ other: 1, 'v:both': true });
    b.click();
    expect(read()).toEqual({ other: 1 });
  });

  it('保存した true を、開き直したときに戻す（onChange は呼ばない）', async () => {
    const { Toggle } = await open({ 'v:both': true });
    const b = button(false);
    const onChange = vi.fn();
    const t = new Toggle(b.el, { key: 'v:both', onChange });
    expect(t.on).toBe(true);
    expect(b.attrs.get('aria-pressed')).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('保存した値が true でなければ、マークアップのままにする', async () => {
    const { Toggle } = await open({ 'v:both': false });
    expect(new Toggle(button(false).el, { key: 'v:both' }).on).toBe(false);
  });

  it('led を付けると、.led に on の class を入・切に合わせて付け外しする', async () => {
    const { Toggle } = await open({ k: true });
    const b = button(false);
    new Toggle(b.el, { key: 'k', led: true });
    expect(b.classes.has('on')).toBe(true);
    b.click();
    expect(b.classes.has('on')).toBe(false);
    b.click();
    expect(b.classes.has('on')).toBe(true);
  });

  it('led を付けないときは、.led の class に触れない', async () => {
    const { Toggle } = await open();
    const b = button(false);
    new Toggle(b.el);
    b.click();
    expect(b.classes.size).toBe(0);
  });

  it('led を付けても、.led がなければ何もしない', async () => {
    const { Toggle } = await open();
    const b = button(false, false);
    new Toggle(b.el, { led: true });
    expect(() => b.click()).not.toThrow();
  });

  it('storeToggle と組み合わせると、保存した値に戻すときに onChange が呼ばれ、押すたびに t:<id> へ保存する', async () => {
    const { Toggle, read, storeToggle } = await open({ 't:ch1': false });
    const b = button(true);
    const seen: boolean[] = [];
    new Toggle(b.el, { onChange: (on) => seen.push(on) });
    storeToggle(b.el);
    expect(seen).toEqual([false]);
    expect(b.attrs.get('aria-pressed')).toBe('false');
    b.click();
    expect(read()).toEqual({ 't:ch1': true });
  });
});
