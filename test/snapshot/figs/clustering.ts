import { runLimited } from '../../../src/tools/clustering/algos';
import type { Params, Run } from '../../../src/tools/clustering/core';
import { ctxOf, drawnData, makeData } from '../../../src/tools/clustering/data';
import {
  cutHeight,
  dendroCut,
  dendroY,
  drawCanvas,
  drawRun,
  drawTruth,
  readColors,
  sideBox,
} from '../../../src/tools/clustering/fig';
import { FAMILIES, METHODS } from '../../../src/tools/clustering/methods';
import { canvas, type Scenes } from '../support';

/** 計算の途中・最後の 2 コマを、大きい図と小さい図（thumb）で描く */
function runOf(mid: string): Run {
  const d = makeData('blobs', 60, 1),
    m = METHODS.find((x) => x.id === mid);
  if (!m) throw new Error(mid);
  const p: Params = m.def(ctxOf(d));
  return runLimited(mid, d, p);
}

/** 手法を分類ごとに、図の中の部品（点・重心・領域・樹形図・到達可能距離・決定グラフ）をまとめて描く */
export default (): Scenes => {
  readColors();
  const out: Scenes = {};
  for (const fam of FAMILIES) {
    out[fam] = () =>
      Object.fromEntries(
        METHODS.filter((m) => m.g === fam).map((m) => {
          const run = runOf(m.id),
            cv = canvas(560, 340),
            th = canvas(160, 100),
            last = run.frames.length - 1;
          for (const fi of [0, Math.round(last / 2), last]) drawRun(cv, run, fi, { regions: true });
          drawRun(cv, run, last, { regions: false });
          drawRun(th, run, last, { thumb: true });
          drawRun(th, run, Math.round(last / 2), { thumb: true, regions: true });
          return [m.id, { frames: last + 1, nc: run.nc, noise: run.noise, ari: run.ari, iters: run.iters }];
        }),
      );
  }
  /* 樹形図の切断線・到達可能距離・決定グラフの座標の換算 */
  out.side = () => {
    const L = sideBox(560, 340),
      dendro = runOf('single').side,
      px = [0, 100, 300, 560].map((y) => (dendro?.type === 'dendro' ? dendroCut(dendro, L, y) : null));
    return {
      L,
      px,
      y: dendro?.type === 'dendro' ? dendroY(dendro.hMax, L, cutHeight(dendro, 60)) : null,
    };
  };
  out.truth = () => {
    const cv = canvas(160, 100);
    for (const id of ['blobs', 'moons', 'uniform'] as const) drawTruth(cv, makeData(id, 60, 1));
    drawTruth(cv, makeData('circles', 60, 2, 0.1));
  };
  out.canvas = () => {
    const cv = canvas(560, 340),
      x = [0.3, 0.5, 0.9, 1.2],
      y = [0.2, 0.5, 0.4, 0.8],
      t = [0, 0, 1, 1];
    drawCanvas(cv, [], [], []);
    drawCanvas(cv, x, y, t);
    drawTruth(canvas(160, 100), drawnData(x, y, t));
  };
  return out;
};
