/** 立体図 1 枚分の土台: 描く場所・WebGL の準備と失敗のメッセージ・見る向きのドラッグ・図の点から画面への投影 */
import { onContextLoss, showGLNotice } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { ContextLostError } from '@lib/gfx/gl-program';
import { MetalGL } from './metal-gl';
import { look, type M4, mul, type P3, persp, type Solid } from './solid';

export interface PaneEls {
  view: HTMLElement;
  gl: HTMLCanvasElement;
  face: HTMLElement;
  busy: HTMLElement;
  msg: HTMLElement;
}
export class Pane {
  gl: MetalGL | null = null;
  w = 0;
  h = 0;
  vp: M4 = new Float32Array(16);
  eye: P3 = [0, 0, 1];
  constructor(
    private readonly el: PaneEls,
    /** 形を送る。準備ができたときと、文脈が戻ったときに呼ぶ */
    private readonly fill: (put: (id: string, s: Solid) => void) => void,
  ) {
    onContextLoss(el.gl, {
      lost: () => {
        this.gl = null;
        showGLNotice(el, 'GPU の描画が止まりました。復帰すると続きを表示します。');
      },
      restored: () => void this.start(),
    });
  }
  /** WebGL を用意する。使えなければ理由を出し、音とほかの操作はそのまま使える */
  async start(): Promise<void> {
    const { el } = this;
    try {
      const gl = new MetalGL(el.gl);
      await gl.init();
      this.gl = gl;
      this.shape();
      el.busy.hidden = true;
      el.msg.hidden = true;
      el.view.classList.remove('nogl');
    } catch (e) {
      /* 準備の途中で文脈を失ったときは、失ったメッセージのほうを残す */
      if (e instanceof ContextLostError) return;
      showGLNotice(
        el,
        isUnsupportedGL(e)
          ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。'
          : '立体図を準備できませんでした。',
      );
    }
  }
  /** 形を作り直す */
  shape(): void {
    const { gl } = this;
    if (gl) this.fill((id, s) => gl.mesh(id, s));
  }
  /** 描く場所の大きさを測る。なければ false */
  measure(): boolean {
    this.w = this.el.face.clientWidth;
    this.h = this.el.face.clientHeight;
    return this.w > 0 && this.h > 0;
  }
  /** 目の位置と見る点。half は縦の画角の半分 [rad] */
  aim(eye: P3, to: P3, half: number, near: number, far: number): void {
    this.eye = eye;
    this.vp = mul(persp(1 / Math.tan(half), this.w / this.h, near, far), look(eye, to));
  }
  project(p: P3): [number, number] {
    const { vp } = this,
      q = [0, 1, 3].map((i) => vp[i] * p[0] + vp[4 + i] * p[1] + vp[8 + i] * p[2] + vp[12 + i]);
    return [((q[0] / q[2] + 1) * this.w) / 2, ((1 - q[1] / q[2]) * this.h) / 2];
  }
}
/** ドラッグと矢印キーで向きを変える。move の値は画面の px（矢印キーは 1 回 12 px） */
export function drag(
  face: HTMLElement,
  move: (dx: number, dy: number) => void,
  on: { down?: (e: PointerEvent) => void; up?: () => void } = {},
): void {
  let last: [number, number] | null = null,
    far = 0;
  face.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    last = [e.clientX, e.clientY];
    far = 0;
    face.setPointerCapture(e.pointerId);
    on.down?.(e);
  });
  face.addEventListener('pointermove', (e) => {
    if (!last) return;
    const dx = e.clientX - last[0],
      dy = e.clientY - last[1];
    last = [e.clientX, e.clientY];
    far += Math.abs(dx) + Math.abs(dy);
    /* 押しただけの指の揺れでは動かさない */
    if (far > 5) move(dx, dy);
  });
  const up = (): void => {
    last = null;
    on.up?.();
  };
  face.addEventListener('pointerup', up);
  face.addEventListener('pointercancel', up);
  face.addEventListener('keydown', (e) => {
    const v = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key];
    if (!v) return;
    e.preventDefault();
    move(v[0], v[1]);
  });
}
