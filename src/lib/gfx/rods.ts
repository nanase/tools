/**
 * 液晶と有機EL が共有する、分子の立体図（WebGL2）と、その行列。
 * 分子は両端の丸い円柱、層は半透明の画像の板で描く。
 * 板は後ろから順に描くので、板を使うときのカメラは、いつも前（z の大きいほう）に置く
 */
import { buildProgram, getGL2 } from './gl';

/* ---------- 点と行列（列優先） ---------- */
export type V3 = [number, number, number];
export type M4 = Float32Array;
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
export function look(eye: V3, at: V3, up: V3): M4 {
  const z = unit(sub(eye, at));
  const x = unit(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1,
  ]);
}
export function persp(fy: number, asp: number, n: number, f: number, sx = 0, sy = 0): M4 {
  const t = 1 / Math.tan(fy / 2);
  return new Float32Array([
    t / asp,
    0,
    0,
    0,
    0,
    t,
    0,
    0,
    sx,
    sy,
    (f + n) / (n - f),
    -1,
    0,
    0,
    (2 * f * n) / (n - f),
    0,
  ]);
}

/* ---------- 描画 ---------- */
const VR = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 c;layout(location=2) in vec3 d;layout(location=3) in vec4 k;
uniform mat4 vp;uniform vec2 sz;out vec3 n;out vec3 w;out vec4 col;
void main(){vec3 z=normalize(d);vec3 a=abs(z.y)>.9?vec3(1,0,0):vec3(0,1,0);vec3 x=normalize(cross(a,z)),y=cross(z,x);
float h=sz.y-sz.x;vec3 q=vec3(p.xy*sz.x,p.z*sz.x+(p.z>0.?h:p.z<0.?-h:0.));n=mat3(x,y,z)*p;w=c+mat3(x,y,z)*q;col=k;gl_Position=vp*vec4(w,1);}`;
const FR = `#version 300 es
precision highp float;in vec3 n;in vec3 w;in vec4 col;uniform vec3 eye;uniform float gloss;uniform float ink;out vec4 o;
void main(){vec3 N=normalize(n),V=normalize(eye-w),L=normalize(vec3(-.35,.8,.55));float d=max(0.,dot(N,L)),r=pow(1.-max(0.,dot(N,V)),3.);
float s=pow(max(0.,dot(N,normalize(L+V))),40.);vec3 c=col.rgb*(.34+.75*d)+col.rgb*r*.35*gloss+s*.3*gloss;c*=mix(1.,smoothstep(.02,.5,dot(N,V)),ink);o=vec4(pow(c,vec3(1./2.2))*col.a,col.a);}`;
const VQ = `#version 300 es
layout(location=0) in vec2 p;uniform mat4 vp;uniform vec3 at;uniform vec2 sz;out vec2 uv;out vec3 w;
void main(){uv=p*.5+.5;w=at+vec3(p*sz,0);gl_Position=vp*vec4(w,1);}`;
const FQ = `#version 300 es
precision highp float;in vec2 uv;in vec3 w;uniform sampler2D t;uniform vec4 tint;out vec4 o;
void main(){vec4 c=texture(t,vec2(uv.x,1.-uv.y));o=c*tint;}`;

export interface Sheet {
  tex: string;
  z: number;
  /** 半分の大きさ */
  sz: readonly [number, number];
  a?: number;
  add?: boolean;
}
export interface Rods {
  /** 1 つにつき 位置 3・向き 3・色 4 */
  data: Float32Array;
  n: number;
  r: number;
  l: number;
  /** この z の板を描いた後に描く */
  after: number;
  /** つやの強さ（指定しなければ 1）と、縁を暗くして形を分ける強さ（指定しなければ 0） */
  gloss?: number;
  ink?: number;
}
export class Stack {
  readonly gl: WebGL2RenderingContext;
  private readonly rod: WebGLProgram;
  private readonly quad: WebGLProgram;
  private readonly vaoR: WebGLVertexArrayObject;
  private readonly vaoQ: WebGLVertexArrayObject;
  private readonly inst: WebGLBuffer;
  private readonly count: number;
  private readonly tex = new Map<string, WebGLTexture>();
  private readonly loc = new Map<string, WebGLUniformLocation | null>();
  vp: M4 = new Float32Array(16);
  eye: V3 = [0, 0, 5];
  w = 1;
  h = 1;
  constructor(
    readonly cv: HTMLCanvasElement,
    fine = false,
  ) {
    const gl = getGL2(cv, { antialias: true, alpha: false });
    this.gl = gl;
    this.rod = buildProgram(gl, VR, FR);
    this.quad = buildProgram(gl, VQ, FQ);
    const v: number[] = [];
    const A = fine ? 18 : 10;
    const ring: [number, number][] = fine
      ? Array.from({ length: 11 }, (_, i) => [Math.sin((i / 10) * Math.PI), -Math.cos((i / 10) * Math.PI)])
      : [
          [0, -1],
          [0.7, -0.7],
          [1, -1e-4],
          [1, 1e-4],
          [0.7, 0.7],
          [0, 1],
        ];
    for (let i = 0; i + 1 < ring.length; i++)
      for (let k = 0; k < A; k++) {
        const q = (r: number, j: number): number[] => {
          const a = (j / A) * 2 * Math.PI;
          return [ring[r][0] * Math.cos(a), ring[r][0] * Math.sin(a), ring[r][1]];
        };
        v.push(...q(i, k), ...q(i, k + 1), ...q(i + 1, k + 1), ...q(i, k), ...q(i + 1, k + 1), ...q(i + 1, k));
      }
    this.count = v.length / 3;
    this.vaoR = gl.createVertexArray();
    gl.bindVertexArray(this.vaoR);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.inst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    for (const [i, n, o] of [
      [1, 3, 0],
      [2, 3, 12],
      [3, 4, 24],
    ] as const) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o);
      gl.vertexAttribDivisor(i, 1);
    }
    this.vaoQ = gl.createVertexArray();
    gl.bindVertexArray(this.vaoQ);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  private u(p: WebGLProgram, n: string): WebGLUniformLocation | null {
    const k = `${p === this.rod ? 'r' : 'q'}${n}`;
    if (!this.loc.has(k)) this.loc.set(k, this.gl.getUniformLocation(p, n));
    return this.loc.get(k) ?? null;
  }
  /** 板の画像を入れ替える */
  image(k: string, src: TexImageSource): void {
    const { gl } = this;
    let t = this.tex.get(k);
    if (!t) {
      t = gl.createTexture();
      this.tex.set(k, t);
    }
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const x = gl.getExtension('EXT_texture_filter_anisotropic');
    if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  camera(eye: V3, at: V3, up: V3, fy: number, sx = 0, sy = 0): void {
    this.eye = eye;
    this.vp = mul(persp(fy, this.w / this.h, 0.05, 80, sx, sy), look(eye, at, up));
  }
  /** 立体の点 → 図の点 [CSS px] */
  px = (p: V3): [number, number, number] => {
    const m = this.vp;
    const f = (i: number): number => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12];
    const w = f(3);
    return [((f(0) / w) * 0.5 + 0.5) * this.w, (0.5 - (f(1) / w) * 0.5) * this.h, w];
  };
  draw(
    sheets: readonly Sheet[],
    rods: readonly Rods[],
    dpr: number,
    bg: readonly [number, number, number] = [0.043, 0.055, 0.07],
  ): void {
    const { gl, cv } = this;
    const [W, H] = [Math.round(this.w * dpr), Math.round(this.h * dpr)];
    if (cv.width !== W || cv.height !== H) [cv.width, cv.height] = [W, H];
    gl.viewport(0, 0, W, H);
    gl.clearColor(...bg, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    const left = [...rods].sort((a, b) => a.after - b.after);
    const put = (r: Rods): void => {
      gl.useProgram(this.rod);
      gl.uniformMatrix4fv(this.u(this.rod, 'vp'), false, this.vp);
      gl.uniform3f(this.u(this.rod, 'eye'), ...this.eye);
      gl.uniform2f(this.u(this.rod, 'sz'), r.r, r.l);
      gl.uniform1f(this.u(this.rod, 'gloss'), r.gloss ?? 1);
      gl.uniform1f(this.u(this.rod, 'ink'), r.ink ?? 0);
      gl.depthMask(true);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(this.vaoR);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
      gl.bufferData(gl.ARRAY_BUFFER, r.data, gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.count, r.n);
    };
    for (const s of [...sheets].sort((a, b) => a.z - b.z)) {
      while (left.length && left[0].after < s.z) put(left.shift() as Rods);
      gl.useProgram(this.quad);
      gl.uniformMatrix4fv(this.u(this.quad, 'vp'), false, this.vp);
      gl.uniform3f(this.u(this.quad, 'at'), 0, 0, s.z);
      gl.uniform2f(this.u(this.quad, 'sz'), ...s.sz);
      const a = s.a ?? 1;
      gl.uniform4f(this.u(this.quad, 'tint'), a, a, a, a);
      gl.depthMask(false);
      gl.blendFunc(gl.ONE, s.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.get(s.tex) ?? null);
      gl.bindVertexArray(this.vaoQ);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    for (const r of left) put(r);
  }
}
/** 軸 z のまわりの見る向きから、カメラの位置と上の向きを決める。tall なら光の進む向きを画面の上にする */
export function orbit(at: V3, az: number, el: number, dist: number, tall: boolean): { eye: V3; up: V3 } {
  const side: V3 = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
  const over: V3 = [Math.cos(el) * Math.sin(az), -Math.cos(el) * Math.cos(az), Math.sin(el)];
  const d = tall ? over : side;
  const up: V3 = tall ? [0, 0, 1] : [0, 1, 0];
  const e: V3 = [at[0] + d[0] * dist, at[1] + d[1] * dist, at[2] + d[2] * dist];
  return { eye: e, up: unit(cross(cross(unit(sub(at, e)), up), unit(sub(at, e)))) };
}
