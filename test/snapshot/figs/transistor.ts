import { View } from '../../../src/lib/circuit/board/view';
import type { G } from '../../../src/lib/circuit/carrier';
import type { Open } from '../../../src/lib/circuit/charts';
import type { Pol } from '../../../src/tools/transistor/bjt';
import { Circuit } from '../../../src/tools/transistor/circuit';
import { type DemoId, demoOf, S } from '../../../src/tools/transistor/demos';
import { Inside } from '../../../src/tools/transistor/inside';
import type { Scene } from '../../../src/tools/transistor/scene';
import { canvas, type Scenes } from '../support';
import type { Tolerances } from '../tolerant';

const START = { ...S };
/** 広い画面と狭い画面で、重ねる絵とグラフ 2 枚を描き、図の中の値を返す */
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
function inside(pol: Pol, vb: number, w = 1) {
  Object.assign(S, START, { pol, vb, w });
  return draw(new Inside());
}
/** 場面「回路例」 */
function circuit(id: DemoId, set: Partial<typeof S> = {}) {
  Object.assign(S, START, set);
  const q = new Circuit();
  q.use(demoOf(id));
  return draw(q);
}

/**
 * blink: 切り替わる瞬間は電圧が急に変わるので、Math.exp・log の最終桁の差（CPU と OS で違う）が、切り替わる時刻の差に育つ。
 * 超越関数の結果を 1 ulp ほどずらした 4 回の計算で、消えかけた LED の明るさ（0.008 ほど）が最大 0.22% 変わった
 */
export const tolerance: Tolerances = { blink: 0.01 };

export default (): Scenes => ({
  off: () => inside('npn', 0),
  active: () => inside('npn', 1.4),
  saturated: () => inside('npn', 5),
  pnp: () => inside('pnp', 1.4),
  thick: () => inside('npn', 1.4, 20),
  switch: () => circuit('sw'),
  'switch-pnp': () => circuit('sw', { pol: 'pnp', sw: false }),
  dark: () => circuit('dark'),
  touch: () => circuit('touch'),
  'touch-one': () => circuit('touch', { two: false }),
  blink: () => circuit('blink'),
  amp: () => circuit('amp'),
});
