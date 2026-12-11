import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DotRun, NetColors } from '../../src/lib/circuit/flow';

/** 粒の代わり。書いた属性を残す */
function circle() {
  const attrs: Record<string, string> = {};
  return { attrs, setAttribute: (k: string, v: string) => (attrs[k] = v) };
}

type Pts = [number, number][];

/** 間隔 14 の粒の列を作る */
const dotRun = (pts: Pts) => new DotRun({ appendChild: () => {} } as unknown as Element, pts, 14, 'pt');

/** 粒の座標と表示の状態 */
const placed = (run: DotRun) =>
  (run.dots as unknown as ReturnType<typeof circle>[]).map(({ attrs }) => [attrs.cx, attrs.cy, attrs.visibility]);

beforeEach(() => vi.stubGlobal('document', { createElementNS: circle }));
afterEach(() => vi.unstubAllGlobals());

describe('DotRun の長さ 0 の折れ線', () => {
  it.each<[string, Pts]>([
    [
      '同じ点が 2 つ',
      [
        [10, 20],
        [10, 20],
      ],
    ],
    ['点が 1 つ', [[10, 20]]],
  ])('%s: 粒をその点に置き、進みは 0 のまま', (_, pts) => {
    const run = dotRun(pts);
    /* 呼ぶ側と同じように、間隔の剰余で次の進みを作る（間隔が 0 なので NaN） */
    run.show((run.ph + 5) % run.gap);
    expect(run.ph).toBe(0);
    expect(placed(run)).toEqual([['10.0', '20.0', 'visible']]);
  });

  it('点が無い: 粒を作らない', () => {
    const run = dotRun([]);
    expect(run.dots).toHaveLength(0);
    expect(run.gap).toBe(0);
    run.show((run.ph + 5) % run.len);
    expect(run.ph).toBe(0);
    expect(() => run.hide()).not.toThrow();
  });
});

describe('DotRun の長さ 0 の区間', () => {
  it('長さ 0 の区間は飛ばして、残りの区間に粒を置く', () => {
    const run = dotRun([
      [0, 0],
      [0, 0],
      [14, 0],
      [14, 0],
      [14, 14],
      [14, 14],
    ]);
    run.show(7);
    expect(run.ph).toBe(7);
    expect(placed(run)).toEqual([
      ['7.0', '0.0', 'visible'],
      ['14.0', '7.0', 'visible'],
    ]);
  });
});

describe('NetColors', () => {
  it('color は、読む前の 2 色の間を電圧の割合で混ぜ、範囲の外は端で止める', () => {
    const c = new NetColors({} as Element, '--v0', '--v1', ['#000', '#fff']);
    expect(c.color(0, 5)).toBe('rgb(150,150,150)');
    expect(c.color(2.5, 5)).toBe('rgb(125,165,95)');
    expect(c.color(9, 5)).toBe('rgb(100,180,40)');
    expect(c.color(-1, 5)).toBe('rgb(150,150,150)');
    expect(c.color(3, 0)).toBe('rgb(150,150,150)');
  });
});
