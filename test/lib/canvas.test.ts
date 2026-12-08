import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitContext, pixelRatio, resizeCanvas } from '../../src/lib/gfx/canvas';
import { fakeCanvas } from '../helpers/fake-canvas';

afterEach(() => {
  vi.unstubAllGlobals();
});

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
    const { cv, log } = fakeCanvas();
    expect(resizeCanvas(cv, 100.3, 50.5, 1.5)).toBe(true);
    expect(log).toEqual(['width 150', 'height 76']);
  });
  it('同じ大きさなら書かずに false を返す', () => {
    const { cv, log } = fakeCanvas(200, 100);
    expect(resizeCanvas(cv, 100, 50, 2)).toBe(false);
    expect(log).toEqual([]);
  });
  it('高さだけが違っても両方を書く', () => {
    const { cv, log } = fakeCanvas(200, 99);
    expect(resizeCanvas(cv, 100, 50, 2)).toBe(true);
    expect(log).toEqual(['width 200', 'height 100']);
  });
  it('minPx を渡さなければ 0 になりうる', () => {
    const { cv } = fakeCanvas();
    resizeCanvas(cv, 0, 0, 2);
    expect([cv.width, cv.height]).toEqual([0, 0]);
  });
  it('minPx は画素の大きさの下限', () => {
    const { cv } = fakeCanvas();
    resizeCanvas(cv, 0, 0.2, 2, 1);
    expect([cv.width, cv.height]).toEqual([1, 1]);
  });
});

describe('fitContext', () => {
  it('大きさを合わせてから CSS の px の変換を設定する', () => {
    const { cv, g, log } = fakeCanvas();
    expect(fitContext(cv, 100, 50, 2)).toBe(g);
    expect(log).toEqual(['width 200', 'height 100', 'setTransform 2 0 0 2 0 0']);
  });
  it('大きさが同じでも変換は設定する', () => {
    const { cv, log } = fakeCanvas(200, 100);
    fitContext(cv, 100, 50, 2);
    expect(log).toEqual(['setTransform 2 0 0 2 0 0']);
  });
  it('minPx を resizeCanvas へ渡す', () => {
    const { cv } = fakeCanvas();
    fitContext(cv, 0, 0, 1, 1);
    expect([cv.width, cv.height]).toEqual([1, 1]);
  });
  it('2D の文脈を作れなければ null', () => {
    const { cv } = fakeCanvas(300, 150, true);
    expect(fitContext(cv, 100, 50, 2)).toBeNull();
  });
});
