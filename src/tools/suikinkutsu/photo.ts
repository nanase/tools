/** 水面の拡大: しずくのくぼみ・取り残された泡・水柱を、後ろから照らした高速度撮影のように描く。長さは mm */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { bubbleDecay, type Drop, G } from './drops';
import { VS } from './glsl';

const FS = `#version 300 es
precision highp float;
uniform vec2 res,org;uniform float mm;
uniform vec3 drop,tip;uniform vec4 crater,jet;uniform vec4 bub[4];uniform vec3 ring;uniform float wav,time;
out vec4 o;
float h1(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
/* 後ろから来る光。空気の側は明るく、水の側は青緑 */
vec3 sky(vec2 p){float g=exp(-dot(p-vec2(-6.,4.),p-vec2(-6.,4.))*.0011);return mix(vec3(.40,.47,.46),vec3(.93,.95,.90),g);}
vec3 sea(vec2 p){float g=exp(-dot(p-vec2(-4.,2.),p-vec2(-4.,2.))*.0013);return mix(vec3(.035,.16,.20),vec3(.38,.70,.73),g)*(1.-.10*clamp(-p.y/24.,0.,1.));}
/* 丸い物の縁は光が曲がって暗く、中ほどは反対側の景色が透ける。n は面の向き */
vec3 lens(vec3 back,vec3 dark,vec2 n){float q=length(n),z=sqrt(max(0.,1.-q*q));vec3 c=mix(dark,back,smoothstep(.52,.86,z));
  c+=vec3(1.)*smoothstep(.94,.995,dot(normalize(vec3(n,z)),normalize(vec3(-.45,.52,.74))))*.62;return c;}
float eta(float r){float w=0.,f=wav;if(f>0.){float x=r-f;w=1.1*exp(-x*x/22.)*cos(x*1.1)*exp(-f*.03);}
  return w+crater.w*exp(-pow((r-crater.x*1.05)/2.6,2.));}
void main(){
  vec2 p=(gl_FragCoord.xy-org)*mm;float r=abs(p.x),px=mm*1.3;
  float e=eta(crater.y>.05?max(r,crater.x):r);bool up=p.y>e;
  vec3 c=up?sky(p):sea(p);
  if(!up)c+=vec3(.20,.27,.26)*exp(-(e-p.y)*.55)*.55;
  /* くぼみ */
  if(crater.y>.05&&p.y<e+.0){float u=clamp((e-p.y)/(crater.y+e),0.,1.2);
    float R=crater.x*pow(max(0.,1.-pow(u,crater.z)),.5/max(.35,crater.z*.36));
    float u2=min(1.,u+.02),R2=crater.x*pow(max(0.,1.-pow(u2,crater.z)),.5/max(.35,crater.z*.36)),sl=(R-R2)/(.02*(crater.y+e));
    float s=p.x/max(R,.01),k=1./sqrt(1.+sl*sl);
    vec2 n=vec2(s*k,-sl*k*.8);float a=smoothstep(px,-px,(r-R)*k);
    vec3 cc=lens(sky(vec2(-p.x*.6,-p.y*.4))*vec3(.78,.92,.92),vec3(.012,.07,.09),n*.98);c=mix(c,cc,a*step(u,1.));}
  /* 水柱 */
  if(jet.x>.1&&p.y>-2.){float y=max(p.y-e*.2,0.),u=y/jet.x;float R=jet.y*sqrt(max(0.,1.-pow(u,jet.z)))*(1.+.10*sin(y*.9+time*2.)*u)+jet.w*exp(-y*.55)*step(u,1.);
    float yb=y+.12;float R2=jet.y*sqrt(max(0.,1.-pow(yb/jet.x,jet.z)))+jet.w*exp(-yb*.55);float sl=(R-R2)/.12,k=1./sqrt(1.+sl*sl),s=p.x/max(R,.01);
    float a=smoothstep(px,-px,(r-R)*k)*step(p.y,jet.x);
    a*=smoothstep(e-.9,e+.5,p.y);c=mix(c,lens(mix(sky(vec2(-p.x*2.,6.)),sea(vec2(0.)),.30),vec3(.03,.13,.16),vec2(s*k,sl*k*.8)*.97),a);}
  /* しずく */
  for(int i=0;i<2;i++){vec3 d=i==0?drop:tip;if(d.z<=0.)continue;vec2 q=(p-d.xy)/d.z;float l=length(q);
    c=mix(c,lens(mix(sky(vec2(-q.x*14.,-q.y*14.)),sea(vec2(0.)),.22),vec3(.03,.13,.16),q*.97),smoothstep(1.+px/d.z,1.-px/d.z,l));}
  /* 泡 */
  for(int i=0;i<4;i++){vec4 b=bub[i];if(b.z<=0.)continue;vec2 q=(p-b.xy)/b.z;float l=length(q);
    c=mix(c,lens(sky(-q*8.)*vec3(.86,.97,.97),vec3(.01,.06,.08),q*1.02),smoothstep(1.+px/b.z,1.-px/b.z,l));}
  /* 泡のまわりの圧力（近いほど強い）と、泡に揺すられた水面から空気へ出る音 */
  if(ring.z>0.){float s=sin(time),m;vec3 hi=vec3(1.,.60,.18),lo=vec3(.16,.50,.92);
    if(!up){float l=length(p-ring.xy);m=ring.z*abs(s)*1.5/(1.+pow(l/3.4,1.6))*smoothstep(1.4,2.2,l);c=mix(c,s>0.?lo:hi,min(.85,m));}
    else{float l=length(p-vec2(ring.x,0.));float q=sin(l*.62-time);m=ring.z*exp(-l*.04)*smoothstep(1.,5.,l)*pow(abs(q),1.6);c=mix(c,q>0.?hi:lo,min(.7,m*.85));}}
  /* 水面の線 */
  c=mix(c,vec3(.93,.98,.97),smoothstep(px*2.,px*.5,abs(p.y-e))*(crater.y>.05&&r<crater.x?.22:jet.x>1.&&r<jet.y+jet.w?0.:.85));
  c+=(h1(gl_FragCoord.xy)-.5)*.012;o=vec4(c,1.);
}`;
/** ある瞬間の水面の形。長さは mm で、水面の中央が原点 */
export interface Shot {
  /** 落ちてくるしずくと、水柱の先からちぎれた粒 [x, y, 半径] */
  drop: [number, number, number];
  tip: [number, number, number];
  /** くぼみ [半径, 深さ, 底の丸み, 縁の盛り上がり] */
  crater: [number, number, number, number];
  /** 水柱 [高さ, 太さ, 先の丸み, すその広がり] */
  jet: [number, number, number, number];
  /** 泡 [x, y, 半径, 0] */
  bub: [number, number, number, number][];
  /** 鳴っている泡 [x, y, 強さ] */
  ring: [number, number, number];
  /** 広がる波の先頭の位置 */
  wav: number;
}
/** くぼみのいちばん深い所 [mm]。しずくの持っていた勢いが、持ち上げる水の重さと釣り合う深さ */
export const craterOf = (fall: number): number => 1e3 * ((0.0046 ** 3 * 2 * G * fall) / (3 * G)) ** 0.25;
const cl = (x: number): number => clamp(x, 0, 1);
const ease = (x: number): number => x * x * (3 - 2 * x);
/** しずくが水面に触れてから ms ミリ秒たったときの、水面の形。ph は揺れの位相 */
export function shotAt(d: Drop, fall: number, ms: number, ph: number): Shot {
  const first = d.bubbles[0],
    D = craterOf(fall),
    at = 1e3 * (first?.at ?? 0.024),
    t1 = at * 0.52,
    s: Shot = {
      drop: [0, 0, 0],
      tip: [0, 0, 0],
      crater: [0, 0, 2, 0],
      jet: [0, 0, 6, 0],
      bub: [],
      ring: [0, 0, 0],
      wav: 0,
    },
    v = Math.sqrt(2 * G * fall);
  if (ms < 1.2) s.drop = [0, 2.3 - v * ms, 2.3];
  if (ms > 0 && ms < at + 1) {
    const o = Math.sin((Math.PI / 2) * cl(ms / t1)) ** 0.62,
      c = ease(cl((ms - t1) / (at - t1)));
    s.crater = [
      Math.max(0.4, D * 1.02 * o * (1 - 0.62 * c)),
      D * o * (1 - 0.22 * c) * (ms > at ? cl(1 - (ms - at) / 1) * 0.6 : 1),
      2.2 - 1.75 * c,
      1.9 * o * (1 - c * 0.7),
    ];
  }
  s.wav = ms > at * 0.8 ? (ms - at * 0.8) * 0.19 + 6 : 0;
  const J = D * 1.85,
    j = ms - at;
  if (j > 0 && j < 105) {
    const u = cl(j / 100),
      H = J * Math.sin(Math.PI * u ** 0.72);
    s.jet = [Math.max(0, H), 1.5 + 0.9 * u, 2 + 5 * cl(j / 25), 3.4 * Math.sin(Math.PI * cl(u * 1.1)) + 0.1];
    if (j > 30) {
      const w = (j - 30) / 1000;
      s.tip = [0.25 * w * 20, J * Math.sin(Math.PI * 0.3 ** 0.72) + 2.2 + 260 * w - 4905 * w * w, 1.75];
      if (s.tip[1] < 0) s.tip[2] = 0;
    }
  }
  d.bubbles.forEach((b, i) => {
    const u = ms - b.at * 1e3;
    if (u < 0 || i > 3) return;
    const k = Math.exp(-bubbleDecay(b.r) * u * 1e-3),
      x = i === 0 ? 0 : (i % 2 ? 1 : -1) * (3.4 + b.r * 900),
      y0 = i === 0 ? -D * 0.78 : -D * 0.42 - b.r * 900,
      /* 泡は、はじめ押し下げられ、しだいに浮かぶ */
      y = Math.min(-b.r * 700, y0 + Math.max(0, u - 12) * 0.12),
      gone = u > 130 ? cl(1 - (u - 130) / 8) : 1;
    s.bub.push([x, y, b.r * 1e3 * (1 + 0.2 * k * Math.sin(ph)) * gone, 0]);
    if (k > 0.02 && (s.ring[2] === 0 || k * b.a > s.ring[2])) s.ring = [x, y, Math.min(0.85, k * b.a)];
  });
  return s;
}
export class Photo {
  private readonly gl: WebGL2RenderingContext;
  private readonly p: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  ready = false;
  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: false, antialias: false });
    this.gl = gl;
    this.p = startProgram(gl, VS, FS);
    bindFullscreenTriangle(gl);
  }
  async init(): Promise<void> {
    const { gl, p } = this;
    await programReady(gl, p);
    for (const n of ['res', 'org', 'mm', 'drop', 'tip', 'crater', 'jet', 'bub', 'ring', 'wav', 'time'])
      this.u[n] = gl.getUniformLocation(p, n);
    this.ready = true;
  }
  /** span: 縦に入る長さ [mm]、level: 水面の高さ（下からの割合） */
  draw(s: Shot, w: number, h: number, dpr: number, span: number, level: number, ph: number): void {
    if (!this.ready || w < 2) return;
    const { gl, cv, u } = this,
      W = Math.round(w * dpr),
      H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.p);
    gl.uniform2f(u.res, W, H);
    gl.uniform2f(u.org, W / 2, H * level);
    gl.uniform1f(u.mm, span / H);
    gl.uniform3fv(u.drop, s.drop);
    gl.uniform3fv(u.tip, s.tip);
    gl.uniform4fv(u.crater, s.crater);
    gl.uniform4fv(u.jet, s.jet);
    const b = new Float32Array(16);
    for (const [i, q] of s.bub.slice(0, 4).entries()) b.set(q, i * 4);
    gl.uniform4fv(u.bub, b);
    gl.uniform3fv(u.ring, s.ring);
    gl.uniform1f(u.wav, s.wav);
    gl.uniform1f(u.time, ph);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
