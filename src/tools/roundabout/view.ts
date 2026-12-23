/** 立体図。道路・動かない物・車・歩行者を、視点（lib/street/view.ts）に合わせて描く */
import { type SceneGL, SPAN } from '@lib/street/scene-gl';
import { StreetView } from '@lib/street/view';
import { addCar, addWalker } from './actors';
import type { Rule } from './driving';
import { paintGround } from './ground';
import { type Road, SIZE } from './road';
import { buildTown } from './town';
import type { Traffic } from './traffic';

/** 視点までの距離 [m]。外径が 1 m 大きくなるごとに NEAR_PER_M 離れる */
const NEAR = 78;
const NEAR_PER_M = 0.85;

export class View extends StreetView {
  private road: Road | null = null;
  private rule: Rule = 'none';
  private quick = false;

  constructor(canvas: HTMLCanvasElement, gl: SceneGL, onChange: () => void) {
    super(canvas, gl, onChange, { turn: -0.62, tilt: 0.66, near: 34, far: 120 });
  }

  protected reach(): number {
    return NEAR + ((this.road?.size ?? SIZE) - SIZE) * NEAR_PER_M;
  }

  /** 道路と、路面の線を決めるルールを合わせる。quick なら地面を粗く描く */
  setRoad(road: Road, rule: Rule, quick = false): void {
    const old = this.road?.size,
      resized = old !== road.size;
    if (!resized && this.rule === rule && this.quick === quick) return;
    this.road = road;
    this.rule = rule;
    this.quick = quick;
    if (old === undefined) this.dist = this.reach();
    else this.back((road.size - old) * NEAR_PER_M);
    this.rebuild(resized);
  }

  protected rebuild(town: boolean): void {
    const { road, palette, rule } = this;
    if (!road) return;
    this.lay(
      this.quick,
      (g) => paintGround(g, road, palette, rule),
      town ? (m, g) => buildTown(m, road, palette, g) : null,
    );
  }

  /** 前の手からの間 a（0〜1）を補って描く */
  draw({ cars, walkers, road, t }: Traffic, a: number): void {
    this.render((m) => {
      for (const c of cars) if (Math.hypot(c.x, c.y) < SPAN - 6) addCar(m, c, a, t, road, this.palette);
      for (const w of walkers) addWalker(m, w, a, road, this.palette);
    });
  }
}
