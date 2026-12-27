/** 機械の立体図。WebGL の準備と、文字・マーク・速く回る羽根の重ね描きを担当する */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { onContextLoss, showGLNotice } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { ContextLostError } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import type { Camera } from './camera';
import { frac, type Machine } from './machine';
import { MetalGL } from './metal-gl';
import { CYL, combShapes, FAN, FAN_RATIO, fixedShapes, lenOf, parts, pinShapes, TIPZ, toothX } from './shapes';
import type { P3 } from './solid';
import { kana, TONE } from './tooth';
import type { Pin, Work } from './work';

const TAU = Math.PI * 2;
/** 図に出す名前: なし・歯の音・部品 */
export type Label = '0' | 'n' | 'p';
/** 円筒の上で指している位置。pin はそこにあるピン */
export interface Mark {
  k: number;
  u: number;
  pin: Pin | null;
}
const INK = '#f3ece2',
  LIT = '#ffd071';

/** 部品の名前と、指す点、名札をずらす量 [px] */
const NAMES: readonly (readonly [name: string, at: P3, dx: number, dy: number])[] = [
  ['ぜんまいの筒', [-22, 21.4, -9.9], -20, -50],
  ['巻きかぎ', [-38, 18, -16], -4, -40],
  ['円筒', [22, 18.4, -3], 34, -46],
  ['ピン', [12, 18.8, 0], 20, -70],
  ['歯', [16, 12.3, 10], 60, 22],
  ['おもり', [toothX(0), 11, TIPZ + 2], -46, 66],
  ['羽根', [FAN.x, 22, FAN.z], -40, -46],
  ['ウォーム', [FAN.x, 11.6, FAN.z + 1], -62, 34],
];
/** 羽根の回る範囲（半径と上下の端） */
const SWEEP = { r: 5.6, lo: 18.1, hi: 22.3, n: 40 };

export class Scene {
  label: Label = '0';
  mark: Mark | null = null;
  /** 指している歯。なければ −1 */
  held = -1;
  /** 歯の厚み [mm] */
  thick = TONE.thick;
  private gl: MetalGL | null = null;
  private work: Work | null = null;

  constructor(
    private readonly el: {
      view: HTMLElement;
      gl: HTMLCanvasElement;
      over: HTMLCanvasElement;
      msg: HTMLElement;
      busy: HTMLElement;
    },
    private readonly cam: Camera,
    /** 描けるようになったとき（描き直しを頼む） */
    private readonly ready: () => void,
  ) {
    onContextLoss(el.gl, {
      lost: () => {
        this.gl = null;
        showGLNotice(el, 'GPU の描画が止まりました。復旧すると続きを表示します。');
      },
      restored: () => void this.start(),
    });
  }
  /** WebGL を用意する。使えなければ理由を出し、図のほかの操作はそのまま使える */
  async start(): Promise<void> {
    const { el } = this;
    try {
      const gl = new MetalGL(el.gl);
      await gl.init();
      fixedShapes((id, s) => gl.mesh(id, s));
      if (this.work) {
        combShapes(this.work, this.thick, (id, s) => gl.mesh(id, s));
        pinShapes(this.work, (id, s) => gl.mesh(id, s));
      }
      this.gl = gl;
      el.busy.hidden = true;
      el.msg.hidden = true;
      el.view.classList.remove('nogl');
      this.ready();
    } catch (e) {
      /* 準備の途中でコンテキストを失ったときは、失ったときのメッセージを残す */
      if (e instanceof ContextLostError) return;
      showGLNotice(
        el,
        isUnsupportedGL(e)
          ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。演奏と編集はできます。'
          : '立体図を準備できませんでした。',
      );
    }
  }
  /** 円筒を替える。comb は歯の音も変わったとき */
  load(w: Work, comb: boolean): void {
    this.work = w;
    const { gl } = this;
    if (!gl) return;
    if (comb) combShapes(w, this.thick, (id, s) => gl.mesh(id, s));
    pinShapes(w, (id, s) => gl.mesh(id, s));
  }
  /** 歯の厚みを替える。長さとおもりも変わる */
  setThick(mm: number): void {
    if (mm === this.thick) return;
    this.thick = mm;
    if (this.gl && this.work) combShapes(this.work, mm, (id, s) => this.gl?.mesh(id, s));
  }
  draw(m: Machine): void {
    const { view, over } = this.el,
      w = view.clientWidth,
      h = view.clientHeight,
      { cam, gl, work } = this;
    if (!w || !h || !work) return;
    /* 羽根の残像の濃さ。毎秒 3 回転から出し、8 回転で残像だけにする */
    const fast = clamp((m.om * FAN_RATIO - 3) / 5, 0, 1);
    cam.fit(w, h);
    if (gl) {
      const pose = { u: m.u, key: m.key, fan: frac(m.u) * FAN_RATIO, blur: fast >= 1 };
      gl.draw(cam.vp, cam.eye, parts(pose, work, this.thick, m.teeth, this.held), w, h, pixelRatio(2));
    }
    const g = fitContext(over, w, h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, w, h);
    if (!gl) return;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const font = getComputedStyle(view).fontFamily;
    this.blades(g, fast);
    if (this.label === 'n') this.notes(g, font, work, m);
    if (this.label === 'p') this.names(g, font);
    if (this.mark) this.pointed(g, font, work, this.mark, m.u);
  }
  private tag(g: CanvasRenderingContext2D, t: string, x: number, y: number, on = false): void {
    const w = g.measureText(t).width + 10;
    g.fillStyle = on ? LIT : 'rgb(12 9 7/.78)';
    g.beginPath();
    g.roundRect(x - w / 2, y - 10, w, 20, 4);
    g.fill();
    g.fillStyle = on ? '#1b1206' : INK;
    g.fillText(t, x, y + 0.5);
  }
  /** 円筒の上で指している位置 */
  private pointed(g: CanvasRenderingContext2D, font: string, w: Work, m: Mark, u: number): void {
    const [x, y] = this.cam.pinTip(m.k, m.pin ? m.pin.u : m.u, u);
    g.strokeStyle = m.pin ? '#ff8f7a' : '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, 7, 0, TAU);
    g.stroke();
    g.font = `600 12px ${font}`;
    this.tag(g, `${kana(w.teeth[m.k])}${m.pin ? ' を抜く' : ' に打つ'}`, x, y - 22);
  }
  /** 速く回る羽根の残像。通る範囲を薄く塗る */
  private blades(g: CanvasRenderingContext2D, a: number): void {
    if (a <= 0) return;
    const { r, lo, hi, n } = SWEEP,
      ring = (y: number): [number, number][] =>
        Array.from({ length: n }, (_, i) => {
          const t = (i / n) * TAU;
          return this.cam.project([FAN.x + r * Math.cos(t), y, FAN.z + r * Math.sin(t)]);
        }),
      [low, high] = [ring(lo), ring(hi)];
    g.fillStyle = `rgb(226 230 234/${(0.42 * a).toFixed(3)})`;
    g.beginPath();
    /* 重なる面を 1 回だけ塗るように、向きをそろえて 1 つの形にする */
    const face = (ps: [number, number][]): void => {
      const area = ps.reduce((s, p, i) => {
        const q = ps[(i + 1) % ps.length];
        return s + p[0] * q[1] - p[1] * q[0];
      }, 0);
      for (const [i, p] of (area > 0 ? ps : ps.toReversed()).entries()) i ? g.lineTo(...p) : g.moveTo(...p);
      g.closePath();
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      face([low[i], low[j], high[j], high[i]]);
    }
    face(low);
    face(high);
    g.fill('nonzero');
  }
  /** 歯の音の名前。隣と 2 段にずらし、歯の間が狭いときは何本かおきに付ける */
  private notes(g: CanvasRenderingContext2D, font: string, w: Work, m: Machine): void {
    const { cam } = this,
      a = cam.project([toothX(0), CYL.y, TIPZ + 16]),
      b = cam.project([toothX(1), CYL.y, TIPZ + 16]),
      step = Math.hypot(a[0] - b[0], a[1] - b[1]),
      every = step >= 10 ? 1 : Math.ceil(20 / step),
      size = every > 1 ? 11 : clamp(step * 0.95, 9, 14);
    w.teeth.forEach((n, k) => {
      const [x, y] = cam.project([
          toothX(k),
          CYL.y + 0.4,
          TIPZ + lenOf(n, this.thick) + 1 + (every > 1 ? 1 : (k % 2) * 1.7),
        ]),
        t = kana(n);
      if (m.teeth[k].lit > 0.12) {
        g.font = `600 ${size}px ${font}`;
        this.tag(g, t, x, y, true);
      } else if (k % every === 0) {
        g.font = `600 ${size * (t.length > 1 ? 0.72 : 1)}px ${font}`;
        g.fillStyle = 'rgb(20 16 12/.92)';
        g.fillText(t, x, y);
      }
    });
  }
  private names(g: CanvasRenderingContext2D, font: string): void {
    const { w, h } = this.cam;
    g.font = `600 12.5px ${font}`;
    for (const [t, at, dx, dy] of NAMES) {
      const [x, y] = this.cam.project(at);
      /* 画面の外の部品と、左下のぜんまいの操作盤に隠れる部品には付けない */
      if (x < 6 || x > w - 6 || y < 6 || y > h - 6 || (x < 320 && y > h - 58)) continue;
      const half = g.measureText(t).width / 2 + 9,
        qx = clamp(x + dx, half, w - half),
        /* 下の端は、ぜんまいの操作盤を避ける */
        qy = clamp(y + dy, 14, h - 72);
      g.strokeStyle = INK;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(qx, qy);
      g.stroke();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(x, y, 2.4, 0, TAU);
      g.fill();
      this.tag(g, t, qx, qy);
    }
  }
}
