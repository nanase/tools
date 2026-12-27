/** カメラの切断モデルを、撮影の揺れのとおりに傾けて描く。揺れと部品の動きは誇張する */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import type { Pose } from '@lib/ui/turn';
import { apply, lookAt, type M4, multiply, perspective, rotationX, rotationY, translation, type V3 } from './matrix';
import { chip, fixed, frames, gyros, shift, Z } from './model';
import { drawOverlay } from './overlay';
import { Painter } from './painter';
import { type Axis2, sample, stuck } from './shake';
import type { Shoot } from './shoot';

const D2R = Math.PI / 180;
/** モデルの座標から世界へ。レンズは左を向き、手前がモデルの x */
const BASE: M4 = new Float32Array([0, -1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 0, 0, 0, 1]);
/** 開いたときの視点と、回せる範囲 */
export const HOME: Pose = { yaw: 0.62, pitch: 0.42 };
export const LIMIT = { yaw: 1.4, low: -0.1, high: 1.3 };
/** 図の中で、いちばん大きな揺れを見せる角度 [°] */
const SWING = 7;
/** 誇張の倍率。切りのよい数から選ぶ */
const BOOSTS = [200, 150, 100, 80, 60, 50, 40, 30, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1];
/** 傾きの中心（レンズとボディの間）[mm] */
const PIVOT = 40;
/** 補正レンズを動かす量。像を戻す量の半分で、レンズの組み合わせによって変わる */
const LENS_RATIO = 0.5;
const LIVE: V3 = [0.02, 0.42, 0.55],
  REST: V3 = [0.09, 0.14, 0.2],
  GYRO_LIVE: V3 = [0.9, 0.5, 0.06],
  GYRO_REST: V3 = [0.03, 0.03, 0.035];

const tilt = (a: Axis2): M4 =>
  multiply(
    translation(0, 0, PIVOT),
    multiply(multiply(rotationY(-a[0] * D2R), rotationX(-a[1] * D2R)), translation(0, 0, -PIVOT)),
  );
/** モデルを角度 a だけ傾けたとき、遠くの光の集まる所がセンサーの上で動く量 [mm] */
function slip(a: Axis2): Axis2 {
  const m = tilt(a),
    f = Z.front + 7;
  return [(m[2] / m[10]) * -f, (m[6] / m[10]) * -f];
}
/** 誇張の倍率。露光の前後の揺れがちょうど収まるように選ぶ */
export function boost(s: Shoot): number {
  let most = 1e-6;
  for (let i = 0; i <= 80; i++)
    most = Math.max(most, Math.hypot(...sample(s.run, s.run.cam, -s.side + ((s.te + 2 * s.side) * i) / 80)));
  return BOOSTS.find((k) => k * most <= SWING) ?? 1;
}

export interface Place {
  w: number;
  h: number;
  /** モデルの中心を置く横の位置 [px] と、名前を置ける右の端 [px] */
  cx: number;
  right: number;
}
export class Stage {
  private readonly painter: Painter;
  /** 信号の点線を流す時刻 [s] */
  time = 0;

  /** WebGL2 が使えなければ例外を投げる */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly over: HTMLCanvasElement,
  ) {
    this.painter = new Painter(canvas);
  }
  init(): Promise<void> {
    return this.painter.init();
  }
  drop(): void {
    this.painter.drop();
  }

  /** k は誇張の倍率 */
  draw(s: Shoot, t: number, k: number, pose: Pose, { w, h, cx, right }: Place, sans: string): void {
    if (!this.painter.usable) return;
    const ratio = pixelRatio(2),
      small = w < 620,
      lens = s.method === 'lens',
      at = (a: Float32Array, q: number): Axis2 => sample(s.run, a, q),
      cam = at(s.run.cam, t),
      [fix, fix0] = [at(s.run.fix, t), at(s.run.fix, 0)],
      /** 傾きで像がずれる量と、補正で戻す量 [mm] */
      aim = slip([cam[0] * k, cam[1] * k]),
      back = s.on ? slip([(fix[0] - fix0[0]) * k, (fix[1] - fix0[1]) * k]) : ([0, 0] as const),
      move: Axis2 = lens ? [-back[0] * LENS_RATIO, -back[1] * LENS_RATIO] : back,
      body = multiply(BASE, tilt([cam[0] * k, cam[1] * k])),
      moved = multiply(body, translation(move[0], move[1], 0)),
      places = { body, lens: lens ? moved : body, chip: lens ? body : moved };
    for (const i of fixed) i.at = places.body;
    for (const i of shift) i.at = places.lens;
    for (const i of chip) i.at = places.chip;
    gyros.lens.col = s.on && lens ? GYRO_LIVE : GYRO_REST;
    gyros.sensor.col = s.on && !lens ? GYRO_LIVE : GYRO_REST;
    frames.lens.col = s.on && lens ? LIVE : REST;
    frames.sensor.col = s.on && !lens ? LIVE : REST;

    const far = small ? 440 : 400,
      center: V3 = [-46, 0, -1],
      flat = Math.cos(pose.pitch) * far,
      eye: V3 = [
        center[0] - flat * Math.sin(pose.yaw),
        center[1] - flat * Math.cos(pose.yaw),
        center[2] + far * Math.sin(pose.pitch),
      ],
      lensOf = perspective(0.4, w / h, 60, 1200, 0);
    lensOf[8] = 1 - (2 * cx) / w;
    const view = multiply(lensOf, lookAt(eye, center));
    resizeCanvas(this.canvas, w, h, ratio);
    this.painter.draw([...fixed, ...shift, ...chip], {
      eye,
      view,
      back: [0.028, 0.036, 0.046],
      low: [0.2, 0.21, 0.24],
      high: [0.8, 0.86, 0.94],
    });
    const g = fitContext(this.over, w, h, ratio);
    if (!g) return;
    drawOverlay({
      g,
      w,
      h,
      view,
      at: (p, on) => apply(places[on], p),
      lens,
      on: s.on,
      stuck: stuck(s.run, t),
      aim,
      hit: lens ? [aim[0] - back[0], aim[1] - back[1]] : aim,
      move,
      time: this.time,
      sans,
      small,
      right,
    });
  }
}
