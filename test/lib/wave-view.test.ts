import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OH, specPlot, wavePlot } from '../../src/lib/acoustics/plot';
import type { WaveViewOpts } from '../../src/lib/acoustics/wave-view';
import { spectra } from '../../src/lib/dsp/fft';
import { fmt, fmtR, plain } from '../../src/lib/num/format';

/** 選択肢の群（Choice）の代わり。選んでいる値だけを持つ。値は根の要素のセレクタで引く */
const { FakeChoice, VALUES } = vi.hoisted(() => {
  const VALUES: Record<string, string> = {};
  class FakeChoice {
    constructor(
      readonly root: { sel: string },
      readonly onChange: () => void,
    ) {}
    get value(): string {
      return VALUES[this.root.sel];
    }
  }
  return { FakeChoice, VALUES };
});
vi.mock('../../src/lib/ui/choice', () => ({ Choice: FakeChoice }));

/** 画面の位置がそのまま SVG の座標になる行列の代わり */
const ctm = { inverse: () => (p: { x: number; y: number }) => ({ x: p.x, y: p.y }) };
class FakePoint {
  constructor(
    readonly x: number,
    readonly y: number,
  ) {}
  matrixTransform(inv: (p: { x: number; y: number }) => { x: number; y: number }) {
    return inv(this);
  }
}

interface FakeEl {
  sel: string;
  hidden: boolean;
  innerHTML: string;
  textContent: string;
  attrs: Record<string, string>;
  handlers: Record<string, ((e: unknown) => void)[]>;
  setAttribute(k: string, v: string): void;
  addEventListener(t: string, f: (e: unknown) => void): void;
  getScreenCTM(): typeof ctm;
}

/** ページの要素の代わり。セレクタごとに 1 つ作って覚える */
function stubPage() {
  const els = new Map<string, FakeEl>();
  const get = (sel: string): FakeEl => {
    let e = els.get(sel);
    if (!e) {
      const made: FakeEl = {
        sel,
        hidden: false,
        innerHTML: '',
        textContent: '',
        attrs: {},
        handlers: {},
        setAttribute: (k, v) => {
          made.attrs[k] = v;
        },
        addEventListener: (t, f) => {
          made.handlers[t] = [...(made.handlers[t] ?? []), f];
        },
        getScreenCTM: () => ctm,
      };
      els.set(sel, made);
      e = made;
    }
    return e;
  };
  vi.stubGlobal('document', { querySelector: get });
  vi.stubGlobal('DOMPoint', FakePoint);
  return {
    el: get,
    /** 表示窓の上にポインタを置く（SVG の座標） */
    move: (sel: string, x: number, y: number) => {
      for (const f of get(sel).handlers.pointermove ?? []) f({ clientX: x, clientY: y });
    },
    leave: (sel: string) => {
      for (const f of get(sel).handlers.pointerleave ?? []) f({});
    },
  };
}

beforeEach(() => {
  vi.resetModules();
  Object.assign(VALUES, { '#p-ov': 'yt', '#p-span': '0.2', '#p-fmax': '5000' });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const FS = 8000,
  NFFT = 1024;
/** 初めに大きく、終わりに小さく振れる音（長さ 1 s） */
function sound(): Float32Array {
  const y = new Float32Array(FS);
  y[10] = 0.5;
  y[y.length - 5] = 0.01;
  return y;
}
async function open(o: Partial<WaveViewOpts> = {}) {
  const page = stubPage();
  const { WaveView } = await import('../../src/lib/acoustics/wave-view');
  const view = new WaveView({ nfft: NFFT, ...o });
  return { page, view };
}

describe('WaveView の描画', () => {
  it('波形は音の初めから、表示する長さだけ描く。ピークは音の全体から取る', async () => {
    const { page, view } = await open({ label: (sp, pk) => `長さ ${sp} ピーク ${pk}` });
    const y = sound(),
      w = wavePlot(y, FS, 0.2);
    view.set(y, FS);
    expect(page.el('#w-t1').attrs.d).toBe(w.d);
    expect(page.el('#w-axes').innerHTML).toBe(w.axes);
    expect(page.el('#w-vd').textContent).toBe(`${plain(w.vd, 3)} Pa`);
    expect(page.el('#w-hd').textContent).toBe(fmt(w.hd, 's', 3));
    expect(page.el('#w-st').textContent).toBe(`PEAK ${fmtR(0.5, 'Pa', 3)}`);
    expect(page.el('#w-svg').attrs['aria-label']).toBe('長さ 0.2 ピーク 0.5');
  });

  it('読み上げの関数がなければ、波形の読み上げは変えない', async () => {
    const { page, view } = await open();
    view.set(sound(), FS);
    expect(page.el('#w-svg').attrs['aria-label']).toBeUndefined();
  });

  it('tail では、音の終わりから表示する長さだけを描き、ピークもそこから取る', async () => {
    const { page, view } = await open({ tail: true });
    VALUES['#p-span'] = '0.01';
    const y = sound(),
      seg = y.subarray(y.length - 80),
      w = wavePlot(seg, FS, 0.01);
    view.set(y, FS);
    expect(page.el('#w-t1').attrs.d).toBe(w.d);
    expect(page.el('#w-st').textContent).toBe(`PEAK ${fmtR(0.01, 'Pa', 3)}`);
  });

  it('スペクトルは、渡した範囲から取り、横軸の範囲まで描く', async () => {
    const { page, view } = await open();
    VALUES['#p-ov'] = 'sp';
    const y = sound(),
      seg = y.subarray(100, 100 + NFFT),
      px = new Float32Array(NFFT / 2 + 1);
    spectra(seg, seg, NFFT, 'bh', px, new Float32Array(NFFT / 2 + 1));
    view.set(y, FS, seg);
    const s = specPlot(px, FS, NFFT, 5000);
    expect(page.el('#s-t1').attrs.d).toBe(s.d);
    expect(page.el('#s-axes').innerHTML).toBe(s.axes);
    expect(page.el('#s-x').textContent).toBe(`0–${fmt(5000, 'Hz', 3)}`);
    /* 波形は描かない */
    expect(page.el('#w-t1').attrs.d).toBeUndefined();
  });

  it('音を渡すまでは、描かない', async () => {
    const { page, view } = await open();
    view.draw();
    expect(page.el('#w-t1').attrs.d).toBeUndefined();
  });

  it('show は選んだ表示だけを出し、3 つ目の表示も同じに出し入れする', async () => {
    const extra = { v: 'hm', id: 'h', draw: vi.fn(() => true), cursor: vi.fn() };
    const { page, view } = await open({ extra });
    view.show();
    expect([page.el('#v-yt').hidden, page.el('#v-sp').hidden, page.el('#v-hm').hidden]).toEqual([false, true, true]);
    VALUES['#p-ov'] = 'hm';
    view.show();
    expect([page.el('#v-yt').hidden, page.el('#v-sp').hidden, page.el('#v-hm').hidden]).toEqual([true, true, false]);
    expect(extra.draw).toHaveBeenCalled();
  });

  it('3 つ目の表示は、描くものがなければ（false）そこで止める', async () => {
    const extra = { v: 'hm', id: 'h', draw: vi.fn(() => false), cursor: vi.fn() };
    const { page, view } = await open({ extra, f1: () => 0 });
    VALUES['#p-ov'] = 'hm';
    page.move('#h-svg', 100, 50);
    extra.cursor.mockClear();
    view.draw();
    expect(extra.draw).toHaveBeenCalled();
    expect(extra.cursor).not.toHaveBeenCalled();
  });
});

describe('WaveView の計算できなかったときの表示', () => {
  it('前の音の波形とスペクトルと表示値を消してメッセージを出し、次の音を描くとメッセージを消す', async () => {
    const { page, view } = await open({ f1: () => 0, label: (sp, pk) => `長さ ${sp} ピーク ${pk}` });
    view.set(sound(), FS);
    VALUES['#p-ov'] = 'sp';
    view.show();
    VALUES['#p-ov'] = 'yt';
    view.show();
    page.move('#w-svg', 100, 10);
    view.fail();
    expect(page.el('#w-msg').textContent).toBe('波形を計算できませんでした。');
    for (const id of ['#w-t1', '#s-t1']) expect(page.el(id).attrs.d, id).toBe('');
    for (const id of ['#w-axes', '#s-axes']) expect(page.el(id).innerHTML, id).toBe('');
    for (const id of ['#w-vd', '#w-hd', '#w-st', '#w-rd', '#s-x']) expect(page.el(id).textContent, id).toBe('');
    expect(page.el('#w-cur').attrs.d).toBe('');
    expect(page.el('#w-svg').attrs['aria-label']).toBe('音の波形');
    /* 消した音は、表示を切り替えても描き直さない */
    view.show();
    expect(page.el('#w-t1').attrs.d).toBe('');
    view.set(sound(), FS);
    expect(page.el('#w-msg').textContent).toBe('');
    expect(page.el('#w-t1').attrs.d).not.toBe('');
  });

  it('音を使わない別の表示を出していれば、描き直す', async () => {
    const extra = { v: 'hm', id: 'h', draw: vi.fn(() => true), cursor: vi.fn() };
    const { view } = await open({ extra });
    VALUES['#p-ov'] = 'hm';
    view.show();
    extra.draw.mockClear();
    view.fail();
    expect(extra.draw).toHaveBeenCalledTimes(1);
  });
});

describe('WaveView のカーソル', () => {
  it('f1 がなければ、ポインタを受けない', async () => {
    const { page } = await open();
    expect(page.el('#w-svg').handlers.pointermove).toBeUndefined();
  });

  it('波形の上のポインタの位置の線と表示値を出す', async () => {
    const { page, view } = await open({ f1: () => 0 });
    const y = sound();
    view.set(y, FS);
    /* 表示する長さ 0.2 s = 1600 点。x = 100（窓の幅 400 の 4 分の 1）は 400 点め */
    y[400] = -0.125;
    page.move('#w-svg', 100, 50);
    expect(page.el('#w-cur').attrs.d).toBe(`M100.0 0V${OH}`);
    expect(page.el('#w-rd').textContent).toBe(`t ${fmtR(400 / FS, 's', 4)}   CH1 −${fmtR(0.125, 'Pa', 4)}`);
  });

  it('窓の外・窓から出たときは、線と表示値を消す', async () => {
    const { page, view } = await open({ f1: () => 0 });
    view.set(sound(), FS);
    page.move('#w-svg', 100, 50);
    page.move('#w-svg', 100, OH + 1);
    expect(page.el('#w-cur').attrs.d).toBe('');
    expect(page.el('#w-rd').textContent).toBe('');
    page.move('#w-svg', 100, 50);
    page.leave('#w-svg');
    expect(page.el('#w-cur').attrs.d).toBe('');
    expect(page.el('#w-rd').textContent).toBe('');
  });

  it('スペクトルでは、ポインタの近くの山に線を引き、基音の何倍かを表示値に出す', async () => {
    const { page, view } = await open({ f1: () => 440 });
    VALUES['#p-ov'] = 'sp';
    /* 880 Hz の正弦波（横軸 5 kHz の窓では x = 400 × 880 / 5000 の近く） */
    const y = new Float32Array(FS);
    for (let i = 0; i < y.length; i++) y[i] = Math.sin((2 * Math.PI * 880 * i) / FS);
    view.set(y, FS);
    page.move('#s-svg', (400 * 880) / 5000, 50);
    /* 880 Hz は 1 点 7.8 Hz の目盛りの 113 番め（882.8 Hz）に出る。横軸 5 kHz の窓では x = 70.6 */
    expect(page.el('#s-rd').textContent).toMatch(/^f 882\.8 Hz（2\.006 倍） {3}CH1 −0\.4 dB$/);
    expect(page.el('#s-cur').attrs.d).toBe(`M70.6 0V${OH}`);
  });

  it('基音が 0 なら倍数を出さない', async () => {
    const { page, view } = await open({ f1: () => 0 });
    VALUES['#p-ov'] = 'sp';
    const y = new Float32Array(FS);
    for (let i = 0; i < y.length; i++) y[i] = Math.sin((2 * Math.PI * 880 * i) / FS);
    view.set(y, FS);
    page.move('#s-svg', (400 * 880) / 5000, 50);
    expect(page.el('#s-rd').textContent).not.toContain('倍');
  });

  it('表示を替えたら、前の表示の線を消す', async () => {
    const { page, view } = await open({ f1: () => 0 });
    view.set(sound(), FS);
    page.move('#w-svg', 100, 50);
    expect(page.el('#w-cur').attrs.d).not.toBe('');
    VALUES['#p-ov'] = 'sp';
    view.show();
    expect(page.el('#w-cur').attrs.d).toBe('');
  });

  it('3 つ目の表示の上のポインタの表示値は、その表示の側で扱う', async () => {
    const extra = { v: 'hm', id: 'h', draw: vi.fn(() => true), cursor: vi.fn() };
    const { page, view } = await open({ extra, f1: () => 0 });
    view.set(sound(), FS);
    VALUES['#p-ov'] = 'hm';
    view.show();
    page.move('#h-svg', 120, 40);
    expect(extra.cursor).toHaveBeenCalledWith(120);
    /* 離れたら、3 つ目の表示の線と表示値を消す */
    page.leave('#h-svg');
    expect(page.el('#h-cur').attrs.d).toBe('');
    expect(page.el('#h-rd').textContent).toBe('');
  });
});
