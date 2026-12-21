/** 場面を選んだときと、景色を押して人を歩かせたときの、塔と人の動き。条件（Sim）の位置と高さを、時間をかけて変える */
import { lerp } from './mix';
import { SCENES } from './scenes';
import type { Sim } from './sim';

/** 動かす時間 [ms] */
const SCENE_MS = 550,
  WALK_MS = 450;

interface Run {
  /** 0〜1 の進み具合の位置へ置く */
  put: (t: number) => void;
  ms: number;
  from: number;
  /** 途中でやめるときに、行き先へ進める。人の歩きは、今いる所で止める */
  finish: boolean;
}

export class Moves {
  private run: Run | null = null;
  /** 途中でやめたので、次の step で画面と受信の計算を位置に合わせる */
  private stopped = false;

  constructor(private readonly sim: Sim) {}

  get active(): boolean {
    return this.run !== null;
  }

  /** 場面 i を選ぶ。地形が同じなら、塔と人を今の所から動かす。now は今の時刻 [ms]、calm なら動かさずに移す */
  toScene(i: number, now: number, calm: boolean): void {
    const { sim } = this,
      from = structuredClone(sim.s),
      stay = SCENES[i].terrain === sim.terrainNo;
    this.run = null;
    sim.load(i);
    if (!stay || calm) return;
    const { s } = sim,
      to = { tx: { ...s.tx }, rx: { ...s.rx } },
      put = (t: number) => {
        s.tx.x = lerp(from.tx.x, to.tx.x, t);
        s.tx.h = lerp(from.tx.h, to.tx.h, t);
        s.rx.x = lerp(from.rx.x, to.rx.x, t);
        s.rx.h = lerp(from.rx.h, to.rx.h, t);
      };
    put(0);
    this.run = { put, ms: SCENE_MS, from: now, finish: true };
  }

  /** 人を to [km] へ歩かせる。場面の移動の途中なら、塔は行き先へ進め、人は見えている所から歩かせる */
  walk(to: number, now: number, calm: boolean): void {
    const from = this.sim.s.rx.x;
    this.settle();
    const { rx } = this.sim.s;
    if (calm) {
      rx.x = to;
      return;
    }
    rx.x = from;
    this.run = {
      put: (t) => {
        rx.x = lerp(from, to, t);
      },
      ms: WALK_MS,
      from: now,
      finish: false,
    };
  }

  /** 途中の動きをやめる。条件を変える前に呼ぶ（あとから呼ぶと、変えた値を行き先の値で上書きする） */
  settle(): void {
    if (!this.run) return;
    if (this.run.finish) this.run.put(1);
    this.run = null;
    this.stopped = true;
  }

  /** 時刻 now [ms] の所まで進める。前に呼んだときから、どこも動いていなければ false */
  step(now: number): boolean {
    const { run, stopped } = this;
    this.stopped = false;
    if (!run) return stopped;
    const t = Math.min(1, Math.max(0, (now - run.from) / run.ms));
    run.put(t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
    if (t >= 1) this.run = null;
    return true;
  }
}
