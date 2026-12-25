/** 部品を影つきで描く（WebGL2）。長さは mm、Y が上 */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { type M4, mul, ortho, unit, type V3, view } from './matrix';
import type { Shape } from './shape';

export interface Mat {
  color: V3;
  /** 0 は樹脂、1 は金属 */
  metal?: number;
  /** つやの強さ */
  gloss: number;
  /** 机。遠くを背景の色に溶かし、影を落とさない */
  floor?: boolean;
}
interface Mesh {
  vao: WebGLVertexArrayObject;
  n: number;
}
export interface Item {
  mesh: Mesh;
  mat: Mat;
  at: M4;
}
const VERT = `#version 300 es
in vec3 p;in vec3 nn;uniform mat4 uVP,uM,uL;out vec3 vP,vN;out vec4 vS;
void main(){vec4 w=uM*vec4(p,1.);vP=w.xyz;vN=mat3(uM)*nn;vS=uL*w;gl_Position=uVP*w;}`;
const FRAG = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 vP,vN;in vec4 vS;out vec4 o;
uniform vec3 uEye,uC,uSun,uBg;uniform float uMetal,uGloss,uR;uniform bool uFloor;uniform sampler2DShadow uSh;
float shade(){vec3 s=vS.xyz/vS.w*.5+.5;if(s.x<0.||s.x>1.||s.y<0.||s.y>1.)return 1.;float a=0.;for(int i=0;i<9;i++)a+=texture(uSh,vec3(s.xy+(vec2(i%3,i/3)-1.)*.0009,s.z-.0011));return a/9.;}
vec3 env(vec3 r){
  vec3 c=mix(vec3(.05,.055,.065),vec3(.34,.37,.42),smoothstep(-.3,1.,r.y));
  c+=vec3(.95,.93,.88)*smoothstep(.78,.93,dot(r,normalize(vec3(-.45,.8,.35))));
  c+=vec3(.42,.48,.58)*smoothstep(.86,.95,dot(r,normalize(vec3(.8,.42,.45))));
  c+=vec3(.26)*(1.-smoothstep(0.,.25,abs(r.y-.25)))*smoothstep(-.1,.6,-r.z);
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
  o=vec4(pow(c/(1.+.22*c),vec3(1./2.2)),1.);}`;
const SHADOW_VERT = `#version 300 es
in vec3 p;uniform mat4 uL,uM;void main(){gl_Position=uL*uM*vec4(p,1.);}`,
  SHADOW_FRAG = '#version 300 es\nprecision mediump float;void main(){}';
/** 影の絵の 1 辺 [px] */
const SH = 2048;
/** 光の来る向きと、影を計算する範囲の広さ [mm] */
const SUN = unit([-0.42, 0.86, 0.42]),
  LIT_R = 215,
  BG: V3 = [0.055, 0.06, 0.07],
  FLOOR_R = 620;
type Locs<K extends string> = Record<K, WebGLUniformLocation | null>;
const U = ['uVP', 'uM', 'uL', 'uEye', 'uC', 'uSun', 'uMetal', 'uGloss', 'uFloor', 'uSh', 'uBg', 'uR'] as const,
  SU = ['uL', 'uM'] as const;
const locate = <K extends string>(gl: WebGL2RenderingContext, p: WebGLProgram, ks: readonly K[]): Locs<K> =>
  Object.fromEntries(ks.map((k) => [k, gl.getUniformLocation(p, k)])) as Locs<K>;

export class Stage {
  private readonly sunView = mul(
    ortho(LIT_R, LIT_R * 4),
    view([SUN[0] * LIT_R * 2, SUN[1] * LIT_R * 2, SUN[2] * LIT_R * 2], [0, 0, 0]),
  );
  private constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    private readonly body: { p: WebGLProgram; u: Locs<(typeof U)[number]> },
    private readonly cast: { p: WebGLProgram; u: Locs<(typeof SU)[number]>; fb: WebGLFramebuffer },
  ) {}
  /** シェーダを用意する。WebGL2 が使えなければ例外を投げる */
  static async open(cv: HTMLCanvasElement): Promise<Stage> {
    const gl = getGL2(cv, { alpha: false, antialias: true }),
      p = startProgram(gl, VERT, FRAG, 'p'),
      sp = startProgram(gl, SHADOW_VERT, SHADOW_FRAG, 'p');
    await programReady(gl, p);
    await programReady(gl, sp);
    const t = gl.createTexture(),
      fb = gl.createFramebuffer();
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
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    return new Stage(cv, gl, { p, u: locate(gl, p, U) }, { p: sp, u: locate(gl, sp, SU), fb });
  }
  mesh(s: Shape): Mesh {
    const { gl } = this,
      vao = gl.createVertexArray(),
      n = gl.getAttribLocation(this.body.p, 'nn');
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.d), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(n);
    gl.vertexAttribPointer(n, 3, gl.FLOAT, false, 24, 12);
    return { vao, n: s.d.length / 6 };
  }
  /** 形の入れ物を捨てる。並びを替えて部品を作り直すとき */
  free(items: readonly Item[]): void {
    for (const { mesh } of items) this.gl.deleteVertexArray(mesh.vao);
  }
  private shade(items: readonly Item[]): void {
    const { gl, cast } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, cast.fb);
    gl.viewport(0, 0, SH, SH);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(cast.p);
    gl.uniformMatrix4fv(cast.u.uL, false, this.sunView);
    for (const i of items) {
      if (i.mat.floor) continue;
      gl.uniformMatrix4fv(cast.u.uM, false, i.at);
      gl.bindVertexArray(i.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, i.mesh.n);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** w × h は CSS の大きさ、dpr は画素の比、vp は見る向き、eye は目の位置 */
  draw(items: readonly Item[], w: number, h: number, dpr: number, vp: M4, eye: V3): void {
    const { gl, cv } = this,
      { p, u } = this.body;
    resizeCanvas(cv, w, h, dpr);
    this.shade(items);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(...BG, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.uniformMatrix4fv(u.uL, false, this.sunView);
    gl.uniform3f(u.uEye, ...eye);
    gl.uniform3f(u.uSun, ...SUN);
    gl.uniform3f(u.uBg, ...BG);
    gl.uniform1f(u.uR, FLOOR_R);
    gl.uniform1i(u.uSh, 0);
    for (const { mesh, mat, at } of items) {
      gl.uniformMatrix4fv(u.uM, false, at);
      gl.uniform3f(u.uC, ...mat.color);
      gl.uniform1f(u.uMetal, mat.metal ?? 0);
      gl.uniform1f(u.uGloss, mat.gloss);
      gl.uniform1i(u.uFloor, mat.floor ? 1 : 0);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
    }
  }
}
/** 色の値 #rrggbb を、計算に使う明るさにする */
export const rgb = (h: string): V3 => {
  const c = (i: number): number => (Number.parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2;
  return [c(1), c(3), c(5)];
};
