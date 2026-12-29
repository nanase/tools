/**
 * 正面から見た画面。画素ごとに、液晶を出た光の振動（ストークスの値）を表から引き、
 * 上に置いた偏光板を通る割合を掛ける。偏光板がない所では、どの画素も同じ明るさになる
 */
import { buildProgram, createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { FILTER, PAPER } from './bench';
import { Cell, type Mode } from './cell';
import { AXES, fix, stokes, tones } from './light';

const V = `#version 300 es
layout(location=0) in vec2 p;void main(){gl_Position=vec4(p,0,1);}`;
const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toFixed(4)).join(',')})`;
const F = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 res;uniform float dpr;uniform vec4 rect;uniform vec2 grid;uniform sampler2D pic;uniform sampler2D lut;
uniform vec4 film;uniform vec2 fsz;uniform vec4 on;uniform float mono;uniform float bez;uniform float hold;uniform float shade;uniform float ax;uniform float soft;
/* on: フィルター・電圧・後ろの偏光板・後ろの光 */
vec3 S(int r,float x){float u=clamp(x,0.,1.)*64.;int i=min(63,int(u));return mix(texelFetch(lut,ivec2(i,r),0).rgb,texelFetch(lut,ivec2(i+1,r),0).rgb,u-float(i));}
float lin(float c){return c<=.04045?c/12.92:pow((c+.055)/1.055,2.4);}
vec3 lit(float lv,float a,float cover){vec3 s0=S(0,lv),s1=S(1,lv),s2=S(2,lv);if(on.z<.5){s1=s2=vec3(0);}
 vec3 t=.5*(s0+s1*cos(2.*a)+s2*sin(2.*a));if(on.z<.5)t=vec3(.5);if(mono>.5)t*=t;return mix(vec3(1),max(t,0.),cover);}
float box(vec2 p,vec2 h,float r){vec2 q=abs(p)-h+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec3 back(vec2 c){float g=length((c-res*vec2(.35,.75))/res);return mix(vec3(.052,.060,.070),vec3(.016,.019,.024),smoothstep(0.,1.,g));}
void main(){vec2 c=gl_FragCoord.xy;c.y=res.y-c.y;c/=dpr;vec2 R=res/dpr;
 vec2 hs=rect.zw*.5,mid=rect.xy+hs;
 vec2 f=c-film.xy;float ca=cos(film.z),sa=sin(film.z);vec2 q=vec2(f.x*ca-f.y*sa,f.x*sa+f.y*ca);
 float fd=box(q,fsz,10.),cover=film.w*smoothstep(.7,-.7,fd);
 vec3 col=mix(vec3(.040,.047,.056),vec3(.014,.017,.022),smoothstep(0.,1.,length((c-R*vec2(.3,.2))/R)));
 if(bez>0.){float d=box(c-mid-vec2(0,6),hs+bez,18.);col*=mix(.35,1.,smoothstep(-4.,26.,d));
  float b=box(c-mid,hs+bez,16.);vec3 bc=mono>.5?mix(vec3(.34,.35,.35),vec3(.20,.21,.22),c.y/R.y):mix(vec3(.040,.043,.048),vec3(.022,.024,.028),c.y/R.y);
  bc+=.10*smoothstep(3.,0.,abs(b+1.5))*(mono>.5?1.:.6);col=mix(col,bc,smoothstep(.7,-.7,b));
  float in1=box(c-mid,hs+2.,3.);col=mix(col,vec3(.006),smoothstep(.7,-.7,in1));}
 /* 机と縁の上では、偏光板は半分ほど暗く見える */
 col=mix(col,col*.5+vec3(.010,.013,.017),cover*(1.-soft));
 float sd=box(c-mid,hs,1.);
 if(sd<1.){vec2 uv=clamp((c-rect.xy)/rect.zw,0.,.99999);float px=rect.z/grid.x;vec3 e;float a=ax;
  if(mono>.5){float lv=texture(pic,uv).r*on.y;float sh=texture(pic,uv-vec2(-.0035,.012)*shade).r*on.y;
   vec3 t=lit(lv,a,cover);float s=mix(1.,.80,sh*cover);if(on.z<.5)s=1.;
   e=${v3(PAPER)}*(.03+.97*t)*s*(on.w>.5?1.:.13);e*=1.-.10*uv.y;}
  else{vec2 g=uv*grid;vec2 id=floor(g),l=g-id;vec3 v=texture(pic,(id+.5)/grid).rgb;
   vec3 lv=vec3(lin(v.r),lin(v.g),lin(v.b));lv*=on.y;
   lv=vec3(S(3,lv.r).r,S(3,lv.g).g,S(3,lv.b).b);
   vec3 T0=lit(lv.r,a,cover),T1=lit(lv.g,a,cover),T2=lit(lv.b,a,cover);
   vec3 A=on.x>.5?${v3(FILTER[0])}*T0+${v3(FILTER[1])}*T1+${v3(FILTER[2])}*T2:(T0+T1+T2)/3.;
   float k=smoothstep(5.,11.,px);
   if(k>0.){float s=l.x*3.;int i=int(s);float w=fract(s),aa=3./px;float m=smoothstep(.055-aa*.5,.055+aa*.5,w)*smoothstep(.055-aa*.5,.055+aa*.5,1.-w);
    float ay=1./px;m*=smoothstep(.022-ay*.5,.022+ay*.5,l.y)*smoothstep(.022-ay*.5,.022+ay*.5,1.-l.y);
    vec3 B=i==0?T0*(on.x>.5?${v3(FILTER[0])}:vec3(1)):i==1?T1*(on.x>.5?${v3(FILTER[1])}:vec3(1)):T2*(on.x>.5?${v3(FILTER[2])}:vec3(1));A=mix(A,B*m,k);}
   e=.0015+A*(on.w>.5?1.:0.);}
  col=mix(col,e,smoothstep(.7,-.7,sd));}
 if(film.w>0.){float ed=smoothstep(1.6,.2,abs(fd+1.));col=mix(col,vec3(.62,.72,.78),ed*.8*film.w);
  float ln=abs(fract((f.x*sin(ax)+f.y*cos(ax))/9.)-.5);col+=vec3(.05,.07,.08)*smoothstep(.44,.5,ln)*cover*hold;}
 col=clamp(col,0.,1.);o=vec4(mix(col*12.92,1.055*pow(col,vec3(1./2.4))-.055,step(.0031308,col)),1);}`;

export interface View {
  /** 画面の左上と大きさ [CSS px] */
  rect: readonly [number, number, number, number];
  grid: [number, number];
  /** 偏光板の透過軸の向き [rad] */
  axis: number;
  /** 偏光板の中心 [CSS px]・板の回転 [rad]・濃さ */
  film: [number, number, number, number];
  fsz: [number, number];
  on: [number, number, number, number];
  mono: boolean;
  bezel: number;
  hold?: number;
  /** 画面のほかに偏光板の色を付けない */
  soft?: number;
  shade?: number;
}
export class Screen {
  readonly gl: WebGL2RenderingContext;
  private readonly p: WebGLProgram;
  private readonly pic: WebGLTexture;
  private readonly lut: WebGLTexture;
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  private modeNow = '';
  cells: Cell[] = [];
  map: number[][] = [];
  tone: number[] | null = null;
  constructor(readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { antialias: false, alpha: false });
    this.gl = gl;
    this.p = buildProgram(gl, V, F);
    createFullscreenTriangle(gl);
    this.pic = gl.createTexture();
    this.lut = gl.createTexture();
  }
  private u(n: string): WebGLUniformLocation | null {
    if (!this.at.has(n)) this.at.set(n, this.gl.getUniformLocation(this.p, n));
    return this.at.get(n) ?? null;
  }
  /** 明るさ（カラー）か電圧（2 色）の 65 段について、液晶を出た光を表にする */
  mode(m: Mode, volts: boolean): void {
    const k = m + volts;
    if (k === this.modeNow) return;
    this.modeNow = k;
    this.last = 1;
    this.tone = null;
    let cells: Cell[];
    let map: number[][] = [];
    if (volts) {
      const c = new Cell(m);
      cells = Array.from({ length: 65 }, (_, i) => {
        c.v = (c.k.vmax * i) / 64;
        c.step(0.03);
        const s = new Cell(m);
        s.th.set(c.th);
        s.ph.set(c.ph);
        return s;
      });
    } else {
      const t = tones(m, (x) => new Cell(x));
      cells = t.cells;
      this.tone = t.volt;
      map = fix(t, m);
    }
    this.cells = cells;
    this.map = map;
    const d = new Float32Array(65 * 4 * 4);
    for (const [i, c] of cells.entries())
      for (const [r, s] of stokes(c, AXES[m][0]).entries()) d.set([...s, 1], (r * 65 + i) * 4);
    for (let i = 0; i < 65; i++) for (let k = 0; k < 3; k++) d[(195 + i) * 4 + k] = map[k]?.[i] ?? i / 64;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 65, 4, 0, gl.RGBA, gl.FLOAT, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }
  /** 電圧をすべての画素で s 倍にする（カラー）。明るさの段を、その電圧の段へ引き直す */
  volts(s: number): void {
    const t = this.tone;
    if (!t || s === this.last) return;
    this.last = s;
    const d = new Float32Array(65 * 4);
    const at = (x: number): number => {
      const i = Math.min(63, Math.floor(x));
      return t[i] + (t[i + 1] - t[i]) * (x - i);
    };
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 65; i++) {
        const v = at(this.map[k][i] * 64) * s;
        const j = t.findIndex((q) => q >= v);
        d[i * 4 + k] = j <= 0 ? 0 : (j - 1 + (v - t[j - 1]) / (t[j] - t[j - 1] || 1)) / 64;
      }
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 3, 65, 1, gl.RGBA, gl.FLOAT, d);
  }
  private last = 1;
  image(src: TexImageSource): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pic);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  draw(v: View, w: number, h: number, dpr: number): void {
    const { gl, cv } = this;
    const [W, H] = [Math.round(w * dpr), Math.round(h * dpr)];
    if (cv.width !== W || cv.height !== H) [cv.width, cv.height] = [W, H];
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.pic);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lut);
    gl.uniform1i(this.u('pic'), 0);
    gl.uniform1i(this.u('lut'), 1);
    gl.uniform2f(this.u('res'), W, H);
    gl.uniform1f(this.u('dpr'), dpr);
    gl.uniform4f(this.u('rect'), ...v.rect);
    gl.uniform2f(this.u('grid'), ...v.grid);
    gl.uniform4f(this.u('film'), ...v.film);
    gl.uniform2f(this.u('fsz'), ...v.fsz);
    gl.uniform4f(this.u('on'), ...v.on);
    gl.uniform1f(this.u('mono'), v.mono ? 1 : 0);
    gl.uniform1f(this.u('bez'), v.bezel);
    gl.uniform1f(this.u('hold'), v.hold ?? 1);
    gl.uniform1f(this.u('soft'), v.soft ?? 0);
    gl.uniform1f(this.u('ax'), v.axis);
    gl.uniform1f(this.u('shade'), v.shade ?? 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
