import { type Cell, drawFig, figHeight, readColors, rowAt } from '../../../src/tools/list-queue-stack/fig';
import { barVals, baseTokens, DEFS, type Def, runTrace, type Token } from '../../../src/tools/list-queue-stack/model';
import { canvas, type Scenes } from '../support';

const N = 12;

const cellOf = (d: Def, tokens: Token[], pre = 0): Cell => ({
  trace: runTrace(d, { n: N, vals: barVals('rand', N, 3), tokens, pre, seed: 3 }),
  pos: new Map(),
});

/** 7 種を、まとめて入れて出す途中と最後で描く。交互の操作・個別の操作・比較の枠（cmp）と行の当たり判定も */
export default (): Scenes => {
  readColors();
  const out: Scenes = {};
  for (const d of DEFS) {
    out[d.id] = () => {
      const cell = cellOf(d, baseTokens('bulk', N, 3));
      const cv = canvas(700, 200);
      const last = cell.trace.frames.length - 1;
      const moving = [0, Math.round(last / 3), Math.round((last * 2) / 3), last].map((step) =>
        drawFig(cv, [cell], { cmp: false, via: true, hear: 0, n: N, step, snap: true, k: 1 }),
      );
      /* 位置を引き継いだまま次の手へ進め、動いている最中を描く */
      const mid = drawFig(cv, [cell], {
        cmp: false,
        via: true,
        hear: 0,
        n: N,
        step: Math.round(last / 3) + 1,
        snap: false,
        k: 0.3,
      });
      return { frames: last + 1, moving, mid };
    };
  }
  out.mix = () => {
    const cell = cellOf(DEFS[1], baseTokens('mix', N, 3));
    return drawFig(canvas(700, 200), [cell], { cmp: false, via: true, hear: 0, n: N, step: 10, snap: true, k: 1 });
  };
  out.ops = () => {
    const keys: Token[] = ['in', 'in', 'in', 'in', 'mid+', 'front+', 'back+', 'mid-', 'front-', 'back-', 'get', 'find'];
    const cv = canvas(700, 200);
    return DEFS.filter((d) => d.ops.length > 4).map((d) => {
      const cell = cellOf(d, keys, 3);
      return drawFig(cv, [cell], {
        cmp: false,
        via: true,
        hear: 0,
        n: N,
        step: cell.trace.frames.length - 1,
        snap: true,
        k: 1,
      });
    });
  };
  out.cmp = () => {
    const cells = DEFS.map((d) => cellOf(d, baseTokens('bulk', N, 3)));
    const cv = canvas(700, 400);
    const moving = [8, 20].map((step) =>
      drawFig(cv, cells, { cmp: true, via: true, hear: 2, n: N, step, snap: true, k: 1 }),
    );
    const rows = [0, 40, 130, 260, 390, 700].map((y) => rowAt(y, cells.length, 700, true));
    return { moving, h: figHeight(cells.length, 700, true), rows };
  };
  return out;
};
