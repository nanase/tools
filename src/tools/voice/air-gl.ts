/**
 * 口の中と外の空気の揺れを WebGL2 で塗る。揺れが強い所ほど橙を濃くする。
 * 外の音は、出口から離れるほど薄くなる広がりとして描く
 */
import { bindFullscreenTriangle, buildProgram, getGL2 } from '@lib/gfx/gl';

/** 揺れの強さを、地の色に混ぜる割合にする（figure.ts の鼻の通り道の色と同じ） */
export const tint = (p: number): number => 1 - Math.exp(-1.9 * Math.abs(p));
/** 揺れの色 */
export const HOT = [1, 0.47, 0.08] as const;

const VS = `#version 300 es
in vec4 a; uniform vec2 size; out float x;
void main(){ x = a.z; gl_Position = vec4(a.x / size.x * 2. - 1., 1. - a.y / size.y * 2., 0., 1.); }`;
const FS = `#version 300 es
precision highp float; in float x; out vec4 o; uniform sampler2D pt; uniform vec3 base;
void main(){ o = vec4(mix(base, vec3(${HOT.join(',').replace('1,', '1.,')}), 1. - exp(-1.9 * abs(texture(pt, vec2(x, .5)).r))), 1.); }`;
const VA = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
const FA = `#version 300 es
precision highp float; out vec4 o; uniform vec2 lip, dir; uniform float k, h, amp;
void main(){
  vec2 q = vec2(gl_FragCoord.x, h - gl_FragCoord.y) - lip; float r = length(q) / k;
  float f = amp / (1. + r * .42) * smoothstep(-.75, .25, dot(normalize(q + 1e-3), dir)), a = (1. - exp(-1.7 * f)) * .8;
  o = vec4(vec3(1., .5, .12) * a, a);
}`;

type Line = readonly (readonly [number, number])[];
export class AirGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly tube: WebGLProgram;
  private readonly air: WebGLProgram;
  private readonly vt: WebGLVertexArrayObject;
  private readonly va: WebGLVertexArrayObject;
  private readonly vb: WebGLBuffer;
  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: true, premultipliedAlpha: true, antialias: true });
    this.gl = gl;
    this.tube = buildProgram(gl, VS, FS, 'a');
    this.air = buildProgram(gl, VA, FA, 'a');
    this.va = gl.createVertexArray();
    gl.bindVertexArray(this.va);
    bindFullscreenTriangle(gl);
    this.vt = gl.createVertexArray();
    gl.bindVertexArray(this.vt);
    this.vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    /* 揺れの強さの並び。使うテクスチャはこれだけなので、結んだままにする */
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  clear(): void {
    const { gl, cv } = this;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  /** 唇や鼻から広がる音の強さ。from は出口の位置 [画素]、k は 1 cm の画素数、dir は広がる向き */
  outside(from: readonly [number, number], k: number, amp: number, dir: readonly [number, number]): void {
    const { gl, air } = this,
      u = (n: string): WebGLUniformLocation | null => gl.getUniformLocation(air, n);
    gl.useProgram(air);
    gl.bindVertexArray(this.va);
    gl.uniform2f(u('lip'), from[0], from[1]);
    gl.uniform2f(u('dir'), dir[0], dir[1]);
    gl.uniform1f(u('k'), k);
    gl.uniform1f(u('h'), this.cv.height);
    gl.uniform1f(u('amp'), amp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /** 音の通り道。out と inn は外側と内側の線 [画素]、p は声門から唇までの揺れの強さ、base は揺れのない所の色 */
  inside(out: Line, inn: Line, p: Float32Array, base: readonly [number, number, number]): void {
    const { gl, tube } = this,
      n = out.length,
      v = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) v.set([...out[i], i / (n - 1), ...inn[i], i / (n - 1)], i * 6);
    /* 半精度の浮動小数点は、どの環境でも間を補える */
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, p.length, 1, 0, gl.RED, gl.FLOAT, p);
    gl.useProgram(tube);
    gl.bindVertexArray(this.vt);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    gl.uniform2f(gl.getUniformLocation(tube, 'size'), this.cv.width, this.cv.height);
    gl.uniform3f(gl.getUniformLocation(tube, 'base'), base[0], base[1], base[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2);
  }
}
