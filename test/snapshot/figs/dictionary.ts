import { type Cell, describe, drawFig, hitAt, readColors } from '../../../src/tools/dictionary/fig';
import { DEFS, HASHES, makeKeys, makeOps, runTrace } from '../../../src/tools/dictionary/model';
import { canvas, type Scenes } from '../support';

const N = 12;

/** 8 種の辞書を、追加・検索・削除の途中と最後で描く。比較の枠（cmp）、なぞったキーの説明と当たり判定も */
export default (): Scenes => {
  readColors();
  const ops = makeOps(makeKeys('word', N, 3), 'word', 3);
  const out: Scenes = {};
  for (const def of DEFS) {
    out[def.id] = () => {
      const trace = runTrace(def, ops, { n: N, hash: 'fnv', grow: true });
      const cell: Cell = { trace, name: def.name, pos: new Map() };
      const cv = canvas(700, 480);
      const draw = (f: number, hover: string | null, snap = true) =>
        drawFig(cv, [cell], {
          cmp: false,
          frameOf: () => trace.frames[f],
          now: 0,
          rate: 2,
          snap,
          hover,
          say: trace.frames[f].say,
        });
      const at = [trace.starts[0] + 8, trace.starts[1] + 3, trace.starts[2] + 2, trace.frames.length - 1];
      const moving = at.map((f) => draw(f, null));
      /* 位置を引き継いだまま次の手へ進め、動いている最中を描く */
      const mid = draw(at[1] + 1, null, false);
      draw(at[3], trace.keys[0]);
      /* 当たり判定は格子で走査して、見つかったキーを集める */
      const ids = new Set<string | null>();
      for (let y = 0; y < 480; y += 6) for (let x = 0; x < 700; x += 6) ids.add(hitAt(x, y));
      const say = describe(trace, trace.frames[at[3]], trace.keys[0]);
      return { frames: trace.frames.length, moving, mid, say, hit: [...ids] };
    };
  }
  out.cmp = () => {
    const cells: Cell[] = HASHES.map(([hash, name]) => ({
      trace: runTrace(DEFS[0], ops, { n: N, hash, grow: false }),
      name,
      cv: canvas(340, 260),
      pos: new Map(),
    }));
    return drawFig(canvas(700, 400), cells, {
      cmp: true,
      frameOf: (c) => c.trace.frames[Math.min(14, c.trace.frames.length - 1)],
      now: 0,
      rate: 2,
      snap: true,
      hover: null,
      say: '',
    });
  };
  return out;
};
