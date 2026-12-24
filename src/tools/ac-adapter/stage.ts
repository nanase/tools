/** 部品を影つきで描く（WebGL2）。長さは mm、Y が上 */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { cross, type M4, move, mul, sub, unit, type V3 } from './matrix';
import type { Shape } from './shape';

export interface Mat {
  color: V3;
  /** 0 は樹脂、1 は金属 */
  metal?: number;
  /** つやの強さ */
  gloss?: number;
  /** 床と、透けるガラス */
  kind?: 'floor' | 'glass';
  alpha?: number;
}
interface Mesh {
  vao: WebGLVertexArrayObject;
  n: number;
}
export interface Item {
  mesh: Mesh;
  mat: Mat;
  at: M4;
  noShadow?: boolean;
  /** 光って見せる強さと色 */
  glow?: number;
  tint?: V3;
  /** 0〜1。小さいほど暗く沈める */
  dim?: number;
  hide?: boolean;
}
/** 電流の粒 */
export interface Dot {
  p: V3;
  size: number;
  c: V3;
  a: number;
}
export interface Cam {
  eye: V3;
  look: V3;
  focus: number;
}
const VERT = `#version 300 es
in vec3 p;in vec3 nn;uniform mat4 uVP,uM,uL;out vec3 vP,vN;out vec4 vS;
void main(){vec4 w=uM*vec4(p,1.);vP=w.xyz;vN=mat3(uM)*nn;vS=uL*w;gl_Position=uVP*w;}`;
const FRAG = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 vP,vN;in vec4 vS;out vec4 o;
uniform vec3 uEye,uC,uSun,uTint,uBg;uniform float uMetal,uGloss,uAlpha,uGlow,uDim,uR;uniform bool uFloor;uniform sampler2DShadow uSh;
float shade(){vec3 s=vS.xyz/vS.w*.5+.5;if(s.x<0.||s.x>1.||s.y<0.||s.y>1.)return 1.;float a=0.;for(int i=0;i<9;i++)a+=texture(uSh,vec3(s.xy+(vec2(i%3,i/3)-1.)*.0009,s.z-.0013));return a/9.;}
vec3 env(vec3 r){
  vec3 c=mix(vec3(.05,.055,.065),vec3(.34,.37,.42),smoothstep(-.3,1.,r.y));
  c+=vec3(.95,.93,.88)*smoothstep(.78,.93,dot(r,normalize(vec3(-.45,.8,.35))));
  c+=vec3(.42,.48,.58)*smoothstep(.86,.95,dot(r,normalize(vec3(.8,.42,.45))));
  c+=vec3(.26)*smoothstep(.25,.0,abs(r.y-.25))*smoothstep(-.1,.6,-r.z);
  return c;}
void main(){
  vec3 n=normalize(vN),v=normalize(uEye-vP);
  if(dot(n,v)<0.)n=-n;
  float s=shade(),dif=max(0.,dot(n,uSun));
  if(uFloor){float q=length(vP.xz)/uR;vec3 c=uC*(.55+.75*dif*s);c=pow(c/(1.+.22*c),vec3(1./2.2));o=vec4(mix(c,uBg,smoothstep(.35,1.,q)),1.);return;}
  vec3 r=reflect(-v,n),f0=mix(vec3(.04),uC,uMetal),fr=f0+(1.-f0)*pow(1.-max(0.,dot(n,v)),5.)*uGloss;
  float amb=.5+.26*n.y;
  vec3 c=uC*(1.-uMetal*.82)*(amb*vec3(.64,.69,.76)+dif*s*vec3(1.25,1.18,1.06));
  c+=fr*env(r)*(uMetal>.5?.95:.55*uGloss)*(.45+.55*s);
  vec3 h=normalize(uSun+v);c+=fr*pow(max(0.,dot(n,h)),mix(18.,90.,uGloss))*s*1.6*uGloss;
  c=c*uDim+uTint*uGlow*(.35+.65*pow(1.-max(0.,dot(n,v)),1.5));
  o=vec4(pow(c/(1.+.22*c),vec3(1./2.2)),uAlpha);}`;
const SV = `#version 300 es
in vec3 p;uniform mat4 uL,uM;void main(){gl_Position=uL*uM*vec4(p,1.);}`,
  SF = '#version 300 es\nprecision mediump float;void main(){}',
  PV = `#version 300 es
in vec4 p;in vec4 c;uniform mat4 uVP;uniform float uK;out vec4 vC;void main(){gl_Position=uVP*vec4(p.xyz,1.);gl_PointSize=max(2.,p.w*uK/gl_Position.w);vC=c;}`,
  PF = `#version 300 es
precision highp float;in vec4 vC;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(.52,.40,d),g=pow(max(0.,1.-d),2.2)*.55;o=vec4(vC.rgb*(a+g)*vC.a+vec3(.35)*smoothstep(.34,.1,d)*vC.a,a*vC.a);}`;
/** 影の絵の 1 辺 [px] */
const SH = 2048;
/** 光の来る向きと、影を計算する範囲（中心と広さ [mm]） */
const SUN = unit([-0.42, 0.86, 0.42]),
  LIT = { at: [10, 0, 0] as V3, r: 96 },
  BG: V3 = [0.045, 0.058, 0.075],
  FLOOR_R = 240;

export class Stage {
  private readonly gl: WebGL2RenderingContext;
  private p!: WebGLProgram;
  private sp!: WebGLProgram;
  private pp!: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private su: Record<string, WebGLUniformLocation | null> = {};
  private pu: Record<string, WebGLUniformLocation | null> = {};
  private fb!: WebGLFramebuffer;
  private pvao!: WebGLVertexArrayObject;
  private pbuf!: WebGLBuffer;
  private vp: M4 = move(0, 0, 0);
  /** 影の絵を作ったときに見えていた部品の数。変わったら作り直す */
  private shaded = -1;
  private readonly sunView: M4;
  constructor(private readonly cv: HTMLCanvasElement) {
    const { at, r } = LIT;
    this.sunView = mul(
      ortho(r, r * 4),
      view([at[0] + SUN[0] * r * 2, at[1] + SUN[1] * r * 2, at[2] + SUN[2] * r * 2], at),
    );
    this.gl = getGL2(cv, { alpha: false, antialias: true });
  }
  async init(): Promise<void> {
    const { gl } = this;
    this.p = startProgram(gl, VERT, FRAG, 'p');
    this.sp = startProgram(gl, SV, SF, 'p');
    this.pp = startProgram(gl, PV, PF, 'p');
    for (const q of [this.p, this.sp, this.pp]) await programReady(gl, q);
    for (const k of [
      'uVP',
      'uM',
      'uL',
      'uEye',
      'uC',
      'uSun',
      'uMetal',
      'uGloss',
      'uAlpha',
      'uGlow',
      'uTint',
      'uDim',
      'uFloor',
      'uSh',
      'uBg',
      'uR',
    ])
      this.u[k] = gl.getUniformLocation(this.p, k);
    for (const k of ['uL', 'uM']) this.su[k] = gl.getUniformLocation(this.sp, k);
    for (const k of ['uVP', 'uK']) this.pu[k] = gl.getUniformLocation(this.pp, k);
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
    for (const [k, v] of [
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.pvao = gl.createVertexArray();
    this.pbuf = gl.createBuffer();
    gl.bindVertexArray(this.pvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pbuf);
    const c = gl.getAttribLocation(this.pp, 'c');
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(c);
    gl.vertexAttribPointer(c, 4, gl.FLOAT, false, 32, 16);
    gl.enable(gl.DEPTH_TEST);
  }
  mesh(s: Shape): Mesh {
    const gl = this.gl,
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.d), gl.STATIC_DRAW);
    const n = gl.getAttribLocation(this.p, 'nn');
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(n);
    gl.vertexAttribPointer(n, 3, gl.FLOAT, false, 24, 12);
    return { vao, n: s.d.length / 6 };
  }
  /** 影の絵を作る。部品は動かないので、見える部品が変わったときだけ */
  private shade(items: readonly Item[]): void {
    const { gl, su } = this,
      cast = items.filter((i) => !(i.hide || i.noShadow || i.mat.kind));
    if (cast.length === this.shaded) return;
    this.shaded = cast.length;
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, SH, SH);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.sp);
    gl.uniformMatrix4fv(su.uL, false, this.sunView);
    for (const i of cast) {
      gl.uniformMatrix4fv(su.uM, false, i.at);
      gl.bindVertexArray(i.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, i.mesh.n);
    }
  }
  /** w × h は CSS の大きさ、dpr は画素の比 */
  draw(items: readonly Item[], dots: readonly Dot[], w: number, h: number, dpr: number, cam: Cam): void {
    const { gl, u } = this;
    resizeCanvas(this.cv, w, h, dpr);
    this.shade(items);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(...BG, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.p);
    this.vp = mul(persp(cam.focus, w / h), view(cam.eye, cam.look));
    gl.uniformMatrix4fv(u.uVP, false, this.vp);
    gl.uniformMatrix4fv(u.uL, false, this.sunView);
    gl.uniform3f(u.uEye, ...cam.eye);
    gl.uniform3f(u.uSun, ...SUN);
    gl.uniform3f(u.uBg, ...BG);
    gl.uniform1f(u.uR, FLOOR_R);
    gl.uniform1i(u.uSh, 0);
    const solid = items.filter((i) => !i.hide && i.mat.kind !== 'glass'),
      clear = items.filter((i) => !i.hide && i.mat.kind === 'glass');
    for (const i of solid) this.one(i);
    if (dots.length) {
      const d = new Float32Array(dots.length * 8);
      for (const [k, q] of dots.entries()) d.set([...q.p, q.size, ...q.c, q.a], k * 8);
      gl.useProgram(this.pp);
      gl.uniformMatrix4fv(this.pu.uVP, false, this.vp);
      gl.uniform1f(this.pu.uK, (cam.focus * this.cv.height) / 2);
      gl.bindVertexArray(this.pvao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pbuf);
      gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, dots.length);
      gl.useProgram(this.p);
    }
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const i of clear) this.one(i);
  }
  private one(i: Item): void {
    const { gl, u } = this,
      m = i.mat;
    gl.uniformMatrix4fv(u.uM, false, i.at);
    gl.uniform3f(u.uC, ...m.color);
    gl.uniform1f(u.uMetal, m.metal ?? 0);
    gl.uniform1f(u.uGloss, m.gloss ?? 0.4);
    gl.uniform1f(u.uAlpha, m.alpha ?? 1);
    gl.uniform1f(u.uGlow, i.glow ?? 0);
    gl.uniform3f(u.uTint, ...(i.tint ?? ([1, 1, 1] as const)));
    gl.uniform1f(u.uDim, i.dim ?? 1);
    gl.uniform1i(u.uFloor, m.kind === 'floor' ? 1 : 0);
    gl.bindVertexArray(i.mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, i.mesh.n);
  }
  /** 最後に描いた向きでの、点の図の座標 [CSS px] */
  at([x, y, z]: V3, w: number, h: number): [number, number] {
    const m = this.vp,
      q = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / q + 1) * (w / 2),
      (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q) * (h / 2),
    ];
  }
}
function view(e: V3, l: V3): M4 {
  const z = unit(sub(e, l)),
    x = unit(cross([0, 1, 0], z)),
    y = cross(z, x),
    d = (a: V3) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]);
}
function persp(f: number, asp: number): M4 {
  const n = 40,
    r = 1400;
  return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, (2 * r * n) / (n - r), 0]);
}
const ortho = (s: number, r: number): M4 =>
  new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / r, 0, 0, 0, -1, 1]);
/** 見る向きから目の位置を決める */
export const orbit = (look: V3, dist: number, yaw: number, pitch: number, focus: number): Cam => ({
  eye: [
    look[0] + dist * Math.sin(yaw) * Math.cos(pitch),
    look[1] + dist * Math.sin(pitch),
    look[2] + dist * Math.cos(yaw) * Math.cos(pitch),
  ],
  look,
  focus,
});
/** 色の値 #rrggbb を、計算に使う明るさにする */
export const rgb = (h: string): V3 =>
  [1, 3, 5].map((i) => (Number.parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2) as unknown as V3;
/** 画面の色のまま使う（粒と光） */
export const raw = (h: string): V3 =>
  [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255) as unknown as V3;
