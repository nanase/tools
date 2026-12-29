/** 試験コースの立体図: 2 台の車・樽・タイヤの跡を、1 つの時刻の姿で描く */

import { Geo, hex, type RGB, type V3 } from '@lib/street/car-geo';
import { carBody, carBrake, carWheel, WHEEL_R, WHEELS } from '@lib/street/car-mesh';
import { type Cam, orbit } from './camera';
import { type CarRun, FRAME, NOSE } from './car';
import { drum, ground, HOME, lines, roadside, skid, skidAlpha } from './course';
import { DRUMS, POSE } from './pile';
import type { Track } from './record';
import { ROAD_IDS, ROADS, type Road } from './road';
import { type Item, lookOf, mul, type Part, place, posed, Scene } from './scene';
import type { Trip } from './trip';

/** 1 台の、いまの姿 */
export interface Pose {
  x: number;
  y: number;
  yaw: number;
  /** 車の速さ [m/s] */
  v: number;
  /** 前輪・後輪の回った角 [rad] */
  ang: number;
  angR: number;
  /** 前輪の滑り・摩擦係数 */
  s: number;
  mu: number;
  steer: number;
  /** 圧力。車体が前へ傾く量を決める */
  p: number;
  /** 記録の番号 */
  i: number;
}
const HERE = place(0, 0, 0);
/** 影を写す範囲と、霞み始める所・消える所 [m] */
const SPAN = 26;
const FOG = [60, 140] as const;

/** 視点を引かずに、真ん中から先頭の車までを映せる長さ [m]。広い画面と狭い画面 */
const REACH = [14, 10] as const;

const soft = (f: number): number => f * f * (3 - 2 * f);

export class Stage {
  readonly cam: Cam = { turn: 0.62, tilt: 0.47, dist: 30, at: [0, 0, 0] };
  private readonly scene: Scene;
  private readonly land: Part;
  private readonly trees: Part;
  private readonly paint: Part;
  private readonly body: readonly Part[];
  private readonly lamp: Part;
  private readonly wheel: readonly Part[];
  private readonly drum: Part;
  private readonly marks: readonly Part[];
  /** 2 台を入れるために視点を引いた倍率 */
  far = 1;
  /** タイヤの跡の、記録ごとの頂点の数 */
  private upto: readonly (readonly number[])[] = [];

  /** WebGL2 を使えなければ投げる。moved は、視点が変わったときに呼ぶ */
  constructor(cv: HTMLCanvasElement, moved: () => void) {
    const s = new Scene(cv);
    this.scene = s;
    this.land = s.part(ground());
    this.trees = s.part(roadside());
    this.paint = s.part(new Geo());
    this.body = ['#c2492d', '#2f78ad'].map((c) => s.part(carBody(hex(c))));
    this.lamp = s.part(carBrake());
    this.wheel = [-1, 1].map((k) => s.part(carWheel(k)));
    this.drum = s.part(drum());
    this.marks = HOME.map(() => s.part(new Geo()));
    orbit(cv, this.cam, { tilt: [0.12, 1.5], dist: [14, 90] }, moved);
  }
  prepare(): Promise<void> {
    return this.scene.prepare();
  }
  get w(): number {
    return this.scene.w;
  }
  get h(): number {
    return this.scene.h;
  }
  /** 図の中の位置 [px]。視点の後ろなら null */
  project(p: V3): { x: number; y: number } | null {
    return this.scene.project(p);
  }

  repaint(road: Road, dark: boolean): void {
    this.scene.refill(this.paint, lines(road.id, dark));
  }
  set({ road, runs }: Trip): void {
    this.upto = runs.map((r, i) => {
      const { g, n } = skid(r.shots, road, HOME[i]);
      this.scene.refill(this.marks[i], g);
      return n;
    });
  }

  draw({ road: id, gate, runs }: Trip, now: readonly Pose[], t: number, dark: boolean): void {
    const road = ROADS[id],
      tint: RGB = dark ? [0.86, 0.86, 0.86] : [1, 1, 1],
      items: Item[] = [
        { m: this.land, at: HERE, flat: true },
        { m: this.paint, at: HERE, flat: true },
        { m: this.trees, at: HERE, tint: dark ? [0.55, 0.6, 0.62] : road.id === 'snow' ? [1.1, 1.14, 1.2] : [1, 1, 1] },
      ];
    this.far = this.follow(now, runs, t);
    const { far } = this;
    now.forEach((c, i) => {
      const m = place(c.x, HOME[i] + c.y, 0, c.yaw),
        /* 強く止まるほど、車体が前へ傾く */
        dive = c.v > 0.1 ? Math.min(1, c.p) * 0.02 * Math.min(1, road.peak * 1.2) : 0,
        body = mul(m, place(0, 0, 0, 0, dive));
      items.push({ m: this.body[i], at: body, tint });
      if (t >= 0) items.push({ m: this.lamp, at: body, glow: 0.8 });
      WHEELS.forEach(([x, y], k) => {
        const front = k < 2,
          hub = place(x, y, WHEEL_R, front ? c.steer : 0),
          spin = place(0, 0, 0, 0, front ? c.ang : c.angR);
        items.push({ m: this.wheel[y < 0 ? 0 : 1], at: mul(m, mul(hub, spin)) });
      });
      const n = t < 0 ? 0 : (this.upto[i][c.i] ?? 0);
      items.push({ m: { ...this.marks[i], n }, at: HERE, alpha: skidAlpha(road.id), flat: true });
      if (gate !== null) this.pile(items, runs[i], HOME[i], t, tint);
    });
    this.scene.draw(
      { ...this.cam, dist: this.cam.dist * far },
      lookOf(dark, ROAD_IDS.indexOf(id), SPAN * far, [FOG[0] * far, FOG[1] * far]),
      items,
    );
  }

  /** 2 台の真ん中を見る。ぶつかった後は、散った樽が入るように少し先を見る。返すのは、2 台とも入れるために視点を引く倍率 */
  private follow([a, b]: readonly Pose[], runs: readonly Track[], t: number): number {
    const first = Math.min(...runs.map((r) => r.hit?.t ?? Number.POSITIVE_INFINITY)),
      late = Math.min(1, Math.max(0, (t - first) / 2)),
      gap = Math.abs(a.x - b.x),
      thin = this.scene.w < 600,
      far = Math.max(1, (gap / 2 + 7) / REACH[thin ? 1 : 0]);
    this.cam.at = [(a.x + b.x) / 2 + (3 + 2.6 * soft(late)) * (thin ? 1 : far), 2.9, 0.2];
    return far;
  }
  private pile(items: Item[], { hit, drums }: Pick<CarRun, 'hit' | 'drums'>, home: number, t: number, tint: RGB): void {
    const last = drums.length - 1,
      f = hit ? Math.min(last, Math.max(0, (t - hit.t) / FRAME)) : 0,
      k = Math.floor(f);
    for (let n = 0; n < DRUMS; n++)
      items.push({ m: this.drum, at: posed(drums[k], drums[Math.min(last, k + 1)], f - k, n * POSE, home), tint });
  }
}
/** 車の前の端から見た、障害物の当たる所 */
export const strikeAt = (gate: number, i: number): V3 => [gate + NOSE, HOME[i], 0.7];
