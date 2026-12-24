/** 立体の LED と回路。向きか状態が変わったときだけ描き直し、止まったら少しずつずらして重ね、縁をなめらかにする */
import { resizeCanvas } from '@lib/gfx/canvas';
import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { COLORS, type ColorKey } from '@lib/num/colorcode';
import { widthQuery } from '@lib/ui/breakpoints';
import type { Pose } from '@lib/ui/turn';
import { disc, type G, label, line, open, STAGE } from './draw';
import { glowColor, isClear, type Kind, linear, resinColor } from './kinds';
import { FIELD, lightField } from './lamp-field';
import { FRAG, ROOM, VERT } from './lamp-shader';

type V3 = readonly [number, number, number];
interface Dot {
  x: number;
  y: number;
}
export interface LampState {
  kind: Kind;
  /** 抵抗器の色の並び。抵抗器がなければ null */
  bands: readonly ColorKey[] | null;
  forward: boolean;
  broken: boolean;
  /** 光の強さ。0 で消灯、20 mA で 1 */
  lit: number;
  /** 電流が流れているか */
  flowing: boolean;
  /** 電流の点の進み */
  flow: number;
  /** 煙を動かす時刻 [s] */
  time: number;
}
/** 視野の広さ。大きいほど望遠になる */
const FOCUS = 3.4;
/** 止まっているときに重ねる回数と、画素の中のずらし方 */
const SHIFT: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.25, -0.25],
  [-0.25, 0.25],
  [-0.375, -0.125],
  [0.375, 0.375],
  [0.125, -0.4],
  [-0.125, 0.45],
  [0.45, 0.05],
];
/** 動いている間に減らす画素の割合（縦横）の初めと下限 */
const COARSE = 0.7,
  COARSE_MIN = 0.35;
/** 動いている間のコマの間隔を平均する数と、これを超えたら画素をさらに減らす時間 [ms]。GAP_MS より空いた間隔は数えない */
const PACE_N = 12,
  SLOW_MS = 26,
  GAP_MS = 400;
const YELLOW = '#ffe27a';
const LEG = 0.34;

/** 電流の道。電池の + から抵抗器・LED を通って − へ。等しい間隔の点にする */
const DOTS: readonly V3[] = (() => {
  const { cx, half, corner: r, batteryZ, wire, floor, radius } = ROOM,
    y = wire + 0.06,
    left = cx - half + r,
    right = cx + half - r;
  /* 電池の端子の前では、導線の高さに合わせて上げる */
  const lift = (x: number, z: number): number => {
    const u = z > batteryZ - 0.5 ? clamp((1.32 - Math.abs(x - cx)) / 0.42, 0, 1) : 0;
    return y + u * u * (3 - 2 * u) * (floor + radius - wire);
  };
  const arc = (x: number, z: number, from: number): V3[] =>
    Array.from({ length: 7 }, (_, i) => {
      const a = from + (i / 6) * (Math.PI / 2),
        px = x + r * Math.cos(a),
        pz = z + r * Math.sin(a);
      return [px, lift(px, pz), pz];
    });
  const before: V3[] = [
    [cx - 0.9, lift(cx - 0.9, batteryZ), batteryZ],
    ...arc(left, batteryZ - r, Math.PI / 2),
    ...arc(left, r, Math.PI),
    [-LEG, y, 0.09],
    [-LEG, 0, 0.09],
  ];
  const after: V3[] = [
    [LEG, 0, 0.09],
    [LEG, y, 0.09],
    ...arc(right, r, -Math.PI / 2),
    ...arc(right, batteryZ - r, 0),
    [cx + 0.86, lift(cx + 0.86, batteryZ), batteryZ],
  ];
  return [before, after].flatMap((path) =>
    path.slice(1).flatMap((b, i) => {
      const a = path[i],
        n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.02));
      return Array.from(
        { length: n },
        (_, j): V3 => [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, a[2] + ((b[2] - a[2]) * j) / n],
      );
    }),
  );
})();
/** 電流の点の間隔（道の点の数） */
const GAP = 12;
const bandColor = (k: ColorKey): V3 => {
  const n = Number.parseInt((COLORS[k].fill ?? '#000000').slice(1), 16);
  return linear([n >> 16, (n >> 8) & 255, n & 255]);
};

export class LampSolid {
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private readonly places = new Map<string, WebGLUniformLocation | null>();
  private field: Float32Array | null = null;
  private key = '';
  /** 重ねた回数。動いている間は −1 で、画素を減らした 1 枚だけを描く */
  private painted = 0;
  private coarse = COARSE;
  private last = 0;
  private paces: number[] = [];
  private hidden: boolean[] = [];
  private eye: V3 = [0, 0, 1];
  private right: V3 = [1, 0, 0];
  private up: V3 = [0, 1, 0];
  private front: V3 = [0, 0, 1];
  private w = 1;
  private h = 1;
  private readonly narrow = widthQuery('--max-760');

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly top: HTMLCanvasElement,
    private readonly pose: Pose,
  ) {}

  /** シェーダと光の表を用意する。文脈が戻ったときにも呼ぶ */
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { alpha: false, antialias: false, preserveDrawingBuffer: true }),
      prog = startProgram(gl, VERT, FRAG, 'p');
    await programReady(gl, prog);
    this.places.clear();
    this.key = '';
    createFullscreenTriangle(gl);
    this.field ??= lightField();
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, FIELD.w, FIELD.h, 0, gl.RED, gl.FLOAT, this.field);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    this.gl = gl;
    this.prog = prog;
  }
  drop(): void {
    this.gl = null;
  }

  draw(s: LampState): void {
    const w = this.cv.clientWidth,
      h = this.cv.clientHeight,
      dpr = Math.min(1.5, devicePixelRatio || 1);
    if (!w || !h) return;
    const key = [
      w,
      h,
      dpr,
      this.pose.yaw.toFixed(4),
      this.pose.pitch.toFixed(4),
      s.kind.id,
      s.bands?.join('-'),
      s.forward,
      s.broken,
      s.lit.toFixed(2),
    ].join();
    if (key !== this.key) {
      this.key = key;
      this.painted = -1;
      this.pace();
      this.w = w;
      this.h = h;
      this.look();
    }
    if (this.painted < SHIFT.length) this.paint(s, dpr);
    this.over(s);
  }
  /** 描くのが間に合わない端末では、動いている間の画素をさらに減らす */
  private pace(): void {
    const now = performance.now(),
      d = now - this.last;
    this.last = now;
    if (d > GAP_MS) return;
    this.paces.push(d);
    if (this.paces.length < PACE_N) return;
    if (this.paces.reduce((s, v) => s + v, 0) / PACE_N > SLOW_MS)
      this.coarse = Math.max(COARSE_MIN, this.coarse * 0.75);
    this.paces = [];
  }
  /** 向きから視点を決める。横長でも縦長でも回路の全体が入る距離まで下がる */
  private look(): void {
    const { yaw, pitch } = this.pose,
      cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      dist = (FOCUS * Math.max(6.7, 4.437 * (this.h / this.w))) / 2;
    this.front = [sy * cp, sp, cy * cp];
    this.right = [cy, 0, -sy];
    this.up = [-sy * sp, cp, -cy * sp];
    this.eye = [-0.05 + sy * cp * dist, 0.86 - 0.35 * sp + sp * dist, 0.62 + cy * cp * dist];
    this.hidden = DOTS.map((p, i) => i % 4 === 0 && this.behind(p));
  }
  /** 点の画面での位置 [px] と、長さ 1 の大きさ [px] */
  private at(p: V3): Dot & { k: number } {
    const dot = (a: V3): number => a.reduce((s, v, i) => s + v * (p[i] - this.eye[i]), 0),
      k = (FOCUS * this.h) / 2 / -dot(this.front);
    return { x: this.w / 2 + dot(this.right) * k, y: this.h / 2 - dot(this.up) * k, k };
  }
  /** 電池・樹脂・足に隠れて見えない点か */
  private behind(p: V3): boolean {
    const [dx, dy, dz] = this.eye.map((v, i) => v - p[i]);
    for (let t = 0.024; t < 0.72; t += 0.012) {
      const x = p[0] + dx * t,
        y = p[1] + dy * t,
        z = p[2] + dz * t;
      if (
        Math.abs(x - ROOM.cx) < 0.8 &&
        Math.hypot(y - ROOM.floor - ROOM.radius, z - ROOM.batteryZ) < ROOM.radius - 0.01
      )
        return true;
      if (y > -0.2 && y < 1.7 && Math.hypot(x, z) < 0.86) return true;
      if (y < -0.1 && Math.abs(Math.abs(x) - LEG) < 0.075 && Math.abs(z) < 0.07) return true;
    }
    return false;
  }
  private paint(s: LampState, dpr: number): void {
    const { gl, prog, cv } = this;
    if (!gl || !prog) return;
    const moving = this.painted < 0,
      n = Math.max(0, this.painted);
    this.painted++;
    resizeCanvas(cv, this.w, this.h, moving ? dpr * this.coarse : dpr);
    const u = (name: string): WebGLUniformLocation | null => {
      if (!this.places.has(name)) this.places.set(name, gl.getUniformLocation(prog, name));
      return this.places.get(name) ?? null;
    };
    gl.viewport(0, 0, cv.width, cv.height);
    gl.useProgram(prog);
    /* n 回目は 1/(n+1) の濃さで重ね、n+1 回の平均にする */
    if (n) {
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, 1 / (n + 1));
      gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    } else gl.disable(gl.BLEND);
    gl.uniform2f(u('res'), cv.width, cv.height);
    gl.uniform2f(u('jit'), ...SHIFT[n]);
    for (const [name, v] of [
      ['eye', this.eye],
      ['R', this.right],
      ['T', this.up],
      ['F', this.front],
      ['lc', linear(glowColor(s.kind))],
      ['tint', linear(resinColor(s.kind))],
    ] as const)
      gl.uniform3fv(u(name), [...v]);
    if (s.bands) gl.uniform3fv(u('band'), s.bands.flatMap(bandColor));
    for (const [name, v] of [
      ['foc', FOCUS],
      ['lit', s.lit],
      ['fwd', s.forward ? 1 : -1],
      ['rs', +!!s.bands],
      ['dead', +s.broken],
      ['clr', +isClear(s.kind)],
      ['core', +s.kind.visible],
      ['fr', n],
    ] as const)
      gl.uniform1f(u(name), v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** 上に重ねる 2 次元の絵: 電流の点と向き・電極の記号・煙・拡大の線 */
  private over(s: LampState): void {
    const o = open(this.top);
    if (!o) return;
    const { g } = o;
    g.clearRect(0, 0, o.w, o.h);
    if (s.flowing) this.current(g, s.flow);
    this.signs(g, s.forward);
    if (s.broken) this.smoke(g, s.time);
    if (!this.narrow.matches) this.zoom(g);
  }
  private current(g: G, flow: number): void {
    g.fillStyle = YELLOW;
    for (let q = (flow / 2) % GAP; q < DOTS.length - 1; q += GAP) {
      const i = Math.floor(q),
        f = q - i,
        a = DOTS[i],
        b = DOTS[i + 1];
      if (this.hidden[i - (i % 4)] || Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.1) continue;
      const c = this.at([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
      disc(g, c.x, c.y, c.k * 0.026);
      g.fill();
    }
    const m = (x: number, z: number): readonly [number, number] => {
        const c = this.at([x, ROOM.floor + 0.02, z]);
        return [c.x, c.y];
      },
      tip = m(-0.52, 0.34);
    g.strokeStyle = YELLOW;
    g.lineWidth = 2;
    g.lineCap = g.lineJoin = 'round';
    line(g, m(-1.08, 0.34), tip);
    line(g, m(-0.66, 0.25), tip, m(-0.66, 0.43));
    const [x, y] = m(-0.76, 0.34);
    label(g, '電流', x, y + 19, { color: YELLOW, align: 'center', halo: STAGE.back });
  }
  private signs(g: G, forward: boolean): void {
    const y0 = ROOM.floor + ROOM.radius,
      vy = this.eye[1] - y0,
      vz = this.eye[2] - ROOM.batteryZ,
      l = Math.hypot(vy, vz) / ROOM.radius,
      d = forward ? 0.55 : -0.55;
    for (const [t, p] of [
      ['+', [ROOM.cx - d, y0 + vy / l, ROOM.batteryZ + vz / l]],
      ['−', [ROOM.cx + d, y0 + vy / l, ROOM.batteryZ + vz / l]],
      ['+', [-0.6, -1.2, 0]],
      ['−', [0.62, -1.2, 0]],
    ] as const) {
      const c = this.at(p);
      label(g, t, c.x, c.y + 7, { size: 20, bold: true, align: 'center', halo: STAGE.back });
    }
  }
  private smoke(g: G, time: number): void {
    const s = this.at([0, 0, 0]).k;
    for (let q = 0; q < 7; q++) {
      const u = (time * 0.32 + q / 7) % 1,
        c = this.at([Math.sin(q * 2.4 + u * 4) * 0.12 * (1 + u), 2.62 + u * 1.25, Math.cos(q * 1.7) * 0.1]),
        r = s * (0.09 + u * 0.3),
        f = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
      f.addColorStop(0, `rgb(190 198 204 / ${(0.4 * Math.sin(Math.PI * u)).toFixed(3)})`);
      f.addColorStop(1, 'rgb(190 198 204 / 0)');
      g.fillStyle = f;
      g.fillRect(c.x - r, c.y - r, r * 2, r * 2);
    }
  }
  /** チップを囲み、右の図がその中の拡大だと示す */
  private zoom(g: G): void {
    const c = this.at([0, 1.1, 0]),
      r = c.k * 0.2;
    g.strokeStyle = 'rgb(214 221 225 / .75)';
    g.lineWidth = 1.3;
    disc(g, c.x, c.y, r);
    g.stroke();
    g.setLineDash([4, 4]);
    g.strokeStyle = 'rgb(214 221 225 / .3)';
    line(g, [c.x + r * 0.5, c.y - r * 0.87], [this.w, 0]);
    line(g, [c.x + r * 0.5, c.y + r * 0.87], [this.w, this.h]);
    g.setLineDash([]);
  }
}
