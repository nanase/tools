/** 立体の部品と、切り口の面の空気を描く（WebGL2） */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { parkMiller } from '@lib/num/rng';
import { identity, lookAt, type M4, multiply, orthographic, unit, type V3 } from './matrix';
import type { Shape } from './shape';

export interface Item {
  shape: Shape;
  /** 線形の RGB */
  col: V3;
  metal?: number;
  rough?: number;
  at?: M4;
  flat?: boolean;
  /** 1 ならコーンと一緒に動く。[r0, r1] は、半径 r0 まで一緒に動き r1 で止まる */
  move?: 1 | readonly [number, number];
  /** 木目の濃さ */
  grain?: number;
  /** 手前の半分に写さない（中の部品） */
  solo?: boolean;
  /** 描く左右の範囲。手前の半分だけに付ける */
  near?: boolean;
  /** 電流で明るくなる */
  heat?: boolean;
  /** 2 つ目のユニットなど、動かす量の倍率 */
  gain?: number;
}
export interface Air {
  mode: 0 | 1;
  front: readonly [number, number];
  rear: readonly [number, number];
  port: readonly [number, number];
  /** 穴の内側の端 */
  portIn: readonly [number, number];
  portR: number;
  /** 開いた板の上下の端 */
  wall: readonly [number, number];
  /** 箱の内側と外側 x0 z0 x1 z1 */
  inside: readonly [number, number, number, number];
  outside: readonly [number, number, number, number];
  /** 大きさの目安。ウーファを 1 とする */
  size: number;
  /** 振動板が平らなときの位置。1 ならコーンの形 */
  plane: number;
}
export interface Frame {
  eye: V3;
  view: M4;
  back: V3;
  /** コーンの動き [mm]（誇張した後） */
  move: number;
  /** ポートの空気の動き [mm] */
  slug: number;
  air: Air;
  /** 距離ごとの圧力（前・ポート・箱の中・後ろ）× HIST */
  hist: Float32Array;
  /** 空気の点の大きさ [px] */
  px: number;
  /** 手前の半分を残す幅 [mm]。0 なら切り開いた状態 */
  shut: number;
  /** 空気の色の濃さ */
  fade: number;
  /** 電流の大きさ 0〜1 */
  heat: number;
  /** 画面の高さ from から to [px]（下から）で部品を背景に消す。k は消す強さ */
  lid: { from: number; to: number; k: number } | null;
}
/** 空気の色を決める、遅れごとの点の数 */
export const HIST = 32;
const SHADOW = 2048,
  SUN = unit([0.42, -0.72, 0.95]);

const BEND = `uniform vec3 bend;float carry(vec2 q){return bend.z*(1.-smoothstep(bend.x,bend.y,length(q)));}`;
const VERT = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 M,V,L;${BEND}
out vec3 at,nrm,loc;out vec4 lit;
void main(){vec3 r=p;r.z+=carry(p.xy);loc=p;vec4 q=M*vec4(r,1.);at=q.xyz;nrm=mat3(M)*n;lit=L*q;gl_Position=V*q;}`;
const FRAG = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 at,nrm,loc;in vec4 lit;out vec4 o;
uniform vec3 eye,sun,col,mat;uniform float size,shut,hot;uniform vec3 lid,back;uniform sampler2DShadow depth;
float shade(){vec3 c=lit.xyz*.5+.5;if(c.x<0.||c.x>1.||c.y<0.||c.y>1.)return 1.;float s=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(depth,vec3(c.xy+vec2(i,j)*1.5/size,c.z-.0016));return s/9.;}
vec3 room(vec3 r,float ro){vec3 c=mix(vec3(.10,.095,.09),vec3(.62,.68,.76),smoothstep(-.3-ro,.95,r.z));
 float a=smoothstep(.55-ro*.4,.78+ro*.3,dot(r,normalize(vec3(.6,-.5,.62)))),b=smoothstep(.8-ro*.4,.96,dot(r,normalize(vec3(-.8,-.45,.3))));
 return c+a*.8*(1.-ro*.5)+b*.35*(1.-ro*.6);}
float h1(float n){return fract(sin(n)*43758.5453);}
float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);float a=i.x+i.y*57.;return mix(mix(h1(a),h1(a+1.),f.x),mix(h1(a+57.),h1(a+58.),f.x),f.y);}
void main(){if(shut>=0.&&at.y<-shut)discard;
 vec3 N=normalize(nrm),V=normalize(eye-at);if(dot(N,V)<0.)N=-N;
 float metal=mat.x,ro=mat.y,g=mat.z;vec3 c0=col;
 if(g>0.){vec2 q=abs(N.x)>.6?at.yz:(abs(N.y)>.6?at.xz:at.xy);
  if(abs(N.z)>.6)q=at.yx;
  float w=vn(vec2(q.x*.09+vn(q*.012)*3.,q.y*.004))*.6+vn(vec2(q.x*.45,q.y*.012))*.4;c0*=1.+(w-.5)*g;}
 float s=shade(),e=mix(90.,9.,ro);
 vec3 amb=mix(vec3(.16,.15,.145),vec3(.78,.84,.92),N.z*.5+.5);
 vec3 dif=c0*(amb*.62+vec3(1.,.96,.9)*max(0.,dot(N,sun))*s*1.05)*(1.-metal*.85);
 vec3 F=mix(vec3(.04),c0,metal);F+=(1.-F)*pow(1.-max(0.,dot(N,V)),5.)*(1.-ro)*.45;
 float spec=pow(max(0.,dot(N,normalize(sun+V))),e)*(e+8.)/60.*s;
 vec3 c=dif+F*(room(reflect(-V,N),ro)*(.35+.4*s)+spec);
 c+=vec3(1.,.72,.2)*hot;
 c/=1.+max(0.,max(c.r,max(c.g,c.b))-.82);
 o=vec4(mix(pow(clamp(c,0.,1.),vec3(1./2.2)),back,lid.z*smoothstep(lid.x,lid.y,gl_FragCoord.y)),1.);}`;
const DV = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 M,L;${BEND}out float y;
void main(){vec3 r=p;r.z+=carry(p.xy);vec4 q=M*vec4(r,1.);y=q.y;gl_Position=L*q;}`;
const DF = `#version 300 es
precision highp float;in float y;uniform float shut;void main(){if(shut>=0.&&y<-shut)discard;}`;

/** 切り口の面の中の位置 q（x が前後、y が高さ）で、圧力と空気の動きを求める */
const FIELD = `
uniform int mode;uniform vec2 sF,sR,sP,sI;uniform float pR,zoom,plane;uniform vec2 wall;uniform vec4 box,outer;uniform vec4 hist[${HIST}];uniform vec2 mv;
float surf(float r){float a=r/zoom;
 if(plane<0.)return plane;
 return zoom*(a<18.?-26.-8.*a*a/324.:a<58.?mix(-34.,-6.,(a-18.)/40.):0.);}
vec4 at0(float d){float u=clamp(d/(40.*zoom),0.,${HIST - 2}.99);int i=int(u);return mix(hist[i],hist[i+1],fract(u));}
/* 板で隠れるなら縁を回る。xy は道のり・縁を回ったか、zw は最後に曲がった点 */
vec4 way(vec2 s,vec2 q){
 float t=s.x==q.x?-1.:(0.-s.x)/(q.x-s.x),z=mix(s.y,q.y,t);
 if(t>0.&&t<1.&&z>wall.x&&z<wall.y){vec2 a=vec2(0.,wall.x),b=vec2(0.,wall.y);
  float da=distance(s,a)+distance(a,q),db=distance(s,b)+distance(b,q);
  return da<db?vec4(da,1.,a):vec4(db,1.,b);}
 return vec4(distance(s,q),0.,s);}
float fall(float d){return 1./(1.+pow(d/(120.*zoom),1.35));}
bool inBox(vec2 q){return mode>0&&q.x>box.x&&q.x<box.z&&q.y>box.y&&q.y<box.w;}
bool ahead(vec2 q){float r=abs(q.y-sF.y);return r<72.*zoom?q.x>surf(r)+mv.x*(1.-smoothstep(58.,72.,r/zoom)):q.x>0.;}
bool inPort(vec2 q){return pR>0.&&abs(q.y-sP.y)<pR&&q.x<=0.&&q.x>sI.x;}
bool inWood(vec2 q){return mode>0&&!inBox(q)&&!inPort(q)&&q.x>outer.x&&q.x<outer.z&&q.y>outer.y&&q.y<outer.w&&!(abs(q.y-sF.y)<72.*zoom&&ahead(q));}
float press(vec2 q){
 if(mode==0){vec4 a=way(sF,q),b=way(sR,q);
  /* コーンのくぼみの中は前の空気、コーンのすぐ後ろは後ろの空気 */
  if(abs(q.y-sF.y)<72.*zoom&&q.x<=0.){vec2 e=vec2(0.,q.y>sF.y?wall.y:wall.x);
   if(ahead(q)){a.x=distance(sF,q);b.x=distance(sR,e)+distance(e,q);}else{b.x=distance(sR,q);a.x=distance(sF,e)+distance(e,q);}}
  return at0(a.x).x*fall(a.x)-at0(b.x).x*fall(b.x);}
 if(inPort(q)){float t=clamp(-q.x/-sI.x,0.,1.);return mix(hist[0].y*.8,hist[0].z,t);}
 if((q.x<0.&&inBox(q))||(abs(q.y-sF.y)<72.*zoom&&q.x<=0.&&q.x>box.x&&!ahead(q)))return hist[0].z;
 float d=distance(sF,q),e=distance(sP,q);
 return at0(d).x*fall(d)+(pR>0.?at0(e).y*fall(e):0.);}
vec2 shift(vec2 q){
 float r=abs(q.y-sF.y),near=(1.-smoothstep(40.*zoom,70.*zoom,r))*exp(-max(0.,abs(q.x-surf(r))-4.*zoom)/(60.*zoom));
 vec2 o=vec2(0.);
 float k=62.*zoom;
 if(mode==0){vec4 a=way(sF,q),b=way(sR,q);
  vec2 da=normalize(q-a.zw+1e-3),db=normalize(q-b.zw+1e-3);
  if(a.y>.5)da=normalize(q-a.zw+1e-3);
  o=da/(1.+pow(a.x/k,1.6))-db/(1.+pow(b.x/k,1.6));
  return mv.x*mix(o,vec2(1.,0.),near);}
 if(inPort(q))return vec2(mv.y,0.);
 if(inBox(q)&&!ahead(q)){
  float w=min(min(q.x-box.x,box.z-q.x),min(q.y-box.y,box.w-q.y))/(45.*zoom);w=clamp(w,0.,1.);
  vec2 b=normalize(q-sR+1e-3);o=-b*mv.x/(1.+pow(distance(q,sR)/k,1.3));
  if(pR>0.){vec2 c=q-sI;o-=normalize(c+1e-3)*mv.y/(1.+pow(length(c)/(pR*1.1),1.8));}
  return mix(o*w,vec2(mv.x,0.),near);}
 vec2 a=q-sF;o=normalize(a+1e-3)*mv.x/(1.+pow(length(a)/k,1.6));
 o=mix(o,vec2(mv.x,0.),near);
 if(pR>0.){vec2 c=q-sP;float n2=(1.-smoothstep(pR*.7,pR*1.3,abs(c.y)))*exp(-max(0.,c.x)/(pR*1.6))*step(0.,c.x);
  o+=mix(normalize(c+1e-3)/(1.+pow(length(c)/(pR*1.1),1.8)),vec2(1.,0.),n2)*mv.y;}
 return o;}
vec3 tint(float p){return p>0.?vec3(.98,.60,.26):vec3(.30,.66,.94);}`;
const AV = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 V;out vec2 q;void main(){q=p.xz;gl_Position=V*vec4(p,1.);}`;
const AF = `#version 300 es
precision highp float;precision highp int;in vec2 q;out vec4 o;uniform float fade;${FIELD}
void main(){if(inWood(q))discard;float p=press(q);float a=1.-exp(-abs(p)*1.15);
 float in2=(inBox(q)&&!ahead(q))||inPort(q)?1.:0.;
 a*=mix(.55,.66,in2);a*=fade;o=vec4(tint(p)*a,a);}`;
const PV = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec3 p;uniform mat4 V;uniform float px,fade;out float al;out vec3 cc;${FIELD}
void main(){vec2 q=p.xy;al=inWood(q)?0.:1.;vec2 s=shift(q);q+=s;
 float pr=press(p.xy);cc=mix(vec3(.62,.70,.78),mix(vec3(1.),tint(pr),.45),min(1.,abs(pr)));
 al*=mix(.17,.95,min(1.,abs(pr)*1.3));
 gl_Position=V*vec4(q.x,.02,q.y,1.);al*=fade;gl_PointSize=px*2.7;if(al<=0.)gl_Position=vec4(2.,2.,2.,1.);}`;
const PF = `#version 300 es
precision mediump float;in float al;in vec3 cc;out vec4 o;
void main(){float d=length(gl_PointCoord-.5)*2.,a=al*(1.-smoothstep(.55,1.,d));o=vec4(cc*a,a);}`;

/** 組んだシェーダと、名前で引く uniform */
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
  /** 切り口の面いっぱいの四角 */
  private readonly quad: Mesh;
  /** 空気の点 */
  private grid: Mesh | null = null;
  private gridKey = '';
  /** 影を計算する範囲の中心と広さ */
  lit: { c: V3; r: number } = { c: [0, 0, 0], r: 1 };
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
    const e = 3000,
      y = 0.05;
    this.quad = this.load([-e, y, -e, e, y, -e, e, y, e, -e, y, -e, e, y, e, -e, y, e], 3);
  }
  /** シェーダの用意を待って作る。WebGL2 が使えなければ失敗する */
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
  /** 空気の点を置く範囲と間隔 [mm] */
  field(x0: number, x1: number, z0: number, z1: number, step: number): void {
    const key = [x0, x1, z0, z1, step].join();
    if (key === this.gridKey) return;
    this.gridKey = key;
    const d: number[] = [];
    const rnd = parkMiller(3);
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
    const m = f.move * (it.gain ?? 1);
    if (!it.move) gl.uniform3f(p.at('bend'), 0, 1, 0);
    else if (it.move === 1) gl.uniform3f(p.at('bend'), 1e6, 2e6, m);
    else gl.uniform3f(p.at('bend'), it.move[0], it.move[1], m);
    gl.uniform1f(p.at('shut'), it.near ? f.shut : -1);
    gl.uniform1f(p.at('hot'), it.heat ? f.heat * 0.55 : 0);
    gl.bindVertexArray(b.vao);
    gl.drawArrays(gl.TRIANGLES, 0, b.n);
  }
  private useField(p: Prog, f: Frame, a: Air): void {
    const { gl } = this;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.at('V'), false, f.view);
    gl.uniform1i(p.at('mode'), a.mode);
    for (const [k, v] of [
      ['sF', a.front],
      ['sR', a.rear],
      ['sP', a.port],
      ['sI', a.portIn],
      ['wall', a.wall],
    ] as const)
      gl.uniform2f(p.at(k), ...v);
    gl.uniform4f(p.at('box'), ...a.inside);
    gl.uniform4f(p.at('outer'), ...a.outside);
    gl.uniform1f(p.at('pR'), a.portR);
    gl.uniform1f(p.at('zoom'), a.size);
    gl.uniform1f(p.at('plane'), a.plane);
    gl.uniform2f(p.at('mv'), f.move, f.slug);
    gl.uniform4fv(p.at('hist'), f.hist);
    gl.uniform1f(p.at('fade'), f.fade);
  }
  draw(items: readonly Item[], f: Frame): void {
    const { gl, pr } = this;
    const { c, r } = this.lit,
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
    for (const i of items) if (!i.flat) this.put(i, pr.shadow, f);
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
    gl.uniform3f(m.at('back'), ...f.back);
    gl.uniform3f(m.at('lid'), f.lid?.from ?? 0, f.lid?.to ?? 1, f.lid?.k ?? 0);
    gl.uniform1i(m.at('depth'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    for (const i of items) {
      gl.uniform3f(m.at('col'), ...i.col);
      gl.uniform3f(m.at('mat'), i.metal ?? 0, i.rough ?? 0.6, i.grain ?? 0);
      this.put(i, m, f);
    }
    if (f.fade < 0.01) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.useField(pr.air, f, f.air);
    gl.bindVertexArray(this.quad.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.quad.n);
    if (this.grid) {
      this.useField(pr.dot, f, f.air);
      gl.uniform1f(pr.dot.at('px'), f.px);
      gl.bindVertexArray(this.grid.vao);
      gl.drawArrays(gl.POINTS, 0, this.grid.n);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
