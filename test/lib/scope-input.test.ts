import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PATH = '/tools/fir/';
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

/** 画面の (x, y) が SVG の ((x - 10) / 2, (y - 20) / 2) になる行列の代わり。行列は逆行列を返すだけ */
const ctm = { inverse: () => (p: { x: number; y: number }) => ({ x: (p.x - 10) / 2, y: (p.y - 20) / 2 }) };

class FakePoint {
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}
  matrixTransform(inv: (p: { x: number; y: number }) => { x: number; y: number }) {
    return inv(this);
  }
}

/** イベントを受ける SVG の代わり。行列が取れない（null）状態も作れる */
function svgOf(m: typeof ctm | null) {
  const handlers = new Map<string, ((e: unknown) => void)[]>();
  const el = {
    getScreenCTM: () => m,
    addEventListener: (t: string, f: (e: unknown) => void) => handlers.set(t, [...(handlers.get(t) ?? []), f]),
  } as unknown as SVGSVGElement;
  return {
    el,
    fire: (t: string, e: unknown = {}) => {
      for (const f of handlers.get(t) ?? []) f(e);
    },
  };
}

/** 押せるボタンの代わり */
function button(id: string) {
  const attrs = new Map<string, string>([['aria-pressed', 'true']]);
  const handlers: (() => void)[] = [];
  const el = {
    id,
    click: () => {
      for (const f of handlers) f();
    },
    getAttribute: (k: string) => attrs.get(k) ?? null,
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    querySelector: () => null,
    addEventListener: (_t: string, f: () => void) => handlers.push(f),
  } as unknown as HTMLElement;
  return {
    el,
    click: () => {
      for (const f of handlers) f();
    },
  };
}

/** 表示窓の代わり。class の付け外しを記録する */
function scopeOf() {
  const classes = new Set<string>();
  const el = {
    classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
  } as unknown as HTMLElement;
  return { el, classes };
}

async function open(saved?: Record<string, unknown>) {
  const ls = new Mem();
  if (saved) ls.setItem(KEY, JSON.stringify(saved));
  vi.stubGlobal('location', { pathname: PATH, reload: vi.fn() });
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('DOMPoint', FakePoint);
  vi.resetModules();
  const lib = {
    ...(await import('../../src/lib/ui/scope-input')),
    ...(await import('../../src/lib/ui/svg-point')),
  };
  const read = () => {
    vi.advanceTimersByTime(300);
    const s = ls.getItem(KEY);
    return s == null ? null : JSON.parse(s);
  };
  return { ...lib, read };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('svgPt・svgXY', () => {
  it('画面の位置を SVG の座標にする', async () => {
    const { svgPt, svgXY } = await open();
    const s = svgOf(ctm);
    expect(svgPt(s.el, { clientX: 50, clientY: 100 })).toMatchObject({ x: 20, y: 40 });
    expect(svgXY(s.el, { clientX: 50, clientY: 100 })).toEqual([20, 40]);
  });
  it('行列が取れなければ null', async () => {
    const { svgPt, svgXY } = await open();
    const s = svgOf(null);
    expect(svgPt(s.el, { clientX: 50, clientY: 100 })).toBeNull();
    expect(svgXY(s.el, { clientX: 50, clientY: 100 })).toBeNull();
  });
});

describe('bindCursor・bindCursorX', () => {
  it('動かしたときと押したときに座標を渡し、外へ出たら null を渡す', async () => {
    const { bindCursor } = await open();
    const s = svgOf(ctm);
    const at = vi.fn();
    bindCursor(s.el, at);
    s.fire('pointermove', { clientX: 50, clientY: 100 });
    s.fire('pointerdown', { clientX: 30, clientY: 60 });
    s.fire('pointerleave');
    expect(at.mock.calls.map(([p]) => p && [p.x, p.y])).toEqual([[20, 40], [10, 20], null]);
  });
  it('行列が取れないときは動かしても呼ばない', async () => {
    const { bindCursor, bindCursorX } = await open();
    const s = svgOf(null);
    const at = vi.fn();
    bindCursor(s.el, at);
    bindCursorX(s.el, at);
    s.fire('pointermove', { clientX: 50, clientY: 100 });
    s.fire('pointerdown', { clientX: 50, clientY: 100 });
    expect(at).not.toHaveBeenCalled();
  });
  it('bindCursorX は x だけを渡す', async () => {
    const { bindCursorX } = await open();
    const s = svgOf(ctm);
    const at = vi.fn();
    bindCursorX(s.el, at);
    s.fire('pointermove', { clientX: 50, clientY: 100 });
    s.fire('pointerleave');
    expect(at.mock.calls).toEqual([[20], [null]]);
  });
});

describe('bindWindowCursor', () => {
  it('表示窓（幅 400・高さ h）の中なら x を渡し、外なら null を渡す', async () => {
    const { bindWindowCursor } = await open();
    const s = svgOf(ctm);
    const at = vi.fn();
    bindWindowCursor(s.el, 160, at);
    /* 画面 (x, y) は SVG の ((x - 10) / 2, (y - 20) / 2) */
    s.fire('pointermove', { clientX: 50, clientY: 100 });
    s.fire('pointermove', { clientX: 10, clientY: 20 });
    s.fire('pointermove', { clientX: 810, clientY: 340 });
    s.fire('pointermove', { clientX: 812, clientY: 340 });
    s.fire('pointermove', { clientX: 50, clientY: 342 });
    s.fire('pointermove', { clientX: 8, clientY: 100 });
    expect(at.mock.calls).toEqual([[20], [0], [400], [null], [null], [null]]);
  });
  it('離れたら null を渡す。行列が取れないときは動かしても呼ばない', async () => {
    const { bindWindowCursor } = await open();
    const s = svgOf(null);
    const at = vi.fn();
    bindWindowCursor(s.el, 160, at);
    s.fire('pointermove', { clientX: 50, clientY: 100 });
    expect(at).not.toHaveBeenCalled();
    s.fire('pointerleave');
    expect(at.mock.calls).toEqual([[null]]);
  });
});

describe('bindChannel', () => {
  it('押して入りなら class を外し、切りなら付ける', async () => {
    const { bindChannel } = await open();
    const b = button('ch1f');
    const scope = scopeOf();
    bindChannel(b.el, scope.el, 'hide1');
    b.click();
    expect(scope.classes.has('hide1')).toBe(true);
    b.click();
    expect(scope.classes.has('hide1')).toBe(false);
  });
  it('save を付けなければ保存しない（保存は呼び出し側の storeToggle）', async () => {
    const { bindChannel, read } = await open();
    const b = button('ch1f');
    bindChannel(b.el, scopeOf().el, 'hide1');
    b.click();
    expect(read()).toBeNull();
  });
  it('save を付けると t:<id> に保存し、保存した値で開き直すと切りに戻す', async () => {
    const first = await open();
    const b = button('ch1f');
    first.bindChannel(b.el, scopeOf().el, 'hide1', true);
    b.click();
    expect(first.read()).toEqual({ 't:ch1f': false });
    vi.unstubAllGlobals();
    const again = await open({ 't:ch1f': false });
    const b2 = button('ch1f');
    const scope = scopeOf();
    again.bindChannel(b2.el, scope.el, 'hide1', true);
    expect(b2.el.getAttribute('aria-pressed')).toBe('false');
    expect(scope.classes.has('hide1')).toBe(true);
  });
});
