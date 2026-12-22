import type { BarShape } from '../../../src/lib/algo/bar-shapes';
import { makeKeys } from '../../../src/lib/algo/tree-keys';
import { type Cell, drawFig, hitAt, readColors, shapeOf } from '../../../src/tools/red-black-tree/fig';
import { DEFS, type Def, makeOps, runTrace } from '../../../src/tools/red-black-tree/model';
import { canvas, type Scenes } from '../support';

const N = 15;

const traceOf = (d: Def, shape: BarShape) => runTrace(d, makeOps(makeKeys(shape, N, 3), 3));

/** 5 種の木を、追加・検索・削除の途中と最後で描く。NIL の葉・なぞったノード・当たり判定・比較の枠（cmp）も */
export default (): Scenes => {
  readColors();
  const out: Scenes = {};
  const scene = (d: Def, shape: BarShape) => () => {
    const trace = traceOf(d, shape);
    const cell: Cell = { trace, name: d.name, pos: new Map() };
    const cv = canvas(700, 480);
    const draw = (f: number, o: { hover?: number | null; nil?: boolean; snap?: boolean } = {}) =>
      drawFig(cv, [cell], {
        cmp: false,
        frameOf: () => trace.frames[f],
        now: 0,
        rate: 2,
        snap: o.snap ?? true,
        hover: o.hover ?? null,
        say: trace.frames[f].say,
        nil: o.nil ?? false,
        start: f === 0,
      });
    const at = [trace.starts[0] + 6, trace.starts[1] + 2, trace.starts[2] + 3, trace.frames.length - 1];
    draw(0);
    const moving = at.map((f) => draw(f));
    /* 位置を引き継いだまま次の手へ進め、動いている最中を描く */
    const mid = draw(at[0] + 1, { snap: false });
    draw(at[0], { hover: 1, nil: true });
    draw(at[3], { hover: 1, nil: true });
    /* 当たり判定は格子で走査して、見つかったノードの番号を集める */
    const ids = new Set<number | null>();
    for (let y = 0; y < 480; y += 6) for (let x = 0; x < 700; x += 6) ids.add(hitAt(x, y));
    const z = shapeOf(trace.frames[at[3]]);
    return { frames: trace.frames.length, maxH: trace.maxH, h: z.h, moving, mid, hit: [...ids] };
  };
  for (const d of DEFS) out[d.id] = scene(d, 'rand');
  out['ramp-avl'] = scene(DEFS[3], 'ramp');
  out['ramp-bst'] = scene(DEFS[4], 'ramp');
  out.cmp = () => {
    const cells: Cell[] = DEFS.slice(0, 4).map((d) => ({
      trace: traceOf(d, 'ramp'),
      name: d.name,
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
      nil: false,
      start: false,
    });
  };
  return out;
};
