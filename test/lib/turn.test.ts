import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Turn } from '../../src/lib/ui/turn';

type Handler = (e: object) => void;
/** 使う属性とメソッドだけを持つ要素の偽物 */
function el() {
  const on = new Map<string, Handler>(),
    classes = new Set<string>();
  return {
    classes,
    disabled: true,
    classList: { add: (c: string) => classes.add(c) },
    addEventListener: (t: string, f: Handler) => on.set(t, f),
    setPointerCapture: () => {},
    focus: () => {},
    fire: (t: string, e: object = {}) =>
      on.get(t)?.({ button: 0, pointerType: 'mouse', preventDefault: () => {}, ...e }),
  };
}

const HOME = { yaw: 0.2, pitch: 0.5 };
let face: ReturnType<typeof el>, back: ReturnType<typeof el>, box: ReturnType<typeof el>;
const changed = vi.fn();
const make = (): Turn => {
  const parts: Record<string, unknown> = { '.xx-turn': face, '.xx-back': back };
  return new Turn(
    Object.assign(box, { querySelector: (q: string) => parts[q] }) as unknown as HTMLElement,
    HOME,
    { yaw: 1, low: 0.1, high: 1.2 },
    { prefix: 'xx', perPx: 0.01, perKey: 0.1, changed },
  );
};
beforeEach(() => {
  face = el();
  back = el();
  box = el();
  changed.mockClear();
});

describe('Turn', () => {
  it('引いた分だけ回り、範囲で止まる', () => {
    const t = make();
    face.fire('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    face.fire('pointermove', { pointerId: 1, clientX: 110, clientY: 120 });
    expect(t.pose.yaw).toBeCloseTo(0.1, 9);
    expect(t.pose.pitch).toBeCloseTo(0.6, 9);
    expect(back.disabled).toBe(false);
    expect(box.classes.has('xx-turned')).toBe(true);
    face.fire('pointermove', { pointerId: 1, clientX: 900, clientY: 900 });
    expect(t.pose).toEqual({ yaw: -1, pitch: 1.2 });
    expect(changed).toHaveBeenCalledTimes(2);
  });
  it('2 本目の指の動きと、2 本目を離したことは受けない', () => {
    const t = make();
    face.fire('pointerdown', { pointerId: 1, clientX: 100, clientY: 100 });
    face.fire('pointerdown', { pointerId: 2, clientX: 300, clientY: 100 });
    face.fire('pointermove', { pointerId: 2, clientX: 350, clientY: 100 });
    expect(t.pose).toEqual(HOME);
    face.fire('pointerup', { pointerId: 2 });
    face.fire('pointermove', { pointerId: 1, clientX: 110, clientY: 100 });
    expect(t.pose.yaw).toBeCloseTo(0.1, 9);
  });
  it('矢印キーで回り、Home キーで元に戻る', () => {
    const t = make();
    face.fire('keydown', { key: 'ArrowRight' });
    expect(t.pose.yaw).toBeCloseTo(0.3, 9);
    face.fire('keydown', { key: 'Home' });
    expect(t.pose).toEqual(HOME);
    expect(back.disabled).toBe(true);
  });
});
