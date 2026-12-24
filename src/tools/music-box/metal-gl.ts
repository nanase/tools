/** 金属と木の立体を WebGL2 で描く。影は光の向きから見た深さの絵で付ける */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { look, type M4, mul, norm, ortho, type P3, type Solid } from './solid';

export interface Mat {
  c: P3;
  metal: number;
  rough: number;
  /** 1 は木の台、2 は磨いた筋のある円筒 */
  kind?: number;
  glow?: number;
}
export interface Part {
  mesh: string;
  mat: Mat;
  at: M4;
  /** 歯のたわみ [根元の z, 長さ, 先の振れ] */
  bend?: P3;
}
const LIGHT = norm([-0.42, 0.86, 0.38]);
const SM = 2048;
const BEND = `uniform vec3 bend;
void warp(inout vec3 p,inout vec3 n){
  if(bend.y>0.){float s=clamp((bend.x-p.z)/bend.y,0.,1.);
    p.y+=bend.z*s*s*(3.-s)*.5;float k=bend.z*(3.*s-1.5*s*s)/bend.y;n=normalize(vec3(n.x,n.y,n.z+n.y*k));}
}`;
const V = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m,lm;${BEND}
out vec3 P,N,Q;out vec4 S;
void main(){vec3 a=p,b=n;warp(a,b);Q=a;vec4 w=m*vec4(a,1.);P=w.xyz;N=mat3(m)*b;S=lm*w;gl_Position=vp*w;}`;
const F = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,Q;in vec4 S;out vec4 o;
uniform vec3 eye,col,light;uniform float metal,rough,glow,fade;uniform int kind;uniform sampler2DShadow sm;
float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float box(vec2 q,vec2 c,vec2 s,float w){vec2 d=abs(q-c)-s;return smoothstep(w,-w,max(d.x,d.y));}
/* 撮影台のような、上の大きな明かりと左右の細い明かり */
vec3 env(vec3 r,float a){
  float w=.05+a*.9;
  vec3 e=mix(vec3(.10,.078,.062),vec3(.50,.46,.42),smoothstep(-.45-a,.8+a,r.y));
  vec2 q=r.xz/max(.12,r.y+.35);
  float up=smoothstep(-.1-a*.5,.25+a*.3,r.y);
  e+=vec3(1.9,1.78,1.6)*box(q,vec2(-.55,.05),vec2(.75,.55),w)*up;
  e+=vec3(.8,.92,1.1)*box(q,vec2(1.45,-.3),vec2(.3,1.2),w)*up;
  e+=vec3(.75,.55,.36)*box(vec2(r.x,r.y),vec2(-.2,.14),vec2(.8,.05),.04+a*.5)*smoothstep(.1,.7,r.z)*.7;
  return e;
}
float shadow(vec3 n){
  vec3 s=S.xyz/S.w*.5+.5;if(any(lessThan(s,vec3(0)))||any(greaterThan(s,vec3(1))))return 1.;
  float b=.0009+.0016*(1.-max(dot(n,light),0.)),v=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)v+=texture(sm,vec3(s.xy+vec2(i,j)*1.3/${SM}.,s.z-b));
  return v/9.;
}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P),c=col;float r=rough;
  if(!gl_FrontFacing&&kind!=1)n=-n;
  if(kind==1){
    float g=ns(vec2(P.x*.045,P.z*.55+ns(P.xz*.05)*5.)),f=ns(vec2(P.x*.35,P.z*7.));
    c*=.62+.62*g;c*=.86+.22*f;
  }
  if(kind==2){float k=ns(vec2(Q.x*26.,1.));r+=.10*k;n=normalize(n+vec3((k-.5)*.09,0.,0.));}
  if(kind==3){float k=ns(Q.xz*vec2(3.,30.));r+=.12*k;}
  float sh=shadow(n),nl=max(dot(n,light),0.),nv=max(dot(n,v),0.);
  vec3 h=normalize(light+v);
  float a=r*r+.002,d=max(dot(n,h),0.);float D=a*a/(3.14159*pow(d*d*(a*a-1.)+1.,2.));
  vec3 f0=mix(vec3(.04),c,metal),fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-r*.7);
  float ao=mix(.68,1.,smoothstep(1.5,11.,P.y))*mix(.75,1.,.5+.5*n.y);
  if(kind==1){
    vec2 q=abs(P.xz-vec2(-3.,1.))-vec2(31.,25.);float e=length(max(q,0.));ao=.32+.68*smoothstep(0.,16.,e);
  }
  vec3 dif=c*(1.-metal)*(nl*sh*1.55+ao*mix(vec3(.13,.105,.085),vec3(.36,.33,.31),.5+.5*n.y));
  vec3 re=reflect(-v,n);
  vec3 spec=fr*(env(re,r)*ao*mix(.62,1.,sh)+min(D,14.)*nl*sh*.42*vec3(1.05,1.,.92));
  vec3 x=dif+spec+col*glow;
  if(kind==1)x*=1.-.86*smoothstep(38.,150.,length((P.xz-vec2(-2.,0.))*vec2(.8,1.)));
  x=x/(1.+.22*x);x=pow(x,vec3(1./2.2));
  o=vec4(x,1.);
}`;
const SV = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m;${BEND}
void main(){vec3 a=p,b=n;warp(a,b);gl_Position=vp*m*vec4(a,1.);}`;
const SF = `#version 300 es
precision mediump float;void main(){}`;

type U = Record<string, WebGLUniformLocation | null>;
export class MetalGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly main: WebGLProgram;
  private readonly depth: WebGLProgram;
  private mu: U = {};
  private du: U = {};
  private readonly meshes = new Map<string, { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }>();
  private readonly tex: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;
  private readonly lm = mul(
    ortho(52, 46, 10, 220),
    look([LIGHT[0] * 110 - 2, LIGHT[1] * 110 + 4, LIGHT[2] * 110], [-2, 4, 0]),
  );

  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: false, antialias: true });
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
  }
  async init(): Promise<void> {
    const { gl } = this,
      find = (p: WebGLProgram, s: string): U =>
        Object.fromEntries(s.split(' ').map((n) => [n, gl.getUniformLocation(p, n)]));
    await Promise.all([programReady(gl, this.main), programReady(gl, this.depth)]);
    this.mu = find(this.main, 'vp m lm bend eye col light metal rough glow kind sm');
    this.du = find(this.depth, 'vp m bend');
  }
  mesh(id: string, s: Solid): void {
    const { gl } = this;
    const old = this.meshes.get(id);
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
    for (const p of parts) if (p.mat.kind !== 1) this.one(p, du);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0.13, 0.09, 0.065, 1);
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
      this.one(p, mu);
    }
    gl.bindVertexArray(null);
  }
  private one(p: Part, u: U): void {
    const { gl } = this,
      m = this.meshes.get(p.mesh);
    if (!m) return;
    gl.uniformMatrix4fv(u.m, false, p.at);
    const b = p.bend ?? [0, 0, 0];
    gl.uniform3f(u.bend, b[0], b[1], b[2]);
    gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
}
