/** 場面を選んだときと、景色を押して人を歩かせたときの、塔と人の動き。条件（Sim）の位置と高さを、時間をかけて変える */
import { Tween } from '@lib/radio/tween';
import { lerp } from './mix';
import { SCENES } from './scenes';
import type { Sim } from './sim';

/** 動かす時間 [ms] */
const SCENE_MS = 550,
  WALK_MS = 450;

export class Moves {
  private readonly tween = new Tween();

  constructor(private readonly sim: Sim) {}

  get active(): boolean {
    return this.tween.active;
  }

  /** 場面 i を選ぶ。地形が同じなら、塔と人を今の所から動かす。now は今の時刻 [ms]、calm なら動かさずに移す */
  toScene(i: number, now: number, calm: boolean): void {
    const { sim } = this,
      from = structuredClone(sim.s),
      stay = SCENES[i].terrain === sim.terrainNo;
    this.tween.drop();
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
    this.tween.start(put, SCENE_MS, now, true);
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
    this.tween.start(
      (t) => {
        rx.x = lerp(from, to, t);
      },
      WALK_MS,
      now,
      false,
    );
  }

  /** 途中の動きをやめる。条件を変える前に呼ぶ（あとから呼ぶと、変えた値を行き先の値で上書きする） */
  settle(): void {
    this.tween.settle();
  }

  /** 時刻 now [ms] の所まで進める。前に呼んだときから、どこも動いていなければ false */
  step(now: number): boolean {
    return this.tween.step(now);
  }
}
