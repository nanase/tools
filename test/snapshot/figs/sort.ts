import { ALGS } from '../../../src/tools/sort/algorithms';
import { gen } from '../../../src/tools/sort/data';
import { drawAux, drawBars, readColors } from '../../../src/tools/sort/fig';
import { Run } from '../../../src/tools/sort/run';
import { canvas, type Scenes } from '../support';

const show = { pivot: true, range: true, fix: true, info: true, aux: true };

/** 全アルゴリズムを 32 個のランダムな並びで、途中と最後に描く */
export default (): Scenes => {
  readColors();
  const out: Scenes = {};
  for (const a of ALGS) {
    out[a.id] = () => {
      const r = new Run(a, gen('random', 32, 1), 20000);
      const cv = canvas(320, 120),
        ax = canvas(320, 40);
      r.seek(r.total / 3);
      drawBars(cv, r, show, false);
      drawAux(ax, r);
      r.seek((r.total * 2) / 3);
      drawBars(cv, r, show, true);
      r.seek(r.total);
      drawBars(cv, r, show, false);
      return { total: r.total, trunc: r.trunc };
    };
  }
  return out;
};
