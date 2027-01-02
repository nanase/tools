import { describe, expect, it, vi } from 'vitest';
import { bar, lengthOf, roundLength } from '../../src/lib/gfx/figure-marks';

describe('長さの目盛り', () => {
  it('長さを読みやすい単位で書く', () => {
    expect([2000, 50, 12, 10, 5, 1.5, 1, 0.05, 0.001, 2e-5, 5e-7].map(lengthOf)).toEqual([
      '2 m',
      '5 cm',
      '1.2 cm',
      '1 cm',
      '5 mm',
      '1.5 mm',
      '1 mm',
      '50 µm',
      '1 µm',
      '20 nm',
      '0.5 nm',
    ]);
  });
  it('上限に収まる最も長い 1・2・5 の倍数を選ぶ', () => {
    expect([0.1, 0.05, 0.03, 0.01].map((mm) => roundLength(mm, 120))).toEqual([10, 5, 2, 1]);
  });
  it('選んだ長さの分だけ線を引き、その長さを書く', () => {
    vi.stubGlobal('document', { body: null });
    vi.stubGlobal('getComputedStyle', () => ({ fontFamily: 'sans-serif' }));
    const at: number[][] = [];
    const said: unknown[][] = [];
    const g = {
      setLineDash: () => {},
      beginPath: () => {},
      stroke: () => {},
      strokeText: () => {},
      lineTo: (x: number, y: number) => at.push([x, y]),
      fillText: (...a: unknown[]) => said.push(a),
    } as unknown as CanvasRenderingContext2D;
    bar(g, 0.1, 14, 200);
    const shape = [
      [14, 194],
      [14, 200],
      [114, 200],
      [114, 194],
    ];
    expect(at).toEqual([...shape, ...shape]);
    expect(said).toEqual([['1 cm', 64, 187]]);
    vi.unstubAllGlobals();
  });
});
