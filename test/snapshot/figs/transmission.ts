import { drawDrum } from '../../../src/tools/transmission/drum';
import { cfLabel, hitsOf, mpLabel, readColors, type View } from '../../../src/tools/transmission/fig';
import { drawGraph, type GPt } from '../../../src/tools/transmission/graph';
import { clamp, DT, Model, REC_DT, record, SCENES, type SceneId } from '../../../src/tools/transmission/model';
import { drawSection } from '../../../src/tools/transmission/section';
import { drawSide } from '../../../src/tools/transmission/side';
import { canvas, type Scenes } from '../support';

/**
 * 5 つの場面を record で記録し、始め・途中・最後のコマを、1 コマ前の写しを prev にして 3 つの図に描く。
 * 回転数のグラフは場面の記録の全体（段階の境と再生位置つき）。運転の表示は Model を 1 秒走らせた履歴で描く
 */
export default (): Scenes => {
  const C = readColors();
  const out: Scenes = {};
  for (const key of Object.keys(SCENES) as SceneId[]) {
    out[key] = () => {
      const rec = record(key);
      const cvSec = canvas(560, 400),
        cvSide = canvas(560, 400),
        cvDrum = canvas(360, 300),
        cvGraph = canvas(560, 160);
      const o: View = { path: true, flow: true, blur: true, cut: true, hl: null };
      const at = (t: number) => rec.frames[clamp(Math.round(t / REC_DT), 0, rec.frames.length - 1)];
      for (const [k, u] of [0.02, 0.5, 1].entries()) {
        const f = at(rec.dur * u),
          prev = at(rec.dur * u - REC_DT * 2);
        drawSection(cvSec, f, prev, C, { ...o, hl: k === 1 ? 'drum' : null });
        drawSide(cvSide, f, prev, C, { ...o, hl: k === 1 ? 'M2' : null });
        drawDrum(cvDrum, f, C, { ...o, cut: k !== 0 });
      }
      /* 表示の設定を全部外し、遠心クラッチの拡大も切る */
      const f1 = at(rec.dur * 0.5);
      const plain: View = { path: false, flow: false, blur: false, cut: false };
      drawSection(cvSec, f1, null, C, plain);
      drawSide(cvSide, f1, null, C, plain);
      drawDrum(cvDrum, f1, C, plain);
      drawGraph(cvGraph, rec.frames, C, { t0: 0, t1: rec.dur, cursor: rec.dur * 0.4, bounds: rec.bounds });
      return {
        n: rec.frames.length,
        bounds: rec.bounds,
        labels: [cfLabel(f1), mpLabel(f1)],
        hits: hitsOf(cvSec).length,
      };
    };
  }
  /** 運転の表示: 発進して 1 秒走らせた履歴（直近 20 秒の幅）で描く */
  out.live = () => {
    const m = new Model({ base: 1 }),
      hist: GPt[] = [];
    m.thr = 0.5;
    let h = 0;
    for (let t = 0; t < 1.5; t += DT) {
      m.step(DT);
      h += DT;
      if (h >= 0.01) {
        h = 0;
        hist.push({ t: m.t, rpm: m.rpm, drpm: (m.wd * 60) / (2 * Math.PI), mrpm: (m.wm * 60) / (2 * Math.PI) });
      }
    }
    const f = { ...m.snap(), ang: { e: 1, d: 2, m: 3, c: 4, w: 5, M3: 1, M4: 2, C1: 3, C2: 4, ch: 5 } };
    const cv = canvas(480, 360);
    drawSection(cv, f, null, readColors(), { path: true, flow: true, blur: true, cut: true });
    drawGraph(canvas(480, 140), hist, readColors(), { span: 20 });
    return { rpm: f.rpm, v: f.v };
  };
  return out;
};
