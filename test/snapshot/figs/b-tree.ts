import { makeKeys, vmOf } from '../../../src/lib/algo/tree-keys';
import { DEFS } from '../../../src/tools/b-tree/defs';
import { type Cell, drawFig, hitAt, readColors } from '../../../src/tools/b-tree/fig';
import { makeOps } from '../../../src/tools/b-tree/ops';
import { runTrace } from '../../../src/tools/b-tree/run';
import { canvas, type Scenes } from '../support';

const N = 15;

/** 7 種の木を、追加・検索・削除の途中と最後で描く。比較の枠（cmp）と、なぞったノード・当たり判定も */
export default (): Scenes => {
  readColors();
  const ops = makeOps(makeKeys('rand', N, 3), 3, 'add');
  const out: Scenes = {};
  for (const def of DEFS) {
    out[def.id] = () => {
      const trace = runTrace(def, 4, ops, { vm: vmOf(N) });
      const cell: Cell = { trace, name: def.name, pos: new Map() };
      const cv = canvas(700, 480);
      const draw = (f: number, hover: number | null, snap = true) =>
        drawFig(cv, [cell], {
          cmp: false,
          frameOf: () => trace.frames[f],
          now: 0,
          rate: 2,
          snap,
          hover,
          say: trace.frames[f].say,
        });
      const at = [trace.starts[0] + 5, trace.starts[1] + 2, trace.starts[3] + 3, trace.frames.length - 1];
      const moving = at.map((f) => draw(f, null));
      /* 位置を引き継いだまま次の手へ進め、動いている最中を描く */
      const mid = draw(at[1] + 1, null, false);
      draw(at[1], 1);
      /* 当たり判定は格子で走査して、見つかったノードの番号を集める */
      const ids = new Set<number | null>();
      for (let y = 0; y < 480; y += 6) for (let x = 0; x < 700; x += 6) ids.add(hitAt(x, y));
      return { frames: trace.frames.length, depth: trace.maxDepth, moving, mid, hit: [...ids] };
    };
  }
  out.cmp = () => {
    const cells: Cell[] = [3, 4, 8].map((m) => ({
      trace: runTrace(DEFS[0], m, ops, { vm: vmOf(N) }),
      name: `次数 ${m}`,
      cv: canvas(340, 260),
      pos: new Map(),
    }));
    return drawFig(canvas(700, 400), cells, {
      cmp: true,
      frameOf: (c) => c.trace.frames[Math.min(12, c.trace.frames.length - 1)],
      now: 0,
      rate: 2,
      snap: true,
      hover: null,
      say: '',
    });
  };
  return out;
};
