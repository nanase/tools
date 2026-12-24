/**
 * 笛の立体（WebGL2）。形は距離関数で描く。
 * 形・指・大きさが変わったときだけ 1 枚目（色と、管の内側かどうか・x）を描き直し、毎フレームは圧力の色を重ねるだけにする
 */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Body, Open } from './bore';
import { boreR, outerR, RINGS, WINDOW, X0, X1 } from './shape';

export interface View {
  /** 図の中央に置く点 [mm] と、1 mm の長さ [CSS px] */
  cx: number;
  cy: number;
  s: number;
  /** 上から見下ろす角 [rad] */
  el: number;
  /** 切り取る扇の角 [rad]（手前が 0、孔の側が π/2） */
  cut: readonly [number, number];
}
/** 笛の座標 [mm] → 幅 w・高さ h の図の位置 [CSS px] */
export function project(v: View, w: number, h: number, x: number, y: number, z: number): [number, number] {
  const up = (y - v.cy) * Math.cos(v.el) - z * Math.sin(v.el);
  return [w / 2 + (x - v.cx) * v.s, h / 2 - up * v.s];
}
/** 管の中の圧力の色 */
export interface Air {
  /** 窓から先まで 200 点の圧力の振れ方（−1〜1） */
  p: Float32Array;
  /** 掛ける量（−1〜1） */
  k: number;
}
/** 圧力の色（高い・低い・揺れなし）。凡例の色は style.css の .rc-key */
const HIGH = [0.98, 0.52, 0.16],
  LOW = [0.16, 0.5, 0.9],
  REST = [0.93, 0.92, 0.88];
/** 圧力の点の数と、断面の表の長さ */
const POINTS = 200,
  PROFILE = 1376;
const VS = `#version 300 es
in vec2 a;out vec2 q;void main(){q=a*.5+.5;gl_Position=vec4(a,0,1);}`;
/** 1 枚目。solid が笛（外側から管・息の通り道・窓・エッジの斜面・孔・唇の当たる所を抜く）、wedge が切り取り、fingers が指 */
const SHAPE = `#version 300 es
precision highp float;precision highp sampler2D;
in vec2 q;layout(location=0)out vec4 oC;layout(location=1)out vec4 oA;
uniform vec2 uRes;uniform vec3 uC;uniform float uS;uniform mat3 uM;uniform vec2 uCut;uniform sampler2D uP;uniform vec4 uH[10];uniform vec4 uF[8];uniform float uFing;
const float X0=float(${X0}),X1=float(${X1}),uW=${WINDOW};
vec2 prof(float x){float k=clamp((x-X0)/(X1-X0),0.,1.)*${PROFILE - 1}.;int i=int(k);return mix(texelFetch(uP,ivec2(i,0),0).xy,texelFetch(uP,ivec2(min(i+1,${PROFILE - 1}),0),0).xy,k-float(i));}
float hsh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hsh(i),hsh(i+vec3(1,0,0)),f.x),mix(hsh(i+vec3(0,1,0)),hsh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hsh(i+vec3(0,0,1)),hsh(i+vec3(1,0,1)),f.x),mix(hsh(i+vec3(0,1,1)),hsh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float box(vec3 p,vec3 b){vec3 d=abs(p)-b;return min(max(d.x,max(d.y,d.z)),0.)+length(max(d,0.));}
/* 笛: 外側から、管・吹き込み口・窓・エッジの斜面・孔・唇の当たる所を抜く */
float solid(vec3 p){
  float x=clamp(p.x,X0,X1);vec2 pr=prof(x);float r=length(p.yz);
  float d=max((r-pr.x)*.86,max(-53.5-p.x,p.x-287.6));
  /* 唇の当たる所 */
  if(p.x<0.){float t=clamp((-8.-p.x)/44.,0.,1.);d=max(d,(-13.+14.5*pow(t,1.5)-p.y)*.8);}
  /* 管。x<0 は木の栓 */
  float bore=p.x<0.?max(r-7.,-p.x):r-pr.y;
  d=max(d,-bore);
  if(p.x>-60.&&p.x<30.){
    d=max(d,-box(p-vec3(-28.,7.,0),vec3(29.,.5,5.3)));
    d=max(d,-box(p-vec3(uW*.5,14.5,0),vec3(uW*.5,8.,5.)));
    float ramp=max(max(7.02+(p.x-uW)*.31-p.y,abs(p.z)-5.),max(-p.x+.5,p.x-27.));
    d=max(d,-ramp);
  }
  for(int i=0;i<10;i++){vec4 h=uH[i];if(abs(p.x-h.x)<9.){float s=i==0?-1.:1.;vec2 c=vec2(p.x-h.x,p.z-h.z);float hr=length(c)-h.y;d=max(d,-max(hr,-s*p.y));
    /* 孔の縁の丸み */
    d=max(d,-(length(vec3(c.x,(p.y*s-pr.x-1.1)*1.3,c.y))-h.y-.75)*.8);}}
  return d;
}
float wedge(vec3 p){return max(-(p.y*cos(uCut.x)-p.z*sin(uCut.x)),p.y*cos(uCut.y)-p.z*sin(uCut.y));}
float map(vec3 p){float d=solid(p);if(uCut.y>uCut.x)d=max(d,-wedge(p));return d;}
/* 指先: uF = x, 浮き具合, 向き(1 奥から・-1 手前から・0 親指)。返す値は距離・番号＋付け根までの割合・爪 */
vec3 fingers(vec3 p){vec3 m=vec3(1e3,0,0);for(int i=0;i<8;i++){vec4 f=uF[i];if(abs(p.x-f.x)>15.)continue;float up=i==0?-1.:1.;float R=prof(f.x).x;
  vec3 dir=i==0?normalize(vec3(-.22,-.42,-.88)):normalize(vec3(f.z>0.?.05:-.05,f.z>0.?.34:.04,-f.z));
  vec3 nr=normalize(vec3(0,up,0)-dir*dot(vec3(0,up,0),dir)),sd=cross(dir,nr);
  vec3 a=vec3(f.x,up*(R+5.2),0)-dir*1.5+dir*f.y*12.+vec3(0,up*f.y*4.,0);
  vec3 l=p-a;vec3 k=vec3(dot(l,sd),dot(l,nr),dot(l,dir));float w=i==4||i==7?6.6:7.4;
  float h=clamp(k.z,0.,34.);float r=w*(1.+.05*smoothstep(4.,16.,h));vec3 e=vec3(k.x,k.y*1.2+.6*(1.-smoothstep(0.,10.,h)),(k.z-h)*.95);
  float d=(length(e)-r)*.84;
  /* 爪: 背側の先に薄い板 */
  float nl=max(max(abs(k.x)-w*.62,abs(k.z-1.2)-5.2),-k.y);nl=max(nl,length(vec2(k.x*1.05,min(k.z-1.,0.)))-w*.66);
  if(d<m.x)m=vec3(d,float(i)+1.+clamp(k.z/40.,0.,.99),smoothstep(.35,-.25,nl));}return m;}
vec3 skin(vec3 n,vec3 V,float nail){vec3 L=normalize(uM*vec3(-.35,.75,.62));float d=clamp(dot(n,L)*.5+.5,0.,1.);vec3 c=mix(vec3(.62,.33,.25),vec3(.95,.74,.62),d);c+=vec3(.16,.05,.03)*pow(1.-clamp(dot(n,V),0.,1.),2.);c=mix(c,c*vec3(1.02,.9,.88)+vec3(.05,.03,.03),nail);c+=(.09+.3*nail)*pow(clamp(dot(reflect(-L,n),V),0.,1.),mix(16.,50.,nail));return c;}
void main(){
  vec2 u=(q-.5)*uRes/uS;vec3 R=uM*vec3(1,0,0),U=uM*vec3(0,1,0),V=uM*vec3(0,0,1);
  vec3 o=uC+R*u.x+U*u.y+V*70.;float px=1./uS;
  float t=30.,mn=1e3;vec3 p;bool hit=false;
  for(int i=0;i<96;i++){p=o-V*t;float d=map(p);mn=min(mn,d);if(d<.012){hit=true;break;}t+=max(d*.9,.012);if(t>112.)break;}
  vec4 col=vec4(0);vec4 air=vec4(0);
  if(hit){
    vec3 n=vec3(0);for(int i=0;i<4;i++){vec3 e=.5773*(2.*vec3((((i+3)>>1)&1),((i>>1)&1),(i&1))-1.);n+=e*map(p+e*.03);}n=normalize(n);
    float r=length(p.yz);vec2 pr=prof(p.x);
    float occ=0.,sc=1.;for(int i=1;i<5;i++){float h=.5*float(i)*float(i);occ+=(h-max(map(p+n*h),0.))*sc/h*.28;sc*=.8;}occ=clamp(1.-occ,0.15,1.);
    bool cutf=uCut.y>uCut.x&&abs(wedge(p))<.05;vec3 L=normalize(uM*vec3(-.4,.8,.62));float df=clamp(dot(n,L),0.,1.);
    float sh=1.;{float s=.6;for(int i=0;i<34;i++){float h=map(p+n*.08+L*s);sh=min(sh,5.*h/s);s+=clamp(h*.7,.16,2.);if(sh<.02||s>26.)break;}sh=clamp(sh,0.,1.);if(cutf)sh=.55+.45*sh;}
    bool inb=p.x>0.02&&r<pr.y+.12&&!cutf;
    bool blk=p.x<.02&&r<7.02&&p.y<6.55;
    float g=ns(vec3(p.x*.05,p.y*1.1,p.z*1.1)),g2=ns(vec3(p.x*.22,p.y*4.2,p.z*4.2)),g3=ns(vec3(p.x*.9,p.y*11.,p.z*11.));
    vec3 wood=mix(vec3(.60,.36,.17),vec3(.79,.56,.32),g*.7+g2*.3);wood*=.93+.12*g3;
    float gl=.45;
    bool ring=${RINGS.map(([a, b]) => `(p.x>${a.toFixed(1)}&&p.x<${b.toFixed(1)})`).join('||')};
    if(ring){wood=vec3(.93,.89,.79)*(.96+.05*g2);gl=.6;}
    if(blk){wood=mix(vec3(.56,.27,.16),vec3(.68,.37,.24),g2);gl=.08;}
    if(cutf&&!blk){float ar=.5+.5*sin(r*5.+g*5.);wood=mix(wood*1.18,wood*1.02,ar*.5)+.05;gl=.05;}
    if(inb){wood*=.62;gl=.12;}
    vec3 H=normalize(L+V);
    vec3 c=wood*(.34*occ+.10*clamp(n.y,0.,1.)*occ+1.02*df*sh);c+=gl*vec3(1.,.96,.9)*pow(clamp(dot(n,H),0.,1.),70.)*sh+gl*.13*pow(clamp(dot(n,H),0.,1.),9.)*sh;
    c+=.10*pow(1.-clamp(dot(n,V),0.,1.),3.)*occ;
    /* 親指でふさいだ裏の孔は、管の中から指の腹が見える */
    if(uFing>0.&&uF[0].y<.15&&p.y<0.&&!cutf&&r>pr.y-.1&&length(p.xz-uH[0].xz)<uH[0].y+.12)c=vec3(.80,.50,.40)*(.8+.3*df);
    col=vec4(pow(clamp(c,0.,1.),vec3(.86)),1.);
    if(inb){float k=clamp((p.x)/287.6,0.,1.)*255.;air=vec4(1.,floor(k)/255.,fract(k),occ*.55+.45*df);}
  }else{col=vec4(0.);}
  /* 指 */
  if(uFing>0.){float tf=20.;vec3 m;bool hf=false;vec3 pf;for(int i=0;i<48;i++){pf=o-V*tf;m=fingers(pf);if(m.x<.03){hf=true;break;}tf+=max(m.x*.95,.05);if(tf>112.)break;}
    if(hf&&(tf<t+.6||!hit)){vec3 n=vec3(0);for(int i=0;i<4;i++){vec3 e=.5773*(2.*vec3((((i+3)>>1)&1),((i>>1)&1),(i&1))-1.);n+=e*fingers(pf+e*.05).x;}n=normalize(n);
      int id=int(m.y)-1;float al=fract(m.y)*40.;bool rh=uF[id].z<0.;float a=(1.-smoothstep(rh?19.5:8.,rh?28.:25.,al))*mix(1.,.0,smoothstep(.7,1.,uF[id].y))*uFing;
      vec3 c=skin(n,V,m.z);col=vec4(mix(col.rgb*col.a,c,a),max(col.a,a));col.rgb/=max(col.a,1e-3);air.x*=1.-a;}}
  oC=vec4(col.rgb*col.a,col.a);oA=air;
}`;
/** 2 枚目。1 枚目に圧力の色を重ねる */
const TINT = `#version 300 es
precision highp float;in vec2 q;out vec4 o;uniform sampler2D uA,uB,uPr;uniform float uK,uOn;uniform vec3 uPos,uNeg,uZero;
void main(){vec4 c=texture(uA,q);ivec2 s=textureSize(uB,0);vec4 b=texelFetch(uB,ivec2(q*vec2(s)),0);
 if(b.x>0.&&uOn>.5){float x=(floor(b.y*255.+.5)+b.z)/255.;float p=texture(uPr,vec2(x,.5)).x*uK;vec3 t=p>0.?mix(uZero,uPos,p):mix(uZero,uNeg,-p);c.rgb=mix(c.rgb,t*(.72+.36*b.w)*c.a,b.x*.93);}
 o=c;}`;

export class RecorderView {
  private g!: WebGL2RenderingContext;
  private shape: WebGLProgram | null = null;
  private tint: WebGLProgram | null = null;
  private readonly locs = new Map<string, WebGLUniformLocation | null>();
  private profile: WebGLTexture | null = null;
  private pressure: WebGLTexture | null = null;
  private fb: WebGLFramebuffer | null = null;
  private layers: WebGLTexture[] = [];
  private w = 0;
  private h = 0;
  private key = '';
  /** 指の浮き具合（0 押さえる〜1 離す） */
  private readonly lift = new Float32Array(8).fill(1);
  /** 指が動いている間は true */
  moving = false;
  ready = false;
  private dead = false;

  constructor(
    readonly cv: HTMLCanvasElement,
    public view: View,
    private readonly fingers: boolean,
  ) {}
  /** 文脈・シェーダ・表を用意する。できるまで draw は何もしない。WebGL2 がなければ例外 */
  async init(): Promise<void> {
    const g = getGL2(this.cv, { alpha: true, premultipliedAlpha: true, antialias: false }),
      ps = [startProgram(g, VS, SHAPE, 'a'), startProgram(g, VS, TINT, 'a')];
    for (const p of ps) await programReady(g, p);
    this.g = g;
    [this.shape, this.tint] = ps;
    bindFullscreenTriangle(g);
    const d = new Float32Array(PROFILE * 2);
    for (let i = 0; i < PROFILE; i++) {
      const x = X0 + ((X1 - X0) * i) / (PROFILE - 1);
      /* 外側の角をわずかに丸める */
      for (let k = -4; k <= 4; k++) d[2 * i] += outerR(x + k * 0.16) / 9;
      d[2 * i + 1] = boreR(x);
    }
    this.profile = this.texture(g.RG32F, PROFILE, 1, g.RG, g.FLOAT, d, g.NEAREST);
    this.pressure = this.texture(g.R16F, POINTS, 1, g.RED, g.FLOAT, new Float32Array(POINTS), g.LINEAR);
    this.w = 0;
    this.locs.clear();
    this.fb = null;
    this.layers = [];
    this.ready = !this.dead;
  }
  /** 描くのをやめる。準備の途中でも、終わったあとに描き始めない */
  stop(): void {
    this.dead = true;
    this.ready = false;
  }
  private texture(
    inner: number,
    w: number,
    h: number,
    format: number,
    type: number,
    data: ArrayBufferView | null,
    filter: number,
  ): WebGLTexture {
    const g = this.g,
      t = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, inner, w, h, 0, format, type, data);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    return t;
  }
  private loc(p: WebGLProgram, k: string): WebGLUniformLocation | null {
    let u = this.locs.get(k);
    if (u === undefined) {
      u = this.g.getUniformLocation(p, k);
      this.locs.set(k, u);
    }
    return u;
  }
  /** 指を、押さえ方に合わせて動かす */
  private move(open: Open, dt: number): void {
    this.moving = false;
    for (let i = 0; i < 8; i++) {
      const half = open[i] > 0.001 && open[i] < 0.9,
        to = open[i] <= 0.001 ? 0 : half ? (i === 0 ? 0.36 : 0.66) : 1,
        d = to - this.lift[i];
      if (!d) continue;
      this.lift[i] = Math.abs(d) < 0.01 ? to : this.lift[i] + d * Math.min(1, dt * 22);
      this.moving = true;
    }
  }
  /** 画素の数をキャンバスの大きさに合わせる。大きさがなければ false */
  private resize(dpr: number): boolean {
    const g = this.g,
      w = Math.round(this.cv.clientWidth * dpr),
      h = Math.round(this.cv.clientHeight * dpr);
    if (!w || !h) return false;
    if (w === this.w && h === this.h) return true;
    this.w = this.cv.width = w;
    this.h = this.cv.height = h;
    for (const t of this.layers) g.deleteTexture(t);
    this.layers = [g.LINEAR, g.NEAREST].map((f) => this.texture(g.RGBA8, w, h, g.RGBA, g.UNSIGNED_BYTE, null, f));
    this.fb ??= g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, this.fb);
    this.layers.forEach((t, i) => {
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0 + i, g.TEXTURE_2D, t, 0);
    });
    this.key = '';
    return true;
  }
  private drawShape(p: WebGLProgram, body: Body, dpr: number): void {
    const g = this.g,
      v = this.view,
      c = Math.cos(v.el),
      s = Math.sin(v.el),
      holes = new Float32Array(40),
      tips = new Float32Array(32);
    let j = 0;
    body.holes.forEach((o, i) => {
      if (i < 6) holes.set([o.x, o.b, 0, 0], 4 * j++);
      /* 6 と 7 は二つ穴 */ else for (const k of [-1, 1]) holes.set([o.x, o.b * 0.66, k * 2.7, 0], 4 * j++);
      tips.set([o.x, this.lift[i], i === 0 ? 0 : i < 4 ? 1 : -1, 0], 4 * i);
    });
    g.useProgram(p);
    g.bindFramebuffer(g.FRAMEBUFFER, this.fb);
    g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1]);
    g.viewport(0, 0, this.w, this.h);
    g.uniform2f(this.loc(p, 'uRes'), this.w / dpr, this.h / dpr);
    g.uniform3f(this.loc(p, 'uC'), v.cx, v.cy, 0);
    g.uniform1f(this.loc(p, 'uS'), v.s);
    g.uniformMatrix3fv(this.loc(p, 'uM'), false, [1, 0, 0, 0, c, -s, 0, s, c]);
    g.uniform2f(this.loc(p, 'uCut'), v.cut[0], v.cut[1]);
    g.uniform4fv(this.loc(p, 'uH'), holes);
    g.uniform4fv(this.loc(p, 'uF'), tips);
    g.uniform1f(this.loc(p, 'uFing'), this.fingers ? 1 : 0);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, this.profile);
    g.uniform1i(this.loc(p, 'uP'), 0);
    g.disable(g.BLEND);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
  /** 1 フレーム描く */
  draw(body: Body, open: Open, air: Air | null, dt: number): void {
    const { g, shape, tint } = this,
      dpr = Math.min(2, devicePixelRatio || 1);
    if (!this.ready || !shape || !tint || !this.resize(dpr)) return;
    if (this.fingers) this.move(open, dt);
    const v = this.view,
      key = [v.cx, v.cy, v.s, ...(this.fingers ? this.lift : []), ...body.holes.map((o) => o.x + o.b)].join();
    if (key !== this.key) {
      this.key = key;
      this.drawShape(shape, body, dpr);
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, this.w, this.h);
    g.useProgram(tint);
    [this.layers[0], this.layers[1], this.pressure].forEach((t, i) => {
      g.activeTexture(g.TEXTURE0 + i);
      g.bindTexture(g.TEXTURE_2D, t);
      g.uniform1i(this.loc(tint, ['uA', 'uB', 'uPr'][i]), i);
    });
    if (air) g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, POINTS, 1, g.RED, g.FLOAT, air.p);
    g.uniform1f(this.loc(tint, 'uK'), air?.k ?? 0);
    g.uniform1f(this.loc(tint, 'uOn'), air ? 1 : 0);
    g.uniform3fv(this.loc(tint, 'uPos'), HIGH);
    g.uniform3fv(this.loc(tint, 'uNeg'), LOW);
    g.uniform3fv(this.loc(tint, 'uZero'), REST);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
}
