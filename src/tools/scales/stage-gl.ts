/** 階段の立体を WebGL2 で描く。影は、光の向きから見た深さの絵で付ける */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { nowS } from '@lib/num/clock';
import { look, type M4, mul, norm, ortho, type P3, type Solid } from './solid';

export interface Mat {
  c: P3;
  rough: number;
  /** 1 は木、2 は遠くほど薄くなる床 */
  kind?: 1 | 2;
}
export interface Part {
  mesh: string;
  mat: Mat;
  at: M4;
  /** 自分で光る強さ */
  glow?: number;
  /** 木目をずらす量 */
  seed?: number;
}
const LIGHT = norm([-0.46, 0.8, 0.52]);
/** 影の絵の大きさ [px] */
const SM = 1536;
const V = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m,lm;
out vec3 P,N,Q;out vec4 S;
void main(){Q=p;vec4 w=m*vec4(p,1.);P=w.xyz;N=mat3(m)*n;S=lm*w;gl_Position=vp*w;}`;
const F = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,Q;in vec4 S;out vec4 o;
uniform vec3 eye,col,light;uniform float rough,glow,seed;uniform int kind;uniform sampler2DShadow sm;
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
  if(kind==1){
    vec3 q=vec3(Q.x+seed*37.,Q.y,Q.z+seed*211.);
    float g=ns(vec2(q.x*.16+ns(q.xz*vec2(.02,.006))*3.+q.y*.1,q.z*.006)),f=ns(vec2(q.x*1.1+q.y*.6,q.z*.035)),k=ns(vec2(q.x*2.6+q.y,q.z*.11));
    c*=.55+.75*g;c*=.80+.32*f;c*=mix(1.,.62,smoothstep(.62,.9,k));r+=.12*f;
  }
  float sh=shadow(n),nl=max(dot(n,light),0.),nv=max(dot(n,v),0.);
  vec3 h=normalize(light+v);
  float a=r*r+.002,d=max(dot(n,h),0.),D=a*a/(3.14159*pow(d*d*(a*a-1.)+1.,2.));
  vec3 fr=vec3(.04)+.96*pow(1.-nv,5.)*(1.-r*.7);
  float ao=mix(.72,1.,.5+.5*n.y);
  vec3 dif=c*(nl*sh*1.55+ao*mix(vec3(.13,.105,.085),vec3(.36,.33,.31),.5+.5*n.y));
  vec3 spec=fr*(env(reflect(-v,n),r)*ao*mix(.62,1.,sh)+min(D,14.)*nl*sh*.42*vec3(1.05,1.,.92));
  vec3 x=dif+spec+col*glow;
  float al=1.;if(kind==2)al=1.-smoothstep(560.,1150.,length(P.xz*vec2(.8,1.)));
  x=x/(1.+.22*x);x=pow(x,vec3(1./2.2));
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
  private readonly meshes = new Map<string, { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }>();
  private readonly tex: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;
  private readonly lm = mul(
    ortho(720, 620, 100, 4000),
    look([LIGHT[0] * 2000, LIGHT[1] * 2000 - 100, LIGHT[2] * 2000], [0, -100, 0]),
  );
  /** 前の 1 枚の終わりを知らせるフェンスと、描き始めた時刻 */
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
    this.mu = find(this.main, 'vp m lm eye col light rough glow kind sm seed');
    this.du = find(this.depth, 'vp m');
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
  /** 前の 1 枚が終わっていれば true。終わる前に次を積むと、GPU のない環境でページの応答が止まる */
  free(): boolean {
    const { gl, fence } = this;
    if (!fence) return true;
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(fence);
    this.fence = null;
    this.slow = nowS() - this.from > 0.09 ? this.slow + 1 : 0;
    if (this.slow >= 2 && this.scale > 0.5) {
      this.scale = Math.max(0.5, this.scale * 0.7);
      this.slow = 0;
    }
    return true;
  }
  draw(vp: M4, eye: P3, parts: readonly Part[], w: number, h: number, dpr: number): void {
    const { gl, mu, du } = this;
    this.from = nowS();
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
    gl.uniform3f(mu.eye, ...eye);
    gl.uniform3f(mu.light, ...LIGHT);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(mu.sm, 0);
    for (const p of parts) {
      gl.uniform3f(mu.col, ...p.mat.c);
      gl.uniform1f(mu.rough, p.mat.rough);
      gl.uniform1i(mu.kind, p.mat.kind ?? 0);
      gl.uniform1f(mu.glow, p.glow ?? 0);
      gl.uniform1f(mu.seed, p.seed ?? 0);
      this.one(p, mu);
    }
    gl.bindVertexArray(null);
    this.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }
  private one(p: Part, u: U): void {
    const m = this.meshes.get(p.mesh);
    if (!m) return;
    this.gl.uniformMatrix4fv(u.m, false, p.at);
    this.gl.bindVertexArray(m.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, m.n);
  }
}
