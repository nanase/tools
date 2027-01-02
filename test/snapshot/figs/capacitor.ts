import { View } from '../../../src/lib/circuit/board/view';
import type { G } from '../../../src/lib/circuit/carrier';
import type { Open } from '../../../src/lib/circuit/charts';
import { traceChart } from '../../../src/lib/circuit/trace-chart';
import { Circuit, Clock } from '../../../src/tools/capacitor/circuit';
import { type DemoId, demoOf } from '../../../src/tools/capacitor/demos';
import { Inside } from '../../../src/tools/capacitor/inside';
import { Opened, REALS } from '../../../src/tools/capacitor/opened';
import type { Plates } from '../../../src/tools/capacitor/plates';
import type { Scene } from '../../../src/tools/capacitor/scene';
import { canvas, type Scenes } from '../support';

/** 広い画面と狭い画面で、重ねる絵と波形を描き、図の中の値を返す */
function draw(q: Scene) {
  return [1000, 380].map((w) => {
    q.place(w);
    q.pose(10);
    if (q.over) q.over(canvas(w, q.h).getContext('2d') as G, new View(q.frame), w);
    const [cw, ch] = [w === 1000 ? 460 : 340, 230];
    for (const c of q.charts()) {
      const o: Open = { g: canvas(cw, ch).getContext('2d') as G, w: cw, h: ch, c: (v) => v };
      traceChart(o, c);
    }
    const { built } = q;
    return {
      h: q.h,
      rate: q.rate,
      texts: built?.texts(),
      volts: built?.volts(),
      moved: built?.moved(),
      lit: { ...q.lit },
      turn: { ...q.turn },
      off: q.off,
      charts: q.charts().map(({ title, traces, mark }) => [title, traces.map((t) => t.name), mark]),
    };
  });
}
/** 場面「中を見る」を、設定 set で sec [s] 進める */
function inside(sec: number, set: Partial<Plates> = {}, then: (q: Inside) => void = () => {}) {
  const q = new Inside();
  Object.assign(q.cell, set);
  q.empty();
  q.place(1000);
  for (let t = 0; t < sec; t += 0.05) q.step(0.05);
  then(q);
  return draw(q);
}
/** 回路例 id を、コンデンサなしとありで描く。操作してから画面の時間で sec [s] 進める */
function circuit(id: DemoId, sec = 0) {
  const clock = new Clock(),
    d = demoOf(id);
  clock.use(id, d.c0);
  if (sec) {
    clock.act();
    clock.run(sec / d.slow);
  }
  return ([0, 1] as const).map((k) => draw(new Circuit(clock, k)));
}

export default (): Scenes => ({
  charge: () => inside(3),
  discharge: () =>
    inside(6, {}, (q) => {
      q.cell.pos = 'dis';
      q.mark();
      q.step(0.5);
    }),
  /* 切り離して間隔を狭めると、電荷はそのままで電圧が下がる */
  apart: () =>
    inside(6, {}, (q) => {
      q.cell.pos = 'off';
      q.cell.aim.gap = 0.5;
      q.step(1);
    }),
  ac: () => inside(3.2, { ac: true, e: 8 }),
  ripple: () => circuit('ripple'),
  hold: () => circuit('hold', 2),
  flash: () => circuit('flash', 1),
  bounce: () => circuit('bounce', 4),
  treble: () => circuit('treble'),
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
