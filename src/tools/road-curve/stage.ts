/** 立体図の中身: 2 本のカーブと 2 台の車。カーブごとに別の場所として描く */
import { Geo, hex, mix, type RGB } from '@lib/street/car-geo';
import { carBody, carBrake, carWheel, WHEEL_R, WHEELS } from '@lib/street/car-mesh';
import { RATIO, type Run, type Shot } from './drive';
import { pavement, sky, tints, trail, whiteLines } from './ground';
import { PAINT } from './ink';
import type { Line } from './line';
import { lean, mul, place } from './matrix';
import { type Item, type Look, type Part, Scene } from './scene';
import type { Cam, Rect, ViewId } from './view';

const HERE = place(0, 0, 0);
/** 車体が、減速 1 m/s² あたりに前へ傾く角 [rad] */
const NOD = 0.007;

/** カーブ 1 本と、そこを走る車 1 台 */
interface Lane {
  line: Line | null;
  lines: Part;
  tint: Part;
  trail: Part;
  /** 記録の番号ごとの、通った跡の頂点の数 */
  upto: number[];
  body: Part;
}

export class Stage {
  private readonly scene: Scene;
  private readonly land: Part;
  private readonly far: Part;
  private readonly lamp: Part;
  /** 左の車輪と右の車輪 */
  private readonly wheel: readonly Part[];
  private readonly lanes: readonly Lane[];
  private dark: boolean | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const s = new Scene(canvas),
      blank = (): Part => s.part(new Geo());
    this.scene = s;
    this.land = s.part(pavement());
    this.far = blank();
    this.lamp = s.part(carBrake());
    this.wheel = [-1, 1].map((side) => s.part(carWheel(side)));
    this.lanes = PAINT.map((c) => ({
      line: null,
      lines: blank(),
      tint: blank(),
      trail: blank(),
      upto: [],
      body: s.part(carBody(hex(c))),
    }));
  }
  prepare(): Promise<void> {
    return this.scene.prepare();
  }

  /** i 本目のカーブと走りを替える */
  set(i: number, run: Run): void {
    const { scene } = this,
      lane = this.lanes[i],
      t = trail(run, mix(hex(PAINT[i]), [1, 1, 1], 0.25));
    lane.line = run.line;
    lane.upto = t.n;
    scene.refill(lane.trail, t.g);
    scene.refill(lane.tint, tints(run.line));
    this.dark = null;
  }

  /** 1 コマの初めに呼ぶ。隠れていれば false */
  begin(dark: boolean): { w: number; h: number } | null {
    const { scene } = this;
    if (!scene.begin(dark ? [0.09, 0.11, 0.12] : [0.98, 0.984, 0.972])) return null;
    if (this.dark !== dark) {
      this.dark = dark;
      scene.refill(this.far, sky(dark));
      for (const { line, lines } of this.lanes) if (line) scene.refill(lines, whiteLines(line, dark));
    }
    return scene;
  }
  /** i 本目のカーブの、記録の番号 k の姿 c を描く。運転席からの映像には、自分の車を描かない */
  draw(i: number, view: ViewId, cam: Cam, rect: Rect, c: Shot, k: number, look: Look): void {
    const { lines, tint } = this.lanes[i],
      items: Item[] = [
        { m: this.far, at: place(cam.at[0], cam.at[1], 0), flat: true },
        { m: this.land, at: place(Math.round(cam.at[0]), Math.round(cam.at[1]), 0), flat: true },
        { m: lines, at: HERE, flat: true, glow: look.dark ? 0.75 : 0.2 },
        { m: tint, at: HERE, flat: true, alpha: 0.25, glow: 0.75 },
      ];
    if (view === 'back') items.push(...this.car(i, c, k, look.dark));
    this.scene.draw(cam, rect, items, look);
  }
  private car(i: number, c: Shot, k: number, dark: boolean): Item[] {
    const { trail, upto, body } = this.lanes[i],
      at = place(c.x, c.y, 0, c.h),
      tilted = mul(mul(at, lean(c.roll)), place(0, 0, 0, 0, c.brake * NOD)),
      tint: RGB = dark ? [0.86, 0.86, 0.86] : [1, 1, 1],
      steer = ((c.wheel / RATIO) * Math.PI) / 180,
      spin = place(0, 0, 0, 0, c.s / WHEEL_R),
      items: Item[] = [
        { m: { ...trail, n: upto[k] ?? 0 }, at: HERE, flat: true, alpha: 0.75, glow: 0.8 },
        { m: body, at: tilted, tint },
        ...WHEELS.map(([x, y], j) => ({
          m: this.wheel[y < 0 ? 0 : 1],
          at: mul(at, mul(place(x, y, WHEEL_R, j < 2 ? steer : 0), spin)),
        })),
      ];
    if (c.brake > 0.05) items.push({ m: this.lamp, at: tilted, glow: 0.8 });
    return items;
  }
}
