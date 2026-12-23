/**
 * 立体図を描く（WebGL2）。地面の絵・影・物の順に重ねる。影は、物を光の向きに地面へつぶした形で、
 * 重なった所が濃くならないよう、ステンシルで 1 画素に 1 度だけ塗る。遠くは空の色に溶かす
 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Palette } from './colors';
import { FLOATS, type Mesh } from './mesh';

/** 地面の絵が及ぶ範囲（中心からの距離） */
export const SPAN = 84;
/** 光の来る向き */
const LIGHT = ((x: number, y: number, z: number): readonly number[] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
})(0.42, 0.38, 0.82);
/** 空の色に溶け切る、中心からの距離 */
const FADE = SPAN - 4;

const BODY_VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 c;
uniform mat4 m;
uniform vec3 light;
uniform bool shadow;
uniform float ambient, sun;
out vec3 color;
out vec3 at;
void main(){
  vec3 q = p;
  if(shadow){ q.xy -= light.xy/light.z*p.z; q.z = .03; }
  // 法線のない面は、向きによらず同じ明るさにする
  float k = dot(n, n) < .1 ? 1. : ambient + sun*max(0., dot(n, light)) + .1*n.z;
  color = c*k;
  at = q;
  gl_Position = m*vec4(q, 1.);
}`;
const BODY_FRAG = `#version 300 es
precision highp float;
in vec3 color;
in vec3 at;
uniform bool shadow;
uniform float shade, fade;
uniform vec3 sky;
out vec4 o;
void main(){
  float f = smoothstep(fade*.72, fade, length(at.xy));
  o = shadow ? vec4(0., 0., 0., shade*(1. - f)) : vec4(mix(color, sky, f), 1.);
}`;
const GROUND_VERT = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 m;
out vec3 at;
void main(){ at = p; gl_Position = m*vec4(p, 1.); }`;
const GROUND_FRAG = `#version 300 es
precision highp float;
in vec3 at;
uniform sampler2D paint;
uniform vec3 sky;
uniform float span, fade;
out vec4 o;
void main(){
  vec3 c = texture(paint, at.xy/(2.*span) + .5).rgb;
  o = vec4(mix(c, sky, smoothstep(fade*.72, fade, length(at.xy))), 1.);
}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;

export class SceneGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly body: WebGLProgram;
  private readonly ground: WebGLProgram;
  private bodyAt: Uniforms = {};
  private groundAt: Uniforms = {};
  private readonly square: WebGLBuffer;
  private readonly still: WebGLBuffer;
  private readonly moving: WebGLBuffer;
  private readonly paint: WebGLTexture;
  private stillCount = 0;

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { alpha: false, antialias: true, stencil: true });
    this.gl = gl;
    this.body = startProgram(gl, BODY_VERT, BODY_FRAG);
    this.ground = startProgram(gl, GROUND_VERT, GROUND_FRAG);
    this.square = gl.createBuffer();
    this.still = gl.createBuffer();
    this.moving = gl.createBuffer();
    this.paint = gl.createTexture();
    const s = SPAN;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.square);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-s, -s, 0, s, -s, 0, -s, s, 0, s, s, 0]), gl.STATIC_DRAW);
  }

  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    const { gl } = this,
      find = (p: WebGLProgram, names: readonly string[]): Uniforms =>
        Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    await Promise.all([programReady(gl, this.body), programReady(gl, this.ground)]);
    this.bodyAt = find(this.body, ['m', 'light', 'shadow', 'ambient', 'sun', 'shade', 'fade', 'sky']);
    this.groundAt = find(this.ground, ['m', 'paint', 'sky', 'span', 'fade']);
  }

  /** 地面の絵の、1 辺の画素の数の上限 */
  get maxPaint(): number {
    return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
  }

  setGround(paint: HTMLCanvasElement): void {
    const { gl } = this,
      T = gl.TEXTURE_2D;
    gl.bindTexture(T, this.paint);
    gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paint);
    gl.generateMipmap(T);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    /* 斜めから見た線がぼやけないようにする */
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(T, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  setTown(m: Mesh): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.still);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.data), gl.STATIC_DRAW);
    this.stillCount = m.count;
  }

  /** 結んだ頂点の並びから、属性を count 個（3 つの数ずつ）読む */
  private attributes(buffer: WebGLBuffer, count: number): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 3; i++) {
      if (i < count) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, count * 12, i * 12);
      } else gl.disableVertexAttribArray(i);
    }
  }

  draw(view: Float32Array, actors: Mesh, p: Palette): void {
    const { gl, canvas, bodyAt: b, groundAt: g } = this,
      sky = p.rgb.sky;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...sky, 1);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    gl.useProgram(this.ground);
    gl.uniformMatrix4fv(g.m, false, view);
    gl.uniform3f(g.sky, ...sky);
    gl.uniform1f(g.span, SPAN);
    gl.uniform1f(g.fade, FADE);
    gl.uniform1i(g.paint, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.paint);
    this.attributes(this.square, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.moving);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(actors.data), gl.DYNAMIC_DRAW);
    gl.useProgram(this.body);
    gl.uniformMatrix4fv(b.m, false, view);
    gl.uniform3f(b.light, LIGHT[0], LIGHT[1], LIGHT[2]);
    gl.uniform3f(b.sky, ...sky);
    gl.uniform1f(b.fade, FADE);
    gl.uniform1f(b.ambient, p.ambient);
    gl.uniform1f(b.sun, p.sun);
    gl.uniform1f(b.shade, p.shade);
    const solids = (): void => {
      this.attributes(this.still, FLOATS / 3);
      gl.drawArrays(gl.TRIANGLES, 0, this.stillCount);
      this.attributes(this.moving, FLOATS / 3);
      gl.drawArrays(gl.TRIANGLES, 0, actors.count);
    };

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.uniform1i(b.shadow, 1);
    solids();
    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1i(b.shadow, 0);
    solids();
  }
}
