/**
 * 部屋の 3D モデルを描く（WebGL2）。画面に出ない canvas に描き、部屋の図（2D の canvas）へ写す。部屋・視点・色が変わったときだけ描き直す。
 * 動かない部屋と、ドラッグで動く音源・聞き手は、頂点を別に持つ。
 * 影は光の向きから見た奥行きの絵で付け、壁の柄は位置から計算する
 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Camera } from './camera';
import { OPEN, type Room } from './room';
import { FLOATS, type Loose, type Solid } from './solid';

const VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 c;
layout(location=3) in float t;
uniform mat4 m, lm;
out vec3 P, N, C, S;
flat out float t0;
void main(){
  P = p; N = n; C = c; t0 = t;
  vec4 s = lm*vec4(p, 1.);
  S = s.xyz*.5 + .5;
  gl_Position = m*vec4(p, 1.);
}`;
const SHADOW_VERT = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 m;
void main(){ gl_Position = m*vec4(p, 1.); }`;
const SHADOW_FRAG = `#version 300 es
precision mediump float;
void main(){}`;
const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 P, N, C, S;
flat in float t0;
uniform vec3 light, from, dim, tint;
uniform vec4 walls;
uniform float wash, amb, sun, aoR, night, soft;
uniform sampler2DShadow sh;
out vec4 o;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// 画素より細かい柄は薄れる。d は線までの距離、w は線の半分の幅 [m]
float px;
float ln(float d, float w){ return (1. - smoothstep(w, w + px, d))*min(1., 2.*w/px); }
float edge(float x, float s){ float f = abs(fract(x/s + .5) - .5)*s; return f; }
float fade(float s){ return 1. - smoothstep(.25, .7, px/s); }
float pattern(int t, vec2 u, bool flr){
  float k = 1.;
  if(t == 1){ // コンクリート: 型枠の継ぎ目と丸い穴
    k += .10*(noise(u*1.3) - .5) + .06*(noise(u*6.) - .5)*fade(.2);
    vec2 s = vec2(1.8, .9);
    k -= .22*max(ln(edge(u.x, s.x), .008), ln(edge(u.y, s.y), .008));
    vec2 q = abs(fract(u/vec2(.9, .9)) - .5)*.9;
    k -= .25*(1. - smoothstep(.022, .022 + px, length(q - vec2(.0))))*min(1., .04/px);
  } else if(t == 2 || t == 3){ // れんが・石積み
    vec2 s = t == 2 ? vec2(.42, .14) : vec2(1.5, .75);
    float r = floor(u.y/s.y), x = u.x + .5*s.x*mod(r, 2.);
    k += (t == 2 ? .13 : .12)*(hash(vec2(floor(x/s.x), r)) - .5)*fade(s.y);
    k -= .22*max(ln(edge(x, s.x), t == 2 ? .008 : .016), ln(edge(u.y, s.y), t == 2 ? .008 : .016));
    k += .05*(noise(u*3.) - .5);
  } else if(t == 4){ // タイル
    float s = flr ? .1 : .2;
    k -= .2*max(ln(edge(u.x, s), .0025), ln(edge(u.y, s), .0025));
    k += .035*(hash(floor(u/s + .001)) - .5);
  } else if(t == 5){ // 板の床
    float w = max(.12, .0), r = floor(u.x/w), l = 1.8, y = u.y + l*hash(vec2(r, 3.));
    k += .15*(hash(vec2(r, floor(y/l))) - .5)*fade(w);
    k += .05*(noise(vec2(u.x*60., u.y*2.)) - .5)*fade(.04);
    k -= .2*max(ln(edge(u.x, w), .002), ln(edge(y, l), .002));
  } else if(t == 6){ // 板張り: 縦の溝
    float w = .6, r = floor(u.x/w);
    k += .08*(hash(vec2(r, 7.)) - .5)*fade(w);
    k += .05*(noise(vec2(u.x*30., u.y*.8)) - .5)*fade(.08);
    k -= .26*ln(edge(u.x, w), .012);
  } else if(t == 7){ k += .14*(noise(u*55.) - .5)*fade(.03) + .06*(noise(u*4.) - .5); }
  else if(t == 8){ // 吸音板: 細かい穴
    k -= .16*max(ln(edge(u.x, .6), .006), ln(edge(u.y, .6), .006));
    vec2 q = (fract(u/.06) - .5)*.06;
    k -= .3*(1. - smoothstep(.009, .009 + px, length(q)))*fade(.06);
  } else if(t == 9){ k += .12*(noise(u*.35) - .5) + .10*(noise(u*2.6) - .5)*fade(.4); }
  else if(t == 10){ k -= .06*ln(edge(u.x, .91), .004); k += .02*(noise(u*2.) - .5); }
  else if(t == 11){ // 舗装
    k += .06*(noise(u*.5) - .5) + .07*(hash(floor(u/2.5)) - .5);
    k -= .14*max(ln(edge(u.x, 2.5), .02), ln(edge(u.y, 2.5), .02));
  } else if(t == 13){ k += .05*(noise(vec2(u.x*40., u.y*3.)) - .5)*fade(.05); }
  return k;
}
void main(){
  vec3 n = normalize(N);
  if(dot(n, from - P) < 0.) n = -n;
  vec3 a = abs(n);
  bool flr = a.z > .5;
  vec2 u = flr ? P.xy : a.x > a.y ? P.yz : P.xz;
  vec2 w = fwidth(u); px = max(w.x, w.y);
  int t = int(t0 + .5);
  if(t == 14){ o = vec4(C*(.5 + .38*max(0., dot(n, light)) + .14*n.z), 1.); return; }
  if(t == 15){ o = vec4(C*mix(1., .92, night)*(1. - wash) + wash*.92, 1.); return; }
  if(t == 12){ o = vec4(C*mix(vec3(1.), vec3(.36, .42, .54), night)*(1. - wash) + wash*.92, 1.); return; }
  float k = pattern(t, u, flr);
  float d = max(0., dot(n, light)), lit = 0.;
  if(S.x > 0. && S.x < 1. && S.y > 0. && S.y < 1.){
    float b = .0012 + .003*(1. - d);
    for(int i = 0; i < 16; i++){
      float g = float(i)*2.39996, r = sqrt(float(i) + .5)*.25*soft;
      lit += texture(sh, vec3(S.xy + r*vec2(cos(g), sin(g)), S.z - b));
    }
    lit /= 16.;
  } else lit = 1.;
  // 部屋の隅の暗がり
  float ao = 1.;
  if(aoR > 0. && P.x > -.01 && P.y > -.01 && P.x < dim.x + .01 && P.y < dim.y + .01){
    if(flr){
      vec4 q = vec4(P.x, dim.x - P.x, P.y, dim.y - P.y);
      vec4 e = exp(-max(q, 0.)/aoR)*walls;
      ao = (1. - .26*e.x)*(1. - .26*e.y)*(1. - .26*e.z)*(1. - .26*e.w);
    } else {
      ao = 1. - .3*exp(-max(P.z, 0.)/aoR);
      vec4 q = vec4(P.x, dim.x - P.x, P.y, dim.y - P.y);
      vec4 e = exp(-max(q, 0.)/aoR)*walls;
      if(a.x > a.y) e.xy = vec2(0.); else e.zw = vec2(0.);
      ao *= 1. - .2*max(max(e.x, e.y), max(e.z, e.w));
    }
  }
  vec3 c = C*k*(amb*(.72 + .28*n.z)*ao + sun*d*lit*mix(1., ao, .5));
  c *= tint;
  o = vec4(c*(1. - wash) + wash*.92, 1.);
}`;

export interface Look {
  /** まわりの光・日の当たる側の光 */
  amb: number;
  sun: number;
  tint: readonly [number, number, number];
  night: boolean;
  /** 白へ寄せる割合（明るい配色で、波面の線より淡くする） */
  wash: number;
}

const U = [
  'm',
  'lm',
  'light',
  'from',
  'dim',
  'tint',
  'walls',
  'amb',
  'sun',
  'aoR',
  'night',
  'soft',
  'sh',
  'wash',
] as const;
const SM = 2048;

/** 1 まとまりの頂点 */
interface Part {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  count: number;
}
function part(gl: WebGL2RenderingContext): Part {
  const vao = gl.createVertexArray(),
    buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  let o = 0;
  for (const [i, n] of [3, 3, 3, 1].entries()) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, gl.FLOAT, false, 4 * FLOATS, 4 * o);
    o += n;
  }
  return { vao, buf, count: 0 };
}
function fill(gl: WebGL2RenderingContext, p: Part, m: Solid): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, p.buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.data), gl.DYNAMIC_DRAW);
  p.count = m.count;
}

export class ModelGL {
  readonly canvas = document.createElement('canvas');
  readonly gl: WebGL2RenderingContext;
  private readonly body: WebGLProgram;
  private readonly shade: WebGLProgram;
  private at: Partial<Record<(typeof U)[number], WebGLUniformLocation | null>> = {};
  private sm: WebGLUniformLocation | null = null;
  /** 部屋（変わったときだけ送る）と、音源・聞き手 */
  private readonly room: Part;
  private readonly marks: Part;
  private readonly map: WebGLTexture;
  private readonly fb: WebGLFramebuffer;
  private loose: readonly Loose[] = [];
  ready = false;

  constructor() {
    const gl = getGL2(this.canvas, {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    });
    this.gl = gl;
    this.body = startProgram(gl, VERT, FRAG);
    this.shade = startProgram(gl, SHADOW_VERT, SHADOW_FRAG);
    this.room = part(gl);
    this.marks = part(gl);
    this.map = gl.createTexture();
    const X = gl.TEXTURE_2D;
    gl.bindTexture(X, this.map);
    gl.texStorage2D(X, 1, gl.DEPTH_COMPONENT24, SM, SM);
    gl.texParameteri(X, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(X, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(X, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(X, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(X, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, X, this.map, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  async prepare(): Promise<void> {
    const { gl } = this;
    await Promise.all([programReady(gl, this.body), programReady(gl, this.shade)]);
    for (const n of U) this.at[n] = gl.getUniformLocation(this.body, n);
    this.sm = gl.getUniformLocation(this.shade, 'm');
    this.ready = true;
  }

  setRoom(m: Solid): void {
    fill(this.gl, this.room, m);
    this.loose = m.loose;
  }

  setMarks(m: Solid): void {
    fill(this.gl, this.marks, m);
  }

  draw(
    cam: Camera,
    r: Room,
    W: number,
    H: number,
    light: readonly [number, number, number],
    look: Look,
    top: number,
  ): void {
    const { gl, canvas, at } = this,
      walls = (['w', 'e', 's', 'n'] as const).map((f) => (r.mat[f] === OPEN ? 0 : 1)),
      l = Math.hypot(...light),
      L = light.map((x) => x / l),
      [Lx, Ly] = r.dim,
      size = Math.hypot(Lx, Ly);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    /* 音源と聞き手に重なる椅子や人を除いて描く */
    const runs: [number, number][] = [];
    let from = 0;
    for (const q of this.loose) {
      if ([r.src, r.rcv].every((p) => Math.hypot(p[0] - q.x, p[1] - q.y) >= q.rad)) continue;
      runs.push([from, q.from]);
      from = q.to;
    }
    runs.push([from, this.room.count]);
    const solids = (): void => {
      gl.bindVertexArray(this.room.vao);
      for (const [a, b] of runs) if (b > a) gl.drawArrays(gl.TRIANGLES, a, b - a);
      gl.bindVertexArray(this.marks.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.marks.count);
    };
    /* 光の向きから見た行列 */
    const c = [Lx / 2, Ly / 2, top / 2],
      rad = 0.62 * Math.hypot(size, top),
      hx = Math.hypot(L[0], L[1]) || 1,
      a = [-L[1] / hx, L[0] / hx, 0],
      b = [L[1] * a[2] - L[2] * a[1], L[2] * a[0] - L[0] * a[2], L[0] * a[1] - L[1] * a[0]],
      row = (v: readonly number[], s: number) => [
        v[0] * s,
        v[1] * s,
        v[2] * s,
        -s * (v[0] * c[0] + v[1] * c[1] + v[2] * c[2]),
      ],
      rows = [row(a, 1 / rad), row(b, 1 / rad), row(L, -1 / (2 * rad)), [0, 0, 0, 1]],
      lm = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) lm[4 * i + j] = rows[j][i];
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, SM, SM);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shade);
    gl.uniformMatrix4fv(this.sm, false, lm);
    solids();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.body);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.uniform1i(at.sh ?? null, 0);
    gl.uniformMatrix4fv(at.m ?? null, false, cam.gl);
    gl.uniformMatrix4fv(at.lm ?? null, false, lm);
    gl.uniform3f(at.light ?? null, L[0], L[1], L[2]);
    gl.uniform3f(at.from ?? null, ...cam.from);
    gl.uniform3f(at.dim ?? null, ...r.dim);
    gl.uniform3f(at.tint ?? null, ...look.tint);
    gl.uniform4f(at.walls ?? null, walls[0], walls[1], walls[2], walls[3]);
    gl.uniform1f(at.amb ?? null, look.amb);
    gl.uniform1f(at.sun ?? null, look.sun);
    gl.uniform1f(at.wash ?? null, look.wash);
    gl.uniform1f(at.night ?? null, look.night ? 1 : 0);
    gl.uniform1f(at.aoR ?? null, walls.some(Boolean) ? 0.09 * Math.sqrt(Lx * Ly) : 0);
    gl.uniform1f(at.soft ?? null, 0.036 / rad);
    solids();
  }
}
