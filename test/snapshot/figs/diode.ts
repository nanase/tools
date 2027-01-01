import { View } from '../../../src/lib/circuit/board/view';
import type { G } from '../../../src/lib/circuit/carrier';
import type { Open } from '../../../src/lib/circuit/charts';
import { Circuit } from '../../../src/tools/diode/circuit';
import { type DemoId, demoOf, restart, S } from '../../../src/tools/diode/demos';
import { kindOf } from '../../../src/tools/diode/device';
import { Inside } from '../../../src/tools/diode/inside';
import type { Scene } from '../../../src/tools/diode/scene';
import { canvas, type Scenes } from '../support';

/** 広い画面と狭い画面で、重ねる絵とグラフ 2 枚を描き、図の中の値を返す。later は落ち着いた後の操作 */
function draw(q: Scene, later: () => void = () => {}) {
  return [1000, 380].map((w) => {
    q.place(w);
    q.settle();
    later();
    const g = canvas(w, q.h).getContext('2d') as G;
    q.over(g, new View(q.frame), w);
    const [cw, ch] = [w === 1000 ? 460 : 340, 250];
    for (const c of q.charts()) {
      const o: Open = { g: canvas(cw, ch).getContext('2d') as G, w: cw, h: ch, c: (v) => v };
      c.draw(o);
    }
    return { h: q.h, texts: q.built?.texts(), lit: q.lit, charts: q.charts().map(({ title, keys }) => [title, keys]) };
  });
}
/** 場面「中を見る」。電源は e [V] */
function inside(kind: DiodeId, e: number, set: Partial<typeof S> = {}) {
  restart('pn');
  Object.assign(S, { src: 'dc' }, set, { kind: kindOf(kind) });
  const q = new Inside();
  q.e = q.vr = e;
  return draw(q);
}
type DiodeId = Parameters<typeof restart>[0];
/** 場面「回路例」 */
function circuit(id: DemoId, set: Partial<typeof S> = {}) {
  const d = demoOf(id);
  restart(d.kind);
  Object.assign(S, set);
  const q = new Circuit();
  q.use(d);
  return draw(q);
}

export default (): Scenes => ({
  forward: () => inside('pn', 6),
  reverse: () => inside('pn', -6),
  ac: () => inside('sb', 6, { src: 'ac' }),
  zener: () => inside('zd', -9),
  photo: () => inside('ph', -5),
  varicap: () => inside('vc', -3),
  bridge: () => circuit('br', { cap: true }),
  guard: () => circuit('guard', { pole: 'rev' }),
  /* 電流が流れているコイルのスイッチを切り、火花が飛んでいる所 */
  coil: () => {
    restart('pn');
    S.has = false;
    const q = new Circuit();
    q.use(demoOf('fly'));
    return draw(q, () => {
      S.sw = true;
      q.step(6);
      S.sw = false;
      q.step(0.02);
    });
  },
  steady: () => circuit('zener'),
  clip: () => circuit('clip'),
  light: () => circuit('light'),
  tune: () => circuit('tune'),
});
