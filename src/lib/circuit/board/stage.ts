/**
 * 回路の立体を WebGL2 で描く。向きと大きさは view.ts、形は scene.ts が決める。
 * 基板の面は奥行きを比べずに順に塗り、影は部品を面へ押しつけて 1 回だけ重ねる。文字は 2D のキャンバスに、いつも正面を向けて描く
 * 前のコマから変わるものがなければ描かない（canvas には前の絵が残る）
 */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { ContextLostError, programReady, startProgram } from '@lib/gfx/gl-program';
import { type Mesh, rgb, STRIDE, type V3 } from '@lib/gfx/mesh';
import { clamp } from '@lib/num/clamp';
import { RM } from '@lib/ui/motion';
import { type Spot, settle } from './labels';
import { DECK, KNOB, type Label, type Light, type Look, NETS, type Scene } from './scene';
import { GAP, segments } from './segments';
import { KY, type View } from './view';

/** 1 コマの回路の様子 */
export interface Now {
  /** 線の電圧 [V] と、経路ごとの電流 [A] */
  n: Partial<Record<string, number>>;
  I: Partial<Record<string, number>>;
  /** 色を VCC の側の端にする電圧 [V] */
  vmax: number;
  /** 粒を動かす実際の時間 [s]（一時停止中は 0） */
  dt: number;
  /** 押したボタン・光る部品の明るさ（0〜1）・出さない部品 */
  down: Partial<Record<string, boolean>>;
  lit: Partial<Record<string, number>>;
  off: readonly string[];
  /** 回る部品（Scene.looks の axis）の角度 [rad] */
  turn?: Partial<Record<string, number>>;
  /**
   * 経路ごとの、始めから通った電荷 [C]。経路の向きを正とする。渡すと、粒の位置をこの量だけで決め、speed と dt は使わない。
   * null の経路しか通らない線には粒を出さない
   */
  q?: Partial<Record<string, number | null>>;
  /** 1 C で粒が進む長さ [回路図の単位]。q と一緒に渡す */
  gain?: number;
}

/** 0 V・いちばん高い電圧・いちばん低い負の電圧の色 */
const V0 = rgb('#8796a6'),
  V1 = rgb('#b2e84c'),
  VN = rgb('#cf8dff');
/** 点いた部品の色を決めていないときの、赤い LED の色 */
const LED: Light = { edge: [1, 0.27, 0.18], face: [1, 0.66, 0.5], halo: [1, 0.38, 0.26] };
/** 透ける部品を正面から見たときの濃さ。奥の面も重ねて描き、その面は縁と同じ濃さになるので、実際はもっと濃く見える */
const CLEAR = 0.16;
/** 視点のボタンがない図で、文字がよける場所 */
const NO_BAR = { offsetLeft: -99, offsetTop: -99, offsetWidth: 0, offsetHeight: 0 };
const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** 軸のまわりに a だけ回す行列（列の順） */
function rot(axis: Look['axis'], a: number): number[] {
  if (!axis || !a) return STILL;
  const c = Math.cos(a),
    s = Math.sin(a);
  return axis === 'z' ? [c, s, 0, -s, c, 0, 0, 0, 1] : [1, 0, 0, 0, c, s, 0, -s, c];
}

const VS = `#version 300 es
in vec3 p,n,c,e;in float g;
uniform vec3 uX,uY,uD,uC,uO,uQ,uNet[${NETS}];uniform float uV[${NETS}];uniform mat3 uM;uniform vec2 uP;uniform float uSh;
out vec3 vn,vc,ve;out float vg;
void main(){
  vec3 q=uM*(p-uQ)+uQ+uO;
  if(uSh>.5){q.xy+=max(q.z,0.)*vec2(.55,.26);q.z=0.;}
  q-=uC;
  gl_Position=vec4(dot(q,uX)+uP.x,dot(q,uY)+uP.y,-dot(q,uD)/900.,1.);
  vn=uM*n;vg=g;
  vc=e.x<0.?c:mix(uNet[int(e.x)],uNet[int(e.y)],e.z);
  ve=e.x<0.?vec3(0.):vec3(uV[int(e.x)],uV[int(e.y)],e.z);
}`;
const vec3 = (c: V3): string => `vec3(${c.map((x) => x.toFixed(5)).join()})`;
const FS = `#version 300 es
precision highp float;
in vec3 vn,vc,ve;in float vg;
uniform vec3 uD,uW[2];uniform float uSh,uE,uA;
out vec4 o;
void main(){
  if(uSh>.5){o=vec4(.016,.063,.122,1.)*.42;return;}
  if(dot(vn,vn)<.01){o=vec4(vc*vg,vg);return;}
  vec3 N=normalize(vn),L=normalize(vec3(-.55,-.26,1.)),H=normalize(L+uD);
  float d=max(dot(N,L),0.)/.854;
  vec3 k=vc;
  /* 正の線と負の線をつなぐ面では、途中で 0 V の色を通る */
  if(ve.x*ve.y<0.){float v=mix(ve.x,ve.y,ve.z);k=mix(${vec3(V0)},v<0.?${vec3(VN)}:${vec3(V1)},abs(v));}
  k*=(.5+.5*d+.1*max(N.y,0.)+.05*N.z);
  float s=pow(max(dot(N,H),0.),30.)*vg*.5,f=max(dot(N,uD),0.);
  vec3 w=mix(uW[0],uW[1],f*f);
  if(uA<1.){
    /* 透ける部品。縁ほど濃く、つやは透けない */
    float a=min(1.,mix(uA,.9,uE)+(1.-f)*(1.-f)*.45);
    o=vec4(mix(k,w,uE)*a+s,min(1.,a+s));
    return;
  }
  o=vec4(mix(k+s,w,uE),1.);
}`;
/* 粒と、点いた LED のまわりの光。a.w は手前へ寄せる量（寝かせた部品の中を通る粒を、部品より手前に描く）。
   点の大きさには端末ごとの上限があるので、拡大すると大きくなる光は、点ではなく四角形で描く */
const VP = `#version 300 es
in vec4 a;
uniform vec3 uX,uY,uD,uC;uniform vec2 uP;uniform float uR,uG,uZ;uniform vec2 uV;
out vec2 k;
void main(){
  vec3 q=a.xyz-uC;
  k=uG>0.?vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.:vec2(0.);
  gl_Position=vec4(vec2(dot(q,uX),dot(q,uY))+uP+k*uZ*uR/uV,-(dot(q,uD)+a.w)/900.,1.);
  gl_PointSize=6.*uR;
}`;
const FP = `#version 300 es
precision highp float;
uniform float uG;uniform vec3 uW;
in vec2 k;
out vec4 o;
void main(){
  if(uG>0.){float g=max(0.,1.-length(k));o=vec4(uW,1.)*(g*g*.7+g*.12)*uG;return;}
  float r=length(gl_PointCoord*2.-1.);
  float w=fwidth(r),a=1.-smoothstep(1.-w,1.,r);
  if(a<=0.)discard;
  o=vec4(mix(vec3(1.,.847,.29),vec3(.114,.086,0.),smoothstep(.72-w,.72+w,r)),1.)*a;
}`;

/** 粒の列。of は [電流の名前, 向き] の組 */
interface Run {
  of: [string, 1 | -1][];
  pts: V3[];
  /** 始点からの長さ（回路図の座標） */
  at: number[];
  len: number;
  n: number;
  gap: number;
  ph: number;
}
/** 文字の太さ・大きさ・色と、書体の CSS 変数 */
interface Font {
  f: string;
  px: number;
  c: string;
  v: string;
}
const font = (f: string, px: number, c: string, v = '--mono'): Font => ({ f, px, c, v });
const FONT: Record<string, Font> = {
  's-l': font('italic 400', 13, '#f3f7fa', '--math'),
  's-v': font('600', 12.4, '#f3f7fa'),
  's-t': font('400', 11.2, '#d3dde6'),
  's-n': font('400', 10.4, '#d3dde6'),
  act: font('700', 12, '#ffa56e', '--sans'),
  ic: font('400', 11.2, '#cdd4da'),
  ic5: font('700', 18, '#f1f4f6'),
};
/** 文字の 1 行。a は下付きの前までの幅、y は中央からの高さ */
interface Row {
  F: Font;
  t: string;
  sub: string;
  a: number;
  w: number;
  y: number;
}

/** WebGL2 の側の物。文脈を失ったら捨てて、戻ったときに作り直す */
interface Gpu {
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  pts: WebGLProgram;
  u: (k: string) => WebGLUniformLocation | null;
  q: (k: string) => WebGLUniformLocation | null;
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  dotVao: WebGLVertexArrayObject;
  dotBuf: WebGLBuffer;
}
const places = (gl: WebGL2RenderingContext, p: WebGLProgram, names: string[]) => {
  const m = new Map(names.map((k) => [k, gl.getUniformLocation(p, k)]));
  return (k: string) => m.get(k) ?? null;
};

export class Stage {
  private readonly tx: CanvasRenderingContext2D;
  private gpu: Gpu | null = null;
  /** 準備の番号。途中で文脈を失ったら、その準備の結果を使わない */
  private turn = 0;
  /** 三角形の頂点と、部分ごとの [始まり, 数] */
  private verts = new Float32Array(0);
  private readonly part = new Map<string, [number, number]>();
  /** 線の色と、いちばん高い電圧を 1 とした電圧（−1〜1） */
  private readonly net = new Float32Array(NETS * 3);
  private readonly volt = new Float32Array(NETS);
  /** 文字を描いたときの、線の色にそろえた文字の色 */
  private toned = '';
  private dots = new Float32Array(4 * 512);
  private nDots = 0;
  private runs: Run[] = [];
  private scene: Scene | null = null;
  private down: Now['down'] = {};
  private lit: Now['lit'] = {};
  private off: Now['off'] = [];
  private turned: Partial<Record<string, number>> = {};
  private readonly texts = new Map<string, string>();
  private readonly sized = new Map<string, ReturnType<Stage['rows']>>();
  private readonly spots = new Map<number, Spot>();
  /** 次は文字をならさずに置く */
  private fresh = true;
  private readonly fams = new Map<string, string>();
  /** 図の大きさ [CSS の px]。測るまでは描かない */
  private w = 0;
  private h = 0;
  /** 描いたときの視点の番号。−1 なら次のコマで文字も描き直す */
  private stamp = -1;
  /** 前のコマから変わったか */
  private stale = true;

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly tv: HTMLCanvasElement,
    private readonly view: View,
    /** 図の右下の、視点のボタンの列。文字を下に隠さない。視点を固定した図にはない */
    private readonly bar: HTMLElement | null,
    /** 電流 [A] → 粒の速さ [回路図の単位/秒]。0 なら粒を出さない。負の値は渡さない。粒の位置を電荷で決める図では使わない */
    private readonly speed: (i: number) => number = () => 0,
  ) {
    this.tx = tv.getContext('2d') as CanvasRenderingContext2D;
    /* 大きさを書くと絵が消えるので、ここでは測るだけにして、描く直前に書く */
    new ResizeObserver(([e]) => {
      this.w = e.contentRect.width;
      this.h = e.contentRect.height;
      this.touch();
    }).observe(cv);
    /* 書体が届いたら測り直す */
    const fonts = () => {
      this.sized.clear();
      this.fams.clear();
      this.fresh = true;
      this.touch();
    };
    void document.fonts.ready.then(fonts);
    document.fonts.addEventListener('loadingdone', fonts);
  }

  /** WebGL2 の準備。文脈が戻ったときにも呼ぶ。使えなければ断る。途中で文脈を失うか drop を呼ぶと false */
  async init(): Promise<boolean> {
    const turn = ++this.turn,
      gl = getGL2(this.cv, { antialias: true, alpha: true, depth: true, stencil: true, premultipliedAlpha: true }),
      prog = startProgram(gl, VS, FS),
      pts = startProgram(gl, VP, FP);
    try {
      await Promise.all([programReady(gl, prog), programReady(gl, pts)]);
    } catch (e) {
      /* 文脈の喪失は、キャンバスのイベントで受ける */
      if (turn !== this.turn || e instanceof ContextLostError) return false;
      throw e;
    }
    if (turn !== this.turn) return false;
    const vao = gl.createVertexArray(),
      buf = gl.createBuffer(),
      dotVao = gl.createVertexArray(),
      dotBuf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let o = 0;
    for (const [k, n] of [
      ['p', 3],
      ['n', 3],
      ['c', 3],
      ['e', 3],
      ['g', 1],
    ] as const) {
      const i = gl.getAttribLocation(prog, k);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o * 4);
      o += n;
    }
    gl.bindVertexArray(dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuf);
    const a = gl.getAttribLocation(pts, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 0, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const u = places(gl, prog, ['uX', 'uY', 'uD', 'uC', 'uO', 'uNet', 'uP', 'uSh', 'uE', 'uQ', 'uM', 'uW', 'uA', 'uV']),
      q = places(gl, pts, ['uX', 'uY', 'uD', 'uC', 'uP', 'uR', 'uG', 'uV', 'uZ', 'uW']);
    this.gpu = { gl, prog, pts, u, q, vao, buf, dotVao, dotBuf };
    this.upload();
    this.touch();
    return true;
  }
  /** 文脈を失ったとき。init を呼び直すまで描かない */
  drop(): void {
    this.turn++;
    this.gpu = null;
  }
  private upload(): void {
    if (!this.gpu) return;
    const { gl, buf } = this.gpu;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.verts, gl.STATIC_DRAW);
  }

  /** 次のコマで文字も描き直す */
  private touch(): void {
    this.stamp = -1;
    this.stale = true;
  }

  /**
   * 図を差し替える。s が形を持たなければ、前の形のまま文字・つまみ・電流の通り道だけを替える。
   * flow なら、形を作り直しても、通り道の線分の数が前と同じ間は粒の位置を引き継ぐ
   */
  set(s: Scene, flow = false): void {
    const { solid } = s;
    if (solid.count) {
      this.fresh = true;
      this.spots.clear();
      const all: [string, Mesh][] = [['under', s.under], ['silk', s.silk], ['solid', solid], ...s.movers];
      this.verts = new Float32Array(all.reduce((n, [, m]) => n + m.count * STRIDE, 0));
      let o = 0;
      this.part.clear();
      for (const [k, m] of all) {
        this.verts.set(m.data, o);
        this.part.set(k, [o / STRIDE, m.count]);
        o += m.count * STRIDE;
      }
      this.upload();
    }
    const old = this.runs,
      segs = segments(s.branches),
      go = !solid.count || (flow && segs.length === old.length);
    this.runs = segs.map((g, i) => {
      const pts = s.path(g.a, g.b),
        at = [0];
      for (let k = 1; k < pts.length; k++) {
        const [a, b] = [pts[k - 1] as V3, pts[k] as V3];
        at.push((at[k - 1] as number) + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      const len = at.at(-1) as number,
        n = Math.max(1, Math.round(len / GAP));
      return {
        of: g.of.map(([b, dir]) => [s.branches[b]?.k ?? '', dir]),
        pts,
        at,
        len,
        n,
        gap: len / n,
        ph: go ? (old[i]?.ph ?? 0) % (len / n) : 0,
      };
    });
    this.scene = s;
    this.touch();
  }
  text(id: string, s: string): void {
    if (this.texts.get(id) === s) return;
    this.texts.set(id, s);
    this.touch();
  }

  private put(to: Float32Array, i: number, x: number): void {
    const f = Math.fround(x);
    if (to[i] === f) return;
    to[i] = f;
    this.stale = true;
  }
  /** 1 フレーム分 */
  update({ n, I, vmax, dt, down, lit, off, turn = {}, q, gain = 1 }: Now): void {
    const { scene } = this;
    if (!scene) return;
    scene.nets.forEach((k, i) => {
      const t = clamp((n[k] ?? 0) / (vmax || 1), -1, 1),
        far = t < 0 ? VN : V1;
      this.put(this.volt, i, t);
      for (let j = 0; j < 3; j++)
        this.put(this.net, i * 3 + j, (V0[j] as number) + ((far[j] as number) - (V0[j] as number)) * Math.abs(t));
    });
    /* 線の色にそろえた文字は、値が同じでも色が変われば描き直す */
    if (this.stamp >= 0 && this.tones(scene) !== this.toned) this.stamp = -1;
    for (const k of scene.movers.keys())
      if (
        !!down[k] !== !!this.down[k] ||
        (lit[k] ?? 0) !== (this.lit[k] ?? 0) ||
        (turn[k] ?? 0) !== (this.turned[k] ?? 0) ||
        off.includes(k) !== this.off.includes(k)
      )
        this.stale = true;
    this.down = { ...down };
    this.lit = { ...lit };
    this.off = off;
    this.turned = { ...turn };
    let m = 0;
    for (const r of this.runs) {
      let x = 0;
      if (q) {
        if (r.of.every(([k]) => (q[k] ?? null) === null)) continue;
        for (const [k, dir] of r.of) x += dir * (q[k] ?? 0);
        x *= gain;
      } else {
        for (const [k, dir] of r.of) x += dir * (I[k] ?? 0);
        const v = this.speed(x);
        if (!v) continue;
        x = r.ph + Math.sign(x) * v * dt;
      }
      r.ph = ((x % r.gap) + r.gap) % r.gap;
      while ((m + r.n) * 4 > this.dots.length) {
        const big = new Float32Array(this.dots.length * 2);
        big.set(this.dots);
        this.dots = big;
      }
      let k = 1;
      for (let j = 0; j < r.n; j++) {
        const s = r.ph + j * r.gap;
        while (k < r.at.length - 1 && (r.at[k] as number) < s) k++;
        const a = r.pts[k - 1] as V3,
          b = r.pts[k] as V3,
          s0 = r.at[k - 1] as number,
          f = (s - s0) / ((r.at[k] as number) - s0 || 1),
          z = a[2] + (b[2] - a[2]) * f;
        this.put(this.dots, m * 4, a[0] + (b[0] - a[0]) * f);
        this.put(this.dots, m * 4 + 1, (a[1] + (b[1] - a[1]) * f) * KY);
        this.put(this.dots, m * 4 + 2, z + 0.5);
        this.put(this.dots, m * 4 + 3, z > 0.5 && z !== DECK ? Math.max(9, z) : 2);
        m++;
      }
    }
    if (m !== this.nDots) this.stale = true;
    this.nDots = m;
    this.draw();
  }

  private draw(): void {
    const { gpu, view, part, scene, cv } = this,
      { hw, hh } = view.f;
    if (!gpu || !scene || !this.w) return;
    const d2 = pixelRatio(2);
    for (const c of [cv, this.tv]) if (resizeCanvas(c, this.w, this.h, d2, 1)) this.touch();
    if (!this.stale && this.stamp === view.stamp) return;
    this.stale = false;
    const { gl, u, q } = gpu,
      { x, y, d, k } = view,
      X = x.map((v) => (v * k) / hw),
      Y = y.map((v) => (-v * k) / hh),
      pan = [view.px / hw, -view.py / hh] as const;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.useProgram(gpu.prog);
    gl.bindVertexArray(gpu.vao);
    gl.uniform3fv(u('uX'), X);
    gl.uniform3fv(u('uY'), Y);
    gl.uniform3fv(u('uD'), d);
    gl.uniform3fv(u('uC'), view.c);
    gl.uniform2f(u('uP'), ...pan);
    gl.uniform3fv(u('uNet'), this.net);
    gl.uniform1fv(u('uV'), this.volt);
    gl.uniform1f(u('uSh'), 0);
    gl.uniform1f(u('uA'), 1);
    const still = () => {
      gl.uniform3f(u('uO'), 0, 0, 0);
      gl.uniform3f(u('uQ'), 0, 0, 0);
      gl.uniformMatrix3fv(u('uM'), false, STILL);
      gl.uniform1f(u('uE'), 0);
    };
    still();
    const go = (name: string) => {
      const r = part.get(name);
      if (r?.[1]) gl.drawArrays(gl.TRIANGLES, r[0], r[1]);
    };
    const movers = (shade: boolean, clear = false) => {
      for (const m of scene.movers.keys()) {
        const { axis, at = [0, 0, 0], glass, light = LED, bare } = scene.looks.get(m) ?? {};
        if (this.off.includes(m) || !!glass !== clear || (shade && bare)) continue;
        const o: V3 = m === KNOB ? scene.knob : [0, 0, this.down[m] ? -4 : 0];
        gl.uniform3f(u('uO'), ...o);
        gl.uniform3f(u('uQ'), ...at);
        gl.uniformMatrix3fv(u('uM'), false, rot(axis, this.turned[m] ?? 0));
        if (!shade) {
          gl.uniform1f(u('uE'), this.lit[m] ?? 0);
          gl.uniform3fv(u('uW'), [...light.edge, ...light.face]);
        }
        go(m);
      }
      still();
    };
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    go('under');
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.uniform1f(u('uSh'), 1);
    go('solid');
    movers(true);
    gl.uniform1f(u('uSh'), 0);
    gl.disable(gl.STENCIL_TEST);
    go('silk');
    gl.enable(gl.DEPTH_TEST);
    go('solid');
    movers(false);
    /* 透ける部品は最後に重ね、後ろの部品を隠さない */
    gl.depthMask(false);
    gl.uniform1f(u('uA'), CLEAR);
    movers(false, true);
    gl.uniform1f(u('uA'), 1);
    gl.depthMask(true);
    /* 粒と光 */
    gl.useProgram(gpu.pts);
    gl.bindVertexArray(gpu.dotVao);
    gl.uniform3fv(q('uX'), X);
    gl.uniform3fv(q('uY'), Y);
    gl.uniform3fv(q('uD'), d);
    gl.uniform3fv(q('uC'), view.c);
    gl.uniform2f(q('uP'), ...pan);
    gl.uniform1f(q('uR'), (k * cv.width) / (2 * hw));
    gl.uniform2f(q('uV'), cv.width, cv.height);
    gl.uniform1f(q('uG'), 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.dotBuf);
    const n = this.nDots;
    if (n) {
      gl.bufferData(gl.ARRAY_BUFFER, this.dots.subarray(0, n * 4), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, n);
    }
    gl.disable(gl.DEPTH_TEST);
    for (const [m, o] of scene.glows) {
      const e = this.lit[m] ?? 0;
      if (e < 0.01) continue;
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array(Array.from({ length: 4 }, () => [...o, 0]).flat()),
        gl.DYNAMIC_DRAW,
      );
      const { light = LED } = scene.looks.get(m) ?? {};
      gl.uniform1f(q('uG'), e);
      gl.uniform1f(q('uZ'), light.reach ?? 60);
      gl.uniform3fv(q('uW'), light.halo);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (this.stamp !== view.stamp) this.stamp = this.write() ? -1 : view.stamp;
  }

  private family({ v: k }: Font): string {
    let f = this.fams.get(k);
    if (!f) {
      f = getComputedStyle(this.cv).getPropertyValue(k);
      this.fams.set(k, f);
    }
    return f;
  }
  /** 線の電圧を書く文字の色。線の色のままでは暗いので、白を混ぜる */
  private tone(net: string): string | null {
    const i = this.scene?.nets.indexOf(net) ?? -1;
    if (i < 0) return null;
    return `rgb(${[0, 1, 2].map((j) => Math.round(255 * (0.3 + 0.7 * (this.net[i * 3 + j] as number)))).join(' ')})`;
  }
  /** 線の色にそろえた文字の色を並べたもの */
  private tones(s: Scene): string {
    return s.labels.map((l) => (l.net ? this.tone(l.net) : '')).join();
  }
  /** 文字の行（文字・大きさ・色）。測った幅は、文字が同じ間は使い回す */
  private rows(l: Label): { w: number; h: number; dy: number; rows: Row[] } {
    const F = FONT[l.cls] as Font,
      s = l.id ? (this.texts.get(l.id) ?? '') : l.s,
      val = l.val ? (this.texts.get(l.val) ?? l.val) : '',
      key = `${l.cls}|${s}|${l.sub}|${val}`;
    let o = this.sized.get(key);
    if (!o) {
      const { tx } = this,
        wide = (f: Font, t: string, px = f.px) => {
          tx.font = `${f.f} ${px}px ${this.family(f)}`;
          return tx.measureText(t).width;
        },
        a = wide(F, s),
        w0 = a + (l.sub ? wide(F, l.sub, 9) : 0),
        rows: Row[] = [{ F, t: s, sub: l.sub, a, w: w0, y: F.px * 0.35 }];
      let w = w0,
        /* 漢字とかなは、英数字より背が高い */
        h = F.px * (l.cls === 'act' ? 1 : 0.8);
      if (val) {
        const V = FONT['s-v'] as Font,
          wv = wide(V, val);
        (rows[0] as Row).y -= 8;
        rows.push({ F: V, t: val, sub: '', a: wv, w: wv, y: 9 + V.px * 0.35 });
        w = Math.max(w0, wv);
        h += 17;
      }
      o = { w, h, dy: val ? 8.5 : 0, rows };
      this.sized.set(key, o);
    }
    return o;
  }
  /** 文字。揃えの点ではなく文字の中央を基板に留め、部品と重なる分だけずらす。まだ動いていれば true */
  private write(): boolean {
    const { tx, view, scene } = this,
      { hw, hh } = view.f;
    if (!scene) return false;
    const s = this.cv.width / (2 * hw),
      px = (2 * hw) / this.w,
      { offsetLeft: bx, offsetTop: by, offsetWidth: bw, offsetHeight: bh } = this.bar ?? NO_BAR,
      z = view.textScale,
      k = view.k,
      all = scene.labels.flatMap((l, i) => {
        const r = this.rows(l);
        if (!(r.rows[0] as Row).t) return [];
        const x = l.an === 'start' ? l.x + r.w / 2 : l.an === 'end' ? l.x - r.w / 2 : l.x,
          [cx, cy] = view.at(x, (l.y - (FONT[l.cls] as Font).px * 0.35 + r.dy) * KY, l.z),
          old = this.spots.get(i),
          o = l.of && view.at(l.of[0], l.of[1] * KY, l.z),
          spot: Spot = {
            x: cx,
            y: cy,
            alt: o && [2 * o[0] - cx, 2 * o[1] - cy],
            w: (r.w * z) / 2,
            h: (r.h * z) / 2,
            /* 間が狭いと、端子番号の 5 と値の 10 nF が 510 nF に読める。2 行の文字どうしは、隣の値と 1 行に見えないように広げる */
            gap: l.val ? 16 : 6,
            on: l.cls.startsWith('ic'),
            dx: old?.dx ?? 0,
            dy: old?.dy ?? 0,
          };
        this.spots.set(i, spot);
        return [{ l, r, spot }];
      }),
      moving = settle(
        all.map((a) => a.spot),
        [
          ...scene.blocks.map(([p, w, h, body]) => {
            const [x, y] = view.at(...p);
            return [x, y, w * k, h * k, body] as const;
          }),
          [(bx + bw / 2) * px, (by + bh / 2) * px, (bw / 2) * px, (bh / 2) * px],
        ],
        2 * hw,
        2 * hh,
        view.zoom > 1.01 ? 0 : 20,
        this.fresh || RM.matches,
      );
    this.fresh = false;
    this.toned = this.tones(scene);
    tx.setTransform(1, 0, 0, 1, 0, 0);
    tx.clearRect(0, 0, this.tv.width, this.tv.height);
    tx.setTransform(s * z, 0, 0, s * z, 0, 0);
    tx.lineJoin = 'round';
    tx.lineWidth = 3;
    for (const { l, r, spot } of all) {
      const cx = (spot.x + spot.dx) / z,
        cy = (spot.y + spot.dy) / z;
      if (cx < -40 || cy < -20 || cx * z > 2 * hw + 40 || cy * z > 2 * hh + 20) continue;
      tx.strokeStyle = l.cls.startsWith('ic') ? '#282c30' : '#1c3a5e';
      const tone = l.net ? this.tone(l.net) : l.tint;
      for (const [i, { F, t, sub, a, w, y }] of r.rows.entries()) {
        const x = cx + (l.an === 'end' ? r.w / 2 - w : l.an === 'start' ? -r.w / 2 : -w / 2);
        /* 名前と値の 2 行の文字では、値だけに色を付ける。値がない間も、名前には付けない */
        tx.fillStyle = ((i || !l.val) && tone) || F.c;
        for (const [str, X, Y, px] of [
          [t, x, cy + y, F.px],
          [sub, x + a, cy + y + 3, 9],
        ] as const) {
          if (!str) continue;
          tx.font = `${F.f} ${px}px ${this.family(F)}`;
          tx.strokeText(str, X, Y);
          tx.fillText(str, X, Y);
        }
      }
    }
    return moving;
  }
}
