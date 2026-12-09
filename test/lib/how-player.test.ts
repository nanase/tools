import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HowPlayer, type HowPlayerOpts } from '../../src/lib/ui/how-player';

type Handler = (e: unknown) => void;

/** 使う属性とメソッドだけを持つ要素の偽物 */
function el(extra: object = {}) {
  const attrs = new Map<string, string>();
  const classes = new Set<string>();
  const on = new Map<string, Handler[]>();
  return {
    attrs,
    classes,
    textContent: '',
    title: '',
    style: {} as Record<string, string>,
    dataset: {} as Record<string, string>,
    classList: { toggle: (c: string, v: boolean) => (v ? classes.add(c) : classes.delete(c)) },
    setAttribute: (k: string, v: string) => attrs.set(k, v),
    addEventListener: (t: string, f: Handler) => on.set(t, [...(on.get(t) ?? []), f]),
    fire: (t: string, e: object = {}) => {
      for (const f of on.get(t) ?? []) f(e);
    },
    ...extra,
  };
}

const N = 4;
let rm = false;
let io: { cb: IntersectionObserverCallback; opts?: IntersectionObserverInit; watched: unknown[] } | undefined;
let nodes: Record<string, ReturnType<typeof el>>;
let cards: ReturnType<typeof el>[];
let strip: ReturnType<typeof el>;

beforeEach(() => {
  rm = false;
  io = undefined;
  strip = el({ scrollLeft: 0, clientWidth: 100, offsetLeft: 0 });
  cards = Array.from({ length: N }, (_, i) =>
    el({
      parentElement: strip,
      offsetLeft: 100 * i,
      offsetWidth: 50,
      dataset: { i: String(i) },
      closest: (s: string) => (s === '#how-steps .how-c' ? cards[i] : null),
    }),
  );
  const track = el({
    getBoundingClientRect: () => ({ left: 100, width: 200 }),
    setPointerCapture: () => undefined,
    hasPointerCapture: () => true,
  });
  nodes = {
    '#how-pp': el(),
    '#how-trk': track,
    '#how-fill': el(),
    '#how-th': el(),
    '#how-name': el(),
    '#how-prev': el(),
    '#how-steps': el(),
  };
  vi.stubGlobal('document', {
    querySelector: (s: string) => nodes[s] ?? null,
    querySelectorAll: (s: string) => (s === '#how-steps .how-c' ? cards : []),
  });
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return rm;
    },
  }));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) {
        io = { cb, opts, watched: [] };
      }
      observe(t: unknown) {
        io?.watched.push(t);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const names = ['a', 'b', 'c', 'd'];
const watch = {} as Element;
function make(o: Partial<HowPlayerOpts> = {}) {
  const p = new HowPlayer({ names, dura: 4, hold: 1, watch, ...o });
  /* 画面に入る */
  io?.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
  return p;
}
const at = (f: number) => ({ clientX: 100 + 200 * f, pointerId: 1 });

describe('HowPlayer', () => {
  it('再生中は止めて見せる時間を過ぎたら次の工程の頭へ移り、最後の次は最初へ戻る', () => {
    const p = make();
    expect([p.i, p.t, p.run]).toEqual([0, 0, true]);
    p.advance(4.9);
    expect([p.i, p.t]).toEqual([0, 4.9]);
    p.advance(0.1);
    expect([p.i, p.t]).toEqual([1, 0]);
    p.go(3);
    p.advance(5);
    expect([p.i, p.t]).toEqual([0, 0]);
  });

  it('u は動いている間 0〜1 で進み、止めて見せる間は 1 のまま', () => {
    const p = make();
    p.advance(1);
    expect(p.u).toBe(0.25);
    p.advance(3.5);
    expect(p.u).toBe(1);
  });

  it('hold を省くと、動き終えたらすぐ次へ移る', () => {
    const p = make({ hold: undefined });
    p.advance(4);
    expect([p.i, p.t]).toEqual([1, 0]);
  });

  it('画面の外と一時停止中は進まない', () => {
    const p = make();
    io?.cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    p.advance(2);
    expect(p.t).toBe(0);
    io?.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    nodes['#how-pp']?.fire('click');
    expect(p.run).toBe(false);
    p.advance(2);
    expect(p.t).toBe(0);
  });

  it('再生ボタンで入り切りし、ラベルとクラスを合わせる', () => {
    const p = make();
    p.sync();
    const pp = nodes['#how-pp'] as ReturnType<typeof el>;
    expect([pp.classes.has('on'), pp.title, pp.attrs.get('aria-label')]).toEqual([true, '一時停止', '一時停止']);
    pp.fire('click');
    expect([p.run, pp.classes.has('on'), pp.title, pp.attrs.get('aria-label')]).toEqual([false, false, '再生', '再生']);
  });

  it('止まっているときの位置は still で決まる。既定は動き終えた絵、start は頭', () => {
    const end = make();
    end.run = false;
    end.go(2);
    expect([end.i, end.t]).toEqual([2, 4]);
    const start = make({ still: 'start' });
    start.run = false;
    start.go(2);
    expect([start.i, start.t]).toEqual([2, 0]);
    start.go(1, 2.5);
    expect(start.t).toBe(2.5);
  });

  it('動きを減らす設定では止めて始め、既定は動き終えた絵、start は頭を見せる', () => {
    rm = true;
    const end = make();
    expect([end.run, end.t]).toEqual([false, 4]);
    const start = make({ still: 'start' });
    expect([start.run, start.t]).toEqual([false, 0]);
  });

  it('工程の番号は両端で巻き戻る', () => {
    const p = make();
    nodes['#how-prev']?.fire('click');
    expect(p.i).toBe(N - 1);
    p.go(N);
    expect(p.i).toBe(0);
  });

  it('カードを押すとその工程へ移る', () => {
    const p = make();
    nodes['#how-steps']?.fire('click', { target: cards[2] });
    expect(p.i).toBe(2);
  });

  it('帯を押すと、位置に合わせた工程とその中の時刻へ移る', () => {
    const p = make();
    const trk = nodes['#how-trk'] as ReturnType<typeof el>;
    trk.fire('pointerdown', at(0.625));
    expect(p.i).toBe(2);
    expect(p.t).toBeCloseTo(2);
    trk.fire('pointermove', at(1.5));
    expect(p.i).toBe(3);
    expect(p.t).toBeCloseTo(3.9996);
  });

  it('左右の矢印キーで工程を移る', () => {
    const p = make();
    const trk = nodes['#how-trk'] as ReturnType<typeof el>;
    const prevent = vi.fn();
    trk.fire('keydown', { key: 'ArrowRight', preventDefault: prevent });
    expect(p.i).toBe(1);
    expect(prevent).toHaveBeenCalledOnce();
    trk.fire('keydown', { key: 'ArrowUp', preventDefault: prevent });
    expect(p.i).toBe(1);
    expect(prevent).toHaveBeenCalledOnce();
    trk.fire('keydown', { key: 'ArrowLeft', preventDefault: prevent });
    trk.fire('keydown', { key: 'ArrowLeft', preventDefault: prevent });
    expect(p.i).toBe(N - 1);
  });

  it('sync は名前・カードの選択・選んだカードの位置を合わせる', () => {
    const p = make();
    p.go(2);
    expect(nodes['#how-name']?.textContent).toBe('c');
    expect(cards.map((c) => c.attrs.get('aria-pressed'))).toEqual(['false', 'false', 'true', 'false']);
    expect((strip as unknown as { scrollLeft: number }).scrollLeft).toBe(200 - 0 - (100 - 50) / 2);
  });

  it('captions を渡すと説明を書く', () => {
    const cap = el({ offsetHeight: 0, innerHTML: '', getBoundingClientRect: () => ({ width: 0 }) });
    nodes['#how-cap'] = cap;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    const p = make({ captions: ['w', 'x', 'y', 'z'] });
    p.go(1);
    expect(cap.textContent).toBe('x');
  });

  it('paintBar は進みを割合で書き、aria-valuenow は工程の番号にする', () => {
    const p = make();
    p.go(1, 2);
    p.paintBar();
    expect(nodes['#how-fill']?.style.width).toBe('37.5%');
    expect(nodes['#how-th']?.style.left).toBe('37.5%');
    expect(nodes['#how-trk']?.attrs.get('aria-valuenow')).toBe('2');
  });

  it('画面に入った・出たを onSeen で知らせ、閾値を渡せる', () => {
    const onSeen = vi.fn();
    const p = new HowPlayer({ names, dura: 4, watch, threshold: 0.3, onSeen });
    expect(io?.opts).toEqual({ threshold: 0.3 });
    expect(io?.watched).toEqual([watch]);
    io?.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect([p.seen, onSeen.mock.calls.length]).toEqual([true, 1]);
    io?.cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect([p.seen, onSeen.mock.calls.length]).toEqual([false, 2]);
  });
});
