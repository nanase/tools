/** 3D モデルを描く（WebGL2）。影の画像 → 物 → 光る点 の順に描く */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Camera } from './camera';
import { ident, look, type M4, mmul, mul, norm, ortho, type V3 } from './math';
import { BODY_FRAG, BODY_VERT, DOT_FRAG, DOT_VERT, SHADOW, SHADOW_FRAG, SHADOW_VERT } from './shaders';
import { type Shape, STRIDE } from './shape';

const SUN = norm([-0.5, 0.62, 0.52]);
/** 影の絵に入れる範囲の、左右の半分の幅 */
const SPAN = 30;
const BYTES = 4;

type Uniforms = Record<string, WebGLUniformLocation | null>;
export interface Part {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  count: number;
  m: M4;
}
/** 灯り: 位置・色・強さ */
export interface Lamp {
  p: V3;
  c: V3;
  k: number;
}

export class Stage {
  /** 灯り 3 つ */
  lamps: readonly [Lamp, Lamp, Lamp] | null = null;
  /** 家の灯りの明るさと、電線の熱さ（0〜1） */
  glow: readonly [number, number] = [1, 0];
  /** 熱い電線の色 */
  hot: V3 = [1, 0.3, 0.05];
  private readonly gl: WebGL2RenderingContext;
  private readonly body: WebGLProgram;
  private readonly shade: WebGLProgram;
  private readonly spot: WebGLProgram;
  private bodyU: Uniforms = {};
  private shadeU: Uniforms = {};
  private spotU: Uniforms = {};
  private readonly depth: WebGLTexture;
  private readonly depthFb: WebGLFramebuffer;
  private readonly spotVao: WebGLVertexArrayObject;
  private readonly spotBuf: WebGLBuffer;
  private parts: Part[] = [];
  private dots: number[] = [];
  private readonly sunVp = mmul(ortho(SPAN, SPAN * 0.62, 1, 120), look(mul(SUN, 60), [0, 0, 0]));

  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: true, antialias: true, premultipliedAlpha: true });
    this.gl = gl;
    this.body = startProgram(gl, BODY_VERT, BODY_FRAG);
    this.shade = startProgram(gl, SHADOW_VERT, SHADOW_FRAG);
    this.spot = startProgram(gl, DOT_VERT, DOT_FRAG);

    this.depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.depthFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.depthFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.spotVao = gl.createVertexArray();
    gl.bindVertexArray(this.spotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.spotBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spotBuf);
    for (const i of [1, 2]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 8 * BYTES, (i - 1) * 4 * BYTES);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  /** シェーダの準備を待つ。終わるまで draw を呼ばない */
  async prepare(): Promise<void> {
    const { gl } = this;
    await Promise.all([this.body, this.shade, this.spot].map((p) => programReady(gl, p)));
    const find = (p: WebGLProgram, names: string[]): Uniforms =>
      Object.fromEntries(names.map((k) => [k, gl.getUniformLocation(p, k)]));
    this.bodyU = find(this.body, ['vp', 'md', 'sm', 'eye', 'sun', 'glow', 'hot', 'lamp', 'lampC', 'sh']);
    this.shadeU = find(this.shade, ['vp', 'md']);
    this.spotU = find(this.spot, ['vp', 'rx', 'uy']);
  }

  /** 形を足す。返した部品の m を変えると動く */
  add(s: Shape): Part {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.data), gl.STATIC_DRAW);
    for (const [i, size, from] of [
      [0, 3, 0],
      [1, 3, 3],
      [2, 3, 6],
      [3, 1, 9],
    ]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * BYTES, from * BYTES);
    }
    gl.bindVertexArray(null);
    const p: Part = { vao, buf, count: s.data.length / STRIDE, m: ident() };
    this.parts.push(p);
    return p;
  }
  /** 足した形をすべて消す */
  clear(): void {
    for (const p of this.parts) {
      this.gl.deleteBuffer(p.buf);
      this.gl.deleteVertexArray(p.vao);
    }
    this.parts = [];
  }
  /** 次の draw だけで描く光る点。a が負なら、縁のはっきりした点にする */
  dot(p: V3, r: number, c: V3, a: number): void {
    this.dots.push(...p, r, ...c, a);
  }

  draw(cam: Camera): void {
    const { gl, cv } = this;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.depthFb);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shade);
    gl.uniformMatrix4fv(this.shadeU.vp, false, this.sunVp);
    this.drawParts(this.shadeU);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const u = this.bodyU;
    gl.useProgram(this.body);
    gl.uniformMatrix4fv(u.vp, false, cam.vp);
    gl.uniformMatrix4fv(u.sm, false, this.sunVp);
    gl.uniform3f(u.eye, ...cam.eye);
    gl.uniform3f(u.sun, ...SUN);
    gl.uniform3f(u.hot, ...this.hot);
    gl.uniform2f(u.glow, ...this.glow);
    if (this.lamps) {
      gl.uniform4fv(
        u.lamp,
        this.lamps.flatMap((l) => [...l.p, l.k]),
      );
      gl.uniform3fv(
        u.lampC,
        this.lamps.flatMap((l) => [...l.c]),
      );
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.uniform1i(u.sh, 0);
    this.drawParts(u);

    this.drawDots(cam);
  }
  private drawParts(u: Uniforms): void {
    const { gl } = this;
    for (const p of this.parts) {
      gl.uniformMatrix4fv(u.md, false, p.m);
      gl.bindVertexArray(p.vao);
      gl.drawArrays(gl.TRIANGLES, 0, p.count);
    }
  }
  private drawDots({ vp, view }: Camera): void {
    const { gl, dots } = this;
    this.dots = [];
    if (!dots.length) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(this.spot);
    gl.uniformMatrix4fv(this.spotU.vp, false, vp);
    gl.uniform3f(this.spotU.rx, view[0], view[4], view[8]);
    gl.uniform3f(this.spotU.uy, view[1], view[5], view[9]);
    gl.bindVertexArray(this.spotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spotBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dots), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, dots.length / 8);
    gl.depthMask(true);
  }
}
