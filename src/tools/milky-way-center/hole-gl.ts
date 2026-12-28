/**
 * 想像図の描画。ガスの光は、画素ごとに光の道筋をたどりながら足す。粗く描いてから広げる。
 * 奥の空は、曲がりの表（lens.ts の bends）を引いて、画面の細かさで描く
 */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { type Bends, bends, type Camera, EYE, TABLE, type V3 } from './lens';
import { bytes } from './net';

const VERT = `#version 300 es
in vec2 p;out vec2 q;void main(){q=p;gl_Position=vec4(p,0.,1.);}`;
/* uC はカメラの右・上・前、uH は画面の半分の大きさ、uK は光の曲がりの割合 */
const HEAD = `#version 300 es
precision highp float;precision highp sampler3D;in vec2 q;out vec4 o;
uniform mat3 uC;uniform vec2 uH;uniform float uK;const float R0=${EYE.toFixed(1)};`;
/** 光の道筋を進める回数の上限 */
const STEPS = 110;
const GAS = `${HEAD}
uniform sampler3D uN;uniform float uT;
const float THICK=.33;
void main(){
 vec3 d=normalize(uC*vec3(q*uH,1.)),x=-uC[2]*R0,e=-uC[2];
 float dr=dot(d,e);vec3 v=dr*e+(d-dr*e)/sqrt(1.-2.*uK/R0);
 vec3 hv=cross(x,v);float h2=dot(hv,hv),I=0.,T=1.,r=R0;
 float w=fract(uT/60.),w2=fract(w+.5);
 for(int i=0;i<${STEPS};i++){
  float dl=r>20.?max(.12*r,(r-19.)*.8):(r<7.?.06:.085)*r;
  vec3 a=-3.*uK*h2*x/(r*r*r*r*r);
  v+=a*dl*.5;x+=v*dl;r=length(x);
  if(r<2.03)break;
  a=-3.*uK*h2*x/(r*r*r*r*r);v+=a*dl*.5;
  if(r>20.){if(dot(x,v)>0.)break;continue;}
  float R=max(length(x.xz),.3),c=x.y/r;
  /* 厚みのあるガスの円盤 */
  float disk=exp(-.5*c*c/(THICK*THICK));
  if(disk<.004)continue;
  /* 回る速さはケプラー運動の 0.75 倍。内側は落ち込みながら回る */
  float om=.75*pow(max(R,3.2),-1.5),ow=.75*pow(max(r,4.6),-1.5);
  /* むらの模様を回転で巻く。2 つの模様を入れ替えて、巻きすぎないようにする */
  float A1=ow*(w*60.+16.),A2=ow*(w2*60.+16.);
  float c1=cos(A1),s1=sin(A1),c2=cos(A2),s2=sin(A2);
  vec3 p1=vec3(c1*x.x+s1*x.z,x.y*1.7,-s1*x.x+c1*x.z),p2=vec3(c2*x.x+s2*x.z,x.y*1.7,-s2*x.x+c2*x.z);
  float sc=.165/sqrt(r);
  vec2 n1=texture(uN,p1*sc).rg,n2=texture(uN,p2*sc+.37).rg;
  float n=dot(mix(n1,n2,smoothstep(0.,1.,abs(2.*w-1.))),vec2(.62,.38));
  float tur=exp((n-.5)*11.*smoothstep(2.2,5.,r));
  /* 動きと重力による明るさの変化。g は光の振動数の比で、明るさは g の 3 乗で変わる */
  float f=sqrt(1.-2./r);
  vec3 er=x/r,ph=vec3(-x.z,0.,x.x)/R;
  vec3 be=ph*min(R*om/f,.72)-er*.55*exp(-(r-2.)/2.2);
  float b2=min(dot(be,be),.92),vr=dot(v,er);
  vec3 nn=mix(-normalize(v),-(vr*er+f*(v-vr*er)),uK);
  float g=f*sqrt(1.-b2)/(1.-dot(be,nn));
  float j=pow(r/4.,-6.)*smoothstep(2.3,3.7,r)*disk*tur*smoothstep(20.,13.,r)*1.25;
  I+=T*j*g*g*g*dl;T*=exp(-.55*j/max(g,.2)*dl);
  if(T<.02)break;
 }
 o=vec4(I,T,0.,1.);}`;
const BLUR = `#version 300 es
precision highp float;in vec2 q;out vec4 o;uniform sampler2D uA;uniform vec2 uD;
void main(){vec2 u=q*.5+.5;vec4 s=vec4(0.);float w=0.;for(int i=-12;i<=12;i++){float t=float(i)/4.,k=exp(-.5*t*t);s+=k*texture(uA,u+uD*t);w+=k;}o=s/w;}`;
/* uP は奥の空の明るさ・ぼけの割合・ガスの明るさ。uTb は曲がりの表の区切り方。uOb は銀河の大きさ（正接）と明るさ */
const MIX = `${HEAD}
uniform sampler2D uG,uB,uSky,uTab,uObj;uniform mat3 uS,uO;uniform vec3 uP,uTb;uniform vec2 uOb;
float tab(float b){float a=log((b-uTb.x)/uTb.y+1.)/uTb.z*${(TABLE - 1).toFixed(1)},i=clamp(floor(a),0.,${(TABLE - 2).toFixed(1)});
 return mix(texelFetch(uTab,ivec2(i,0),0).r,texelFetch(uTab,ivec2(i+1.,0),0).r,clamp(a-i,0.,1.));}
/* 1 枚の写真を立方体の 6 面に向きを変えて貼り、境目は明るいほうをとってつなぐ */
vec3 face(vec2 a,float m,float rho,float lod){return rho<.9?vec3(0.):textureLod(uSky,a/m*.45+.5,lod).rgb*smoothstep(.9,1.,rho);}
vec3 field(vec3 s,float lod){vec3 a=abs(s);float m=max(a.x,max(a.y,a.z));
 vec3 c=face(s.x>0.?s.zy:-s.yz,a.x,a.x/m,lod);c=max(c,face(s.y>0.?s.xz*vec2(-1.,1.):s.zx,a.y,a.y/m,lod));
 return max(c,face(s.z>0.?s.yx*vec2(1.,-1.):s.xy,a.z,a.z/m,lod));}
vec3 heat(float t){return vec3(1.-exp(-4.6*t),pow(t,1.45)*.98,pow(t,3.6)*.86);}
void main(){
 vec2 u=q*.5+.5;vec3 d0=vec3(q*uH,1.);
 float b=R0*length(d0.xy)/length(d0)/sqrt(1.-2.*uK/R0),edge=fwidth(b);
 float open=smoothstep(uTb.x-edge*.5,uTb.x+edge*.5,b),de=tab(max(b,uTb.x+1e-4));
 vec3 dir=uC*vec3(sin(de)*d0.xy/max(length(d0.xy),1e-6),cos(de));
 float pw=max(length(fwidth(dir)),1e-5);
 vec3 sky=field(transpose(uS)*dir,clamp(log2(pw*2048.*.45)-.5,0.,8.));sky*=sky;
 /* 小さな銀河が真後ろに来ると、紛らわしい細い円が見える。真後ろのすぐ近くだけ暗くする */
 sky*=mix(1.,smoothstep(.02,.06,length(dir-uC[2])),uK);
 vec3 l=transpose(uO)*dir;
 if(uOb.y>0.&&l.z>0.){vec2 a=l.xy/l.z/uOb.x;
  if(max(abs(a.x),abs(a.y))<1.){float lod=clamp(log2(pw/uOb.x*float(textureSize(uObj,0).x)*.5)-.5,0.,8.);
   vec3 c=textureLod(uObj,a*vec2(.5,-.5)+.5,lod).rgb;c*=c;
   sky=sky*(1.-min(1.,max(c.r,max(c.g,c.b))*3.*uOb.y))+c*uOb.y;}}
 vec2 g=mix(texture(uG,u).rg,texture(uB,u).rg,uP.y);
 float t=1.-exp(-g.r*uP.z);t=t*t/(t+.05);
 vec3 col=sqrt(sky*open*uP.x*g.g*mix(1.,smoothstep(1.,.15,t),.65));
 o=vec4(1.-(1.-col)*(1.-heat(t)),1.);}`;

/** 縁がつながる、むらの模様の 1 層。m はマスの数 */
function lattice(m: number, rnd: () => number): (x: number, y: number, z: number) => number {
  const a = Float32Array.from({ length: m ** 3 }, rnd);
  return (x, y, z) => {
    const xf = x * m,
      yf = y * m,
      zf = z * m,
      x0 = Math.floor(xf),
      y0 = Math.floor(yf),
      z0 = Math.floor(zf),
      x1 = (x0 + 1) % m,
      y1 = ((y0 + 1) % m) * m,
      z1 = ((z0 + 1) % m) * m * m,
      ease = (t: number): number => t * t * (3 - 2 * t),
      u = ease(xf - x0),
      v = ease(yf - y0),
      w = ease(zf - z0),
      row = (at: number): number => a[at + x0] + (a[at + x1] - a[at + x0]) * u,
      sheet = (at: number): number => {
        const p = row(at + y0 * m);
        return p + (row(at + y1) - p) * v;
      },
      p = sheet(z0 * m * m);
    return p + (sheet(z1) - p) * w;
  };
}
const NOISE = 64;
/** むらの模様。画面が止まらないように、少しずつ作る */
async function noise(): Promise<Uint8Array> {
  let s = 7;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const [a, b, c, d, e] = [4, 9, 17, 5, 12].map((m) => lattice(m, rnd)),
    out = new Uint8Array(NOISE ** 3 * 2);
  let i = 0;
  for (let z = 0; z < NOISE; z++) {
    if (z % 4 === 0) await new Promise((done) => setTimeout(done));
    for (let y = 0; y < NOISE; y++)
      for (let x = 0; x < NOISE; x++) {
        const p = [x / NOISE, y / NOISE, z / NOISE] as const;
        out[i++] = 255 * (a(...p) * 0.5 + b(...p) * 0.32 + c(...p) * 0.18);
        out[i++] = 255 * (d(...p) * 0.4 + e(...p) * 0.6);
      }
  }
  return out;
}
const bitmap = async (url: string): Promise<ImageBitmap> =>
  createImageBitmap(new Blob([await bytes(url)], { type: 'image/webp' }), { premultiplyAlpha: 'none' });

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  p: WebGLProgram;
  u: Uniforms;
}
interface Target {
  tex: WebGLTexture;
  fb: WebGLFramebuffer;
  w: number;
  h: number;
}
export interface Look {
  /** 画面の大きさ [px] と幅 [マイクロ秒角] */
  w: number;
  h: number;
  uas: number;
  cam: Camera;
  /** 光の曲がりの割合。0 は曲がらない、1 は実際 */
  k: number;
  /** ガスの模様の時刻 */
  time: number;
  /** 奥の空の明るさと、3 つの軸 */
  sky: number;
  axes: readonly V3[];
  /** 銀河の向き（右・上・奥）・大きさ（正接）・明るさ */
  frame: readonly V3[];
  size: number;
  lum: number;
  /** 撮影された画像と同じ細かさまでぼかす割合 */
  blur: number;
  /** ガスの明るさ */
  gain: number;
  /** ガスを描く細かさ。画面の画素に対する割合 */
  scale: number;
}
/** 撮影された画像の細かさ（ぼけの幅） [マイクロ秒角] */
const BEAM = 20;

export class HoleGL {
  /** いまの曲がりの表 */
  table!: Bends;
  private k = -1;
  private readonly noise: WebGLTexture;
  private readonly tab: WebGLTexture;
  private readonly targets: Target[];

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly cv: HTMLCanvasElement,
    private readonly gas: Program,
    private readonly blur: Program,
    private readonly mix: Program,
    pattern: Uint8Array,
    private readonly sky: WebGLTexture,
    private readonly obj: WebGLTexture,
  ) {
    this.noise = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, this.noise);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, NOISE, NOISE, NOISE, 0, gl.RG, gl.UNSIGNED_BYTE, pattern);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.tab = plain(gl, gl.NEAREST);
    this.targets = [0, 1, 2].map(() => ({
      tex: plain(gl, gl.LINEAR),
      fb: gl.createFramebuffer(),
      w: 0,
      h: 0,
    }));
  }

  /** シェーダと画像を用意する。画面が止まらないように、結果は待たずに少しずつ進める */
  static async open(cv: HTMLCanvasElement, base: string): Promise<HoleGL> {
    const gl = getGL2(cv, { alpha: false, antialias: false, powerPreference: 'high-performance' });
    /* ガスの明るさは 1 を超えるので、浮動小数点の描き先が要る。スマホは半精度だけのことがある */
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
      throw new Error('float');
    bindFullscreenTriangle(gl);
    const files = Promise.all([bitmap(`${base}field.webp`), bitmap(`${base}andromeda.webp`)]),
      made = [GAS, BLUR, MIX].map((f) => startProgram(gl, VERT, f, 'p')),
      ready = Promise.all(made.map((p) => programReady(gl, p)));
    const [[field, galaxy], pattern] = await Promise.all([files, noise(), ready]),
      [gas, blur, mix] = made.map((p) => ({ p, u: uniforms(gl, p) })),
      sky = photo(gl, field);
    await new Promise((done) => requestAnimationFrame(done));
    const obj = photo(gl, galaxy);
    await new Promise((done) => requestAnimationFrame(done));
    return new HoleGL(gl, cv, gas, blur, mix, pattern, sky, obj);
  }

  /** 描き先の大きさを合わせる */
  private target(i: number, w: number, h: number): Target {
    const { gl } = this,
      t = this.targets[i];
    if (t.w === w && t.h === h) return t;
    t.w = w;
    t.h = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return t;
  }
  private use(p: Program, to: Target | null, from: readonly (readonly [name: string, tex: WebGLTexture])[]): Uniforms {
    const { gl, cv } = this;
    gl.useProgram(p.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null);
    gl.viewport(0, 0, to?.w ?? cv.width, to?.h ?? cv.height);
    for (const [i, [name, tex]] of from.entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(tex === this.noise ? gl.TEXTURE_3D : gl.TEXTURE_2D, tex);
      gl.uniform1i(p.u[name], i);
    }
    return p.u;
  }
  private fill(): void {
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
  private setTable(k: number): void {
    if (k === this.k) return;
    const { gl } = this;
    this.k = k;
    this.table = bends(k);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tab);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, TABLE, 1, 0, gl.RED, gl.FLOAT, this.table.out);
  }

  draw(s: Look): void {
    const { gl } = this,
      { cam, w, h } = s,
      eye = (u: Uniforms): void => {
        gl.uniformMatrix3fv(u.uC, false, [...cam.r, ...cam.up, ...cam.f]);
        gl.uniform2f(u.uH, cam.hx, cam.hy);
        gl.uniform1f(u.uK, s.k);
      };
    this.setTable(s.k);
    const size = (x: number, by: number): number => Math.max(2, Math.round(x * by)),
      gas = this.target(0, size(w, s.scale), size(h, s.scale));
    const g = this.use(this.gas, gas, [['uN', this.noise]]);
    eye(g);
    gl.uniform1f(g.uT, s.time);
    this.fill();

    const wide = ((BEAM / 2.355) * s.blur * w) / s.uas;
    let soft = gas.tex;
    if (wide > 0.3) {
      const across = this.target(1, size(w, 0.25), size(h, 0.25)),
        down = this.target(2, across.w, across.h);
      gl.uniform2f(this.use(this.blur, across, [['uA', gas.tex]]).uD, wide / w, 0);
      this.fill();
      gl.uniform2f(this.use(this.blur, down, [['uA', across.tex]]).uD, 0, wide / h);
      this.fill();
      soft = down.tex;
    }
    const m = this.use(this.mix, null, [
      ['uG', gas.tex],
      ['uB', soft],
      ['uSky', this.sky],
      ['uTab', this.tab],
      ['uObj', this.obj],
    ]);
    eye(m);
    gl.uniformMatrix3fv(m.uS, false, s.axes.flat());
    gl.uniformMatrix3fv(m.uO, false, s.frame.flat());
    gl.uniform3f(m.uP, s.sky, Math.min(1, wide / 5), s.gain);
    gl.uniform3f(m.uTb, ...this.table.par);
    gl.uniform2f(m.uOb, s.size, s.lum);
    this.fill();
  }
}

function uniforms(gl: WebGL2RenderingContext, p: WebGLProgram): Uniforms {
  const u: Uniforms = {},
    n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i)?.name;
    if (name) u[name] = gl.getUniformLocation(p, name);
  }
  return u;
}
/** ふちの外を延ばす、空のテクスチャ */
function plain(gl: WebGL2RenderingContext, filter: number): WebGLTexture {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
function photo(gl: WebGL2RenderingContext, im: ImageBitmap): WebGLTexture {
  const t = plain(gl, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, im);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  im.close();
  return t;
}
