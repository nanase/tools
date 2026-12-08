import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitContext, fitFigure, pixelRatio, resizeCanvas } from '../../src/lib/gfx/canvas';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 大きさの書き込み・文脈の呼び出しを順に記録する canvas の偽物。noContext は 2D の文脈を作れない環境 */
function fake(width = 300, height = 150, noContext = false) {
  const log: string[] = [];
  const g = {
    setTransform: (...a: number[]) => log.push(`setTransform ${a.join(' ')}`),
    clearRect: (...a: number[]) => log.push(`clearRect ${a.join(' ')}`),
    set textBaseline(v: string) {
      log.push(`textBaseline ${v}`);
    },
  };
  const cv = {
    get width() {
      return width;
    },
    set width(v: number) {
      width = v;
      log.push(`width ${v}`);
    },
    get height() {
      return height;
    },
    set height(v: number) {
      height = v;
      log.push(`height ${v}`);
    },
    style: {
      set height(v: string) {
        log.push(`style.height ${v}`);
      },
    },
    getContext: () => (noContext ? null : g),
  };
  return { cv: cv as unknown as HTMLCanvasElement, g: g as unknown as CanvasRenderingContext2D, log };
}

describe('pixelRatio', () => {
  it('画面の画素密度を上限で抑える', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    expect(pixelRatio(2)).toBe(2);
    expect(pixelRatio(Infinity)).toBe(3);
  });
  it('上限より小さい値はそのまま返す', () => {
    vi.stubGlobal('devicePixelRatio', 1.25);
    expect(pixelRatio(2)).toBe(1.25);
  });
  it('画素密度が 0 のときは 1', () => {
    vi.stubGlobal('devicePixelRatio', 0);
    expect(pixelRatio(2)).toBe(1);
  });
});

describe('resizeCanvas', () => {
  it('CSS の大きさ × 画素密度を丸めて書き、true を返す', () => {
    const { cv, log } = fake();
    expect(resizeCanvas(cv, 100.3, 50.5, 1.5)).toBe(true);
    expect(log).toEqual(['width 150', 'height 76']);
  });
  it('同じ大きさなら書かずに false を返す', () => {
    const { cv, log } = fake(200, 100);
    expect(resizeCanvas(cv, 100, 50, 2)).toBe(false);
    expect(log).toEqual([]);
  });
  it('高さだけが違っても両方を書く', () => {
    const { cv, log } = fake(200, 99);
    expect(resizeCanvas(cv, 100, 50, 2)).toBe(true);
    expect(log).toEqual(['width 200', 'height 100']);
  });
  it('minPx を渡さなければ 0 になりうる', () => {
    const { cv } = fake();
    resizeCanvas(cv, 0, 0, 2);
    expect([cv.width, cv.height]).toEqual([0, 0]);
  });
  it('minPx は画素の大きさの下限', () => {
    const { cv } = fake();
    resizeCanvas(cv, 0, 0.2, 2, 1);
    expect([cv.width, cv.height]).toEqual([1, 1]);
  });
});

describe('fitContext', () => {
  it('大きさを合わせてから CSS の px の変換を設定する', () => {
    const { cv, g, log } = fake();
    expect(fitContext(cv, 100, 50, 2)).toBe(g);
    expect(log).toEqual(['width 200', 'height 100', 'setTransform 2 0 0 2 0 0']);
  });
  it('大きさが同じでも変換は設定する', () => {
    const { cv, log } = fake(200, 100);
    fitContext(cv, 100, 50, 2);
    expect(log).toEqual(['setTransform 2 0 0 2 0 0']);
  });
  it('minPx を resizeCanvas へ渡す', () => {
    const { cv } = fake();
    fitContext(cv, 0, 0, 1, 1);
    expect([cv.width, cv.height]).toEqual([1, 1]);
  });
  it('2D の文脈を作れなければ null', () => {
    const { cv } = fake(300, 150, true);
    expect(fitContext(cv, 100, 50, 2)).toBeNull();
  });
});

describe('fitFigure', () => {
  it('大きさが変わると style.height を書いて onResize を呼び、全体を消す', () => {
    const { cv, g, log } = fake();
    const onResize = () => log.push('onResize');
    expect(fitFigure(cv, 100, 50, 2, onResize)).toBe(g);
    expect(log).toEqual([
      'width 200',
      'height 100',
      'style.height 50px',
      'onResize',
      'setTransform 2 0 0 2 0 0',
      'clearRect 0 0 100 50',
      'textBaseline middle',
    ]);
  });
  it('大きさが同じなら style.height も onResize もない', () => {
    const { cv, log } = fake(200, 100);
    const onResize = vi.fn();
    fitFigure(cv, 100, 50, 2, onResize);
    expect(onResize).not.toHaveBeenCalled();
    expect(log).toEqual(['setTransform 2 0 0 2 0 0', 'clearRect 0 0 100 50', 'textBaseline middle']);
  });
  it('2D の文脈を作れなくても大きさは合わせ、null を返す', () => {
    const { cv, log } = fake(300, 150, true);
    expect(fitFigure(cv, 100, 50, 2)).toBeNull();
    expect(log).toEqual(['width 200', 'height 100', 'style.height 50px']);
  });
});
