/** 立体図。道路・動かない物・車・歩行者・信号のランプを、視点（lib/street/view.ts）に合わせて描く */
import { type SceneGL, SPAN } from '@lib/street/scene-gl';
import { StreetView } from '@lib/street/view';
import { addCar, addLamps, addStopGlow, addWalker } from './actors';
import { paintGround } from './ground';
import type { Road } from './road';
import { buildTown, type Head, heads, type WalkHead, walkHeads } from './town';
import type { Traffic } from './traffic';

/** 視点までの距離 [m]。停止線が中心から 1 m 遠くなるごとに NEAR_PER_M 離れる */
const NEAR = 62;
const NEAR_PER_M = 1.25;

export class View extends StreetView {
  private road: Road | null = null;
  private heads: Head[] = [];
  private walkHeads: WalkHead[] = [];

  constructor(canvas: HTMLCanvasElement, gl: SceneGL, onChange: () => void) {
    super(canvas, gl, onChange, { turn: -0.62, tilt: 0.72, near: 30, far: 140 });
  }

  protected reach(): number {
    return NEAR + Math.max(...(this.road?.stopX ?? [0])) * NEAR_PER_M;
  }

  setRoad(road: Road): void {
    if (this.road === road) return;
    const old = this.road && this.reach();
    this.road = road;
    this.heads = heads(road);
    this.walkHeads = walkHeads(road);
    if (old === null) this.dist = this.reach();
    else this.back(this.reach() - old);
    this.rebuild(true);
  }

  protected rebuild(town: boolean): void {
    const { road, palette } = this;
    if (!road) return;
    this.lay(false, (g) => paintGround(g, road, palette), town ? (m, g) => buildTown(m, road, palette, g) : null);
  }

  /** 前の手からの間 a（0〜1）を補って描く */
  draw({ cars, walkers, road, plan, clock, t }: Traffic, a: number): void {
    this.render((m) => {
      for (const c of cars) if (Math.hypot(c.x, c.y) < SPAN - 6) addCar(m, c, a, t, this.palette);
      for (const w of walkers) addWalker(m, w, a, road, this.palette);
      addLamps(m, this.heads, this.walkHeads, road, plan, clock);
      addStopGlow(m, road, plan, clock);
    });
  }
}
