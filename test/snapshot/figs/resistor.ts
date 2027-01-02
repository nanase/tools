import { View } from '../../../src/lib/circuit/board/view';
import type { G } from '../../../src/lib/circuit/carrier';
import type { Open } from '../../../src/lib/circuit/charts';
import { draw as chart } from '../../../src/tools/resistor/charts';
import { Demos } from '../../../src/tools/resistor/demos';
import { Inside } from '../../../src/tools/resistor/inside';
import { Opened, REALS } from '../../../src/tools/resistor/opened';
import type { Scene } from '../../../src/tools/resistor/scene';
import { canvas, type Scenes } from '../support';

/** 広い画面と狭い画面で、重ねる絵とグラフを描き、図の中の値を返す */
function draw(q: Scene, then: () => void = () => {}) {
  return [1000, 380].map((w) => {
    q.place(w);
    then();
    q.pose(10);
    if (q.over) q.over(canvas(w, q.h).getContext('2d') as G, new View(q.frame), w);
    const [cw, ch] = [w === 1000 ? 460 : 340, 230];
    for (const c of q.charts())
      chart({ g: canvas(cw, ch).getContext('2d') as G, w: cw, h: ch, c: (v) => v } as Open, c);
    const { built } = q;
    return {
      h: q.h,
      rate: q.rate,
      texts: built?.texts(),
      volts: built?.volts(),
      moved: built?.moved(),
      lit: { ...q.lit },
      turn: { ...q.turn },
      off: [...q.off],
      charts: q.charts().map(({ title }) => title),
    };
  });
}
/** 場面「中を見る」。電子の動きは刻みの差が育つので、0.5 秒だけ進める */
function inside(e: number, r: number) {
  const q = new Inside();
  q.settle();
  Object.assign(q, { e, r });
  return draw(q, () => {
    for (let k = 0; k < 30; k++) q.step(1 / 60);
  });
}
/** 場面「回路例」 */
function demo(id: Demos['id'], set: Partial<Demos['ops']> = {}) {
  const q = new Demos();
  Object.assign(q.ops, set);
  q.use(id);
  return draw(q);
}

export default (): Scenes => ({
  first: () => inside(5, 220),
  hot: () => inside(10, 150),
  led: () => demo('led'),
  divide: () => demo('divide', { r1: 1000, r2: 10000 }),
  pull: () => demo('pull'),
  open: () => demo('pull', { has: false }),
  shunt: () => demo('shunt', { n: 3, rs: 0.2 }),
  volume: () => demo('volume'),
  ntc: () => demo('ntc', { temp: 60 }),
  ...Object.fromEntries(
    REALS.map((r) => [
      `real-${r.id}`,
      () => {
        const q = new Opened();
        q.kind = r;
        q.aim(1, true);
        return draw(q);
      },
    ]),
  ),
});
