/** テルミンと両手の立体。長さは mm。x は演奏する人の右、y は上、z は演奏する人の側。原点は縦のアンテナの根元 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { onContextLoss, showGLNotice } from '@lib/gfx/context-loss';
import { isUnsupportedGL } from '@lib/gfx/gl';
import { ContextLostError } from '@lib/gfx/gl-program';
import { RM } from '@lib/ui/motion';
import { SANS } from './chain';
import { hand, sleeve } from './hand';
import type { Pose } from './play';
import { alongY, ident, look, type M4, move, mul, norm, type P3, persp, Solid, spinX, spinY } from './solid';
import { type Mat, type Part, StageGL } from './stage-gl';

const WOOD: Mat = { c: [0.36, 0.17, 0.075], metal: 0, rough: 0.42, kind: 1 };
const STEEL: Mat = { c: [0.86, 0.85, 0.82], metal: 1, rough: 0.2, kind: 3 };
const BRASS: Mat = { c: [0.86, 0.66, 0.32], metal: 1, rough: 0.28 };
const PANEL: Mat = { c: [0.035, 0.036, 0.04], metal: 0, rough: 0.45 };
const SKIN: Mat = { c: [0.72, 0.43, 0.31], metal: 0, rough: 0.55, kind: 2 };
const COAT: Mat = { c: [0.03, 0.036, 0.055], metal: 0, rough: 0.85, kind: 4 };
const LINEN: Mat = { c: [0.8, 0.8, 0.78], metal: 0, rough: 0.8 };
const KNOB: Mat = { c: [0.05, 0.05, 0.055], metal: 0, rough: 0.3 };
const POLE: Mat = { ...STEEL, c: [0.4, 0.41, 0.43], rough: 0.35 };
/** 縦のアンテナの長さと、手を出す高さ [mm] */
const ROD_H = 450;
export const HAND_Y = 268;
/** 右の前腕の傾き [rad]。ひじを下げる */
const ARM_R = -0.62;
/** 輪のアンテナ。箱の左の面から横へ出る */
const LOOP = { y: -52, x0: -430, r: 62, len: 215 };
const BOX = { x0: -430, x1: 34, y0: -118, y1: -14, z0: -62, z1: 78 };

/** 力線の数 */
const LINES = 9;
export interface Cam {
  /** 演奏する人の側から右へ回り込む角と、見下ろす角 [rad] */
  yaw: number;
  pitch: number;
  /** 見る点と、縦に入る長さ [mm] */
  to: P3;
  span: number;
  /** 横に必ず入れる長さ [mm] */
  wide: number;
}
function rod(s: Solid, ps: readonly P3[], r: number, n = 18): void {
  let prev: { p: P3; n: P3 }[] | null = null;
  ps.forEach((p, i) => {
    const a = ps[Math.max(0, i - 1)],
      b = ps[Math.min(ps.length - 1, i + 1)],
      t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]),
      u = norm(Math.abs(t[1]) > 0.9 ? [0, t[2], -t[1]] : [t[2], 0, -t[0]]),
      w: P3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]],
      ring = Array.from({ length: n + 1 }, (_, k) => {
        const g = (k / n) * Math.PI * 2,
          m: P3 = [
            u[0] * Math.cos(g) + w[0] * Math.sin(g),
            u[1] * Math.cos(g) + w[1] * Math.sin(g),
            u[2] * Math.cos(g) + w[2] * Math.sin(g),
          ];
        return { p: [p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r] as P3, n: m };
      });
    if (prev)
      for (let k = 0; k < n; k++) {
        const A = prev[k],
          B = prev[k + 1],
          C = ring[k + 1],
          D = ring[k];
        s.tri(A.p, B.p, C.p, A.n, B.n, C.n).tri(A.p, C.p, D.p, A.n, C.n, D.n);
      }
    prev = ring;
  });
}
/** 面取りした箱。木目が長さに沿うよう、長さを z に取る */
function block(s: Solid, w: number, h: number, l: number, e: number): void {
  const o: [number, number][] = [
    [-w / 2 + e, -h / 2],
    [w / 2 - e, -h / 2],
    [w / 2, -h / 2 + e],
    [w / 2, h / 2 - e],
    [w / 2 - e, h / 2],
    [-w / 2 + e, h / 2],
    [-w / 2, h / 2 - e],
    [-w / 2, -h / 2 + e],
  ];
  s.slab(o, -l / 2, l / 2, (u, v, z) => [u, v, z]);
}

export class Scene {
  w = 1;
  h = 1;
  private gl: StageGL | null = null;
  private vp: M4 = ident();
  /** 力線の手の側の端。指先からの [高さ, 奥行き] */
  private ends: [number, number][] = [];
  private eye: P3 = [0, 0, 1000];
  /** 右手のいちばん前の点の位置（手の座標） */
  private tipAt: P3 = [0, 0, -100];

  constructor(
    private readonly el: {
      view: HTMLElement;
      gl: HTMLCanvasElement;
      over: HTMLCanvasElement;
      msg: HTMLElement;
      busy: HTMLElement;
    },
    private readonly cam: (narrow: boolean) => Cam,
  ) {
    onContextLoss(el.gl, {
      lost: () => {
        this.gl = null;
        showGLNotice(el, 'GPU の描画が止まりました。復旧すると続きを表示します。');
      },
      restored: () => void this.start(),
    });
  }
  /** WebGL を用意する。使えなければ理由を出す。映像がなくても演奏はできる */
  async start(): Promise<void> {
    const { el } = this;
    try {
      const gl = new StageGL(el.gl);
      await gl.init();
      this.shapes(gl);
      this.gl = gl;
      el.busy.hidden = true;
      el.msg.hidden = true;
      el.view.classList.remove('nogl');
    } catch (e) {
      /* 準備の途中で文脈を失ったときは、文脈を失ったメッセージのほうを残す */
      if (e instanceof ContextLostError) return;
      showGLNotice(
        el,
        isUnsupportedGL(e)
          ? 'このブラウザでは WebGL2 を使えないため、立体図を表示できません。演奏はできます。'
          : '立体図を準備できませんでした。演奏はできます。',
      );
    }
  }
  private shapes(gl: StageGL): void {
    const m = (id: string, f: (s: Solid) => void): void => {
      const s = new Solid();
      f(s);
      gl.mesh(id, s);
    };
    m('box', (s) => block(s, BOX.z1 - BOX.z0, BOX.y1 - BOX.y0, BOX.x1 - BOX.x0, 7));
    m('lid', (s) => block(s, BOX.z1 - BOX.z0 + 14, 13, BOX.x1 - BOX.x0 + 14, 4));
    m('face', (s) => s.box(-372, -40, -101, -35, BOX.z0 - 3, BOX.z0 + 4));
    m('rod', (s) => {
      rod(
        s,
        [
          [0, -10, 0],
          [0, ROD_H - 5, 0],
        ],
        5,
      );
      s.lathe(
        [
          [ROD_H - 5, 5],
          [ROD_H - 2, 4.2],
          [ROD_H, 2.2],
          [ROD_H + 0.6, 0],
        ],
        18,
        alongY(),
      );
    });
    m('long', (s) =>
      rod(
        s,
        [
          [0, -900, 0],
          [0, 900, 0],
        ],
        5,
      ),
    );
    m('foot', (s) =>
      s.lathe(
        [
          [-12, 17],
          [-4, 17],
          [-2, 15],
          [6, 9],
          [20, 8],
          [22, 6],
        ],
        28,
        alongY(),
      ),
    );
    m('loop', (s) => {
      const { r, len, x0, y } = LOOP,
        ps: P3[] = [[x0 + 12, y, r]];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI;
        ps.push([x0 - len + r - r * Math.sin(a), y, r * Math.cos(a)]);
      }
      ps.push([x0 + 12, y, -r]);
      rod(
        s,
        ps.map(([a, b, c]): P3 => [a, b, c + 8]),
        5,
      );
    });
    m('knobs', (s) => {
      for (const x of [-330, -270, -140, -82])
        s.lathe(
          [
            [-24, 0],
            [-24, 11],
            [-22, 13],
            [0, 14.5],
          ],
          26,
          (u, v, w) => [x + u, -68 + v, BOX.z0 - 3 + w],
        );
    });
    m('marks', (s) => {
      for (const x of [-330, -270, -140, -82]) s.box(x - 1, x + 1, -66, -56, BOX.z0 - 28.4, BOX.z0 - 26.6);
    });
    m('pole', (s) =>
      s.lathe(
        [
          [-900, 13],
          [-150, 13],
          [-150, 19],
          [-126, 19],
          [-126, 52],
          [-118, 52],
        ],
        28,
        alongY(-198, 8),
      ),
    );
    const rh = hand('pitch'),
      ca = Math.cos(ARM_R),
      sa = Math.sin(ARM_R),
      q = rh.d.map((v, i, d) => (i % 6 === 1 ? v * ca + d[i + 1] * sa : i % 6 === 2 ? -d[i - 1] * sa + v * ca : v));
    this.tipAt = [0, 0, -100];
    for (let i = 0; i < q.length; i += 6) if (q[i + 2] < this.tipAt[2]) this.tipAt = [q[i], q[i + 1], q[i + 2]];
    /* 高さごとの、手の前の面 */
    const front = (y: number): number => {
      let z = 1e3;
      for (let i = 0; i < q.length; i += 6) if (Math.abs(q[i + 1] - y) < 4) z = Math.min(z, q[i + 2]);
      return z;
    };
    const lo = Math.min(
      ...Array.from({ length: q.length / 6 }, (_, i) => (q[i * 6 + 2] < this.tipAt[2] + 34 ? q[i * 6 + 1] : 99)),
    );
    this.ends = [];
    for (let i = 0; i < LINES; i++) {
      const y = this.tipAt[1] + 13 + ((lo + 5 - this.tipAt[1] - 13) * (LINES - 1 - i)) / (LINES - 1);
      this.ends.push([y - this.tipAt[1], front(y) - this.tipAt[2]]);
    }
    gl.mesh('right', rh);
    gl.mesh('left', hand('volume', true));
    const v = sleeve();
    gl.mesh('coat', v.coat);
    gl.mesh('cuff', v.cuff);
  }
  private resize(): void {
    this.w = this.el.over.clientWidth;
    this.h = this.el.over.clientHeight;
    const c = this.cam(this.w < 560),
      F = 4.2,
      span = Math.max(c.span, (c.wide * this.h) / this.w),
      dist = (span / 2) * F,
      dir: P3 = [Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch)];
    this.eye = [c.to[0] + dir[0] * dist, c.to[1] + dir[1] * dist, c.to[2] + dir[2] * dist];
    this.vp = mul(persp(F, this.w / this.h, 60, 6000), look(this.eye, c.to));
  }
  /** 立体の点の、画面の位置 */
  at(p: P3): [number, number] {
    const m = this.vp,
      w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15],
      x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
      y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w;
    return [(x * 0.5 + 0.5) * this.w, (0.5 - y * 0.5) * this.h];
  }
  /** 左手の下の、輪の上の点 */
  leftAt(p: Pose): P3 {
    return [LOOP.x0 - LOOP.len / 2 - 45, LOOP.y + p.h * 10, 8];
  }
  private parts(p: Pose): Part[] {
    const cx = (BOX.x0 + BOX.x1) / 2,
      box = spinY(Math.PI / 2, cx, (BOX.y0 + BOX.y1) / 2, 8),
      lid = spinY(Math.PI / 2, cx, BOX.y1 + 5, 8),
      base = ident(),
      r = mul(move(-this.tipAt[0], HAND_Y - this.tipAt[1], 5 + p.x * 10 - this.tipAt[2]), spinX(ARM_R, 0, 0, 0)),
      L = this.leftAt(p),
      l = spinY(-0.2, L[0] + 8, L[1] + 78, 92);
    return [
      { mesh: 'box', mat: WOOD, at: box, seed: 0.31 },
      { mesh: 'lid', mat: WOOD, at: lid, seed: 0.62 },
      { mesh: 'face', mat: PANEL, at: base },
      { mesh: 'knobs', mat: KNOB, at: base },
      { mesh: 'marks', mat: LINEN, at: base },
      { mesh: 'pole', mat: POLE, at: base },
      { mesh: 'rod', mat: STEEL, at: base },
      { mesh: 'foot', mat: BRASS, at: base },
      { mesh: 'loop', mat: STEEL, at: base },
      { mesh: 'right', mat: SKIN, at: r },
      { mesh: 'cuff', mat: LINEN, at: r },
      { mesh: 'coat', mat: COAT, at: r },
      { mesh: 'left', mat: SKIN, at: l },
      { mesh: 'cuff', mat: LINEN, at: l },
      { mesh: 'coat', mat: COAT, at: l },
    ];
  }
  /** 1 枚描き、文字などを重ねるキャンバスを返す。前の 1 枚が終わっていないときと、映像がないときは null */
  draw(p: Pose): CanvasRenderingContext2D | null {
    const { gl } = this,
      { over } = this.el;
    if (!gl?.free() || !over.clientWidth) return null;
    if (over.clientWidth !== this.w || over.clientHeight !== this.h) this.resize();
    const dpr = pixelRatio(2);
    gl.draw(this.vp, this.eye, this.parts(p), this.w, this.h, dpr);
    const g = fitContext(over, this.w, this.h, dpr);
    g?.clearRect(0, 0, this.w, this.h);
    return g;
  }
  /** 手とアンテナの間の電気の力線。本数の濃さで静電容量の大きさを表す */
  lines(g: CanvasRenderingContext2D, p: Pose, now: number, k: number): void {
    const z = 5 + p.x * 10,
      n = LINES;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * 2 - 1,
        y0 = HAND_Y + s * (60 + p.x * 3.4),
        y1 = HAND_Y + this.ends[i][0],
        zz = z + this.ends[i][1],
        bow = s * (10 + p.x * 1.6),
        pts: [number, number][] = [];
      for (let j = 0; j <= 28; j++) {
        const t = j / 28,
          u = 1 - (1 - t) ** 1.15;
        pts.push(this.at([0, y0 + (y1 - y0) * u + bow * 4 * t * (1 - t), 6 + (zz - 6) * t]));
      }
      const path = new Path2D(`M${pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}`);
      const a = (0.1 + 0.62 * k) * (1 - 0.45 * Math.abs(s));
      g.strokeStyle = `rgb(90 190 235 / ${a * 0.35})`;
      g.lineWidth = 6;
      g.stroke(path);
      g.strokeStyle = `rgb(150 222 250 / ${a})`;
      g.lineWidth = 1.5;
      g.stroke(path);
      /* 速い振動を表す、行き来する短い光 */
      g.setLineDash([10, 26]);
      g.lineDashOffset = 18 * Math.sin((RM.matches ? 0 : now * 9) + i);
      g.strokeStyle = `rgb(225 246 255 / ${a * 0.9})`;
      g.lineWidth = 2;
      g.stroke(path);
      g.setLineDash([]);
    }
    g.restore();
  }
}
/** 2 点の距離の線 */
export function span(
  g: CanvasRenderingContext2D,
  a: readonly [number, number],
  b: readonly [number, number],
  c: string,
): void {
  g.strokeStyle = c;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(...a);
  g.lineTo(...b);
  for (const q of [a, b]) {
    g.moveTo(q[0], q[1] - 6);
    g.lineTo(q[0], q[1] + 6);
  }
  g.stroke();
}
/** 図の上の文字。読みやすいように縁を付ける */
export function tag(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number): void {
  g.font = `600 ${size}px ${SANS}`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(20 24 28 / .85)';
  g.lineWidth = 4;
  g.strokeText(s, x, y);
  g.fillStyle = '#eef1ee';
  g.fillText(s, x, y);
}
