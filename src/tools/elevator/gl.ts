/** ビルの立体図を描く（WebGL2）。動かない面・動く面・ガラスの順に重ねる。背景は透かして、CSS の空を見せる */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { FLOATS, type Mesh } from '@lib/street/mesh';

const VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 c;
uniform mat4 m;
uniform vec2 lit;
out vec3 color;
void main(){
  // 法線のない面は、向きによらず同じ明るさにする
  float k = dot(n, n) < .1 ? 1. : lit.x + lit.y*max(0., dot(n, normalize(vec3(-.45, -.72, .62)))) + .08*n.z;
  color = c*k;
  gl_Position = m*vec4(p, 1.);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec3 color;
uniform float alpha;
out vec4 o;
void main(){ o = vec4(color*alpha, alpha); }`;
/** ガラスの濃さ */
const GLASS = 0.22;

export class BuildingGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private at: Record<'m' | 'lit' | 'alpha', WebGLUniformLocation | null> = { m: null, lit: null, alpha: null };
  private readonly still: WebGLBuffer;
  private readonly moving: WebGLBuffer;
  private readonly glass: WebGLBuffer;
  private stillCount = 0;

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { alpha: true, antialias: true, premultipliedAlpha: true });
    this.gl = gl;
    this.prog = startProgram(gl, VERT, FRAG);
    this.still = gl.createBuffer();
    this.moving = gl.createBuffer();
    this.glass = gl.createBuffer();
  }

  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    const { gl, prog } = this;
    await programReady(gl, prog);
    const find = (n: string) => gl.getUniformLocation(prog, n);
    this.at = { m: find('m'), lit: find('lit'), alpha: find('alpha') };
  }

  setStill(m: Mesh): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.still);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.data), gl.STATIC_DRAW);
    this.stillCount = m.count;
  }

  private triangles(b: WebGLBuffer, count: number): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, FLOATS * 4, i * 12);
    }
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  draw(view: Float32Array, moving: Mesh, glass: Mesh, lit: readonly [number, number]): void {
    const { gl, canvas, at } = this;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    for (const [b, m] of [
      [this.moving, moving],
      [this.glass, glass],
    ] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.data), gl.DYNAMIC_DRAW);
    }
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(at.m, false, view);
    gl.uniform2f(at.lit, lit[0], lit[1]);
    gl.uniform1f(at.alpha, 1);
    this.triangles(this.still, this.stillCount);
    this.triangles(this.moving, moving.count);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(at.alpha, GLASS);
    this.triangles(this.glass, glass.count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
