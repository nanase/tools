import { type Cell, drawFig, hitAt, readColors } from '../../../src/tools/binary-heap/fig';
import { barVals, DEFS, type OpKey, runTrace } from '../../../src/tools/binary-heap/model';
import { canvas, type Scenes } from '../support';

/** 8 種のヒープを、格納 → 取り出しの途中・最後で描く。比較の枠（cmp）と、なぞった位置の当たり判定も */
export default (): Scenes => {
  readColors();
  const vals = barVals('rand', 12, 1);
  const store: OpKey[] = Array(12).fill('add');
  const out: Scenes = {};
  for (const def of DEFS) {
    out[def.id] = () => {
      const trace = runTrace(def, { vals, tokens: [...store, 'pop', 'pop', 'peek'], max: true, seed: 1 });
      const cell: Cell = { trace, name: def.name, pos: new Map() };
      const cv = canvas(700, 400);
      const last = trace.frames.length - 1;
      const moving = [0, Math.round(last / 3), last].map((step) =>
        drawFig(cv, [cell], {
          cmp: false,
          step,
          snap: true,
          now: 0,
          rate: 2,
          hover: null,
          say: trace.frames[step].say,
        }),
      );
      const hit = [hitAt(350, 40), hitAt(120, 200), hitAt(-5, -5)];
      return { frames: trace.frames.length, moving, hit };
    };
  }
  out.cmp = () => {
    const cells: Cell[] = DEFS.slice(0, 3).map((def) => ({
      trace: runTrace(def, { vals, tokens: store, max: false, seed: 1 }),
      name: def.name,
      cv: canvas(340, 220),
      pos: new Map(),
    }));
    const cv = canvas(700, 400);
    return drawFig(cv, cells, { cmp: true, step: 6, snap: true, now: 0, rate: 2, hover: 3, say: '' });
  };
  return out;
};
