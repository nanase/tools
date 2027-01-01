/** ドラムセットを WebGL2 で描く。動かない部品は材質ごとに 1 つの形にまとめ、太鼓の膜とシンバルだけ揺れるたびに形を書き替える */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { look, type M4, mul, norm, ortho, type P3, type Solid } from '@lib/gfx/solid';
import { type Disc, INDEX, STRIDE } from './disc';

export interface Mat {
  c: P3;
  metal: number;
  rough: number;
  /** 0 は無地、1 は塗装した胴、2 はめっきした金属、3 は膜、4 はシンバル、5 は木、6 は床 */
  kind: number;
}
export interface Part {
  mesh: string;
  mat: Mat;
  at: M4;
  /** 膜の、色を暗くする輪の半径 [mm] */
  ring?: number;
}
const LIGHT = norm([-0.38, 0.9, 0.42]);
/** 背景の色 */
const BACK: P3 = [0.118, 0.13, 0.145];
/** 床の形の名前。影を落とさない */
export const GROUND = 'ground';
/** シャドウマップの一辺 [画素] */
const SM = 2048;
const V = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in float d;
uniform mat4 vp,m,lm;out vec3 P,N,Q;out vec4 S;out float D;
void main(){vec4 w=m*vec4(p,1.);P=w.xyz;Q=p;D=d;N=mat3(m)*n;S=lm*w;gl_Position=vp*w;}`;
const F = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,Q;in vec4 S;in float D;out vec4 o;
uniform vec3 eye,col,light,back;uniform float mark,metal,rough,wave;uniform int kind;uniform mat4 m;uniform sampler2DShadow sm;
float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float box(vec2 q,vec2 c,vec2 s,float w){vec2 d=abs(q-c)-s;return smoothstep(w,-w,max(d.x,d.y));}
vec3 env(vec3 r,float a){
  float w=.05+a*.9;
  vec3 e=mix(vec3(.13,.115,.105),vec3(.40,.42,.46),smoothstep(-.4-a,.9+a,r.y));
  vec2 q=r.xz/max(.12,r.y+.35);float up=smoothstep(-.1-a*.5,.25+a*.3,r.y);
  e+=vec3(2.1,1.95,1.7)*box(q,vec2(-.5,.1),vec2(.7,.42),w)*up;
  e+=vec3(.7,.9,1.2)*box(q,vec2(1.5,-.3),vec2(.28,1.2),w)*up;
  e+=vec3(.9,.5,.28)*box(vec2(r.x,r.y),vec2(.3,.1),vec2(.7,.05),.05+a*.5)*smoothstep(.1,.7,-r.z)*.8;
  return e;}
float shadow(vec3 n){vec3 s=S.xyz/S.w*.5+.5;if(any(lessThan(s,vec3(0)))||any(greaterThan(s,vec3(1))))return 1.;
  float b=.0012+.002*(1.-max(dot(n,light),0.)),v=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)v+=texture(sm,vec3(s.xy+vec2(i,j)*1.6/${SM}.,s.z-b));return v/9.;}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P),c=col;float r=rough;if(dot(n,v)<0.)n=-n;
  float sh=shadow(n),nl=max(dot(n,light),0.),nv=max(dot(n,v),0.);vec3 h=normalize(light+v);
  if(kind==1){float g=ns(vec2(atan(Q.z,Q.x)*60.,Q.y*.03));c*=.8+.35*g;}
  if(kind==3){float R=length(Q.xz);float g=ns(Q.xz*.6)*.5+ns(Q.xz*1.7)*.5;c*=.93+.09*g;c*=mix(.86,1.,smoothstep(0.,40.,abs(R-mark)));}
  if(kind==5){float g=ns(vec2(Q.x*.5,Q.y*.02));c*=.75+.4*g;}
  if(kind==6){float g=ns(vec2(P.x*.011,P.z*.0016))*.6+ns(P.xz*vec2(.09,.007))*.4;c*=.8+.4*g;}
  float a=r*r+.002,dh=max(dot(n,h),0.);float Dg=a*a/(3.14159*pow(dh*dh*(a*a-1.)+1.,2.));
  vec3 f0=mix(vec3(.045),c,metal),fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-r*.7);
  float ao=mix(.35,1.,smoothstep(0.,500.,P.y))*mix(.7,1.,.5+.5*n.y);
  vec3 dif=c*(1.-metal)*(nl*sh*1.5+ao*mix(vec3(.10,.09,.09),vec3(.30,.32,.36),.5+.5*n.y));
  vec3 spec=fr*(env(reflect(-v,n),r)*ao*mix(.6,1.,sh)+min(Dg,14.)*nl*sh*.4);
  if(kind==4){ /* 同心円の溝: 明かりが中心から伸びる筋になる */
    float R=length(Q.xz);vec3 rad=normalize(mat3(m)*vec3(Q.x,0.,Q.z)+1e-5),t=normalize(cross(n,rad));
    float gr=ns(vec2(R*1.3,3.))*.6+ns(vec2(R*.35,9.))*.4;
    float th=dot(t,h),k=pow(max(0.,1.-th*th),90.),th2=dot(t,normalize(normalize(vec3(.75,.6,-.35))+v)),k2=pow(max(0.,1.-th2*th2),60.);
    vec3 e=env(reflect(-v,n),.55);
    spec=c*(e*.62*ao+(1.35*k*sh)*vec3(1.1,1.,.86)*(.7+.6*gr)+.55*k2*vec3(.72,.85,1.05)*(.7+.6*gr))*mix(.78,1.08,gr);dif=c*.05*ao;
  }
  vec3 x=dif+spec;
  /* 揺れの色: 手前へ出た所は暖かく、へこんだ所は青く */
  if(wave>0.){float q=clamp(D*wave,-1.,1.);vec3 wc=q>0.?vec3(1.,.42,.12):vec3(.12,.5,1.);x=mix(x,wc*(.35+.65*dot(x,vec3(.33))),min(.78,wave>.2?pow(abs(q),.6)*.85:abs(q)*.9));}
  x=pow(x/(1.+.22*x),vec3(1./2.2));
  /* 床は、セットから離れるほど背景の色に近づけ、端を見せない */
  if(kind==6)x=mix(x,back,smoothstep(500.,1700.,length(P.xz-vec2(0.,120.))));
  o=vec4(x,1.);
}`;
const SV = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 vp,m;void main(){gl_Position=vp*m*vec4(p,1.);}`;
const SF = `#version 300 es
precision mediump float;void main(){}`;

type U = Record<string, WebGLUniformLocation | null>;
interface Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
  /** 頂点の番号で描く面（膜とシンバル） */
  face: boolean;
}
export class StageGL {
  private gl!: WebGL2RenderingContext;
  private main!: WebGLProgram;
  private depth!: WebGLProgram;
  private mu: U = {};
  private du: U = {};
  private readonly meshes = new Map<string, Mesh>();
  private fbo!: WebGLFramebuffer;
  private tex!: WebGLTexture;
  private readonly lm: M4 = mul(
    ortho(1150, 1050, 100, 6000),
    look([LIGHT[0] * 3000, LIGHT[1] * 3000 + 400, LIGHT[2] * 3000], [0, 400, 0]),
  );

  constructor(private readonly cv: HTMLCanvasElement) {}
  /** WebGL2 を準備する。使えなければ例外にする */
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { antialias: true, alpha: false });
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
    await Promise.all([programReady(gl, this.main), programReady(gl, this.depth)]);
    const find = (p: WebGLProgram, s: string): U =>
      Object.fromEntries(s.split(' ').map((n) => [n, gl.getUniformLocation(p, n)]));
    this.mu = find(this.main, 'vp m lm eye col light back mark metal rough wave kind sm');
    this.du = find(this.depth, 'vp m');
  }

  /** 頂点の数の並びを GPU に置き、[場所, 個数, 始まり] の属性をつなぐ */
  private store(
    id: string,
    data: Float32Array<ArrayBuffer>,
    stride: number,
    attrs: readonly (readonly [number, number, number])[],
    index?: Uint32Array<ArrayBuffer>,
  ): void {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, index ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    for (const [i, n, o] of attrs) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4);
    }
    if (index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    this.meshes.set(id, { vao, buf, n: index?.length ?? data.length / stride, face: !!index });
  }
  solid(id: string, s: Solid): void {
    this.store(id, new Float32Array(s.d), 6, [
      [0, 3, 0],
      [1, 3, 3],
    ]);
  }
  /** 膜とシンバルの面。2 回目からは形だけを書き替える */
  disc(id: string, d: Disc): void {
    const { gl } = this,
      had = this.meshes.get(id);
    if (had) {
      gl.bindBuffer(gl.ARRAY_BUFFER, had.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.data);
      return;
    }
    this.store(
      id,
      d.data,
      STRIDE,
      [
        [0, 3, 0],
        [1, 3, 3],
        [2, 1, 6],
      ],
      INDEX,
    );
  }

  /** tint は、面の揺れの色の濃さ [1/mm] */
  draw(vp: M4, eye: P3, parts: readonly Part[], tint: number, w: number, h: number, dpr: number): void {
    const { gl, mu, du, cv } = this;
    resizeCanvas(cv, w, h, dpr);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, SM, SM);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth);
    gl.uniformMatrix4fv(du.vp, false, this.lm);
    for (const p of parts) if (p.mesh !== GROUND) this.one(p, du);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(BACK[0], BACK[1], BACK[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main);
    gl.uniformMatrix4fv(mu.vp, false, vp);
    gl.uniformMatrix4fv(mu.lm, false, this.lm);
    gl.uniform3f(mu.eye, eye[0], eye[1], eye[2]);
    gl.uniform3f(mu.light, LIGHT[0], LIGHT[1], LIGHT[2]);
    gl.uniform3f(mu.back, BACK[0], BACK[1], BACK[2]);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(mu.sm, 0);
    for (const p of parts) {
      const { c, metal, rough, kind } = p.mat;
      gl.uniform3f(mu.col, c[0], c[1], c[2]);
      gl.uniform1f(mu.metal, metal);
      gl.uniform1f(mu.rough, rough);
      gl.uniform1i(mu.kind, kind);
      gl.uniform1f(mu.mark, p.ring ?? 0);
      gl.uniform1f(mu.wave, kind === 3 || kind === 4 ? tint : 0);
      this.one(p, mu);
    }
    gl.bindVertexArray(null);
  }
  private one(p: Part, u: U): void {
    const { gl } = this,
      m = this.meshes.get(p.mesh);
    if (!m) return;
    gl.uniformMatrix4fv(u.m, false, p.at);
    gl.bindVertexArray(m.vao);
    if (m.face) gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0);
    else {
      gl.vertexAttrib1f(2, 0);
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
  }
}
