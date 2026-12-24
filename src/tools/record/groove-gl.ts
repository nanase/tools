/** 溝の図: 溝の立体と針先。単位は µm。X は右（外周の側）、Y は上、Z は手前。溝は奥から手前へ流れる */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { DEPTH } from './cut';
import { PITCH, radiusAt, speedAt, TURN } from './disc';
import { type Locs, locs, type Mesh, mesh } from './gpu';
import type { Groove, Wall } from './groove';
import { GROOVE_FS, GROOVE_VS, N, NEEDLE_FS, NEEDLE_VS, ROWS } from './groove-shader';
import { add, apply, look, type M, move, mul, persp, scale, type V } from './mat';
import { lathe } from './solid';

const Q = Math.SQRT1_2;
/** これより広く見ているときは、画面の外の溝まで描く */
const BROAD = 640,
  FEW = 17;
/** 視野の広さ [rad] と、注視点までの距離を見える長さで割った値 */
const FOV = 0.72,
  AWAY = 0.92;
/** 針がこれより上がったら描かない [µm] */
const GONE = 2000;
/** 注視点までの距離 [cm] から、溝に沿って見える長さ [µm] を求める */
export const spanOf = (dist: number): number => (dist * 1e4) / AWAY;

export interface Look {
  yaw: number;
  pitch: number;
}
/** 1 コマの条件 */
export interface GrooveShot {
  /** 針の下の溝の時刻 [s] */
  t: number;
  /** 前の場所 t から k（0〜1）の割合で移っている途中なら、その組 */
  from: { t: number; k: number } | null;
  /** 溝に沿って見える長さ [µm] */
  span: number;
  look: Look;
  /** 溝を横切る向きの、針先の丸み [µm] */
  side: number;
  /** 針が溝から浮いている高さ [µm] */
  up: number;
}

/** 針先: 半径 1 の丸みから、開き 50° の円錐へつなぐ */
function needleShape(): number[] {
  const c = (25 * Math.PI) / 180,
    q = Array.from({ length: 15 }, (_, i): [number, number] => {
      const a = -Math.PI / 2 + (i / 14) * (Math.PI / 2 - c);
      return [Math.cos(a), Math.sin(a)];
    }),
    [x, y] = q[q.length - 1];
  return lathe([...q, [x + Math.tan(c) * 12, y + 12]], 56);
}

interface Gpu {
  gl: WebGL2RenderingContext;
  groove: { p: WebGLProgram; u: Locs };
  needle: { p: WebGLProgram; u: Locs; mesh: Mesh };
  tex: WebGLTexture;
}

export class GrooveView {
  private gpu: Gpu | null = null;
  private readonly data = new Float32Array(N * ROWS * 2);
  private vp: M = new Float32Array(16);
  /** 針先の丸みの中心と、左右の壁に触れている点 */
  tip: V = [0, 0, 0];
  touch: [V, V] = [
    [0, 0, 0],
    [0, 0, 0],
  ];
  W = 1;
  H = 1;

  constructor(private readonly cv: HTMLCanvasElement) {}

  get ready(): boolean {
    return !!this.gpu;
  }
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { antialias: true, alpha: false }),
      a = startProgram(gl, GROOVE_VS, GROOVE_FS),
      b = startProgram(gl, NEEDLE_VS, NEEDLE_FS);
    await programReady(gl, a);
    await programReady(gl, b);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, N, ROWS);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.gpu = {
      gl,
      groove: { p: a, u: locs(gl, a) },
      needle: { p: b, u: locs(gl, b), mesh: mesh(gl, needleShape()) },
      tex,
    };
  }
  drop(): void {
    this.gpu = null;
  }
  size(w: number, h: number, d: number): void {
    this.W = w;
    this.H = h;
    this.cv.width = Math.round(w * d);
    this.cv.height = Math.round(h * d);
  }

  draw(g: Groove, s: GrooveShot): void {
    if (!this.gpu) return;
    const { gl } = this.gpu,
      near = s.span * 1.05,
      far = s.span * 1.9,
      dz = (near + far) / (N - 1),
      rows = s.span > BROAD ? ROWS : FEW,
      [x, y] = this.pose(g, s),
      dist = s.span * AWAY * Math.max(1, 1.25 / (this.W / this.H)),
      cp = Math.cos(s.look.pitch),
      c: V = [0, 4, -s.span * 0.07],
      eye = add(c, [Math.sin(s.look.yaw) * cp * dist, Math.sin(s.look.pitch) * dist, Math.cos(s.look.yaw) * cp * dist]);
    this.fill(g, s, rows, far, dz);
    this.vp = mul(persp(FOV, this.W / this.H, s.span * 0.018, s.span * 11), look(eye, c));
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    const { p, u } = this.gpu.groove;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u('uVP'), false, this.vp);
    gl.uniform1i(u('uD'), 0);
    gl.uniform1i(u('uRows'), rows);
    gl.uniform3fv(u('uE'), eye);
    for (const [k, v] of [
      ['uZ0', -far],
      ['uDz', dz],
      ['uP', PITCH],
      ['uDep', DEPTH],
      ['uFar', far],
      ['uSx', x],
    ] as const)
      gl.uniform1f(u(k), v);
    gl.bindVertexArray(null);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, (N - 1) * 18, rows);
    if (s.up < GONE) this.needle(this.gpu, mul(move(x, y, 0), scale(s.side, s.side, g.s.tip)), eye);
  }

  /** 壁の動きを、隣の溝も含めてテクスチャへ書く */
  private fill(g: Groove, s: GrooveShot, rows: number, far: number, dz: number): void {
    if (!this.gpu) return;
    const { gl, tex } = this.gpu,
      v = speedAt(radiusAt(s.t)),
      from = s.from && s.from.k < 1 ? s.from : null,
      at = (wall: Wall, t: number): number => {
        const a = g.height(wall, s.t + t);
        return from ? a * from.k + g.height(wall, from.t + t) * (1 - from.k) : a;
      };
    for (let r = 0; r < rows; r++) {
      const turn = ((rows - 1) / 2 - r) * TURN;
      for (let i = 0; i < N; i++) {
        const o = (r * N + i) * 2,
          t = turn + (far - i * dz) / v;
        this.data[o] = at(0, t);
        this.data[o + 1] = -at(1, t);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, rows, gl.RG, gl.FLOAT, this.data);
  }

  /** 針先の丸みの中心を決める */
  private pose(g: Groove, { t, from, side, up }: GrooveShot): V {
    const h = (wall: Wall): number => {
        const a = g.trace(wall, t);
        return from && from.k < 1 ? a * from.k + g.trace(wall, from.t) * (1 - from.k) : a;
      },
      l = h(0),
      r = h(1),
      x = (l - r) * Q,
      y = (l + r) * Q - DEPTH + side * Math.SQRT2 + up;
    this.tip = [x, y, 0];
    this.touch = [
      [x - side * Q, y - side * Q, 0],
      [x + side * Q, y - side * Q, 0],
    ];
    return this.tip;
  }

  /** 針先。奥の面、手前の面の順に重ねる */
  private needle({ gl, needle: { p, u, mesh: m } }: Gpu, at: M, eye: V): void {
    gl.useProgram(p);
    gl.uniformMatrix4fv(u('uVP'), false, this.vp);
    gl.uniformMatrix4fv(u('uM'), false, at);
    gl.uniform3fv(u('uE'), eye);
    gl.uniform1f(u('uTop'), 9.5);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.bindVertexArray(m.vao);
    for (const f of [gl.FRONT, gl.BACK]) {
      gl.cullFace(f);
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
  }

  /** 図の点の、画面の座標 */
  at(p: V): [number, number] {
    const q = apply(this.vp, p);
    return [((q[0] + 1) / 2) * this.W, ((1 - q[1]) / 2) * this.H];
  }
}
