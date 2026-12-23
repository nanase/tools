/** ピットの並びとレーザーの光の立体の図（WebGL2） */
import { resizeCanvas } from '@lib/gfx/canvas';
import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import type { Pose } from '@lib/ui/turn';
import { SPOT_N, SUB, spotTable } from './optics';
import { EDGE_H, EDGE_N, EDGE_W, FRAG, VERT } from './pits-shader';
import { dot, minus, type V3 } from './shapes';
import { BIT, BITS, TRACKS, type Track } from './tracks';

export interface PitState {
  /** 読む位置 [µm] */
  at: number;
  /** ピットの高さ・ピントのずれ・トラックのずれ [µm] */
  depth: number;
  focus: number;
  off: number;
}
/** 焦点距離と、目から注視する所までの距離。幅の狭い図では離れて見る */
const LENS = 2.5,
  FAR = 9.5,
  CLOSE = 7.4,
  NARROW = 560;

/** 位置 x [ビット] から、いちばん近いピットの端までの距離 [ビット]。ピットの上で正。並びは輪とみなす */
function toEdge({ pits }: Track, x: number): number {
  let best = -BITS;
  for (const [a, b] of pits) for (const k of [-BITS, 0, BITS]) best = Math.max(best, Math.min(x - a - k, b + k - x));
  return best;
}
const NAMES = ['uEdge', 'uSpot', 'uRes', 'uEye', 'uX', 'uY', 'uZ', 'uAt', 'uDepth', 'uFocus', 'uOff', 'uLens'] as const;
type Name = (typeof NAMES)[number];

export class Pits {
  private gl: WebGL2RenderingContext | null = null;
  private u = {} as Record<Name, WebGLUniformLocation | null>;
  private focus = Number.NaN;
  private cam: { eye: V3; x: V3; y: V3; z: V3 } | null = null;
  private w = 1;
  private h = 1;
  constructor(private readonly cv: HTMLCanvasElement) {}
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { alpha: false, antialias: false }),
      p = startProgram(gl, VERT, FRAG, 'aPos');
    await programReady(gl, p);
    createFullscreenTriangle(gl);
    gl.useProgram(p);
    this.u = Object.fromEntries(NAMES.map((k) => [k, gl.getUniformLocation(p, k)])) as typeof this.u;
    const edge = new Float32Array(EDGE_W * EDGE_H * 4);
    TRACKS.forEach((track, k) => {
      for (let i = 0; i < EDGE_N; i++) edge[i * 4 + k] = clamp(toEdge(track, (i + 0.5) / SUB) * BIT, -1, 1);
    });
    const texture = (unit: number, filter: number): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    };
    texture(0, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, EDGE_W, EDGE_H, 0, gl.RGBA, gl.FLOAT, edge);
    texture(1, gl.LINEAR);
    gl.uniform1i(this.u.uEdge, 0);
    gl.uniform1i(this.u.uSpot, 1);
    gl.uniform1f(this.u.uLens, LENS);
    this.gl = gl;
  }
  draw(w: number, h: number, dpr: number, s: PitState, { yaw, pitch }: Pose): void {
    const { gl, u } = this;
    if (!gl) return;
    resizeCanvas(this.cv, w, h, dpr);
    this.w = w;
    this.h = h;
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    if (s.focus !== this.focus) {
      this.focus = s.focus;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, SPOT_N, 1, 0, gl.RED, gl.FLOAT, spotTable(s.focus));
    }
    const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)],
      z: V3 = [sy * cp, sp, cy * cp],
      x: V3 = [cy, 0, -sy],
      y: V3 = [-sy * sp, cp, -cy * sp],
      dist = w < NARROW ? FAR : CLOSE,
      eye: V3 = [z[0] * dist, z[1] * dist + 0.55, z[2] * dist];
    this.cam = { eye, x, y, z };
    gl.uniform2f(u.uRes, this.cv.width, this.cv.height);
    gl.uniform3f(u.uEye, ...eye);
    gl.uniform3f(u.uX, ...x);
    gl.uniform3f(u.uY, ...y);
    gl.uniform3f(u.uZ, ...z);
    gl.uniform1f(u.uAt, s.at);
    gl.uniform1f(u.uDepth, s.depth);
    gl.uniform1f(u.uFocus, s.focus);
    gl.uniform1f(u.uOff, s.off);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** 立体の中の点の、図の中での場所 [CSS px] */
  at(p: V3): [number, number] {
    if (!this.cam) return [0, 0];
    const { eye, x, y, z } = this.cam,
      d = minus(p, eye),
      k = (LENS / -dot(z, d)) * (this.h / 2);
    return [this.w / 2 + dot(x, d) * k, this.h / 2 - dot(y, d) * k];
  }
}
