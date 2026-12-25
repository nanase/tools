/** 楽器の立体を WebGL2 で描く。影の地図を 1 枚作ってから、板の曲がりと材質を付けて描く */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { ident, look, type M4, mul, norm, ortho, type P3, type Solid } from './solid';

export interface Mat {
  c: P3;
  metal: number;
  rough: number;
  /** 1 は板の木目、2 は磨いた金属の板、3 は共鳴管、4 は木の台。省くと無地 */
  kind?: number;
  glow?: number;
}
export interface Part {
  mesh: string;
  mat: Mat;
  at: M4;
  /** 板のたわみ（長さの向きに 17 点 [mm]）と、板の長さの半分 */
  bend?: Float32Array;
  half?: number;
  /** 木目をずらす種 */
  seed?: number;
}
/** 図の地の色 */
const BG = [0.146, 0.16, 0.177];
const LIGHT = norm([-0.42, 0.86, 0.38]);
/** 影の地図の一辺 [画素] */
const SM = 2048;
const BEND = `uniform float bw[17];uniform float half_;
void warp(inout vec3 p,inout vec3 n){
  if(half_>0.){float s=clamp((p.z/half_+1.)*8.,0.,15.999);int i=int(s);float a=bw[i],b=bw[i+1];
    p.y+=mix(a,b,s-float(i));n=normalize(vec3(n.x,n.y,n.z-n.y*(b-a)*8./half_));}
}`;
const V = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m,lm;${BEND}
out vec3 P,N,Q;out vec4 S;
void main(){vec3 a=p,b=n;warp(a,b);Q=a;vec4 w=m*vec4(a,1.);P=w.xyz;N=mat3(m)*b;S=lm*w;gl_Position=vp*w;}`;
const F = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,Q;in vec4 S;out vec4 o;
uniform vec3 eye,col,light;uniform float metal,rough,glow,seed;uniform int kind;uniform vec3 bg;uniform sampler2DShadow sm;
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
  float b=.0011+.0018*(1.-max(dot(n,light),0.)),v=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)v+=texture(sm,vec3(s.xy+vec2(i,j)*1.3/${SM}.,s.z-b));
  return v/9.;
}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P),c=col;float r=rough;
  if(!gl_FrontFacing&&kind!=1)n=-n;
  if(kind==1){ /* 叩く板の木目 */
    vec3 q=vec3(Q.x+seed*37.,Q.y,Q.z+seed*211.);
    float g=ns(vec2(q.x*.16+ns(q.xz*vec2(.02,.006))*3.+q.y*.1,q.z*.006)),f=ns(vec2(q.x*1.1+q.y*.6,q.z*.035)),k=ns(vec2(q.x*2.6+q.y,q.z*.11));
    c*=.55+.75*g;c*=.80+.32*f;c*=mix(1.,.62,smoothstep(.62,.9,k));r+=.12*f;
  }
  if(kind==2){float k=ns(vec2(Q.x*3.,Q.z*.05+seed));r+=.10*k;n=normalize(n+vec3((k-.5)*.05,0.,0.));}
  if(kind==3){float k=ns(vec2(atan(N.z,N.x)*30.,Q.y*.02));r+=.10*k;}
  if(kind==4){float g=ns(vec2(P.x*.004,P.z*.07+ns(P.xz*.01)*4.));c*=.7+.5*g;}
  float sh=shadow(n),nl=max(dot(n,light),0.),nv=max(dot(n,v),0.);
  vec3 h=normalize(light+v);
  float a=r*r+.002,d=max(dot(n,h),0.);float D=a*a/(3.14159*pow(d*d*(a*a-1.)+1.,2.));
  vec3 f0=mix(vec3(.04),c,metal),fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-r*.7);
  float ao=mix(.42,1.,smoothstep(-160.,0.,P.y))*mix(.72,1.,.5+.5*n.y);
  if(kind==3)ao=.95;
  vec3 dif=c*(1.-metal)*(nl*sh*1.55+ao*mix(vec3(.13,.105,.085),vec3(.36,.33,.31),.5+.5*n.y));
  vec3 re=reflect(-v,n);vec3 lamp=vec3(0.);
  if(kind==2){vec2 q=re.xz/max(.12,re.y+.35);lamp=c*(vec3(.14)+vec3(.82,.79,.72)*box(q,vec2(-.12,-1.05),vec2(.13,.7),.2)*step(.2,n.y));}
  if(kind==3){float q=max(n.z,0.);dif+=c*(.10+.42*pow(q,1.6)+.5*smoothstep(.55,.62,n.x*.8+n.z*.45)*smoothstep(.82,.70,n.x*.8+n.z*.45));}
  vec3 spec=fr*(env(re,r)*ao*mix(.62,1.,sh)+min(D,14.)*nl*sh*.42*vec3(1.05,1.,.92));
  vec3 x=dif+spec+lamp*mix(.5,1.,sh)+col*glow;
  x=mix(x,bg,smoothstep(-210.,-560.,P.y));x=x/(1.+.22*x);x=pow(x,vec3(1./2.2));
  o=vec4(x,1.);
}`;
const SV = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 vp,m;${BEND}
void main(){vec3 a=p,b=n;warp(a,b);gl_Position=vp*m*vec4(a,1.);}`;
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
  private lm: M4 = ident();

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
    this.mu = find(this.main, 'vp m lm bw half_ eye col light metal rough glow kind sm seed bg');
    this.du = find(this.depth, 'vp m bw half_');
  }
  /** 影の地図に入れる範囲。w は左右の半分、d は手前と奥の半分 [mm] */
  shade(w: number, d: number): void {
    this.lm = mul(
      ortho(w, d, 100, 4000),
      look([LIGHT[0] * 2000, LIGHT[1] * 2000 - 100, LIGHT[2] * 2000], [0, -100, 0]),
    );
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
    gl.clearColor(BG[0], BG[1], BG[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main);
    gl.uniformMatrix4fv(mu.vp, false, vp);
    gl.uniformMatrix4fv(mu.lm, false, this.lm);
    gl.uniform3f(mu.eye, eye[0], eye[1], eye[2]);
    gl.uniform3f(mu.bg, 0.014, 0.017, 0.021);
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
    gl.uniform1f(u.half_, p.bend ? (p.half ?? 0) : 0);
    if (p.bend) gl.uniform1fv(u.bw, p.bend);
    gl.bindVertexArray(m.vao);
    gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
}
