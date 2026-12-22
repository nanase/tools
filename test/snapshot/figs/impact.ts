import { setPerfSource } from '../../../src/lib/num/clock';
import {
  bodyView,
  CrossFig,
  craterView,
  defaultView,
  farView,
  PRE_N,
  type View,
  zoomLimits,
} from '../../../src/tools/impact/fig';
import {
  BODIES,
  type BodyKey,
  type Condition,
  EJECTA,
  type ImpactorKey,
  plan,
  type TargetKey,
} from '../../../src/tools/impact/model';
import { addFrame, analyze, type Run } from '../../../src/tools/impact/run';
import { createSim } from '../../../src/tools/impact/sim';
import { canvas, type Scenes } from '../support';

/**
 * 衝突の計算は、時計の代わりに数える偽の perfNow で、決まった歩数だけ進める（tick(40) は 39 歩前後）。
 * 細かさ q は 24（画面の選択肢は 70 以上）、細かい噴出物は 3000 個に減らして軽くしてある
 */
let ticks = 0;
const clock = () => ticks++;

/** client.ts の start() と同じ作り方で、tickN 回の tick を進めた Run を作る */
function build(
  S: { L: number; v: number; th: number; imp: ImpactorKey; body: BodyKey; tgt: TargetKey },
  tickN: number,
) {
  const c: Condition = { ...S, air: BODIES[S.body].rho0 > 0, q: 24 },
    pl = plan(c),
    b = BODIES[c.body];
  const run: Run = {
    c,
    pl,
    info: null,
    frames: [],
    land: [],
    res: null,
    secs: 0,
    lastGrid: null,
    tFall: null,
    tr: null,
    trFixed: false,
    aMax: -1,
    aSeen: 0,
    mt: null,
    st: [0, 0, Infinity, Infinity, Infinity],
    col: null,
  };
  if (pl.e.kind === 'airburst') return run;
  setPerfSource(clock);
  const s = createSim({
    D: pl.domain,
    Lc: pl.Lc,
    v: pl.vS,
    thetaDeg: c.th,
    g: b.g,
    target: c.tgt,
    impactor: c.imp,
    airRho: c.air ? b.rho0 : 0,
    atmH: b.H,
    R: b.R,
    dxN: c.q,
    cVib: pl.cVib,
    tMaxF: pl.whole ? 10 : 6,
    ej: { law: EJECTA[c.tgt], a: c.L / 2, Rc: pl.size / 2, n: 3000 },
  });
  run.info = s.info;
  for (let k = 0; k < tickN; k++)
    s.tick(40, (f) => {
      addFrame(run, f);
      analyze(run);
    });
  return run;
}

const CASES: Record<string, { L: number; v: number; th: number; imp: ImpactorKey; body: BodyKey; tgt: TargetKey }> = {
  /** バリンジャー: 大気のある地球・鉄・岩 */
  earth: { L: 40, v: 20, th: 45, imp: 'iron', body: 'earth', tgt: 'rock' },
  /** ティコ: 大気なしの月 */
  moon: { L: 5000, v: 20, th: 45, imp: 'stone', body: 'moon', tgt: 'rock' },
  /** 月に 1,000 km: 天体全体を解く */
  whole: { L: 1e6, v: 20, th: 45, imp: 'stone', body: 'moon', tgt: 'rock' },
  /** 水の地表 */
  water: { L: 400, v: 15, th: 90, imp: 'stone', body: 'earth', tgt: 'water' },
  /** 小さな石は大気で燃え尽きる（図は空のまま） */
  airburst: { L: 20, v: 15, th: 30, imp: 'stone', body: 'earth', tgt: 'rock' },
};

export default (): Scenes => {
  const out: Scenes = {};
  for (const [id, S] of Object.entries(CASES)) {
    out[id] = () => {
      ticks = 0;
      const run = build(S, 4);
      const fig = new CrossFig(canvas(560, 313)),
        n = run.frames.length;
      const opt = { showP: true, showLines: false, flash: true };
      if (!run.info) {
        fig.clear();
        return { kind: run.pl.e.kind, frames: n };
      }
      const views: View[] = [defaultView(run), craterView(run), bodyView(run)];
      /* 衝突の前（飛んでくる）・途中（コマの間）・最後。圧力の色と線の切り替え・3 つの範囲・引ききった図 */
      fig.draw(run, -PRE_N, views[0], opt);
      fig.draw(run, (n - 1) / 2 + 0.3, views[0], opt);
      fig.draw(run, n - 1, views[0], { showP: false, showLines: true, flash: false });
      fig.draw(run, n - 1, views[1], opt);
      const hi = zoomLimits(run)[1];
      fig.draw(run, n - 1, { ...views[2], w: Math.min(views[2].w, hi) }, opt);
      fig.draw(run, n - 1, farView(run), opt);
      return { kind: run.pl.e.kind, frames: n, t: run.frames[n - 1]?.t, st: run.st, views, hi };
    };
  }
  return out;
};
