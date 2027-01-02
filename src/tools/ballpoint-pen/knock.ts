/** 「ノック」の場面: ペンの断面、カムの拡大図、展開図 */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { watchGLLoss } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { Cam, DEEP } from './cam';
import { Click } from './click';
import { type Box, Eye, KnockGL } from './knock-gl';
import { CX } from './knock-mesh';
import { drawNames, drawUnrolled } from './knock-over';

/** 見る向きを左右に変えられる範囲 [rad] */
const YAW = { min: -0.8, max: 0.9 } as const;
/** 左右のドラッグ 1 px で変わる向き */
const YAW_PX = 0.006;

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

type Grab = { id: number; x: number } & ({ knob: true; p: number } | { knob: false; yaw: number });

export class KnockScene {
  readonly cam = new Cam();
  readonly sound = new Click();
  private readonly view = $('#pen-b');
  private readonly glEl = $<HTMLCanvasElement>('#pen-gl');
  private readonly overEl = $<HTMLCanvasElement>('#pen-names');
  private gl: KnockGL | null = null;
  private readonly loop = frameLoop((dt) => this.frame(dt), { maxDt: 0.04 });
  private shown = true;
  private cut = true;
  private yaw = 0;
  private w = 0;
  private h = 0;
  private sharp = 1;
  private dirty = true;
  /** 回転子が回っていることを示す矢印の濃さ */
  private move = 0;
  /** 絵を直接ドラッグしているとき */
  private grab: Grab | null = null;

  constructor() {
    this.cam.onHit = (hard) => this.sound.hit(hard);
    this.startGL();
    this.bindView();
    new ResizeObserver(() => this.layout()).observe(this.view);
    this.layout();
  }

  private startGL(): void {
    const busy = $('#pen-b-busy'),
      watch = watchGLLoss(
        this.glEl,
        { msg: $('#pen-b-msg'), view: this.view, busy },
        { kept: () => false, stop: () => this.dropGL() },
      );
    try {
      this.gl = new KnockGL(this.glEl);
    } catch (e) {
      this.dropGL();
      watch.fail(e, glFailText(e, '3D の図'));
      return;
    }
    this.gl.load().then(
      () => {
        busy.hidden = true;
        this.wake();
      },
      (e: unknown) => {
        this.dropGL();
        watch.fail(e, glFailText(e, '3D の図'));
      },
    );
  }
  private dropGL(): void {
    this.gl = null;
    this.wake();
  }

  press(): void {
    this.sound.wake();
    this.cam.press();
    this.wake();
  }
  release(): void {
    this.cam.release();
    this.wake();
  }
  setSlow(v: boolean): void {
    this.cam.slow = v;
    this.wake();
  }
  setCut(v: boolean): void {
    this.cut = v;
    this.wake();
  }
  show(on: boolean): void {
    this.shown = on;
    if (on) this.wake();
    else this.loop.cancel();
  }

  /** ペンの全体・カムの拡大図・展開図の場所。狭いときは縦に並べる */
  private boxes(): { pen: Box; zoom: Box; flat: Box; big: boolean } {
    const { w, h } = this,
      big = w > 700,
      m = Math.round(w * 0.47);
    return big
      ? { pen: [0, 0, w, 230], zoom: [0, 230, m, h - 230], flat: [m, 230, w - m, h - 230], big }
      : { pen: [0, 0, w, 150], zoom: [0, 150, w, 190], flat: [0, 340, w, h - 340], big };
  }
  private eyes(): { pen: Eye; zoom: Eye } {
    const { pen, zoom, big } = this.boxes();
    return {
      pen: new Eye(big ? 69 : 70, 0.8, big ? 164 : 156, pen, this.yaw, 0.2),
      zoom: new Eye(CX + 4.2, 0, big ? 34 : 36, zoom, this.yaw + 0.42, 0.34),
    };
  }

  private bindView(): void {
    const el = this.glEl,
      at = (e: PointerEvent): [number, number] => {
        const r = el.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
    el.addEventListener('pointerdown', (e) => {
      if (this.grab || e.button !== 0) return;
      const [x, y] = at(e),
        b = this.boxes(),
        inPen = y < b.pen[3],
        edge = this.eyes().pen.place(CX + this.cam.p + 22, 0, 0)[0];
      if (!inPen && x > b.zoom[2]) return;
      if (!inPen && y > b.zoom[1] + b.zoom[3]) return;
      el.setPointerCapture(e.pointerId);
      const base = { id: e.pointerId, x };
      this.grab =
        inPen && x > edge - 14 ? { ...base, knob: true, p: this.cam.p } : { ...base, knob: false, yaw: this.yaw };
      if (this.grab.knob) this.sound.wake();
    });
    el.addEventListener('pointermove', (e) => {
      const g = this.grab;
      if (g?.id !== e.pointerId) return;
      const dx = at(e)[0] - g.x;
      if (g.knob) this.cam.drag = clamp(g.p + dx / (this.w / 160), DEEP, 6);
      else this.yaw = clamp(g.yaw + dx * YAW_PX, YAW.min, YAW.max);
      this.wake();
    });
    const up = (e: PointerEvent): void => {
      if (this.grab?.id !== e.pointerId) return;
      this.grab = null;
      this.cam.drag = null;
      this.wake();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  private wake(): void {
    this.dirty = true;
    if (this.shown) this.loop.resume();
  }
  private layout(): void {
    this.w = this.view.clientWidth;
    this.h = this.view.clientHeight;
    if (!this.w || !this.h) return;
    this.sharp = clamp(pixelRatio(2), 1.5, 2);
    resizeCanvas(this.glEl, this.w, this.h, this.sharp);
    fitContext(this.overEl, this.w, this.h, this.sharp);
    this.wake();
  }

  private frame(dt: number): boolean {
    const was = this.cam.th,
      moved = this.cam.step(dt),
      to = this.cam.th !== was ? 1 : 0;
    this.move += (to - this.move) * 0.25;
    if (this.move < 0.05 && !to) this.move = 0;
    if (moved || this.dirty || this.move > 0) this.paint();
    this.dirty = false;
    /* 時刻の刻みが粗いと、動き始めの 1 回目は dt が 0 になる。そこで止めない */
    return moved || this.move > 0 || dt === 0;
  }
  private paint(): void {
    const c = this.overEl.getContext('2d');
    if (!c || !this.w) return;
    const { cam, w, h } = this,
      b = this.boxes(),
      eye = this.eyes();
    this.gl?.draw(cam, eye.pen, eye.zoom, this.cut, this.sharp);
    c.clearRect(0, 0, w, h);
    drawUnrolled(c, cam, b.flat, b.big, this.move);
    if (!this.gl?.ready) return;
    c.strokeStyle = '#2b3237';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, b.zoom[1] + 0.5);
    c.lineTo(w, b.zoom[1] + 0.5);
    if (b.big) {
      c.moveTo(b.zoom[2] + 0.5, b.zoom[1]);
      c.lineTo(b.zoom[2] + 0.5, h);
    }
    c.stroke();
    drawNames(c, cam, eye.pen, eye.zoom, this.cut, b.big);
  }
}
