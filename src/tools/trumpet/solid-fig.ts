/**
 * 立体の図（DOM）。SVG の図の下に敷いたキャンバスへ WebGL2 で描く。
 * 初めは輪郭だけの SVG の図を見せておき、描く用意ができたら図の窓に trp-solid を付けて、SVG の側を文字と押せる所だけにする。
 * WebGL2 を使えないときと、途中で文脈を失ったときは、SVG の図のまま、または SVG の図に戻す
 */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { onContextLoss } from '@lib/gfx/context-loss';
import { $ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { AIR_POINTS, brassMesh } from './brass';
import { BrassGL, type Colors, type RGB } from './brass-gl';
import { lipsMesh } from './lips3d';
import type { Geo, V3 } from './mesh';
import { lipMove, MP_VIEW } from './shapes';
import { LIPS_SHADOW, LIPS_SOLID, type ShadowBox, SIDE_SOLID, type View } from './solid-view';

/** 吹き終えてから切り口を閉じるまでの時間 [ms] */
const HOLD = 1500;
/** 切り口を開く・閉じるのにかける時間 [s] */
const OPEN_S = 0.35,
  CLOSE_S = 0.6;

class SolidFig {
  /** 立体で描いているか（偽なら SVG の図を使う） */
  on = false;
  private gl: BrassGL | null = null;
  private colors: Colors | null = null;
  /** 前に描いた圧力と、そのほかの条件。どちらも同じなら描き直さない */
  private readonly prev = new Float32Array(AIR_POINTS);
  private key = '';
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly view: View,
    mesh: () => Geo,
    shadow?: ShadowBox,
  ) {
    const show = (on: boolean) => {
      this.on = on;
      (canvas.parentElement as HTMLElement).classList.toggle('trp-solid', on);
    };
    let gl: BrassGL;
    try {
      gl = new BrassGL(canvas, shadow);
    } catch {
      return;
    }
    this.gl = gl;
    onContextLoss(canvas, {
      lost: () => {
        this.gl = null;
        show(false);
      },
    });
    onThemeChange(() => {
      this.colors = null;
    });
    gl.prepare()
      .then(() => {
        if (!this.gl) return;
        gl.setMesh(mesh());
        show(true);
      })
      .catch((e) => {
        console.warn(e);
        this.gl = null;
        gl.release();
      });
  }
  /** air は読む点ごとの圧力（目盛りの最大を ±1 とする）、open は切り口の開き具合、lip は唇の動き */
  protected paint(air: Float32Array, press: readonly number[], open: number, lip?: V3): void {
    const { canvas, gl, prev } = this,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!gl || !this.on || !w || !h) return;
    const fresh = resizeCanvas(canvas, w, h, pixelRatio(2)) || !this.colors,
      key = [open, ...press, lip].join();
    if (!fresh && key === this.key && air.every((x, i) => x === prev[i])) return;
    this.key = key;
    prev.set(air);
    this.colors ??= palette();
    gl.draw(this.view, air, press, this.colors, open, lip);
  }
}

/** 唇とマウスピースの断面の、切り口より奥 */
export class LipsSolid extends SolidFig {
  constructor() {
    super($<HTMLCanvasElement>('#mp-gl'), LIPS_SOLID, lipsMesh, LIPS_SHADOW);
  }
  /** h は唇の開き [mm] */
  draw(air: Float32Array, h: number): void {
    const { g, sw } = lipMove(h),
      { sc, y0 } = MP_VIEW;
    this.paint(air, [0, 0, 0], 1, [sw * sc, g * sc, -y0]);
  }
}

/** 全体の図 */
export class SideSolid extends SolidFig {
  private open = 0;
  private last = 0;
  private used = -1e9;
  constructor() {
    super($<HTMLCanvasElement>('#side-gl'), SIDE_SOLID, brassMesh);
  }
  /** 吹いている間とピストンを押している間は、管を切り開いて中を見せる。音の切れ目では閉じない */
  draw(air: Float32Array, press: readonly number[]): void {
    const now = performance.now(),
      dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (press.some((x) => x > 0) || air.some((x) => x !== 0)) this.used = now;
    const to = now - this.used < HOLD ? 1 : 0;
    if (RM.matches) this.open = to;
    else this.open = to > this.open ? Math.min(1, this.open + dt / OPEN_S) : Math.max(to, this.open - dt / CLOSE_S);
    this.paint(air, press, this.open);
  }
}

/** 気柱の色を CSS から読む */
function palette(): Colors {
  const css = cssVars(),
    ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D,
    get = (n: string, d: string): RGB => {
      ctx.fillStyle = css(n, d);
      ctx.fillRect(0, 0, 1, 1);
      const q = ctx.getImageData(0, 0, 1, 1).data;
      return [q[0] / 255, q[1] / 255, q[2] / 255];
    },
    screen = get('--screen', '#ffffff'),
    ink = get('--screen-ink', '#808080'),
    /* 背景と同じ色だと管に穴が開いて見えるので、わずかに文字の色へ寄せる */
    mix = (i: 0 | 1 | 2) => screen[i] + 0.09 * (ink[i] - screen[i]),
    zero: RGB = [mix(0), mix(1), mix(2)];
  return { zero, pos: get('--accent', '#e06020'), neg: get('--ch2', '#2080a0'), dark: zero[0] < 0.5 };
}
