import { BifFig, type BifState, drawCob, drawTs, LyFig, lamAt, readCol } from '../../../src/tools/bifurcation/fig';
import { MAPS, type MapId } from '../../../src/tools/bifurcation/map';
import { MAP_INFO, type View } from '../../../src/tools/bifurcation/params';
import { canvas, type Scenes } from '../support';
import type { Tolerances } from '../tolerant';

/** 分岐図・リアプノフ指数・クモの巣図・時系列を、写像ごとの既定の範囲と r で描く。拡大・掃引中・ドラッグの四角も */
export default (): Scenes => {
  const col = readCol();
  const state = (id: MapId, over: Partial<BifState> = {}, v?: View): BifState => {
    const m = MAPS[id];
    const [r0, r1] = m.view,
      [y0, y1] = m.xs ?? m.x;
    return {
      m,
      span: r1 - r0,
      v: v ?? { r0, r1, y0, y1 },
      r: MAP_INFO[id].v,
      x0: m.x0,
      sym: MAP_INFO[id].sym,
      rev: null,
      box: null,
      ...over,
    };
  };
  const all = (s: BifState) => {
    const bif = new BifFig(canvas(300, 160)),
      ly = new LyFig(canvas(300, 80)),
      lam = lamAt(s.m, s.r, s.x0);
    bif.draw(s, col);
    ly.draw(s, lam, col);
    drawCob(canvas(160, 160), s, col);
    drawTs(canvas(160, 160), s, col);
    return { lam };
  };
  const out: Scenes = {};
  for (const id of Object.keys(MAPS) as MapId[]) out[id] = () => all(state(id));
  out['logistic-chaos-sweep'] = () =>
    all(state('logistic', { r: 3.9, rev: 3.7, box: { x0: 150, y0: 40, x1: 220, y1: 100 } }));
  out['logistic-zoom'] = () =>
    all(state('logistic', { r: 3.85 }, { r0: 3.8406, r1: 3.8572, y0: 0.43, y1: 0.55, deep: 2 }));
  out['logistic-flip'] = () => all(state('logistic', { r: 3.5 }, { r0: 3.4, r1: 3.6, y0: 0.28, y1: 0.92, flip: true }));
  return out;
};

/**
 * neuron の既定の r = 0.65 はカオスで、tanh の最後のビットの違い（CPU で違う）が指数を揺らす。
 * 超越関数の結果を 1 ulp ずらした 40 回の計算で、4σ が指数の 9.9 %。ほかの写像の既定の r は周期か、+ と * だけの写像
 */
export const tolerance: Tolerances = { neuron: 0.2 };
