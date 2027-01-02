/** 右端が現在の波形のグラフ: 点の説明を書く側 */
import { describe, expect, it } from 'vitest';
import type { Open } from '../src/lib/circuit/charts';
import { type Mark, traceChart } from '../src/lib/circuit/trace-chart';

/** 幅 340 のグラフに点を重ね、説明のそろえ方を返す。点は右端（x = 328）から rest [px] 左に置く */
function sideOf(rest: number, room?: number): CanvasTextAlign {
  let side: CanvasTextAlign = 'center';
  const g = {
    textAlign: 'center',
    fillText(s: string) {
      if (s === '説明') side = this.textAlign as CanvasTextAlign;
    },
  };
  const noop = (): void => undefined,
    o: Open = {
      g: new Proxy(g, { get: (q, k) => Reflect.get(q, k) ?? noop }) as unknown as CanvasRenderingContext2D,
      w: 340,
      h: 230,
      c: (v) => v,
    },
    mark: Mark = { t: 1 - rest / 270, v: 0.5, s: '説明', room };
  traceChart(o, { title: '', traces: [], now: 1, span: 1, tick: 0.1, tickText: '', range: [0, 1], unit: 'V', mark });
  return side;
}
describe('点の説明', () => {
  it('右端まで 130 px より狭ければ左に、広ければ右に書く', () => {
    expect(sideOf(129)).toBe('right');
    expect(sideOf(131)).toBe('left');
  });
  it('room で、左に書く範囲を変えられる', () => {
    expect(sideOf(131, 180)).toBe('right');
    expect(sideOf(181, 180)).toBe('left');
  });
});
