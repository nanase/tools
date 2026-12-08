import { describe, expect, it, vi } from 'vitest';
import { clearedFigure } from '../../src/lib/algo/fig-canvas';
import { fakeCanvas } from '../helpers/fake-canvas';

describe('clearedFigure', () => {
  it('大きさが変わると style.height を書いて onResize を呼び、全体を消す', () => {
    const { cv, g, log } = fakeCanvas();
    const onResize = () => log.push('onResize');
    expect(clearedFigure(cv, 100, 50, 2, onResize)).toBe(g);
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
    const { cv, log } = fakeCanvas(200, 100);
    const onResize = vi.fn();
    clearedFigure(cv, 100, 50, 2, onResize);
    expect(onResize).not.toHaveBeenCalled();
    expect(log).toEqual(['setTransform 2 0 0 2 0 0', 'clearRect 0 0 100 50', 'textBaseline middle']);
  });
  it('2D の文脈を作れなくても大きさは合わせ、null を返す', () => {
    const { cv, log } = fakeCanvas(300, 150, true);
    expect(clearedFigure(cv, 100, 50, 2)).toBeNull();
    expect(log).toEqual(['width 200', 'height 100', 'style.height 50px']);
  });
});
