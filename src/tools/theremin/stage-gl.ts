/** 楽器と手の立体を WebGL2 で描く。影の深度を 1 枚描いてから、材質ごとの照り返しを付けて描く */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { look, type M4, mul, norm, ortho, type P3, type Solid } from './solid';

export interface Mat {
  c: P3;
  metal: number;
  rough: number;
  /** 1 は木、2 は肌、3 は磨いた金属の棒、4 は上着（ひじの側を透かして消す） */
  kind?: number;
}
export interface Part {
  mesh: string;
  mat: Mat;
  at: M4;
  /** 木目をずらす種 */
  seed?: number;
}
const LIGHT = norm([0.42, 0.84, -0.3]);
const SM = 1536;
const V = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m,lm;
out vec3 P,N,Q;out vec4 S;
void main(){Q=p;vec4 w=m*vec4(p,1.);P=w.xyz;N=mat3(m)*n;S=lm*w;gl_Position=vp*w;}`;
const F = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,Q;in vec4 S;out vec4 o;
uniform vec3 eye,col,light;uniform float metal,rough,seed;uniform int kind;uniform sampler2DShadow sm;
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
  float b=.0016+.0026*(1.-max(dot(n,light),0.)),v=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)v+=texture(sm,vec3(s.xy+vec2(i,j)*.9/${SM}.,s.z-b));
  return v/9.;
}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P),c=col;float r=rough;
  if(!gl_FrontFacing&&kind!=1)n=-n;
  if(kind==1){ /* 木目 */
    vec3 q=vec3(Q.x+seed*37.,Q.y,Q.z+seed*211.);
    float g=ns(vec2(q.x*.16+ns(q.xz*vec2(.02,.006))*3.+q.y*.1,q.z*.006)),f=ns(vec2(q.x*1.1+q.y*.6,q.z*.035)),k=ns(vec2(q.x*2.6+q.y,q.z*.11));
    c*=.55+.75*g;c*=.80+.32*f;c*=mix(1.,.62,smoothstep(.62,.9,k));r+=.12*f;
  }
  float sh=shadow(n),nl=max(dot(n,light),0.),nv=max(dot(n,v),0.);
  vec3 h=normalize(light+v);
  float a=r*r+.002,d=max(dot(n,h),0.);float D=a*a/(3.14159*pow(d*d*(a*a-1.)+1.,2.));
  vec3 f0=mix(vec3(.04),c,metal),fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-r*.7);
  float ao=mix(.42,1.,smoothstep(-900.,-100.,P.y))*mix(.72,1.,.5+.5*n.y);
  vec3 dif=c*(1.-metal)*(nl*sh*1.55+ao*mix(vec3(.13,.105,.085),vec3(.36,.33,.31),.5+.5*n.y));
  vec3 re=reflect(-v,n);vec3 lamp=vec3(0.);
  if(kind==2){float w=clamp((dot(n,light)+.45)/1.45,0.,1.);dif=c*(vec3(1.25,1.16,1.1)*w*mix(.45,1.,sh)+vec3(.30,.26,.26)*(.6+.4*n.y)+vec3(.34,.12,.07)*pow(1.-nv,2.2));}
  if(kind==3){float q=dot(n,normalize(cross(vec3(0,1,0),v)));lamp=c*(vec3(.20)+vec3(.95,.93,.88)*exp(-pow((q+.35)*4.,2.))+vec3(.30,.34,.40)*exp(-pow((q-.7)*6.,2.)));}
  vec3 spec=fr*(env(re,r)*ao*mix(.62,1.,sh)+min(D,14.)*nl*sh*.42*vec3(1.05,1.,.92));
  vec3 x=dif+spec+lamp*mix(.5,1.,sh);
  float al=1.-smoothstep(-260.,-620.,P.y);if(kind==4)al*=1.-smoothstep(190.,392.,Q.z);x=x/(1.+.22*x);x=pow(x,vec3(1./2.2));
  o=vec4(x*al,al);
}`;
const SV = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 vp,m;
void main(){gl_Position=vp*m*vec4(p,1.);}`;
const SF = `#version 300 es
precision mediump float;void main(){}`;

type U = Record<string, WebGLUniformLocation | null>;
export class StageGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly main: WebGLProgram;
  private readonly depth: WebGLProgram;
  private mu: U = {};
  private du: U = {};
  private readonly meshes = new Map<string, { vao: WebGLVertexArrayObject; n: number }>();
  private readonly tex: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;
  private readonly lm = mul(
    ortho(1000, 620, 100, 4000),
    look([LIGHT[0] * 2000, LIGHT[1] * 2000 - 100, LIGHT[2] * 2000], [0, -100, 0]),
  );

  /** 前の 1 枚の終わりを知らせるオブジェクトと、描き始めた時刻 */
  private fence: WebGLSync | null = null;
  private from = 0;
  private slow = 0;
  /** 解像度の倍率。1 枚に時間がかかる環境（GPU なしなど）では下げる */
  private scale = 1;

  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: true, antialias: true });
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
    this.mu = find(this.main, 'vp m lm eye col light metal rough kind sm seed');
    this.du = find(this.depth, 'vp m');
  }
  mesh(id: string, s: Solid): void {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.d), gl.STATIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
    }
    gl.bindVertexArray(null);
    this.meshes.set(id, { vao, n: s.d.length / 6 });
  }
  /** 前の 1 枚が終わっていれば true。終わる前に次を積むと、GPU のない環境でページの応答が止まる */
  free(): boolean {
    const { gl, fence } = this;
    if (!fence) return true;
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(fence);
    this.fence = null;
    this.slow = performance.now() - this.from > 90 ? this.slow + 1 : 0;
    if (this.slow >= 2 && this.scale > 0.5) {
      this.scale = Math.max(0.5, this.scale * 0.7);
      this.slow = 0;
    }
    return true;
  }
  draw(vp: M4, eye: P3, parts: readonly Part[], w: number, h: number, dpr: number): void {
    const { gl, mu, du } = this;
    this.from = performance.now();
    resizeCanvas(this.cv, w, h, dpr * this.scale);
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
      const { c, metal, rough, kind } = p.mat;
      gl.uniform3f(mu.col, c[0], c[1], c[2]);
      gl.uniform1f(mu.metal, metal);
      gl.uniform1f(mu.rough, rough);
      gl.uniform1i(mu.kind, kind ?? 0);
      gl.uniform1f(mu.seed, p.seed ?? 0);
      this.one(p, mu);
    }
    gl.bindVertexArray(null);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }
  private one(p: Part, u: U): void {
    const { gl } = this,
      m = this.meshes.get(p.mesh);
    if (!m) return;
    gl.uniformMatrix4fv(u.m, false, p.at);
    gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
}
