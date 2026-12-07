import { CONTACTS } from '../../../src/lib/cards/shared/piano-action-geom';
import { ActionFig, DAMPER_N, type Draw, damperLift, type Ripple, thumbSvg } from '../../../src/tools/piano-action/fig';
import { gp, pose, REG0, type Reg } from '../../../src/tools/piano-action/model';
import { FRAME, fnAt, headSpeed, qAt, type Run, simulate, type TouchKind } from '../../../src/tools/piano-action/sim';
import { events, type StageId, stages } from '../../../src/tools/piano-action/stages';
import { roundNums, type Scenes, str } from '../support';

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
  chk: ['hammer', 'key'],
  half: ['rep', 'hammer', 'jack'],
  rep: ['jack', 'hammer', 'rep'],
  fail: ['jack', 'rep'],
  ret: ['rep', 'jack', 'damper', 'key'],
  rest2: [],
};

/** 段階の代表の時刻（client.ts の repT を簡略にした、段階の 85 %） */
const repT = (t0: number, t1: number) => t0 + (t1 - t0) * 0.85;

/** 打鍵（強く・連打）と整調を外した 2 例を（計算が重いので 1 例あたり約 0.6 秒） 、段階のコマと主の図で描く */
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
        L = stages(R, E);
      const thumbs = L.map((s) => {
        const q = qAt(R, Math.round(repT(s.t0, s.t1) / FRAME));
        return thumbSvg(q, R.q0, R.rig, FOCUS[s.id]);
      });
      const svg = new Svg(),
        lab = new Box();
      const fig = new ActionFig(svg as unknown as SVGSVGElement, lab as unknown as HTMLElement);
      fig.draw({ q: R.q0, focus: [], on: [], hl: 0, push: false, vel: null, ripples: [] });
      fig.setRig(R.rig, R.q0);
      const frames: string[] = [];
      const ripple: Ripple[] = [{ x: gp(pose(R.q0), 'hammer', [-0.1321, 0.0356])[0] * 1000, age: 0.5, a: 3, tau: 1.6 }];
      L.forEach((s, k) => {
        const i = Math.round(repT(s.t0, s.t1) / FRAME),
          v = headSpeed(R, i);
        const o: Draw = {
          q: qAt(R, i),
          focus: FOCUS[s.id],
          on: CONTACTS.filter((c) => fnAt(R, i, c.n) > 0.005).map((c) => c.n),
          hl: k % 2 ? 0 : DAMPER_N,
          push: R.force[i] > 0.3,
          vel: v > 0.25 ? v : null,
          ripples: k === L.length - 2 ? ripple : [],
        };
        fig.draw(o);
        frames.push(roundNums(dump(svg, lab)));
      });
      fig.setNarrow(true);
      fig.draw({ q: R.q0, focus: [], on: [], hl: 0, push: true, vel: 2, ripples: [] });
      const narrow = roundNums(dump(svg, lab));
      const last = fig.spots[fig.spots.length - 1],
        [hx, hy] = fig.px(last.x, last.y);
      const spot = fig.hit(10 + hx, 20 + hy, 8);
      return {
        n: R.n,
        stages: L.map((s) => [s.id, s.t0, s.t1]),
        events: { ...E, strikes: E.strikes.length },
        thumbs: thumbs.map((t) => str(roundNums(t))),
        frames: frames.map(str),
        narrow: str(narrow),
        spots: fig.spots.length,
        spot,
        px: fig.px(0, 0),
        lift: damperLift(qAt(R, R.n - 1), R.q0),
      };
    };
  }
  return out;
};
