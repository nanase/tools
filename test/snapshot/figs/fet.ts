import { View } from '../../../src/lib/circuit/board/view';
import type { G } from '../../../src/lib/circuit/carrier';
import type { Open } from '../../../src/lib/circuit/charts';
import { Circuit } from '../../../src/tools/fet/circuit';
import { type DemoId, demoOf, S } from '../../../src/tools/fet/demos';
import { Inside } from '../../../src/tools/fet/inside';
import type { Pol } from '../../../src/tools/fet/mos';
import { Opened, REALS, type RealId } from '../../../src/tools/fet/opened';
import type { Scene } from '../../../src/tools/fet/scene';
import { canvas, type Scenes } from '../support';

const START = { ...S };
/** 広い画面と狭い画面で、重ねる絵とグラフを描き、図の中の値を返す */
function draw(q: Scene) {
  return [1000, 380].map((w) => {
    q.place(w);
    q.settle();
    const g = canvas(w, q.h).getContext('2d') as G;
    q.over(g, new View(q.frame), w);
    const [cw, ch] = [w === 1000 ? 460 : 340, 250];
    for (const c of q.charts()) {
      const o: Open = { g: canvas(cw, ch).getContext('2d') as G, w: cw, h: ch, c: (v) => v };
      c.draw(o);
    }
    const { h, built, lit, off, state, rate } = q;
    return {
      h,
      texts: built?.texts(),
      lit,
      off,
      state,
      rate,
      charts: q.charts().map(({ title, keys }) => [title, keys]),
    };
  });
}
/** 場面「中を見る」 */
function inside(ch: Pol, vg: number) {
  Object.assign(S, START, { ch, vg });
  return draw(new Inside());
}
/** 場面「回路例」 */
function circuit(id: DemoId, set: Partial<typeof S> = {}) {
  Object.assign(S, START, set);
  const q = new Circuit();
  q.use(demoOf(id));
  return draw(q);
}
/** 場面「種類と構造」。t は分解の程度 */
function opened(id: RealId, high: boolean, t = 1) {
  Object.assign(S, START);
  const q = new Opened();
  q.kind = REALS.find((r) => r.id === id) ?? REALS[0];
  q.high = high;
  q.t = q.to = t;
  return draw(q);
}

export default (): Scenes => ({
  off: () => inside('n', 0),
  saturation: () => inside('n', 2.5),
  linear: () => inside('n', 5),
  'p-saturation': () => inside('p', 3.8),
  switch: () => circuit('sw'),
  'switch-p': () => circuit('sw', { pol: 'p', sw: false }),
  pwm: () => circuit('pwm'),
  inverter: () => circuit('inv', { vi: 2.3 }),
  touch: () => circuit('touch', { pad: 'up' }),
  reverse: () => circuit('rev'),
  'reverse-wrong': () => circuit('rev', { right: false }),
  amp: () => circuit('amp'),
  small: () => opened('small', true),
  'small-closed': () => opened('small', false, 0),
  power: () => opened('power', true),
  cmos: () => opened('cmos', false),
  jfet: () => opened('jfet', true),
  'jfet-off': () => opened('jfet', false),
});
