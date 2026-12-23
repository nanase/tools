/** 立体の部品を影つきで描く（WebGL2）。透ける部品は後から重ねる */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { identity, lookAt, type M4, multiply, orthographic, unit, type V3 } from './matrix';
import { DEPTH_FRAG, DEPTH_VERT, FRAG, VERT } from './shaders';
import type { Shape } from './shape';

/** 部品 1 つ。col は線形の RGB */
export interface Item {
  shape: Shape;
  col: V3;
  /** 金属らしさと粗さ 0〜1 */
  metal?: number;
  rough?: number;
  alpha?: number;
  /** 位置と向き */
  at?: M4;
  /** 磁気ディスクの面（記録の模様を描く） */
  disk?: boolean;
  hide?: boolean;
  /** 影を落とさない */
  flat?: boolean;
}
export interface Frame {
  eye: V3;
  view: M4;
  back: V3;
  /** 下から・上から当たる空の光 */
  low: V3;
  high: V3;
  /** 円板: ヘッドのトラック・トラック 0 の半径・ぶれの幅 [周]・トラックの光の強さ */
  disk: readonly [number, number, number, number];
}
/** 円板の模様の大きさ。横が 1 周、縦がトラック */
export const RECORD_W = 720,
  RECORD_H = 80;

const SHADOW = 2048,
  SUN = unit([-0.42, 0.5, 1.05]),
  RING: V3 = [0.93, 0.97, 1],
  /** 影を計算する範囲の中心と広さ [mm] */
  LIT_AT: V3 = [0, 20, 0],
  LIT_R = 118;
const LIGHT = multiply(
  orthographic(LIT_R, 10, 700),
  lookAt([LIT_AT[0] + SUN[0] * 350, LIT_AT[1] + SUN[1] * 350, LIT_AT[2] + SUN[2] * 350], LIT_AT),
);

interface Buffer {
  vao: WebGLVertexArrayObject;
  n: number;
}
interface Program {
  p: WebGLProgram;
  at(name: string): WebGLUniformLocation | null;
}
interface Ready {
  main: Program;
  shadow: Program;
  depth: WebGLTexture;
  target: WebGLFramebuffer;
  record: WebGLTexture;
}
const program = (gl: WebGL2RenderingContext, p: WebGLProgram): Program => {
  const found = new Map<string, WebGLUniformLocation | null>();
  return {
    p,
    at(name) {
      let u = found.get(name);
      if (u === undefined) {
        u = gl.getUniformLocation(p, name);
        found.set(name, u);
      }
      return u;
    },
  };
};

export class Painter {
  private readonly gl: WebGL2RenderingContext;
  private readonly buffers = new Map<Shape, Buffer>();
  private ready: Ready | null = null;

  /** WebGL2 が使えなければ例外を投げる */
  constructor(canvas: HTMLCanvasElement) {
    this.gl = getGL2(canvas, { antialias: true, alpha: false });
  }

  /** シェーダとテクスチャを用意する。終わるまで描けない */
  async init(): Promise<void> {
    const { gl } = this,
      main = startProgram(gl, VERT, FRAG),
      shadow = startProgram(gl, DEPTH_VERT, DEPTH_FRAG);
    await Promise.all([main, shadow].map((p) => programReady(gl, p)));
    const depth = this.texture([
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    ]);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const record = this.texture([[gl.TEXTURE_WRAP_S, gl.REPEAT]]);
    this.ready = { main: program(gl, main), shadow: program(gl, shadow), depth, target, record };
  }
  get usable(): boolean {
    return !!this.ready;
  }
  /** 描くのをやめる（文脈を失ったとき） */
  drop(): void {
    this.ready = null;
    this.buffers.clear();
  }

  private texture(more: readonly (readonly [number, number])[]): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ...more,
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  /** 円板の模様（RECORD_W × RECORD_H の RGBA） */
  record(px: Uint8Array): void {
    if (!this.ready) return;
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.ready.record);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, RECORD_W, RECORD_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  private buffer(s: Shape): Buffer {
    const hit = this.buffers.get(s);
    if (hit) return hit;
    const { gl } = this,
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.data), gl.STATIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
    }
    const made = { vao, n: s.data.length / 6 };
    this.buffers.set(s, made);
    return made;
  }
  private put(it: Item, p: Program): void {
    const { gl } = this,
      b = this.buffer(it.shape);
    gl.uniformMatrix4fv(p.at('M'), false, it.at ?? identity());
    gl.bindVertexArray(b.vao);
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
  }

  draw(items: readonly Item[], f: Frame): void {
    const { gl, ready } = this;
    if (!ready) return;
    const show = items.filter((i) => !i.hide && (i.alpha ?? 1) > 0.01),
      solid = (i: Item): boolean => (i.alpha ?? 1) >= 0.99;
    gl.enable(gl.DEPTH_TEST);
    this.castShadows(
      ready,
      show.filter((i) => (i.alpha ?? 1) >= 0.9 && !i.flat),
    );

    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(...f.back, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { main: m } = ready;
    gl.useProgram(m.p);
    gl.uniformMatrix4fv(m.at('V'), false, f.view);
    gl.uniformMatrix4fv(m.at('L'), false, LIGHT);
    for (const [k, v] of [
      ['eye', f.eye],
      ['sun', SUN],
      ['low', f.low],
      ['high', f.high],
      ['ring', RING],
    ] as const)
      gl.uniform3f(m.at(k), ...v);
    gl.uniform4f(m.at('disk'), ...f.disk);
    gl.uniform1f(m.at('size'), SHADOW);
    for (const [unitNo, name, tex] of [
      [1, 'record', ready.record],
      [0, 'depth', ready.depth],
    ] as const) {
      gl.uniform1i(m.at(name), unitNo);
      gl.activeTexture(gl.TEXTURE0 + unitNo);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    }
    const one = (i: Item): void => {
      gl.uniform3f(m.at('col'), ...i.col);
      gl.uniform4f(m.at('mat'), i.metal ?? 0, i.rough ?? 0.6, i.alpha ?? 1, i.disk ? 1 : 0);
      this.put(i, m);
    };
    for (const i of show) if (solid(i)) one(i);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.CULL_FACE);
    for (const i of show) if (!solid(i)) one(i);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  private castShadows({ shadow, target }: Ready, items: readonly Item[]): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shadow.p);
    gl.uniformMatrix4fv(shadow.at('L'), false, LIGHT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    for (const i of items) this.put(i, shadow);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
