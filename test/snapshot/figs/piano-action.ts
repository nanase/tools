import { CONTACTS } from '../../../src/lib/cards/shared/piano-action-geom';
import { ActionFig, DAMPER_N, type Draw, damperLift, type Ripple, thumbSvg } from '../../../src/tools/piano-action/fig';
import { gp, pose, REG0, type Reg } from '../../../src/tools/piano-action/model';
import { FRAME, fnAt, headSpeed, qAt, type Run, simulate, type TouchKind } from '../../../src/tools/piano-action/sim';
import { events, type StageId, stages } from '../../../src/tools/piano-action/stages';
import { roundNums, type Scenes, str, strTol } from '../support';
import type { Tolerances } from '../tolerant';

/**
 * ActionFig は svg.innerHTML に 2 つの群を作り、firstElementChild・lastElementChild から取り出す。
 * support の FakeEl は innerHTML から子を作らないので、その 2 つの群だけ代わりの入れ物で受ける
 */
class Box {
  innerHTML = '';
  readonly attrs = new Map<string, string>();
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
}
class Svg extends Box {
  readonly g = new Box();
  readonly top = new Box();
  get firstElementChild(): Box {
    return this.g;
  }
  get lastElementChild(): Box {
    return this.top;
  }
  getBoundingClientRect() {
    return { left: 10, top: 20, width: 600, height: 240, right: 610, bottom: 260 };
  }
}
const dump = (s: Svg, lab: Box): string => `${s.g.innerHTML}\n${s.top.innerHTML}\n${lab.innerHTML}\n${[...s.attrs]}`;

/** client.ts の FOCUS と同じ */
const FOCUS: Record<StageId, string[]> = {
  rest: [],
  acc: ['key', 'whippen', 'jack', 'hammer'],
  let: ['jack', 'hammer'],
  hit: ['hammer'],
  hit2: ['hammer', 'rep'],
  block: ['jack', 'hammer'],
  miss: ['jack', 'hammer'],
  jam: ['hammer', 'key'],
  chk: ['hammer', 'key'],
  half: ['rep', 'hammer', 'jack'],
  rep: ['jack', 'hammer', 'rep'],
  fail: ['jack', 'rep'],
  ret: ['rep', 'jack', 'damper', 'key'],
  rest2: [],
};

/** 段階の代表の時刻（client.ts の repT を簡略にした、段階の 85 %） */
const repT = (t0: number, t1: number) => t0 + (t1 - t0) * 0.85;

/**
 * 打鍵（強く・連打）と整調を外した 2 例を（計算が重いので 1 例あたり約 0.6 秒） 、段階のコマと主の図で描く。
 * 姿勢は加速の途中から環境で 1e-5 rad ほど違い、チェックの後は静止に戻るかまで変わる（calcs/piano-action.ts の tolerance）。
 * そこで絵はチェックまでの段階だけ描いて骨格と数の要約で比べ（strTol）、後ろの段階は並びだけを残す。
 * 打弦の無い例（far-string）は、鍵を押している間ずっと接触が付いたり離れたりするので、動き出す前まで描く
 */
export default (): Scenes => {
  const out: Scenes = {};
  const cases: [string, TouchKind, Reg][] = [
    ['forte', 'forte', REG0],
    ['rep', 'rep', REG0],
    ['far-string', 'forte', { ...REG0, blow: 0.056, letoff: 0.004 }],
    ['weak-spring', 'rep', { ...REG0, spring: 0.5, drop: 0.006 }],
  ];
  for (const [id, kind, reg] of cases) {
    out[id] = () => {
      const R: Run = simulate(kind, reg),
        E = events(R),
        L = stages(R, E),
        end = E.strikes.length ? (E.check ?? E.release) : E.move,
        P = L.filter((s) => s.t1 <= end);
      const thumbs = P.map((s) => {
        const q = qAt(R, Math.round(repT(s.t0, s.t1) / FRAME));
        return strTol(thumbSvg(q, R.q0, R.rig, FOCUS[s.id]));
      });
      const svg = new Svg(),
        lab = new Box();
      const fig = new ActionFig(svg as unknown as SVGSVGElement, lab as unknown as HTMLElement);
      fig.draw({ q: R.q0, focus: [], on: [], hl: 0, reg: null, push: false, vel: null, ripples: [] });
      fig.setRig(R.rig, R.q0, R.reg);
      const frames: string[] = [];
      const ripple: Ripple[] = [{ x: gp(pose(R.q0), 'hammer', [-0.1321, 0.0356])[0] * 1000, age: 0.5, a: 3, tau: 1.6 }];
      P.forEach((s, k) => {
        const i = Math.round(repT(s.t0, s.t1) / FRAME),
          v = headSpeed(R, i);
        const o: Draw = {
          q: qAt(R, i),
          focus: FOCUS[s.id],
          on: CONTACTS.filter((c) => fnAt(R, i, c.n) > 0.005).map((c) => c.n),
          hl: k % 2 ? 0 : DAMPER_N,
          reg: null,
          push: R.force[i] > 0.3,
          vel: v > 0.25 ? v : null,
          ripples: k === P.length - 1 ? ripple : [],
        };
        fig.draw(o);
        frames.push(strTol(dump(svg, lab)));
      });
      fig.setWidth(360);
      fig.draw({ q: R.q0, focus: [], on: [], hl: 0, reg: null, push: true, vel: 2, ripples: [] });
      const narrow = roundNums(dump(svg, lab));
      const last = fig.spots[fig.spots.length - 1],
        [hx, hy] = fig.px(last.x, last.y);
      const spot = fig.hit(10 + hx, 20 + hy, 8);
      return {
        n: R.n,
        /* 静止に戻ったか（rest2）は環境で変わる例がある（far-string） */
        ids: L.filter((s) => s.id !== 'rest2')
          .map((s) => s.id)
          .join(' '),
        stages: P.map((s) => [s.id, s.t0, s.t1]),
        events: { move: E.move, letoff: E.letoff, check: E.check, release: E.release, strikes: E.strikes.length },
        thumbs,
        frames,
        narrow: str(narrow),
        spots: fig.spots.length,
        spot,
        px: fig.px(0, 0),
        lift: damperLift(qAt(R, Math.round(end / FRAME)), R.q0),
      };
    };
  }
  return out;
};

/**
 * 絵の数の要約と、ダンパーの持ち上がり。超越関数の結果を 1 ulp ずらした 24 回の計算で、要った許容は 3e-4 まで。
 * weak-spring は 24 回に 1 回、押し直しが連打になった（連打できるかの境目に近い整調）
 */
export const tolerance: Tolerances = { forte: 0.001, rep: 0.001, 'far-string': 0.001, 'weak-spring': 0.001 };
