/**
 * 歌口のまわりの息の流れ（縦の断面の 2 次元）。非圧縮の Navier–Stokes の式を格子で解く（WebGL2）。
 * 息は息の通り道から入り、管の中の空気の行き来を管の右端の出入りとして与える。見える煙は息に付けた色
 */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { random } from '@lib/num/rng';
import { WINDOW } from './shape';

/** 図の範囲 [mm] */
export const BOX = { x0: -7, x1: 29, y0: -7.9, y1: 16.1 };
/** 管の中へ入った息と、笛の外へ出た息の色。文字の色（style.css の .rc-in・.rc-out）は、読みやすいように少し変えた */
const INSIDE = [0.42, 0.95, 0.62],
  OUTSIDE = [0.93, 0.7, 1];
/** 圧力を解く反復の回数 */
const ITER = 26;
const VS = `#version 300 es
in vec2 a;out vec2 q;void main(){q=a*.5+.5;gl_Position=vec4(a,0,1);}`;
/** どの段でも使う、格子の位置 → mm と壁の形 */
const HEAD = `#version 300 es
precision highp float;precision highp sampler2D;in vec2 q;out vec4 o;uniform vec2 N;
const vec4 B=vec4(${BOX.x0},${BOX.y0},${BOX.x1 - BOX.x0},${BOX.y1 - BOX.y0});const float W=${WINDOW};
vec2 mm(vec2 u){return B.xy+u*B.zw;}
/* 壁なら 1 */
float wall(vec2 p){
 if(p.x<0.){if(p.y>7.5)return p.y<12.7?1.:0.;if(p.y<6.5)return 1.;return 0.;}
 if(p.y<-7.)return 1.;
 float top=7.+min(0.,-(p.x-W)*.01);if(p.x>W&&p.y>top&&p.y<min(7.05+(p.x-W)*.31,12.4))return 1.;
 return 0.;}
`;
/** 計算の段ごとのシェーダ（HEAD に続けて使う） */
const STAGES = {
  /* 移流 */
  adv: `uniform sampler2D uV,uQ;uniform float dt,ds,U,ac,mean,nz;uniform int k;
void main(){vec2 p=mm(q),h=1./N;if(wall(p)>.5){o=vec4(0);return;}
 vec2 v=texture(uV,q).xy;vec2 mid=q-.5*dt*v*h;vec2 v2=texture(uV,mid).xy;vec2 b=q-dt*v2*h;
 vec4 c;
 /* 3 次の補間で、細い流れがにじまないようにする */
 {vec2 s=b*N-.5,f=fract(s),i=floor(s)+.5;vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);c=vec4(0);vec4 lo=vec4(1e9),hi=vec4(-1e9);
  for(int y=0;y<4;y++)for(int x=0;x<4;x++){vec4 t=texture(uQ,(i+vec2(x-1,y-1))*h);float w=(x==0?w0.x:x==1?w1.x:x==2?w2.x:w3.x)*(y==0?w0.y:y==1?w1.y:y==2?w2.y:w3.y);c+=t*w;if(x>0&&x<3&&y>0&&y<3){lo=min(lo,t);hi=max(hi,t);}}
  c=clamp(c,lo,hi);}
 c*=ds;
 bool ch=p.x<-.4&&p.y>6.5&&p.y<7.5;float par=1.-pow(abs((p.y-7.)/.5),4.);
 if(k==0){if(ch)c.xy=vec2(U*par,nz*U);
  if(p.x>27.6&&p.y<7.)c.x=mix(c.x,ac+mean,.6);
  /* 外の空気はゆっくり静まる */
  if(p.y>13.)c*=.985;if(p.x>24.&&p.y>7.)c.xy*=.99;}
 else{if(ch)c=vec4(par*min(1.,U),0,0,1);}
 o=c;}`,
  /* 渦 */
  curl: `uniform sampler2D uV;void main(){vec2 h=1./N;o=vec4(texture(uV,q+vec2(h.x,0)).y-texture(uV,q-vec2(h.x,0)).y-texture(uV,q+vec2(0,h.y)).x+texture(uV,q-vec2(0,h.y)).x)*.5;}`,
  vort: `uniform sampler2D uV,uC;uniform float e;void main(){vec2 h=1./N;vec2 g=vec2(abs(texture(uC,q+vec2(0,h.y)).x)-abs(texture(uC,q-vec2(0,h.y)).x),abs(texture(uC,q+vec2(h.x,0)).x)-abs(texture(uC,q-vec2(h.x,0)).x));g/=length(g)+1e-4;float c=texture(uC,q).x;vec2 v=texture(uV,q).xy;if(wall(mm(q))<.5)v+=clamp(vec2(g.x,-g.y)*c*e,-.2,.2);o=vec4(v,0,0);}`,
  /* 発散と圧力 */
  div: `uniform sampler2D uV;vec2 V(vec2 u){return wall(mm(u))>.5?vec2(0):texture(uV,u).xy;}void main(){vec2 h=1./N;o=vec4(.5*(V(q+vec2(h.x,0)).x-V(q-vec2(h.x,0)).x+V(q+vec2(0,h.y)).y-V(q-vec2(0,h.y)).y));}`,
  /* 圧力の反復で読む、4 つの隣の扱い（1: 隣の値、0: 自分の値、−1: 0）。自分が壁なら 2。形は変わらないので初めに 1 回だけ作る */
  near: `float at(vec2 u){vec2 m=mm(u);if(wall(m)>.5)return 0.;if(u.x>1.||u.x<0.||u.y>1.)return m.y<7.6?0.:-1.;return 1.;}
void main(){vec2 h=1./N;if(wall(mm(q))>.5){o=vec4(2);return;}o=vec4(at(q+vec2(h.x,0)),at(q-vec2(h.x,0)),at(q+vec2(0,h.y)),at(q-vec2(0,h.y)));}`,
  jac: `uniform sampler2D uP,uD,uN;void main(){vec4 n=texture(uN,q);if(n.x>1.5){o=vec4(0);return;}vec2 h=1./N;float c=texture(uP,q).x;
 vec4 s=vec4(texture(uP,q+vec2(h.x,0)).x,texture(uP,q-vec2(h.x,0)).x,texture(uP,q+vec2(0,h.y)).x,texture(uP,q-vec2(0,h.y)).x);
 s=mix(vec4(c),s,max(n,0.))*step(-.5,n);o=vec4((dot(s,vec4(1))-texture(uD,q).x)*.25);}`,
  sub: `uniform sampler2D uV,uP;void main(){vec2 h=1./N;vec2 v=texture(uV,q).xy;if(wall(mm(q))>.5){o=vec4(0);return;}float c=texture(uP,q).x;
 float r=wall(mm(q+vec2(h.x,0)))>.5?c:texture(uP,q+vec2(h.x,0)).x,l=wall(mm(q-vec2(h.x,0)))>.5?c:texture(uP,q-vec2(h.x,0)).x,t=wall(mm(q+vec2(0,h.y)))>.5?c:texture(uP,q+vec2(0,h.y)).x,b=wall(mm(q-vec2(0,h.y)))>.5?c:texture(uP,q-vec2(0,h.y)).x;o=vec4(v-.5*vec2(r-l,t-b),0,0);}`,
  show: `uniform sampler2D uQ,uC;uniform vec3 uIn,uOut;void main(){vec2 p=mm(q);float w=wall(p);float d=clamp(texture(uQ,q).x,0.,1.);float c=texture(uC,q).x;
 float a=smoothstep(.015,.75,d);a=pow(a,.8)*.95;float s=smoothstep(4.5,9.5,p.y+max(0.,p.x-W)*-.12);vec3 k=mix(uIn,uOut,p.x<W?.5:s);k=mix(vec3(1),k,smoothstep(0.,7.,p.x));k*=1.-.22*smoothstep(0.,.55,abs(c));a*=(1.-w)*smoothstep(0.,2.5,min(16.1-p.y,min(29.-p.x,p.x+7.)));o=vec4(k*a,a);}`,
} as const;
type Stage = keyof typeof STAGES;
interface Buf {
  t: WebGLTexture;
  f: WebGLFramebuffer;
}
/** 読む側と書く側。1 段ごとに入れ替える */
type Pair = [Buf, Buf];

export class Fluid {
  private g!: WebGL2RenderingContext;
  private readonly progs = new Map<Stage, WebGLProgram>();
  private readonly locs = new Map<string, WebGLUniformLocation | null>();
  private vel: Pair | null = null;
  private dye: Pair | null = null;
  private pre: Pair | null = null;
  private curl: Buf | null = null;
  private div: Buf | null = null;
  private near: Buf | null = null;
  readonly nx: number;
  readonly ny: number;
  ready = false;
  private dead = false;

  /** per は 1 mm あたりの格子の数 */
  constructor(
    readonly cv: HTMLCanvasElement,
    per: number,
  ) {
    this.nx = Math.round((BOX.x1 - BOX.x0) * per);
    this.ny = Math.round((BOX.y1 - BOX.y0) * per);
  }
  /** 文脈・シェーダ・格子を用意する。できるまで step と show は何もしない。使えない環境では例外 */
  async init(): Promise<void> {
    const g = getGL2(this.cv, { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!g.getExtension('EXT_color_buffer_float') && !g.getExtension('EXT_color_buffer_half_float'))
      throw new Error('float');
    this.g = g;
    const ps = (Object.keys(STAGES) as Stage[]).map((k) => [k, startProgram(g, VS, HEAD + STAGES[k], 'a')] as const);
    this.locs.clear();
    for (const [k, p] of ps) {
      await programReady(g, p);
      this.progs.set(k, p);
    }
    bindFullscreenTriangle(g);
    this.vel = [this.buffer(), this.buffer()];
    this.dye = [this.buffer(), this.buffer()];
    this.pre = [this.buffer(), this.buffer()];
    this.curl = this.buffer();
    this.div = this.buffer();
    this.near = this.buffer();
    this.run('near', this.near, {});
    this.ready = !this.dead;
  }
  /** 計算と描画をやめる。準備の途中でも、終わったあとに始めない */
  stop(): void {
    this.dead = true;
    this.ready = false;
  }
  private buffer(): Buf {
    const g = this.g,
      t = g.createTexture(),
      f = g.createFramebuffer();
    g.bindTexture(g.TEXTURE_2D, t);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, this.nx, this.ny, 0, g.RGBA, g.HALF_FLOAT, null);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.bindFramebuffer(g.FRAMEBUFFER, f);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    return { t, f };
  }
  /** 段 k を to（null なら画面）へ描く。tex はテクスチャ、num は値 */
  private run(k: Stage, to: Buf | null, tex: Record<string, Buf>, num: Record<string, number | number[]> = {}): void {
    const g = this.g,
      p = this.progs.get(k);
    if (!p) return;
    const loc = (n: string): WebGLUniformLocation | null => {
      const key = `${k}.${n}`;
      let u = this.locs.get(key);
      if (u === undefined) {
        u = g.getUniformLocation(p, n);
        this.locs.set(key, u);
      }
      return u;
    };
    g.useProgram(p);
    g.bindFramebuffer(g.FRAMEBUFFER, to?.f ?? null);
    if (to) g.viewport(0, 0, this.nx, this.ny);
    else g.viewport(0, 0, this.cv.width, this.cv.height);
    g.uniform2f(loc('N'), this.nx, this.ny);
    Object.entries(tex).forEach(([n, b], i) => {
      g.activeTexture(g.TEXTURE0 + i);
      g.bindTexture(g.TEXTURE_2D, b.t);
      g.uniform1i(loc(n), i);
    });
    for (const [n, x] of Object.entries(num)) {
      if (n === 'k') g.uniform1i(loc(n), x as number);
      else if (typeof x === 'number') g.uniform1f(loc(n), x);
      else g.uniform3fv(loc(n), x);
    }
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
  /** 1 段進める。jet は噴流の速さ [格子/段]、swing は管の右端の空気の速さ、mean は管の中へ入る分 */
  step(jet: number, swing: number, mean: number): void {
    const { vel, dye, pre, curl, div, near } = this;
    if (!this.ready || !vel || !dye || !pre || !curl || !div || !near) return;
    const flow = { dt: 1, U: jet, ac: swing, mean };
    this.run('adv', vel[1], { uV: vel[0], uQ: vel[0] }, { ...flow, ds: 0.9995, nz: (random() - 0.5) * 0.02, k: 0 });
    this.run('adv', dye[1], { uV: vel[0], uQ: dye[0] }, { ...flow, ds: 0.9965, nz: 0, k: 1 });
    vel.reverse();
    dye.reverse();
    this.run('curl', curl, { uV: vel[0] });
    this.run('vort', vel[1], { uV: vel[0], uC: curl }, { e: 0.06 });
    vel.reverse();
    this.run('div', div, { uV: vel[0] });
    for (let i = 0; i < ITER; i++) {
      this.run('jac', pre[1], { uP: pre[0], uD: div, uN: near });
      pre.reverse();
    }
    this.run('sub', vel[1], { uV: vel[0], uP: pre[0] });
    vel.reverse();
  }
  show(): void {
    const { g, dye, curl } = this,
      dpr = Math.min(2, devicePixelRatio || 1),
      w = Math.round(this.cv.clientWidth * dpr),
      h = Math.round(this.cv.clientHeight * dpr);
    if (!this.ready || !dye || !curl || !w || !h) return;
    if (this.cv.width !== w || this.cv.height !== h) {
      this.cv.width = w;
      this.cv.height = h;
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.clear(g.COLOR_BUFFER_BIT);
    this.run('show', null, { uQ: dye[0], uC: curl }, { uIn: INSIDE, uOut: OUTSIDE });
  }
}
