/**
 * 波面を高さで見せる面（WebGL2）: 聞き手の高さの水平面を格子に分け、波面の通る所を振幅だけ盛り上げる。
 * 直接音と反射で色を分け、何もない所は透ける
 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Camera } from './camera';
import type { Front } from './image';
import { C0, type Room } from './room';
import type { RGB } from './solid';

/** 一度に重ねる波面の数の上限（強い順） */
const MAX = 96;
const WAVE = `
uniform vec4 f[${MAX}];
uniform highp int n;
uniform float w;
// xy: 傾き、z: 直接音の高さ、w: 反射の高さ
vec4 wave(vec2 p){
  vec4 r = vec4(0.);
  for(int i = 0; i < n; i++){
    vec2 q = p - f[i].xy;
    float l = length(q), d = (l - f[i].z)/w;
    if(abs(d) > 3.) continue;
    float a = abs(f[i].w), g = a*exp(-d*d);
    r.xy += -2.*d/w*g*q/max(l, 1e-4);
    if(f[i].w < 0.) r.z += g; else r.w += g;
  }
  return r;
}`;
const VERT = `#version 300 es
layout(location=0) in vec2 p;
uniform mat4 m;
uniform vec3 dim;
uniform float z, A;
out vec2 P;
${WAVE}
void main(){
  P = p*dim.xy;
  vec4 v = wave(P);
  gl_Position = m*vec4(P, z + A*(1. - exp(-1.3*(v.z + v.w))), 1.);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 P;
uniform vec3 c1, c2, base, light, eye;
uniform float A, calm;
out vec4 o;
${WAVE}
void main(){
  vec4 v = wave(P);
  vec3 N = normalize(vec3(-A*1.3*exp(-1.3*(v.z + v.w))*v.xy, 1.));
  float d = max(0., dot(N, light)), s = pow(max(0., dot(reflect(-light, N), eye)), 24.);
  float h = v.z + v.w, k = 1. - exp(-2.6*h*h/(h + .18));
  vec3 c = mix(c2, c1, smoothstep(.1, .5, v.z/max(h, 1e-4)));
  c = mix(base, c*(.62 + .5*d), smoothstep(.0, .12, h)) + .22*s*k;
  float a = mix(calm, .94, k);
  o = vec4(c*a, a);
}`;
const U = ['f', 'n', 'w', 'm', 'dim', 'z', 'A', 'c1', 'c2', 'base', 'light', 'eye', 'calm'] as const;
const GRID = 320;
/**
 * 1 回の反射の高さ（直接音を 1 として）。2 回目からは反射の回数でさらに下げる。
 * 同じ割合で下げると、反射の重なる 1 周の後半が水色で埋まり、1 つずつの波面を追えない
 */
const REFLECTED = 0.53;

/** 面の色と光 */
export interface SheetLook {
  /** 直接音・反射・波面のない所の色と、波面のない所の濃さ */
  direct: RGB;
  reflected: RGB;
  calm: RGB;
  calmAlpha: number;
  light: RGB;
}

export class SheetGL {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private at: Partial<Record<(typeof U)[number], WebGLUniformLocation | null>> = {};
  private readonly count: number;
  ready = false;

  constructor() {
    const gl = getGL2(this.canvas, {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    });
    this.gl = gl;
    this.prog = startProgram(gl, VERT, FRAG);
    const v: number[] = [],
      ix: number[] = [],
      n = GRID;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) v.push(i / n, j / n);
    /* 奥から手前へ並べ、手前の面が後から重なるようにする */
    for (let j = n - 1; j >= 0; j--)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        ix.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
      }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW);
    this.count = ix.length;
  }

  async prepare(): Promise<void> {
    await programReady(this.gl, this.prog);
    for (const n of U) this.at[n] = this.gl.getUniformLocation(this.prog, n);
    this.ready = true;
  }

  draw(cam: Camera, r: Room, fs: readonly Front[], t: number, W: number, H: number, look: SheetLook): void {
    const { gl, canvas, at } = this,
      R = C0 * t,
      size = Math.sqrt(r.dim[0] * r.dim[1]),
      l = Math.hypot(...look.light);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    const list: number[][] = [];
    for (const q of fs) {
      if (q.order > 4) continue;
      const b = Math.min(1, q.amp * Math.max(R, 1e-3));
      if (b < 0.05) continue;
      const h = b ** 1.5 * (q.order ? REFLECTED / ((1 + 0.9 * q.order) / 1.9) ** 2 : 1);
      if (h < 0.03) continue;
      list.push([q.x, q.y, q.rho, q.order ? h : -h]);
    }
    list.sort((a, b) => Math.abs(b[3]) - Math.abs(a[3]));
    list.length = Math.min(MAX, list.length);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    if (list.length) gl.uniform4fv(at.f ?? null, new Float32Array(list.flat()));
    gl.uniform1i(at.n ?? null, list.length);
    /* 格子より細い波面は縁が崩れるので、格子 2.2 個分より細くしない */
    gl.uniform1f(at.w ?? null, Math.max(0.011 * size, (2.2 * Math.max(r.dim[0], r.dim[1])) / GRID));
    gl.uniform1f(at.A ?? null, 0.042 * size);
    gl.uniform1f(at.z ?? null, r.rcv[2]);
    gl.uniform1f(at.calm ?? null, look.calmAlpha);
    gl.uniform3f(at.dim ?? null, ...r.dim);
    gl.uniform3f(at.c1 ?? null, ...look.direct);
    gl.uniform3f(at.c2 ?? null, ...look.reflected);
    gl.uniform3f(at.base ?? null, ...look.calm);
    gl.uniform3f(at.light ?? null, look.light[0] / l, look.light[1] / l, look.light[2] / l);
    gl.uniform3f(at.eye ?? null, ...cam.eye);
    gl.uniformMatrix4fv(at.m ?? null, false, cam.gl);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
  }
}
