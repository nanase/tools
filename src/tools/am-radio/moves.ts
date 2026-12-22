/**
 * 場面を選んだときと、景色を押して人を歩かせたときの、局と人の動き。条件（Setup）の位置を、時間をかけて変える。
 * 時間と進み方は FM ラジオ（src/tools/fm-radio/moves.ts）と同じ
 */
import { Tween } from '@lib/radio/tween';
import type { Setup } from './setup';

/** 動かす時間 [ms] */
const SCENE_MS = 550,
  WALK_MS = 450;

const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

export class Moves {
  private readonly tween = new Tween();

  constructor(private readonly st: () => Setup) {}

  get active(): boolean {
    return this.tween.active;
  }

  /**
   * 場面を選んだ。from は前の条件、今の条件は選んだ場面の条件。大地が同じなら、局と人を前の所から動かす（大地が変わると景色が
   * 描き変わるので、すぐに移す）。now は今の時刻 [ms]、calm なら動かさずに移す
   */
  toScene(from: Setup, now: number, calm: boolean): void {
    this.tween.drop();
    const s = this.st();
    if (calm || from.ground !== s.ground) return;
    const to = { pa: s.pa, pl: s.pl, b: s.b.p, c: s.c.p };
    this.tween.start(
      (t) => {
        s.pa = lerp(from.pa, to.pa, t);
        s.pl = lerp(from.pl, to.pl, t);
        s.b.p = lerp(from.b.p, to.b, t);
        s.c.p = lerp(from.c.p, to.c, t);
      },
      SCENE_MS,
      now,
      true,
    );
  }

  /** 人を to [km] へ歩かせる。場面の移動の途中なら、局は行き先へ進め、人は見えている所から歩かせる */
  walk(to: number, now: number, calm: boolean): void {
    const from = this.st().pl;
    this.settle();
    const s = this.st();
    if (calm) {
      s.pl = to;
      return;
    }
    s.pl = from;
    this.tween.start(
      (t) => {
        /* 途中は 0.1 km に丸める */
        const v = lerp(from, to, t);
        s.pl = t >= 1 ? v : Math.round(v * 10) / 10;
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
