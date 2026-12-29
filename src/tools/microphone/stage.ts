/** 2 つの図が使い回す画面: 立体図の canvas と、文字を重ねる canvas と、視点の計算 */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import type { Pose } from '@lib/ui/turn';
import { lookAt, type M4, multiply, perspective, projectPoint, type V3 } from './matrix';
import { Painter } from './paint';

/** 立体図を避けて置く、操作やグラフの幅 [px] */
export interface Pad {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Shot {
  /** 見る所 [mm] */
  look: V3;
  /** 余白を除いた高さに入れる長さ [mm] */
  tall: number;
  pose: Pose;
  /** 縦の画角 [rad] */
  fov: number;
  pad: Pad;
  /** 描く奥行きの範囲。手前は視点までの距離の倍率、奥は 8 倍に足す長さ [mm] */
  near: number;
  deep: number;
}
export type Word = (text: string, x: number, y: number, color?: string) => void;

export class Stage {
  /** 用意ができるまでは null。文脈を失ったときも null に戻す */
  painter: Painter | null = null;
  constructor(
    private readonly glc: HTMLCanvasElement,
    private readonly over: HTMLCanvasElement,
    /** 文字の書体 */
    readonly sans: string,
    /** グラフを図の下へ置く幅か */
    readonly small: () => boolean,
  ) {}
  /** WebGL2 が使えなければ失敗する */
  make(): Promise<Painter> {
    return Painter.make(this.glc);
  }
  get w(): number {
    return this.glc.clientWidth;
  }
  get h(): number {
    return this.glc.clientHeight;
  }
  /** 立体図の canvas の大きさを合わせ、画素密度を返す */
  fit(): number {
    const ratio = pixelRatio(2);
    resizeCanvas(this.glc, this.w, this.h, ratio);
    return ratio;
  }
  /** 余白を除いた範囲の中央に look が来る視点 */
  camera({ look, tall, pose, fov, pad, near, deep }: Shot): { eye: V3; view: M4 } {
    const { w, h } = this,
      far = (tall * h) / (h - pad.top - pad.bottom) / 2 / Math.tan(fov / 2),
      flat = Math.cos(pose.pitch) * far,
      eye: V3 = [
        look[0] + flat * Math.sin(pose.yaw),
        look[1] - flat * Math.cos(pose.yaw),
        look[2] + far * Math.sin(pose.pitch),
      ],
      lens = perspective(fov, w / h, far * near, far * 8 + deep, (pad.top - pad.bottom) / h);
    lens[8] = (pad.right - pad.left) / w;
    return { eye, view: multiply(lens, lookAt(eye, look)) };
  }
  /** 点 p [mm] が画面のどこに来るか [px] */
  at(view: M4, p: V3): [number, number] {
    const [a, b] = projectPoint(view, p);
    return [((a + 1) / 2) * this.w, ((1 - b) / 2) * this.h];
  }
  /** 文字を重ねる canvas を消して用意する。word は縁取りつきの文字を書く */
  letters(): { g: CanvasRenderingContext2D; word: Word } | null {
    const { w, h } = this,
      g = fitContext(this.over, w, h, pixelRatio(2));
    if (!g) return null;
    g.clearRect(0, 0, w, h);
    g.textBaseline = 'middle';
    return {
      g,
      word: (text, x, y, color = '#fff') => {
        g.strokeStyle = 'rgb(7 10 13/.9)';
        g.lineWidth = 4;
        g.lineJoin = 'round';
        g.strokeText(text, x, y);
        g.fillStyle = color;
        g.fillText(text, x, y);
      },
    };
  }
}

/** 切り替えて表示する図 */
export interface Scene {
  frame: (dt: number, now: number) => void;
  /** 音の種類・周波数・画面の大きさが変わったときと、図を表示したときに呼ぶ */
  redraw: () => void;
}
