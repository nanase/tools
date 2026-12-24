/** 部品の立体を影つきで描く（WebGL2）。形は shapes.ts で組む */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { cross, dot, type M4, minus, move, mul, type Shape, STRIDE, unit, type V3 } from './shapes';
import { FRAG, KIND, SHADOW_FRAG, SHADOW_VERT, VERT } from './solid-shader';

export interface Material {
  color: V3;
  /** 0 は樹脂、1 は金属 */
  metal?: number;
  /** つやの強さ */
  gloss?: number;
  kind?: keyof typeof KIND;
  /** 光の強さ（kind が beam のとき） */
  alpha?: number;
}
export interface Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  /** 頂点の数 */
  n: number;
}
export interface Item {
  mesh: Mesh;
  mat: Material;
  at: M4;
  /** 影を落とすか。ディスクとその上の部品は、下の部品を隠さないよう影を落とさない */
  shadow: boolean;
}
export interface Camera {
  eye: V3;
  look: V3;
  /** 焦点距離。大きいほど遠近が弱い */
  focus: number;
}

/** 影の絵の 1 辺の画素の数 */
const SHADOW_PX = 2048;
const SUN = unit([-0.42, 0.86, 0.42]);
/** 影を求める範囲の中心と、その半分の幅・奥行き [mm] */
const SCENE: V3 = [12, -12, 0],
  HALF = 92,
  DEEP = 260;
const NEAR = 40,
  FAR = 900;

function lookAt(eye: V3, look: V3): M4 {
  const z = unit(minus(eye, look)),
    x = unit(cross([0, 1, 0], z)),
    y = cross(z, x);
  return new Float32Array([
    ...[x[0], y[0], z[0], 0],
    ...[x[1], y[1], z[1], 0],
    ...[x[2], y[2], z[2], 0],
    ...[-dot(x, eye), -dot(y, eye), -dot(z, eye), 1],
  ]);
}
const perspective = (focus: number, aspect: number): M4 =>
  new Float32Array([
    ...[focus / aspect, 0, 0, 0],
    ...[0, focus, 0, 0],
    ...[0, 0, (FAR + NEAR) / (NEAR - FAR), -1],
    ...[0, 0, (2 * FAR * NEAR) / (NEAR - FAR), 0],
  ]);
const SHADOW_VIEW = mul(
  new Float32Array([1 / HALF, 0, 0, 0, 0, 1 / HALF, 0, 0, 0, 0, -2 / DEEP, 0, 0, 0, -1, 1]),
  lookAt([SCENE[0] + SUN[0] * 130, SCENE[1] + SUN[1] * 130, SCENE[2] + SUN[2] * 130], SCENE),
);

type Uniforms<K extends string> = Record<K, WebGLUniformLocation | null>;
const NAMES = [
  'uView',
  'uPlace',
  'uShadowView',
  'uEye',
  'uColor',
  'uSun',
  'uMetal',
  'uGloss',
  'uAlpha',
  'uCut',
  'uKind',
  'uShadow',
  'uLabel',
] as const;
const locate = <K extends string>(gl: WebGL2RenderingContext, p: WebGLProgram, names: readonly K[]): Uniforms<K> =>
  Object.fromEntries(names.map((k) => [k, gl.getUniformLocation(p, k)])) as Uniforms<K>;

/** 準備の済んだ描画の道具 */
interface Kit {
  gl: WebGL2RenderingContext;
  main: WebGLProgram;
  shadow: WebGLProgram;
  u: Uniforms<(typeof NAMES)[number]>;
  su: Uniforms<'uShadowView' | 'uPlace'>;
  target: WebGLFramebuffer;
}

export class Solid {
  private kit: Kit | null = null;
  private view: M4 = move(0, 0, 0);
  private w = 1;
  private h = 1;
  constructor(private readonly cv: HTMLCanvasElement) {}

  /** label はディスクの印刷面の絵 */
  async init(label: HTMLCanvasElement): Promise<void> {
    const gl = getGL2(this.cv, { alpha: false, antialias: true }),
      main = startProgram(gl, VERT, FRAG, 'aPos'),
      shadow = startProgram(gl, SHADOW_VERT, SHADOW_FRAG, 'aPos');
    await programReady(gl, main);
    await programReady(gl, shadow);
    const depth = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_PX, SHADOW_PX);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, label);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.kit = {
      gl,
      main,
      shadow,
      u: locate(gl, main, NAMES),
      su: locate(gl, shadow, ['uShadowView', 'uPlace']),
      target,
    };
  }
  private get ready(): Kit {
    if (!this.kit) throw new Error('init');
    return this.kit;
  }
  mesh(s: Shape): Mesh {
    const { gl, main } = this.ready,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer(),
      normal = gl.getAttribLocation(main, 'aNormal'),
      bytes = STRIDE * 4;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.data), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, bytes, 0);
    gl.enableVertexAttribArray(normal);
    gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, bytes, 12);
    return { vao, buf, n: s.data.length / STRIDE };
  }
  drop(m: Mesh): void {
    const { gl } = this.ready;
    gl.deleteVertexArray(m.vao);
    gl.deleteBuffer(m.buf);
  }
  /** w・h は CSS の大きさ [px]、cut はディスクを切り取る角度 [rad] */
  draw(items: readonly Item[], w: number, h: number, dpr: number, cam: Camera, cut: number): void {
    const { gl, main, shadow, u, su, target } = this.ready;
    resizeCanvas(this.cv, w, h, dpr);
    this.w = w;
    this.h = h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, SHADOW_PX, SHADOW_PX);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(shadow);
    gl.uniformMatrix4fv(su.uShadowView, false, SHADOW_VIEW);
    for (const i of items) {
      if (!i.shadow) continue;
      gl.uniformMatrix4fv(su.uPlace, false, i.at);
      gl.bindVertexArray(i.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, i.mesh.n);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0.085, 0.1, 0.12, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(main);
    this.view = mul(perspective(cam.focus, w / h), lookAt(cam.eye, cam.look));
    gl.uniformMatrix4fv(u.uView, false, this.view);
    gl.uniformMatrix4fv(u.uShadowView, false, SHADOW_VIEW);
    gl.uniform3f(u.uEye, ...cam.eye);
    gl.uniform3f(u.uSun, ...SUN);
    gl.uniform1f(u.uCut, cut);
    gl.uniform1i(u.uShadow, 0);
    gl.uniform1i(u.uLabel, 1);
    for (const { mesh, mat, at } of items) {
      const beam = mat.kind === 'beam';
      /* 光は足し合わせ、奥の部品を隠さない */
      if (beam) gl.enable(gl.BLEND);
      gl.depthMask(!beam);
      gl.uniformMatrix4fv(u.uPlace, false, at);
      gl.uniform3f(u.uColor, ...mat.color);
      gl.uniform1f(u.uMetal, mat.metal ?? 0);
      gl.uniform1f(u.uGloss, mat.gloss ?? 0.4);
      gl.uniform1f(u.uAlpha, mat.alpha ?? 1);
      gl.uniform1i(u.uKind, KIND[mat.kind ?? 'part']);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
      if (beam) gl.disable(gl.BLEND);
    }
    gl.depthMask(true);
  }
  /** 立体の中の点の、図の中での場所 [CSS px] */
  at([x, y, z]: V3): [number, number] {
    const m = this.view,
      q = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / q + 1) * (this.w / 2),
      (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q) * (this.h / 2),
    ];
  }
}
