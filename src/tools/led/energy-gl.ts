/** 立体のバンド図の段と、電子・正孔を WebGL2 で描く。長さの単位と形は land.ts にある */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Pose } from '@lib/ui/turn';
import { type Carriers, COUNT, dropAt } from './carriers';
import { HALF_X, HALF_Z, type Land, lower, RAMP, upper, WELL } from './land';

/** シェーダに渡す影と穴の数の上限 */
const MAX = COUNT + 12;
/** 段の厚み・粒の半径・視野の広さ */
const THICK = 0.13,
  BALL = 0.235,
  FOCUS = 3.2;
const DECK_V = `#version 300 es
in vec3 p,n;in vec2 u;
uniform mat4 vp;
out vec3 P,N;flat out vec2 U;
void main(){P=p;N=n;U=u;gl_Position=vp*vec4(p,1.);}`;
/* U.x は 0 が上の段・1 が下の段、U.y は 0 が上の面・1 が側面・2 が下の面 */
const DECK_F = `#version 300 es
precision highp float;
in vec3 P,N;flat in vec2 U;out vec4 o;
uniform vec3 eye,lc;uniform float lb,gw,dead;
uniform vec4 el[${MAX}],ho[${MAX}];uniform int ne,nh;
float line(float x,float w){float f=fwidth(x);return 1.-smoothstep(w,w+1.4,abs(fract(x-.5)-.5)/f);}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P);
  bool up=U.x<.5,well=abs(P.x)<${WELL.toFixed(3)}+.001;
  vec3 rim=up?vec3(.30,.78,.92):vec3(1.,.62,.32),c=up?vec3(.022,.062,.092):vec3(.088,.042,.020);
  float em=0.;
  if(U.y<.5){
    c*=1.+.35*sin(P.x*.9+P.z*.7);
    c+=rim*.055*max(line(P.x/.775,.6),line(P.z/.75,.6));
    float e=min(${HALF_Z.toFixed(2)}-abs(P.z),${HALF_X.toFixed(2)}-abs(P.x));
    em=(1.-smoothstep(.03,.06,e))*1.1+(1.-smoothstep(0.,.45,e))*.10;
  }else{c*=.8;em=U.y>1.5?0.:.10;}
  vec3 L=normalize(vec3(-.35,.85,.55)),h=normalize(L+v);
  vec3 col=c*(.42+1.25*max(dot(n,L),0.))+vec3(.5,.62,.72)*pow(max(dot(n,h),0.),26.)*.16+rim*.10*pow(1.-max(dot(n,v),0.),3.);
  /* 発光層からの光 */
  vec3 dl=vec3(clamp(P.x,-.6,.6),up?gw*.5-.1:-.1,clamp(P.z,-1.2,1.2))-P;
  float r2=dot(dl,dl);
  vec3 ld=dl/sqrt(r2+1e-4);
  float face=up?.45+.55*abs(dot(n,ld)):max(dot(n,ld),0.)*.9+.1;
  col+=lc*lb*face*(1.7/(1.+1.1*r2))*(up?.55:1.)+lc*lb*pow(max(dot(reflect(-ld,n),v),0.),18.)*.9/(1.+.4*r2);
  /* 電子の影 */
  if(up&&U.y<.5)for(int i=0;i<ne;i++){vec2 d=P.xz-el[i].xz;float q=dot(d,d);if(q<.5)col*=1.-.78*exp(-q/.036)*el[i].w;}
  /* 正孔: 面に開いた穴と、+ の記号 */
  if(!up&&U.y<.5)for(int i=0;i<nh;i++){
    vec2 d=P.xz-ho[i].xz;
    float q=length(d),R=${BALL};
    if(q>=.5)continue;
    float in_=1.-smoothstep(R-.012,R+.012,q);
    vec2 w=-v.xz/max(v.y,.2)*.055,a=abs(d);
    vec3 pit=mix(vec3(.42,.21,.09),vec3(.012,.008,.006),smoothstep(-.02,.05,R-length(d+w)))+lc*lb*.12;
    col=mix(col,pit,in_*ho[i].w);
    vec2 bar=1.-smoothstep(vec2(.10),vec2(.12),a),thin=1.-smoothstep(vec2(.018),vec2(.034),a);
    col=mix(col,vec3(1.,.72,.42),max(bar.x*thin.y,bar.y*thin.x)*ho[i].w*.95);
    col=mix(col,vec3(1.,.72,.42),(1.-smoothstep(.012,.034,abs(q-R-.006)))*ho[i].w);
    col+=vec3(1.,.55,.2)*.16*exp(-max(q-R,0.)*9.)*(1.-in_)*ho[i].w;
  }
  col+=rim*em;
  float a=1.;
  /* 発光層の上の段は、下の段の光が見えるよう透かす */
  if(up&&well&&U.y<.5){
    a=clamp(.30+.35*pow(1.-max(dot(n,v),0.),2.)+em,0.,1.);
    col=mix(col,lc*(.05+.3*min(lb,1.))+rim*.14,.6)+lc*lb*.18+rim*em;
  }
  col*=mix(1.,.42,dead);
  o=vec4(pow(col/(1.+.35*col),vec3(.4545))*a,a);
}`;
const BALL_V = `#version 300 es
in vec2 q;in vec4 c;in vec2 k;
uniform mat4 vp;uniform vec3 R,T,F;
out vec2 Q;out vec3 C;flat out vec2 K;
void main(){Q=q;K=k;C=c.xyz;gl_Position=vp*vec4(c.xyz+(R*q.x+T*q.y)*c.w*1.06+F*c.w,1.);}`;
/* K.x は落ちた割合、K.y は濃さ */
const BALL_F = `#version 300 es
precision highp float;
in vec2 Q;in vec3 C;flat in vec2 K;out vec4 o;
uniform vec3 R,T,F,lc;uniform float lb,dead;
void main(){
  vec2 q=Q*1.06,s=q-vec2(-.34,.52);
  float r=length(q),w=fwidth(r),a=1.-smoothstep(1.-w,1.+w*.5,r);
  if(a<=0.)discard;
  float z=sqrt(max(0.,1.-r*r));
  vec3 n=normalize(R*q.x+T*q.y+F*z),L=normalize(vec3(-.35,.85,.55));
  vec3 col=vec3(.10,.50,.68)*(.32+1.15*max(dot(n,L),0.))+vec3(.9,1.,1.)*exp(-dot(s,s)/.022)*.7+vec3(.2,.6,.75)*pow(1.-z,3.)*.5;
  float r2=dot(C,C);
  col+=lc*lb*max(dot(n,-C/sqrt(r2+.01)),0.)*2.2/(1.+.7*r2)+lc*K.x*.8;
  float m=(1.-smoothstep(.46,.46+w*1.5,abs(q.x)))*(1.-smoothstep(.10,.10+w*1.5,abs(q.y)));
  col=mix(col,vec3(.96,1.,1.),m)*mix(1.,.42,dead);
  o=vec4(pow(col/(1.+.35*col),vec3(.4545)),1.)*a*K.y;
}`;

type V3 = readonly [number, number, number];
export interface Spot {
  x: number;
  y: number;
  /** 長さ 1 の画面での大きさ [px] */
  k: number;
}
interface Ready {
  gl: WebGL2RenderingContext;
  deck: Program;
  ball: Program;
}
/** プログラムと、頂点の並び・動く頂点の入れ物 */
class Program {
  readonly vao: WebGLVertexArrayObject;
  readonly data: WebGLBuffer;
  private readonly places = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private readonly gl: WebGL2RenderingContext,
    readonly prog: WebGLProgram,
  ) {
    this.vao = gl.createVertexArray();
    this.data = gl.createBuffer();
  }
  u(name: string): WebGLUniformLocation | null {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.prog, name));
    return this.places.get(name) ?? null;
  }
  /** いま結んでいる入れ物から読む属性。each なら図形ごとに 1 つ進める */
  attribs(list: readonly (readonly [name: string, size: number])[], each = false): void {
    const { gl } = this,
      stride = 4 * list.reduce((s, [, n]) => s + n, 0);
    let at = 0;
    for (const [name, size] of list) {
      const l = gl.getAttribLocation(this.prog, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, at);
      if (each) gl.vertexAttribDivisor(l, 1);
      at += size * 4;
    }
  }
  /** 使い始め、動く頂点を送る */
  begin(data: Float32Array): void {
    const { gl } = this;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.data);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  }
}

export interface EnergyLight {
  /** 光の色（線形） */
  color: V3;
  lit: number;
  broken: boolean;
}
export class EnergyGL {
  private r: Ready | null = null;
  private vp = new Float32Array(16);
  private right: V3 = [1, 0, 0];
  private up: V3 = [0, 1, 0];
  private front: V3 = [0, 0, 1];
  private eye: V3 = [0, 0, 1];
  private w = 1;
  private h = 1;
  constructor(private readonly cv: HTMLCanvasElement) {}

  async init(): Promise<void> {
    const gl = getGL2(this.cv, { alpha: true, antialias: true, premultipliedAlpha: true }),
      deckP = startProgram(gl, DECK_V, DECK_F),
      ballP = startProgram(gl, BALL_V, BALL_F);
    await programReady(gl, deckP);
    await programReady(gl, ballP);
    const deck = new Program(gl, deckP),
      ball = new Program(gl, ballP);
    gl.bindVertexArray(deck.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, deck.data);
    deck.attribs([
      ['p', 3],
      ['n', 3],
      ['u', 2],
    ]);
    gl.bindVertexArray(ball.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    ball.attribs([['q', 2]]);
    gl.bindBuffer(gl.ARRAY_BUFFER, ball.data);
    ball.attribs(
      [
        ['c', 4],
        ['k', 2],
      ],
      true,
    );
    this.r = { gl, deck, ball };
  }
  drop(): void {
    this.r = null;
  }

  /** 視点を決める。dist は中心からの距離、down は図を下へずらす量 [px] */
  view(pose: Pose, dist: number, down: number, w: number, h: number, dpr: number): void {
    resizeCanvas(this.cv, w, h, dpr);
    this.w = w;
    this.h = h;
    const cy = Math.cos(pose.yaw),
      sy = Math.sin(pose.yaw),
      cp = Math.cos(pose.pitch),
      sp = Math.sin(pose.pitch);
    const F: V3 = [sy * cp, sp, cy * cp],
      R: V3 = [cy, 0, -sy],
      T: V3 = [-sy * sp, cp, -cy * sp];
    this.front = F;
    this.right = R;
    this.up = T;
    this.eye = [F[0] * dist, F[1] * dist, F[2] * dist];
    const near = 1,
      far = 80,
      fx = (FOCUS * h) / w,
      oy = (2 * down) / h,
      a = (far + near) / (near - far),
      b = (2 * far * near) / (near - far);
    /* 視点は F の向きに dist 離れた所にあり、R・T とは直交するので、平行移動は奥行きだけ */
    this.vp = new Float32Array(
      [0, 1, 2]
        .flatMap((i) => [fx * R[i], FOCUS * T[i] + oy * F[i], a * F[i], -F[i]])
        .concat([0, -oy * dist, b - a * dist, dist]),
    );
  }
  at(x: number, y: number, z: number): Spot {
    const m = this.vp,
      w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return {
      x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w / 2 + 0.5) * this.w,
      y: (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w / 2) * this.h,
      k: (FOCUS * this.h) / 2 / w,
    };
  }
  draw(l: Land, c: Carriers, light: EnergyLight): void {
    if (!this.r) return;
    const { gl, deck, ball } = this.r,
      balls: number[] = [],
      shadows: number[] = [],
      holes: number[] = [];
    /* 端では、電極から出入りするように薄くする */
    for (const e of c.electrons) {
      const a = Math.min(1, Math.max(0, (HALF_X - e.q) * 4 + 0.6), e.age * 4);
      balls.push(e.q, e.y + BALL, e.z, BALL, 0, a);
      shadows.push(e.q, 0, e.z, a);
    }
    for (const h of c.holes)
      holes.push(-h.q, 0, h.z, Math.min(1, h.age * 4, Math.max(0, (Math.abs(h.q - WELL) - 0.14) * 9)));
    for (const d of c.drops) {
      const [x, y, z] = dropAt(d, l);
      balls.push(x, y + BALL * (1 - d.t * d.t), z, BALL, d.t, 1);
      holes.push(d.x1, 0, d.z1, 1);
    }
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const { data, solid, glass } = mesh(l),
      common = (p: Program): void => {
        gl.uniformMatrix4fv(p.u('vp'), false, this.vp);
        gl.uniform3f(p.u('lc'), ...light.color);
        gl.uniform1f(p.u('lb'), light.lit);
        gl.uniform1f(p.u('dead'), +light.broken);
      },
      list = (name: string, v: number[]): void => {
        gl.uniform4fv(deck.u(name), new Float32Array(v.slice(0, MAX * 4)));
      };
    deck.begin(data);
    common(deck);
    gl.uniform3f(deck.u('eye'), ...this.eye);
    gl.uniform1f(deck.u('gw'), l.gap);
    gl.uniform1i(deck.u('ne'), Math.min(MAX, shadows.length / 4));
    gl.uniform1i(deck.u('nh'), Math.min(MAX, holes.length / 4));
    list('el', shadows);
    list('ho', holes);
    gl.drawArrays(gl.TRIANGLES, 0, solid);
    ball.begin(new Float32Array(balls));
    common(ball);
    gl.uniform3f(ball.u('R'), ...this.right);
    gl.uniform3f(ball.u('T'), ...this.up);
    gl.uniform3f(ball.u('F'), ...this.front);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, balls.length / 6);
    /* 透ける段は、奥を描いた後に重ねる */
    gl.useProgram(deck.prog);
    gl.bindVertexArray(deck.vao);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, solid, glass);
    gl.depthMask(true);
  }
}

/** 段の横の刻み。坂は細かく、発光層の端は段差になる */
const XS: readonly number[] = (() => {
  const seg = (a: number, b: number, n: number): number[] =>
    Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  return [
    ...seg(-HALF_X, -WELL - RAMP, 4),
    ...seg(-WELL - RAMP, -WELL - 1e-4, 26),
    ...seg(-WELL, WELL, 2),
    ...seg(WELL + 1e-4, WELL + RAMP, 26),
    ...seg(WELL + RAMP, HALF_X, 4),
  ];
})();
/** 上下の段の三角形。透ける部分（発光層の上の段）は後ろにまとめる。solid と glass は頂点の数 */
function mesh(l: Land): { data: Float32Array; solid: number; glass: number } {
  const solid: number[] = [],
    glass: number[] = [];
  const quad = (to: number[], ps: readonly V3[], n: V3, deck: number, face: number): void => {
    for (const i of [0, 1, 2, 0, 2, 3]) to.push(...ps[i], ...n, deck, face);
  };
  for (const [deck, f] of [
    [1, lower],
    [0, upper],
  ] as const) {
    for (let i = 1; i < XS.length; i++) {
      const x0 = XS[i - 1],
        x1 = XS[i],
        y0 = f(l, x0),
        y1 = f(l, x1),
        len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1e-6) continue;
      const n: V3 = [(y0 - y1) / len, (x1 - x0) / len, 0],
        clear = !deck && Math.abs(x0 + x1) / 2 < WELL,
        edge = (z: number, dy: number): readonly [V3, V3] => [
          [x0, y0 + dy, z],
          [x1, y1 + dy, z],
        ],
        [a, b] = edge(HALF_Z, 0),
        [d, c] = edge(-HALF_Z, 0);
      quad(clear ? glass : solid, [a, b, c, d], n, deck, 0);
      if (clear) continue;
      const [a2, b2] = edge(HALF_Z, -THICK),
        [d2, c2] = edge(-HALF_Z, -THICK);
      quad(solid, [a2, b2, b, a], [0, 0, 1], deck, 1);
      quad(solid, [d2, c2, c, d], [0, 0, -1], deck, 1);
      quad(solid, [a2, b2, c2, d2], [-n[0], -n[1], 0], deck, 2);
    }
    for (const s of [-1, 1]) {
      const x = s * HALF_X,
        y = f(l, x);
      quad(
        solid,
        [
          [x, y - THICK, HALF_Z],
          [x, y - THICK, -HALF_Z],
          [x, y, -HALF_Z],
          [x, y, HALF_Z],
        ],
        [s, 0, 0],
        deck,
        1,
      );
    }
  }
  return { data: new Float32Array([...solid, ...glass]), solid: solid.length / 8, glass: glass.length / 8 };
}
