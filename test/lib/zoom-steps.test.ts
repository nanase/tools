/** 段のある図の拡大の量（lib/ui/zoom-steps.ts） */
import { describe, expect, it } from 'vitest';
import { CALM, HOLD, MAX, pinchStep, Steps, stopAt, wheelStep } from '../../src/lib/ui/zoom-steps';

describe('拡大', () => {
  const wheel = (deltaY: number, o: { deltaMode?: number; ctrlKey?: boolean } = {}): number =>
    wheelStep({ deltaY, deltaMode: 0, ctrlKey: false, ...o });
  it('上へ回すと拡大し、1 回の量には上限がある', () => {
    expect(wheel(-100)).toBeCloseTo(0.12);
    expect(wheel(100)).toBeCloseTo(-0.12);
    expect(wheel(-5000)).toBe(wheel(-120));
    expect(wheel(-3, { deltaMode: 1 })).toBeCloseTo(wheel(-90));
    expect(wheel(-10, { ctrlKey: true })).toBeGreaterThan(wheel(-10));
  });
  it('2 本指を広げると拡大し、同じだけ狭めると元に戻る', () => {
    expect(pinchStep(100, 200)).toBeCloseTo(0.35, 2);
    expect(pinchStep(100, 200) + pinchStep(200, 100)).toBeCloseTo(0);
    expect(pinchStep(0, 100)).toBe(0);
  });
  it('段を通り過ぎずに止まる', () => {
    expect(stopAt(0.95, 1.07)).toBe(1);
    expect(stopAt(1, 1.12)).toBeCloseTo(1.12);
    expect(stopAt(1.05, 0.93)).toBe(1);
    expect(stopAt(1, 0.88)).toBeCloseTo(0.88);
    expect(stopAt(2.95, 3.3)).toBe(MAX);
    expect(stopAt(MAX, 3.2)).toBe(MAX);
    expect(stopAt(0, -0.2)).toBe(0);
  });
  it('ホイールを回し続けると、段で少し止まってから先へ進む', () => {
    const s = new Steps();
    const seen: number[] = [];
    let goal = 0;
    for (let t = 1000; goal < MAX && t < 9000; t += 40) {
      goal = s.move(goal, 0.12, t);
      seen.push(goal);
    }
    expect(goal).toBe(MAX);
    for (const k of [1, 2]) {
      const stay = seen.filter((v) => v === k).length * 40;
      expect(stay).toBeGreaterThanOrEqual(HOLD);
      expect(stay).toBeLessThan(HOLD + 80);
    }
  });
  it('「画面」で縮小する向きと、ページを動かしている途中は、ページのスクロールに渡す', () => {
    const s = new Steps();
    expect(s.passes(0, -0.1, 1000)).toBe(true);
    expect(s.passes(0, 0.1, 1000)).toBe(false);
    expect(s.passes(MAX, 0.1, 1000)).toBe(false);
    s.scrolled = 1000;
    expect(s.passes(0, 0.1, 1000 + CALM - 1)).toBe(true);
    expect(s.passes(0, 0.1, 1000 + CALM)).toBe(false);
  });
  it('「画面」に戻った直後の勢いは、ページに渡さない', () => {
    const s = new Steps();
    expect(s.move(0.05, -0.12, 1000)).toBe(0);
    expect(s.passes(0, -0.1, 1000 + HOLD - 1)).toBe(false);
    expect(s.passes(0, -0.1, 1000 + HOLD)).toBe(true);
  });
});
