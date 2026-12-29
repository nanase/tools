/** 楽器の立体を WebGL2 で描く。シャドウマップを 1 枚作ってから、管の曲がりと材質を付けて描く。背景は透明にし、CSS の色を見せる */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { ident, look, type M4, mul, norm, ortho, type P3, type Solid } from '@lib/gfx/solid';

export interface Mat {
  c: P3;
  metal: number;
  rough: number;
  /** 1 は磨いた管、2 は板張りの床、3 は柄の木目、4 はフェルトと巻いた革。省くと無地 */
  kind?: number;
  /** 叩いた後の光り方（0〜1） */
  glow?: number;
}
export interface Part {
  mesh: string;
  mat: Mat;
  at: M4;
  /** 管のたわみ（上端から下端まで 17 点 [mm]）と、管の長さ [mm] */
  bend?: Float32Array;
  len?: number;
  /** 磨き跡をずらす量 */
  seed?: number;
}
const LIGHT = norm([-0.5, 0.72, 0.62]);
/** シャドウマップの一辺 [画素] */
const SM = 2048;
const BEND = `uniform float bw[17];uniform float len;
void warp(inout vec3 p,inout vec3 n){
  if(len>0.){float s=clamp(-p.y/len*16.,0.,15.999);int i=int(s);float d=mix(bw[i],bw[i+1],s-float(i));p.x+=d*.86;p.z+=d*.5;}
}`;
const V = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m,lm;${BEND}
out vec3 P,N,Q;out vec4 S;
void main(){vec3 a=p,b=n;warp(a,b);Q=p;vec4 w=m*vec4(a,1.);P=w.xyz;N=mat3(m)*b;S=lm*w;gl_Position=vp*w;}`;
const F = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,Q;in vec4 S;out vec4 o;
uniform vec3 eye,col,light;uniform float metal,rough,glow,seed;uniform int kind;uniform sampler2DShadow sm;
float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float strip(float a,float c,float w,float s){float d=abs(mod(a-c+3.14159,6.28318)-3.14159)-w;return smoothstep(s,-s,d);}
/* 舞台の照明: 縦に長い光源を並べ、磨いた管に縦の筋を映す */
vec3 env(vec3 r,float a){
  float f=atan(r.x,r.z),s=.03+a*.9,up=smoothstep(-1.,.5,r.y),side=1.-smoothstep(.75,.98,abs(r.y));
  vec3 e=mix(vec3(.05,.042,.038),vec3(.17,.15,.135),up);
  vec3 b=vec3(2.5,2.3,2.)*strip(f,-1.05,.20,s)+vec3(1.25,1.12,.95)*strip(f,-.42,.05,s)+vec3(1.,.93,.82)*strip(f,.62,.13,s)
    +vec3(.75,.9,1.15)*strip(f,1.75,.16,s)+vec3(.55,.62,.75)*strip(f,-2.3,.25,s)+vec3(.5,.36,.22)*strip(f,2.75,.4,s);
  e+=b*side*(.55+.45*up);
  e+=vec3(1.9,1.75,1.5)*smoothstep(.72-a*.4,.93,r.y);
  return e;
}
float shadow(vec3 n){
  vec3 s=S.xyz/S.w*.5+.5;if(any(lessThan(s,vec3(0)))||any(greaterThan(s,vec3(1))))return 1.;
  float b=.0012+.002*(1.-max(dot(n,light),0.)),v=0.;
  for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)v+=texture(sm,vec3(s.xy+vec2(i,j)*1.2/${SM}.,s.z-b));
  return v/25.;
}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P),c=col;float r=rough;
  if(!gl_FrontFacing)n=-n;
  if(kind==1){float k=ns(vec2(atan(Q.x,Q.z)*26.,Q.y*.012+seed));r+=.07*k;}
  if(kind==2){float g=ns(vec2(P.x*.05+ns(P.xz*.004)*2.,P.z*.004+floor(P.x/92.)*7.)),k=step(.982,fract(P.x/92.));c*=.6+.6*g;c*=1.-.6*k;r+=.2*g;}
  if(kind==3){float g=ns(vec2(Q.x*.35,Q.y*.03+seed));c*=.72+.5*g;}
  if(kind==4){float k=ns(Q.xy*.5)*ns(Q.yz*.7);c*=.75+.7*k;}
  float sh=shadow(n),nl=max(dot(n,light),0.),nv=max(dot(n,v),0.);
  vec3 h=normalize(light+v);
  float a=r*r+.002,d=max(dot(n,h),0.);float D=a*a/(3.14159*pow(d*d*(a*a-1.)+1.,2.));
  vec3 f0=mix(vec3(.04),c,metal),fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-r*.7);
  vec3 dif=c*(1.-metal)*(nl*sh*1.7+mix(vec3(.10,.085,.075),vec3(.30,.28,.27),.5+.5*n.y));
  vec3 re=reflect(-v,n);
  vec3 spec=fr*(env(re,r)*mix(metal>.5?.88:.55,1.,sh)*(kind==2?.18:1.)+min(D,12.)*nl*mix(sh,1.,metal*.6)*.35*vec3(1.05,1.,.92));
  vec3 x=dif+spec+vec3(1.,.62,.2)*glow*(.25+.75*pow(1.-nv,1.5));
  float al=1.;
  if(kind==2){float q=1.-smoothstep(700.,2100.,length(P.xz*vec2(.8,1.)));x*=.25+.9*q;al=q;}
  x=x/(1.+.2*x);x=pow(x,vec3(1./2.2));
  o=vec4(x*al,al);
}`;
const SV = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m;${BEND}
void main(){vec3 a=p,b=n;warp(a,b);gl_Position=vp*m*vec4(a,1.);}`;
const SF = `#version 300 es
precision mediump float;void main(){}`;

type U = Record<string, WebGLUniformLocation | null>;
export class StageGL {
  private gl!: WebGL2RenderingContext;
  private main!: WebGLProgram;
  private depth!: WebGLProgram;
  private mu: U = {};
  private du: U = {};
  private readonly meshes = new Map<string, { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }>();
  private tex!: WebGLTexture;
  private fbo!: WebGLFramebuffer;
  private lm: M4 = ident();

  constructor(private readonly cv: HTMLCanvasElement) {}
  /** WebGL2 を準備する。使えなければ例外にする */
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { alpha: true, antialias: true });
    this.gl = gl;
    this.main = startProgram(gl, V, F);
    this.depth = startProgram(gl, SV, SF);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const find = (p: WebGLProgram, s: string): U =>
      Object.fromEntries(s.split(' ').map((n) => [n, gl.getUniformLocation(p, n)]));
    await Promise.all([programReady(gl, this.main), programReady(gl, this.depth)]);
    this.mu = find(this.main, 'vp m lm bw len eye col light metal rough glow kind sm seed');
    this.du = find(this.depth, 'vp m bw len');
  }
  /** 影を作る範囲。w は左右の半分、d は上下の半分、y は中央の高さ [mm] */
  shade(w: number, d: number, y: number): void {
    this.lm = mul(ortho(w, d, 100, 6000), look([LIGHT[0] * 2800, LIGHT[1] * 2800 + y, LIGHT[2] * 2800], [0, y, 0]));
  }
  mesh(id: string, s: Solid): void {
    const { gl } = this,
      old = this.meshes.get(id);
    if (old) {
      gl.deleteBuffer(old.buf);
      gl.deleteVertexArray(old.vao);
    }
    const vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.d), gl.STATIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
    }
    gl.bindVertexArray(null);
    this.meshes.set(id, { vao, buf, n: s.d.length / 6 });
  }
  draw(vp: M4, eye: P3, parts: readonly Part[], w: number, h: number, dpr: number): void {
    const { gl, mu, du } = this;
    resizeCanvas(this.cv, w, h, dpr);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, SM, SM);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth);
    gl.uniformMatrix4fv(du.vp, false, this.lm);
    for (const p of parts) this.one(p, du);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main);
    gl.uniformMatrix4fv(mu.vp, false, vp);
    gl.uniformMatrix4fv(mu.lm, false, this.lm);
    gl.uniform3f(mu.eye, eye[0], eye[1], eye[2]);
    gl.uniform3f(mu.light, LIGHT[0], LIGHT[1], LIGHT[2]);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(mu.sm, 0);
    for (const p of parts) {
      const { c, metal, rough, kind, glow } = p.mat;
      gl.uniform3f(mu.col, c[0], c[1], c[2]);
      gl.uniform1f(mu.metal, metal);
      gl.uniform1f(mu.rough, rough);
      gl.uniform1f(mu.glow, glow ?? 0);
      gl.uniform1i(mu.kind, kind ?? 0);
      gl.uniform1f(mu.seed, p.seed ?? 0);
      this.one(p, mu);
    }
    gl.bindVertexArray(null);
  }
  private one(p: Part, u: U): void {
    const { gl } = this,
      m = this.meshes.get(p.mesh);
    if (!m) return;
    gl.uniformMatrix4fv(u.m, false, p.at);
    gl.uniform1f(u.len, p.bend ? (p.len ?? 0) : 0);
    if (p.bend) gl.uniform1fv(u.bw, p.bend);
    gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
}
