/** 立体の部品と、切り口の面を通る音の波を描く（WebGL2） */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { parkMiller } from '@lib/num/rng';
import { identity, lookAt, type M4, multiply, orthographic, unit, type V3 } from './matrix';
import type { Shape } from './shape';

/**
 * 膜の動き。all は全体が x へ動く。ほかは中心から r0 まで一緒に動き、r1（bow は端）で止まる
 * - dome: 高さ z を中心にした丸い膜。x へ動く
 * - bow: 高さ z を中心に、上下 half で留めた細長い膜。x へ動く
 * - lift: x を中心にした水平の丸い膜。z へ動く
 */
export type Move =
  | 'all'
  | { dome: readonly [z: number, r0: number, r1: number] }
  | { bow: readonly [z: number, half: number] }
  | { lift: readonly [x: number, r0: number, r1: number] };
export interface Item {
  shape: Shape;
  /** 線形の RGB */
  col: V3;
  metal?: number;
  rough?: number;
  at?: M4;
  /** 切り口の色を塗る平らな面 */
  flat?: boolean;
  move?: Move;
  /** 原点のまわりの円を、指向性 a + b cosθ の形にする */
  fan?: readonly [number, number];
  /** 動かす量の倍率 */
  gain?: number;
  /** 木目の濃さ */
  grain?: number;
  /** 編んだ金網の目の大きさ [mm] */
  mesh?: number;
  /** 金網の目の向こうを透かす。1 は回した形、2 は平らな面 */
  see?: 1 | 2;
  /** 手前の半分に写さない（中の部品） */
  solo?: boolean;
  /** 描く左右の範囲を絞る。手前の半分だけに付ける */
  near?: boolean;
  /** 電圧で明るくなる */
  heat?: boolean;
  glow?: number;
  /** 半透明で重ねる濃さ。なければ不透明 */
  alpha?: number;
}
export interface Frame {
  eye: V3;
  view: M4;
  back: V3;
  /** 膜の動き [mm]（誇張した後） */
  move: number;
  /** 空気の点の大きさ [px] */
  px: number;
  /** 手前の半分を残す幅 [mm]。0 なら切り開いた状態 */
  shut: number;
  /** 電圧の大きさ 0〜1 */
  heat: number;
  wave: Wave | null;
  /** 影を計算する範囲 */
  lit: { c: V3; r: number };
}
export interface Wave {
  /** 音源の位置（切り口の面の x, z）と、波を求める範囲の長さ [mm] */
  from: readonly [number, number];
  span: number;
  /** 遅れごとの圧力と、空気の動き（−1〜1） */
  hist: Float32Array;
  /** 正弦波なら、音源での位相 [周期] と 1 mm あたりの周期。高い音は波長が hist の間隔に近いので、式で求める */
  pure: readonly [phase: number, perMm: number] | null;
  /** 空気の点を動かす量 [mm] */
  amp: number;
  fade: number;
  /** 音の入らない範囲 x0 z0 x1 z1 */
  dead: readonly (readonly [number, number, number, number])[];
  /** 波を薄くして消す範囲（x の始まりと終わり） */
  tail: readonly [number, number];
}
/** 波の色を決める、遅れごとの点の数 */
export const HIST = 96;
const SHADOW = 2048,
  SUN = unit([-0.42, -0.72, 0.95]);
/** 頂点を動かす。bm の番号と bend の中身は bendOf() が決める */
const BEND = `uniform vec4 bend;uniform int bm;
vec3 carry(vec3 q){float d=bend.w;
 if(bm==5){float l=length(q.xy);if(l>0.)q.xy*=max(.03,abs(bend.x-bend.y*q.x/l));return q;}
 if(bm==4){q.z+=d*(1.-smoothstep(bend.y,bend.z,length(vec2(q.x-bend.x,q.y))));return q;}
 if(bm==2)d*=1.-smoothstep(bend.y,bend.z,length(vec2(q.y,q.z-bend.x)));
 if(bm==3){float u=(q.z-bend.x)/bend.y;d*=max(0.,1.-u*u);}
 q.x+=d;return q;}`;
function bendOf({ fan, move }: Item): readonly [bm: number, a: number, b: number, c: number] {
  if (fan) return [5, ...fan, 0];
  if (!move) return [0, 0, 0, 0];
  if (move === 'all') return [1, 0, 0, 0];
  if ('dome' in move) return [2, ...move.dome];
  if ('bow' in move) return [3, ...move.bow, 0];
  return [4, ...move.lift];
}
const VERT = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 M,V,L;${BEND}
out vec3 at,nrm,loc;out vec4 lit;
void main(){loc=p;vec4 q=M*vec4(p,1.);if(bm>0)q.xyz=carry(q.xyz);at=q.xyz;nrm=mat3(M)*n;lit=L*q;gl_Position=V*q;}`;
const FRAG = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 at,nrm,loc;in vec4 lit;out vec4 o;
uniform vec3 eye,sun,col,mat;uniform float size,shut,hot,net,glow,alpha;uniform int see;uniform sampler2DShadow depth;
float shade(){vec3 c=lit.xyz*.5+.5;if(c.x<0.||c.x>1.||c.y<0.||c.y>1.)return 1.;float s=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(depth,vec3(c.xy+vec2(i,j)*1.5/size,c.z-.0016));return s/9.;}
vec3 room(vec3 r,float ro){vec3 c=mix(vec3(.10,.095,.09),vec3(.62,.68,.76),smoothstep(-.3-ro,.95,r.z));
 float a=smoothstep(.55-ro*.4,.78+ro*.3,dot(r,normalize(vec3(-.6,-.5,.62)))),b=smoothstep(.8-ro*.4,.96,dot(r,normalize(vec3(.8,-.45,.3))));
 return c+a*.8*(1.-ro*.5)+b*.35*(1.-ro*.6);}
float h1(float n){return fract(sin(n)*43758.5453);}
float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);float a=i.x+i.y*57.;return mix(mix(h1(a),h1(a+1.),f.x),mix(h1(a+57.),h1(a+58.),f.x),f.y);}
/* 編んだ金網。x に針金の高さ、y に穴の広さを返す */
vec2 weave(vec2 q){vec2 g=abs(fract(q)-.5)*2.;vec2 w=max(fwidth(q)*2.,vec2(.02));
 float a=smoothstep(.45-w.x,.45+w.x,g.x),b=smoothstep(.45-w.y,.45+w.y,g.y);return vec2(max(g.x*a,g.y*b),max(a,b));}
void main(){if(shut>=0.&&at.y<-shut)discard;
 vec3 N=normalize(nrm),V=normalize(eye-at);bool back=dot(N,V)<0.;if(back)N=-N;
 float metal=mat.x,ro=mat.y,g=mat.z,dim=1.;vec3 c0=col;
 if(net>0.){float r=length(loc.xy),R=max(r,1.);vec2 q=vec2(atan(loc.y,loc.x)*max(4.,floor(max(R,3.)/net*1.2))*.9,loc.z/net);
  if(see==2){vec3 A=abs(normalize(nrm));q=(A.x>A.y&&A.x>A.z?at.yz:A.y>A.z?at.xz:at.xy)/net;}
  vec2 w=weave(q);if(see>0&&w.y<.5)discard;dim=mix(.16,1.,w.y);N=normalize(N+.35*(w.x-.5)*vec3(0.,0.,1.));}
 if(g>0.){vec2 q=abs(N.x)>.6?at.yz:(abs(N.y)>.6?at.xz:at.yx);
  if(abs(N.z)>.6)q=at.yx;
  float w=vn(vec2(q.x*.09+vn(q*.012)*3.,q.y*.004))*.6+vn(vec2(q.x*.45,q.y*.012))*.4;c0*=1.+(w-.5)*g;}
 float s=shade(),e=mix(90.,9.,ro);
 vec3 amb=mix(vec3(.16,.15,.145),vec3(.78,.84,.92),N.z*.5+.5);
 vec3 dif=c0*(amb*.62+vec3(1.,.96,.9)*max(0.,dot(N,sun))*s*1.05)*(1.-metal*.85);
 vec3 F=mix(vec3(.04),c0,metal);F+=(1.-F)*pow(1.-max(0.,dot(N,V)),5.)*(1.-ro)*.45;
 float spec=pow(max(0.,dot(N,normalize(sun+V))),e)*(e+8.)/60.*s;
 vec3 c=(dif+F*(room(reflect(-V,N),ro)*(.35+.4*s)+spec))*dim;
 c+=vec3(1.,.72,.2)*hot+col*glow;
 c/=1.+max(0.,max(c.r,max(c.g,c.b))-.82);
 o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.)*alpha;}`;
const DV = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 M,L;${BEND}out float y;
void main(){vec4 q=M*vec4(p,1.);if(bm>0)q.xyz=carry(q.xyz);y=q.y;gl_Position=L*q;}`;
const DF = `#version 300 es
precision highp float;in float y;uniform float shut;void main(){if(shut>=0.&&y<-shut)discard;}`;
const FIELD = `uniform vec2 S;uniform float span,amp;uniform vec2 tail;uniform vec2 hist[${HIST}];uniform vec3 pure;uniform vec4 dead[6];uniform int nd;
vec2 at0(float d){if(pure.z>0.){float a=6.2831853*(pure.x-pure.y*d);return vec2(sin(a),-cos(a));}
 float u=clamp(d/span*${HIST}.,0.,${HIST - 2}.99);int i=int(u);return mix(hist[i],hist[i+1],fract(u));}
bool quiet(vec2 q){for(int i=0;i<nd;i++){vec4 b=dead[i];if(q.x>b.x&&q.x<b.z&&q.y>b.y&&q.y<b.w)return true;}return false;}
vec3 tint(float p){return p>0.?vec3(.98,.60,.26):vec3(.30,.66,.94);}`;
const AV = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 V;out vec2 q;void main(){q=p.xz;gl_Position=V*vec4(p,1.);}`;
const AF = `#version 300 es
precision highp float;precision highp int;in vec2 q;out vec4 o;uniform float fade;${FIELD}
void main(){if(quiet(q))discard;float d=distance(q,S);float p=at0(d).x;float a=1.-exp(-abs(p)*1.1);
 a*=.5*fade*(1.-smoothstep(tail.x,tail.y,q.x));o=vec4(tint(p)*a,a);}`;
const PV = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 p;uniform mat4 V;uniform float px,fade;out float al;out vec3 cc;${FIELD}
void main(){vec2 q=p.xy;al=quiet(q)?0.:1.;float d=distance(q,S);vec2 h=at0(d);q+=normalize(q-S+1e-3)*h.y*amp;
 cc=mix(vec3(.62,.70,.78),mix(vec3(1.),tint(h.x),.45),min(1.,abs(h.x)));
 al*=mix(.2,.95,min(1.,abs(h.x)*1.3))*(1.-smoothstep(tail.x,tail.y,p.x));
 gl_Position=V*vec4(q.x,.02,q.y,1.);al*=fade;gl_PointSize=px*2.7;if(al<=0.)gl_Position=vec4(2.,2.,2.,1.);}`;
const PF = `#version 300 es
precision mediump float;in float al;in vec3 cc;out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.,a=al*(1.-smoothstep(.55,1.,d));o=vec4(cc*a,a);}`;

/** uniform の場所を覚えておくプログラム */
class Prog {
  private readonly m = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private readonly gl: WebGL2RenderingContext,
    readonly p: WebGLProgram,
  ) {}
  at(n: string): WebGLUniformLocation | null {
    if (!this.m.has(n)) this.m.set(n, this.gl.getUniformLocation(this.p, n));
    return this.m.get(n) ?? null;
  }
}
interface Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
}
export class Painter {
  private readonly meshes = new Map<Shape, Mesh>();
  private readonly depth: WebGLTexture;
  private readonly target: WebGLFramebuffer;
  private readonly quad: Mesh;
  private grid: Mesh | null = null;
  private gridKey = '';
  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly pr: Readonly<Record<'main' | 'shadow' | 'air' | 'dot', Prog>>,
  ) {
    this.depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    this.target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const e = 4000,
      y = 0.02;
    this.quad = this.load([-e, y, -e, e, y, -e, e, y, e, -e, y, -e, e, y, e, -e, y, e], 3);
  }
  /** WebGL2 が使えないか、シェーダを用意できなければ失敗する */
  static async make(canvas: HTMLCanvasElement): Promise<Painter> {
    const gl = getGL2(canvas, { antialias: true, alpha: false }),
      ps = [startProgram(gl, VERT, FRAG), startProgram(gl, DV, DF), startProgram(gl, AV, AF), startProgram(gl, PV, PF)];
    await Promise.all(ps.map((p) => programReady(gl, p)));
    const [main, shadow, air, dot] = ps.map((p) => new Prog(gl, p));
    return new Painter(gl, { main, shadow, air, dot });
  }
  private load(data: readonly number[], per: 3 | 6): Mesh {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    for (let i = 0; i < per / 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, per * 4, i * 12);
    }
    return { vao, buf, n: data.length / per };
  }
  /** 空気の点を並べる範囲と間隔 [mm] */
  field(x0: number, x1: number, z0: number, z1: number, step: number): void {
    const key = [x0, x1, z0, z1, step].join();
    if (key === this.gridKey) return;
    this.gridKey = key;
    const d: number[] = [],
      rnd = parkMiller(3);
    for (let z = z0, j = 0; z < z1; z += step * 0.87, j++)
      for (let x = x0 + (j % 2 ? step / 2 : 0); x < x1; x += step)
        d.push(x + (rnd() - 0.5) * step * 0.12, z + (rnd() - 0.5) * step * 0.12, rnd());
    if (this.grid) {
      this.gl.deleteVertexArray(this.grid.vao);
      this.gl.deleteBuffer(this.grid.buf);
    }
    this.grid = this.load(d, 3);
  }
  private put(it: Item, p: Prog, f: Frame): void {
    const { gl } = this;
    let b = this.meshes.get(it.shape);
    if (!b) {
      b = this.load(it.shape.data, 6);
      this.meshes.set(it.shape, b);
    }
    gl.uniformMatrix4fv(p.at('M'), false, it.at ?? identity());
    const [bm, a, c, d] = bendOf(it);
    gl.uniform1i(p.at('bm'), bm);
    gl.uniform4f(p.at('bend'), a, c, d, f.move * (it.gain ?? 1));
    gl.uniform1f(p.at('shut'), it.near ? f.shut : -1);
    gl.uniform1f(p.at('hot'), it.heat ? f.heat : 0);
    gl.bindVertexArray(b.vao);
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
  }
  private useField(p: Prog, f: Frame, w: Wave): void {
    const { gl } = this;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.at('V'), false, f.view);
    gl.uniform2f(p.at('S'), ...w.from);
    gl.uniform1f(p.at('span'), w.span);
    gl.uniform1f(p.at('amp'), w.amp);
    gl.uniform2f(p.at('tail'), ...w.tail);
    gl.uniform2fv(p.at('hist'), w.hist);
    gl.uniform3f(p.at('pure'), (w.pure?.[0] ?? 0) % 1, w.pure?.[1] ?? 0, w.pure ? 1 : 0);
    gl.uniform1i(p.at('nd'), w.dead.length);
    if (w.dead.length) gl.uniform4fv(p.at('dead'), w.dead.flat());
    gl.uniform1f(p.at('fade'), w.fade);
  }
  draw(items: readonly Item[], f: Frame): void {
    const { gl, pr } = this,
      { c, r } = f.lit,
      light = multiply(
        orthographic(r, 10, r * 6),
        lookAt([c[0] + SUN[0] * r * 3, c[1] + SUN[1] * r * 3, c[2] + SUN[2] * r * 3], c),
      );
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(pr.shadow.p);
    gl.uniformMatrix4fv(pr.shadow.at('L'), false, light);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    for (const i of items) if (!i.flat && !i.see && !i.alpha && !i.glow) this.put(i, pr.shadow, f);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(...f.back, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const m = pr.main;
    gl.useProgram(m.p);
    gl.uniformMatrix4fv(m.at('V'), false, f.view);
    gl.uniformMatrix4fv(m.at('L'), false, light);
    gl.uniform3f(m.at('eye'), ...f.eye);
    gl.uniform3f(m.at('sun'), ...SUN);
    gl.uniform1f(m.at('size'), SHADOW);
    gl.uniform1i(m.at('depth'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    const show = (i: Item): void => {
      gl.uniform3f(m.at('col'), ...i.col);
      gl.uniform3f(m.at('mat'), i.metal ?? 0, i.rough ?? 0.6, i.grain ?? 0);
      gl.uniform1f(m.at('net'), i.mesh ?? 0);
      gl.uniform1i(m.at('see'), i.see ?? 0);
      gl.uniform1f(m.at('glow'), i.glow ?? 0);
      gl.uniform1f(m.at('alpha'), i.alpha ?? 1);
      this.put(i, m, f);
    };
    for (const i of items) if (!i.alpha) show(i);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const i of items) if (i.alpha) show(i);
    const w = f.wave;
    if (w && w.fade > 0.01) {
      this.useField(pr.air, f, w);
      gl.bindVertexArray(this.quad.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.quad.n);
      if (this.grid) {
        this.useField(pr.dot, f, w);
        gl.uniform1f(pr.dot.at('px'), f.px);
        gl.bindVertexArray(this.grid.vao);
        gl.drawArrays(gl.POINTS, 0, this.grid.n);
      }
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
