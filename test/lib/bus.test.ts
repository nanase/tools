import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fmtF, hex, resultMark } from '../../src/lib/bus/format';
import { defineIcons } from '../../src/lib/bus/icons';
import { stepPath } from '../../src/lib/bus/mini';
import { byteParam } from '../../src/lib/bus/params';
import type { BusPlayerHooks, BusSim } from '../../src/lib/bus/player';
import { timeAtX, zoomWin } from '../../src/lib/bus/wave';
import { mix } from '../../src/lib/gfx/color';

describe('lib/bus の書式', () => {
  it('hex は 2 桁以上の大文字の 16 進', () => {
    expect([0, 5, 0x48, 255, 0x1ff].map(hex)).toEqual(['0x00', '0x05', '0x48', '0xFF', '0x1FF']);
  });
  it('fmtF は kHz と MHz に分け、有効数字 3 桁にする', () => {
    expect([100e3, 400e3, 999e3, 1e6, 3.4e6, 12.345e6].map(fmtF)).toEqual([
      '100 kHz',
      '400 kHz',
      '999 kHz',
      '1 MHz',
      '3.4 MHz',
      '12.3 MHz',
    ]);
  });
  it('resultMark は接頭辞つきの class と記号を返す', () => {
    expect(resultMark('i2', true)).toBe('<span class="i2-mk-ok" aria-hidden="true">✓</span>');
    expect(resultMark('sp', false)).toBe('<span class="sp-mk-ng" aria-hidden="true">✗</span>');
  });
});

describe('lib/bus の部品', () => {
  it('zoomWin は 1 クロックの px で範囲を決め、今の位置を左から 55 % に置く', () => {
    const z = { px: 95, min: 6, max: 14 };
    const a = zoomWin(1, 10, 950, z);
    expect(a.tB - a.tA).toBe(10);
    expect(a.tA).toBeCloseTo(10 - 5.5);
    const n = zoomWin(2, 0, 10, z);
    expect([n.tA, n.tB]).toEqual([expect.closeTo(-6.6), expect.closeTo(5.4)]);
    expect(zoomWin(1, 0, 5000, z).tB - zoomWin(1, 0, 5000, z).tA).toBe(14);
  });
  it('timeAtX は左右の余白を除いて押した位置を時刻にし、範囲の外は端へ寄せる', () => {
    const c = { getBoundingClientRect: () => ({ left: 100, width: 460 }) } as HTMLCanvasElement;
    expect(timeAtX(c, 8, 100 + 44, 44)).toBe(0);
    expect(timeAtX(c, 8, 100 + 44 + 204, 44)).toBe(4);
    expect(timeAtX(c, 8, 0, 44)).toBe(0);
    expect(timeAtX(c, 8, 9999, 44)).toBe(8);
  });
  it('mix は #rrggbb と #rgb を混ぜる', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('rgb(128,128,128)');
    expect(mix('#f00', '#00f', 0)).toBe('rgb(255,0,0)');
    expect(mix('#f00', '#00f', 1)).toBe('rgb(0,0,255)');
  });
  it('stepPath は 1 文字ごとに High と Low の高さを結ぶ', () => {
    expect(stepPath('10', 4, 12, 16)).toBe('M4 4L16 4L16 20L28 20');
  });
  it('byteParam は 0〜255 の 16 進表記の入力を作る', () => {
    const d = byteParam('d1', 'データ 2', 0x07);
    expect([d.k, d.nm, d.v, d.min, d.max]).toEqual(['d1', 'データ 2', 7, 0, 255]);
    expect(d.format?.view?.(42)).toBe('0x2A');
    expect(d.format?.text?.(42)).toBe('0x2A（42）');
  });
  it('defineIcons は選択肢の SVG を作る（class は上書きできる）', () => {
    const { iconSvg } = defineIcons({ a: 'M0 0h1', b: 'M1 1h1' }, 'x-ic');
    expect(iconSvg('a')).toBe('<svg class="x-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h1"/></svg>');
    expect(iconSvg('b', 'big')).toContain('class="big"');
  });
  it('defineIcons の drawIcon は Path2D を図柄ごとに 1 回だけ作る', () => {
    const made: string[] = [];
    vi.stubGlobal(
      'Path2D',
      class {
        constructor(d: string) {
          made.push(d);
        }
      },
    );
    const calls: string[] = [];
    const g = new Proxy({} as CanvasRenderingContext2D, {
      get:
        (_t, k: string) =>
        (...a: unknown[]) =>
          calls.push(`${k}${a.length ? `(${a.join(',')})` : ''}`),
      set: (_t, k: string, v) => {
        calls.push(`${k}=${v}`);
        return true;
      },
    });
    const { drawIcon } = defineIcons({ a: 'M0 0h1' }, 'x-ic');
    drawIcon(g, 'a', 1, 2, 12, '#abc');
    drawIcon(g, 'a', 1, 2, 24, '#abc', 3);
    vi.unstubAllGlobals();
    expect(made).toEqual(['M0 0h1']);
    expect(calls).toContain('translate(1,2)');
    expect(calls).toContain('scale(0.5,0.5)');
    expect(calls).toContain('lineWidth=3.6');
    expect(calls).toContain('lineWidth=3');
  });
});

/** 要素の代わり。イベントの受け取りと、player が書き換える属性だけを持つ */
class El {
  readonly listeners = new Map<string, ((e: unknown) => void)[]>();
  readonly attrs = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly style: Record<string, string> = {};
  className = '';
  textContent = '';
  title = '';
  readonly classList = {
    toggle: (c: string, on: boolean) => void (on ? this.classes.add(c) : this.classes.delete(c)),
  };
  addEventListener(t: string, f: (e: unknown) => void): void {
    this.listeners.set(t, [...(this.listeners.get(t) ?? []), f]);
  }
  removeEventListener(t: string, f: (e: unknown) => void): void {
    this.listeners.set(
      t,
      (this.listeners.get(t) ?? []).filter((x) => x !== f),
    );
  }
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  setPointerCapture(): void {}
  getBoundingClientRect() {
    return { left: 0, width: 100 };
  }
  fire(t: string, e: object = {}): void {
    for (const f of this.listeners.get(t) ?? []) f({ preventDefault() {}, ...e });
  }
  click(): void {
    this.fire('click');
  }
}

const IDS = [
  '#tp-pp',
  '#tp-home',
  '#tp-back',
  '#tp-step',
  '#tp-trk',
  '#tp-fill',
  '#tp-th',
  '#tp-a',
  '#tp-b',
  '#tp-t',
  '#x-st',
  '#x-led',
];
let els: Record<string, El>;
let frames: FrameRequestCallback[];
let reduced: boolean;
const runFrame = (now: number): void => {
  const fs = frames;
  frames = [];
  for (const f of fs) f(now);
};
const flush = () => Promise.resolve();

interface Sim extends BusSim {
  tag: number;
}
let simTag: number;
let log: string[];
let observer: () => void;

function hooks(over: Partial<BusPlayerHooks<Sim>> = {}): BusPlayerHooks<Sim> {
  return {
    root: new El() as unknown as Element,
    status: { text: '#x-st', led: '#x-led' },
    rate: 2,
    simulate: () => ({ dur: 10, T: 1, tag: ++simTag }),
    stops: () => [2, 4, 6],
    show: (s) => void log.push(`show${s.tag}`),
    clocks: (_s, pt, stops) => [stops.filter((t) => t <= pt).length, stops.length],
    fmtT: (t) => `${t.toFixed(1)}s`,
    draw: (_s, pt) => void log.push(`draw${pt.toFixed(2)}`),
    readCols: () => void log.push('cols'),
    ...over,
  };
}

beforeEach(() => {
  els = Object.fromEntries(IDS.map((k) => [k, new El()]));
  frames = [];
  log = [];
  simTag = 0;
  reduced = false;
  vi.stubGlobal('document', { querySelector: (s: string) => els[s] ?? null, documentElement: new El() });
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return reduced;
    },
    addEventListener() {},
  }));
  vi.stubGlobal(
    'MutationObserver',
    class {
      observe() {}
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(f: () => void) {
        observer = f;
      }
      observe() {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

/** RM は import 時でなく初めて使うときに matchMedia を読むので、スタブの後に作る */
async function make(over: Partial<BusPlayerHooks<Sim>> = {}) {
  const { BusPlayer: P } = await import('../../src/lib/bus/player');
  const p = new P<Sim>(hooks(over));
  p.start();
  await flush();
  return p;
}

describe('BusPlayer', () => {
  it('開くと色を読み、1 回だけ模擬して、再生を始める', async () => {
    const p = await make();
    expect(log).toEqual(['cols', 'show1']);
    expect(p.playing).toBe(true);
    expect(p.stops).toEqual([2, 4, 6]);
    expect(els['#tp-pp'].attrs.get('aria-label')).toBe('一時停止');
    expect(els['#tp-pp'].classes.has('on')).toBe(true);
  });

  it('動きを減らす設定では止めて始める', async () => {
    reduced = true;
    const p = await make();
    expect(p.playing).toBe(false);
    expect(els['#tp-pp'].attrs.get('aria-label')).toBe('再生');
  });

  it('同じフレームの変更は 1 回の模擬にまとめる', async () => {
    const p = await make();
    p.recompute();
    p.recompute();
    p.recompute();
    await flush();
    expect(simTag).toBe(2);
  });

  it('時計は rate × T で位置を進め、終わりで HOLD の間止まり、頭へ戻る', async () => {
    const p = await make();
    runFrame(1000);
    runFrame(1100);
    expect(p.pt).toBeCloseTo(0.2);
    p.pt = 9.9;
    runFrame(1200);
    expect(p.pt).toBe(10);
    expect(p.hold).toBe(1.6);
    expect(els['#x-st'].textContent).toBe('完了');
    expect(els['#x-led'].className).toBe('led half');
    runFrame(1300);
    expect(p.hold).toBeCloseTo(1.5);
    p.hold = 0.05;
    runFrame(1400);
    expect(p.pt).toBe(0);
  });

  it('止めている間は進めず、図は dirty のときだけ描く', async () => {
    const p = await make();
    runFrame(1000);
    els['#tp-pp'].click();
    expect(p.playing).toBe(false);
    log.length = 0;
    runFrame(1100);
    runFrame(1200);
    expect(log).toEqual([]);
    observer();
    runFrame(1300);
    expect(log).toEqual(['draw0.00']);
    expect(els['#x-st'].textContent).toBe('一時停止中');
    expect(els['#x-led'].className).toBe('led');
  });

  it('一時停止・再生のボタンを押すと、次の描き直しを待たずに状態の文字と LED が変わる', async () => {
    await make();
    runFrame(1000);
    expect(els['#x-st'].textContent).toBe('再生中');
    expect(els['#x-led'].className).toBe('led on');
    els['#tp-pp'].click();
    expect(els['#x-st'].textContent).toBe('一時停止中');
    expect(els['#x-led'].className).toBe('led');
    els['#tp-pp'].click();
    expect(els['#x-st'].textContent).toBe('再生中');
    expect(els['#x-led'].className).toBe('led on');
  });

  it('rateAt がなければ、stops をまたいでも rate のまま進む', async () => {
    const p = await make(),
      at: number[] = [];
    runFrame(1000);
    p.pt = 1.9;
    for (const now of [1100, 1200, 1300]) {
      runFrame(now);
      at.push(p.pt);
    }
    expect(at.map((t) => t.toFixed(6))).toEqual(['2.100000', '2.300000', '2.500000']);
  });

  it('rateAt があれば、stops をまたいだ残りの時間を次の区間の速さで進む', async () => {
    const p = await make({ rateAt: (_s, t) => (t < 2 ? 40 : 1) });
    runFrame(1000);
    /* 0.05 秒で 0 から 2 まで進み、残りの 0.05 秒は 1 倍 */
    runFrame(1100);
    expect(p.pt).toBeCloseTo(2.05);
    runFrame(1200);
    expect(p.pt).toBeCloseTo(2.15);
  });

  it('rateAt の速さは、playTo で移った先の最初のコマから使う', async () => {
    const p = await make({ rateAt: (_s, t) => (t < 2 ? 100 : 1) });
    runFrame(1000);
    p.seek(1);
    p.playTo(2.5, 4);
    runFrame(1100);
    expect(p.pt).toBeCloseTo(2.6);
    expect(p.partial).toBe(true);
  });

  it('終わりで止まっている間に通信が短くなると、位置を頭へ戻して止まりを解く', async () => {
    let dur = 10;
    const p = await make({ simulate: () => ({ dur, T: 1, tag: ++simTag }) });
    runFrame(1000);
    p.pt = 9.9;
    runFrame(1100);
    expect(p.hold).toBe(1.6);
    dur = 3;
    p.recompute();
    await flush();
    expect([p.pt, p.hold]).toEqual([0, 0]);
    runFrame(1200);
    expect(p.pt).toBeCloseTo(0.2);
  });

  it('前後のボタンは止まる時刻へ動き、再生を止める', async () => {
    const p = await make();
    els['#tp-step'].click();
    expect([p.playing, p.pt]).toEqual([false, 2]);
    els['#tp-step'].click();
    els['#tp-step'].click();
    els['#tp-step'].click();
    expect(p.pt).toBe(10);
    els['#tp-back'].click();
    expect(p.pt).toBe(6);
    els['#tp-back'].click();
    els['#tp-back'].click();
    els['#tp-back'].click();
    expect(p.pt).toBe(0);
    els['#tp-step'].click();
    els['#tp-home'].click();
    expect(p.pt).toBe(0);
  });

  it('終わりで止まった後に再生を押すと、頭から再生する', async () => {
    const p = await make();
    p.seek(99);
    expect(p.pt).toBe(10);
    els['#tp-pp'].click();
    els['#tp-pp'].click();
    expect([p.playing, p.pt]).toEqual([true, 0]);
  });

  it('再生バーの矢印キーは前後のボタンを押す', async () => {
    const p = await make();
    const prevent = vi.fn();
    els['#tp-trk'].fire('keydown', { key: 'ArrowRight', preventDefault: prevent });
    els['#tp-trk'].fire('keydown', { key: 'a', preventDefault: prevent });
    expect(p.pt).toBe(2);
    expect(prevent).toHaveBeenCalledTimes(1);
    els['#tp-trk'].fire('keydown', { key: 'ArrowLeft' });
    expect(p.pt).toBe(0);
  });

  it('再生バーを押す・なぞると、その位置の時刻へ動く', async () => {
    const p = await make();
    els['#tp-trk'].fire('pointerdown', { pointerId: 1, clientX: 30 });
    expect(p.pt).toBeCloseTo(3);
    els['#tp-trk'].fire('pointermove', { clientX: 80 });
    expect(p.pt).toBeCloseTo(8);
    els['#tp-trk'].fire('pointerup');
    els['#tp-trk'].fire('pointermove', { clientX: 10 });
    expect(p.pt).toBeCloseTo(8);
  });

  it('再生バーの表示を、位置と hooks の値で更新する', async () => {
    const p = await make({ clocks: () => [3, 7] });
    p.seek(2.5);
    runFrame(1000);
    expect(els['#tp-fill'].style.width).toBe('25.00%');
    expect(els['#tp-th'].style.left).toBe('25.00%');
    expect(els['#tp-trk'].attrs.get('aria-valuenow')).toBe('25');
    expect([els['#tp-a'].textContent, els['#tp-b'].textContent]).toEqual(['3', '7']);
    expect(els['#tp-t'].textContent).toBe('2.5s / 10.0s');
  });

  it('模擬の後で位置が全長を超えていたら頭へ戻す', async () => {
    let dur = 10;
    const p = await make({ simulate: () => ({ dur, T: 1, tag: ++simTag }) });
    p.pt = 8;
    dur = 5;
    p.recompute();
    await flush();
    expect(p.pt).toBe(0);
  });

  it('once では終わりで止まり、先頭へ戻らない。「最初へ」でも止まる', async () => {
    const p = await make({ once: true });
    runFrame(1000);
    p.pt = 9.9;
    runFrame(1100);
    expect([p.playing, p.pt, p.hold]).toEqual([false, 10, 0]);
    expect(els['#x-st'].textContent).toBe('一時停止中');
    expect(els['#tp-pp'].attrs.get('aria-label')).toBe('再生');
    runFrame(1200);
    expect(p.pt).toBe(10);
    els['#tp-pp'].click();
    expect([p.playing, p.pt]).toEqual([true, 0]);
    runFrame(1300);
    els['#tp-home'].click();
    expect([p.playing, p.pt]).toEqual([false, 0]);
  });

  it('playTo は範囲だけを再生し、終わりの時刻ちょうどで止まる', async () => {
    const p = await make();
    runFrame(1000);
    els['#tp-pp'].click();
    p.playTo(3, 3.3);
    expect([p.playing, p.partial, p.pt]).toEqual([true, true, 3]);
    expect(els['#tp-pp'].classes.has('on')).toBe(true);
    runFrame(1100);
    expect(p.pt).toBeCloseTo(3.2);
    runFrame(1200);
    expect([p.playing, p.partial, p.pt]).toEqual([false, false, 3.3]);
    expect(els['#tp-pp'].classes.has('on')).toBe(false);
  });

  it('範囲の再生中に再生のボタンを押すと止まり、もう一度押すと終わりまで再生する', async () => {
    const p = await make({ once: true });
    runFrame(1000);
    p.playTo(3, 3.3);
    els['#tp-pp'].click();
    expect([p.playing, p.partial]).toEqual([false, false]);
    els['#tp-pp'].click();
    runFrame(1100);
    runFrame(1200);
    expect([p.playing, p.partial]).toEqual([true, false]);
    expect(p.pt).toBeCloseTo(3.4);
  });

  it('動きを減らす設定の playTo は、再生せずに終わりの時刻へ移る', async () => {
    reduced = true;
    const p = await make();
    p.playTo(3, 5);
    expect([p.playing, p.pt]).toEqual([false, 5]);
  });

  it('range を渡すと、前後のボタンはその範囲を再生する。同じ時刻なら移るだけ', async () => {
    const ranges: Record<string, readonly [number, number] | null> = { '1': [4, 5], '-1': [1, 1] };
    const p = await make({ range: (_s, _pt, dir) => ranges[dir] });
    els['#tp-step'].click();
    expect([p.playing, p.partial, p.pt]).toEqual([true, true, 4]);
    els['#tp-back'].click();
    expect([p.playing, p.pt]).toEqual([false, 1]);
    ranges['1'] = null;
    els['#tp-step'].click();
    expect([p.playing, p.pt]).toEqual([false, 1]);
  });
});
