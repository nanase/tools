/**
 * 場面を WebGL2 で描く。光源から見た深度を 1 枚の画像（シャドウマップ）に記録し、画面の点ごとに深度を比べて影を決める。
 * 理想の影は、光源の面を 256 点に分けた細かいシャドウマップの結果を平均して求める
 */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { type LightDef, type LightView, lightView, metres } from './light';
import { look, type M4, mulM, persp } from './mat4';
import { add, type Mesh, mul, type V3 } from './mesh';
import { AO_F, AO_V, DEPTH_F, DEPTH_V, FULL_V, MIX_F, OUT_F, READ_F, SCENE_F, SCENE_V } from './shader';

export type Filter = 0 | 1 | 2;
export interface ShadowOpt {
  n: number;
  /** 点の深度から引く長さ [m] */
  bias: number;
  /** 面の傾きに応じて足す量（画素の大きさの何倍か） */
  slope: number;
  filter: Filter;
  /** PCF の一辺 [画素] */
  kern: number;
  /** 光源の大きさ。太陽は [度]、電球は [m] */
  size: number;
}
export interface Look {
  sun: V3;
  sky: V3;
  gnd: V3;
  fog: V3;
  fogD: number;
  amb: number;
  exp: number;
  cut?: readonly [number, number];
  /** 彩度の倍率。ほかの 3D のページの映像の平均に合わせる */
  sat: number;
}
export interface Cam {
  eye: V3;
  at: V3;
  fov: number;
  up?: V3;
  /** 視点と投影を合わせた行列。省くと eye・at・fov から作る（光源の位置へ動く間は fly.ts が渡す） */
  m?: M4;
}
export interface Draw {
  cam: Cam;
  /** 普段の絵に重ねる「光が届く面」「深度」の濃さ（0〜1） */
  show: readonly [number, number];
  /** 画素の境目を出すか */
  grid: boolean;
  /** 深度の明暗の範囲 [m] */
  range: readonly [number, number];
  /** 霧の濃さを決める視点（光源の位置まで離れても霞まないように） */
  fogEye: V3;
  /** 理想の影を並べる境目（0〜1）。1 なら並べない */
  split: number;
  /** CSS の 1 画素あたりの画素数 */
  dpr: number;
  /** 選んだ設定の代わりに、細かいシャドウマップで影を描くか */
  fine: boolean;
  /** 影を落とさない背景の濃さ（0〜1）。光源の位置では、シャドウマップに写らない物を消す */
  back: number;
}
type U = Record<string, WebGLUniformLocation | null>;
interface Prog {
  p: WebGLProgram;
  u: U;
}
interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
}
interface Acc {
  a: Target;
  b: Target;
  n: number;
}
/** 理想の影: シャドウマップの解像度と、光源を分ける数 */
const IDEAL_N = 2048,
  IDEAL_MAX = 256;
/** 止まっている間に、画素より細かくずらして重ねる枚数 */
const AA_MAX = 16;
const halton = (i: number, b: number): number => {
  let f = 1,
    r = 0;
  for (let k = i + 1; k > 0; k = Math.floor(k / b)) {
    f /= b;
    r += f * (k % b);
  }
  return r;
};

export class Engine {
  private readonly gl: WebGL2RenderingContext;
  private readonly P: Record<string, Prog> = {};
  private vao!: WebGLVertexArrayObject;
  private tri!: WebGLVertexArrayObject;
  private bufs: WebGLBuffer[] = [];
  private count = 0;
  private cast = 0;
  private verts = 0;
  private texArr: WebGLTexture | null = null;
  private ao: Target | null = null;
  private aoW = 256;
  private map: { fb: WebGLFramebuffer; tex: WebGLTexture; n: number } | null = null;
  private tmap: { fb: WebGLFramebuffer; tex: WebGLTexture; n: number } | null = null;
  private fmap: { fb: WebGLFramebuffer; tex: WebGLTexture; n: number } | null = null;
  private fineKey = '';
  private ms: { fb: WebGLFramebuffer; c: WebGLRenderbuffer; d: WebGLRenderbuffer } | null = null;
  private one!: Target;
  private accA!: Acc;
  private accB!: Acc;
  private w = 0;
  private h = 0;
  private rd!: Target;
  private keyA = '';
  private keyB = '';
  private mapKey = '';
  private center: V3 = [0, 1, 0];
  private rad = 10;
  look!: Look;
  light!: LightView;
  def!: LightDef;
  opt!: ShadowOpt;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.gl = getGL2(canvas, { antialias: false, alpha: false, powerPreference: 'high-performance' }, { float: true });
  }

  /** シェーダを用意する */
  async init(): Promise<void> {
    const gl = this.gl,
      list: [string, string, string][] = [
        ['depth', DEPTH_V, DEPTH_F],
        ['ao', AO_V, AO_F],
        ['scene', SCENE_V, SCENE_F],
        ['mix', FULL_V, MIX_F],
        ['out', FULL_V, OUT_F],
        ['read', FULL_V, READ_F],
      ],
      ps = list.map(([, v, f]) => startProgram(gl, v, f));
    for (let k = 0; k < ps.length; k++) {
      await programReady(gl, ps[k]);
      const u: U = {},
        n = gl.getProgramParameter(ps[k], gl.ACTIVE_UNIFORMS) as number;
      for (let j = 0; j < n; j++) {
        const nm = gl.getActiveUniform(ps[k], j)?.name ?? '';
        u[nm] = gl.getUniformLocation(ps[k], nm);
      }
      this.P[list[k][0]] = { p: ps[k], u };
    }
    this.tri = gl.createVertexArray();
    gl.bindVertexArray(this.tri);
    bindFullscreenTriangle(gl);
    this.vao = gl.createVertexArray();
    this.rd = this.target(64, 64, gl.RGBA32F);
  }

  private tex2(w: number, h: number, fmt: number, filter?: number): WebGLTexture {
    const gl = this.gl,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
    const f = filter ?? gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private target(w: number, h: number, fmt: number): Target {
    const gl = this.gl,
      tex = this.tex2(w, h, fmt),
      fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex };
  }
  private drop(t: Target | null): void {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fb);
    this.gl.deleteTexture(t.tex);
  }
  private depthMap(n: number): { fb: WebGLFramebuffer; tex: WebGLTexture; n: number } {
    const gl = this.gl,
      tex = this.tex2(n, n, gl.DEPTH_COMPONENT32F),
      fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    return { fb, tex, n };
  }

  /** 場面を替える。貼り絵は tex の順の画像 */
  setMesh(m: Mesh, imgs: readonly TexImageSource[], aoFrom: { c: V3; r: number }): void {
    const gl = this.gl;
    for (const b of this.bufs) gl.deleteBuffer(b);
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer(),
      ib = gl.createBuffer();
    this.bufs = [vb, ib];
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
    [3, 3, 2, 3, 1].reduce((o, n, k) => {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, n, gl.FLOAT, false, 48, o);
      return o + n * 4;
    }, 0);
    this.count = m.i.length;
    this.cast = m.cast || m.i.length;
    this.verts = m.v.length / 12;
    if (this.texArr) gl.deleteTexture(this.texArr);
    this.texArr = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArr);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 11, gl.SRGB8_ALPHA8, 1024, 1024, Math.max(1, imgs.length));
    for (const [k, im] of imgs.entries())
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, 1024, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.center = aoFrom.c;
    this.rad = aoFrom.r;
    this.bakeSky();
    this.keyA = '';
    this.keyB = '';
    this.mapKey = '';
    this.fineKey = '';
  }

  /** 頂点ごとに、空のどれだけが見えるかを数える（日陰の明るさに使う） */
  private bakeSky(dirs = 96): void {
    const gl = this.gl,
      W = this.aoW,
      H = Math.ceil(this.verts / W);
    this.drop(this.ao);
    this.ao = this.target(W, H, gl.RGBA16F);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const m = this.depthMap(1024);
    for (let k = 0; k < dirs; k++) {
      const y = 1 - (k + 0.5) / dirs,
        r = Math.sqrt(1 - y * y),
        t = k * 2.3999632,
        d: V3 = [r * Math.cos(t), y, r * Math.sin(t)],
        L = lightView({
          kind: 'sun',
          el: (Math.asin(y) * 180) / Math.PI,
          az: (Math.atan2(d[0], d[2]) * 180) / Math.PI,
          at: this.center,
          cover: this.rad * 2,
          near: 0,
          far: this.rad * 4,
        });
      this.renderDepth(m, L.m);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ao.fb);
      gl.viewport(0, 0, W, H);
      const { p, u } = this.P.ao;
      gl.useProgram(p);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniformMatrix4fv(u.uM, false, L.m);
      gl.uniform3fv(u.uD, L.dir);
      gl.uniform2f(u.uS, W, H);
      gl.uniform1f(u.uOff, ((this.rad * 2) / 1024) * 1.6);
      this.bind(0, m.tex, u.uMap);
      gl.drawArrays(gl.POINTS, 0, this.verts);
      gl.disable(gl.BLEND);
    }
    gl.deleteFramebuffer(m.fb);
    gl.deleteTexture(m.tex);
  }
  private bind(
    unit: number,
    t: WebGLTexture | null,
    loc: WebGLUniformLocation | null,
    target: number = this.gl.TEXTURE_2D,
  ): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(target, t);
    this.gl.uniform1i(loc, unit);
  }
  private renderDepth(m: { fb: WebGLFramebuffer; n: number }, mat: M4): void {
    const gl = this.gl,
      { p, u } = this.P.depth;
    gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb);
    gl.viewport(0, 0, m.n, m.n);
    gl.useProgram(p);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(u.uM, false, mat);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.cast, gl.UNSIGNED_INT, 0);
  }

  /** 光源・条件・見え方を入れる */
  set(def: LightDef, opt: ShadowOpt, lk: Look): void {
    this.def = def;
    this.opt = opt;
    this.look = lk;
    this.light = lightView(def);
    const n = Math.max(1, Math.round(opt.n)),
      k = JSON.stringify([def, n]);
    if (k === this.mapKey) return;
    this.mapKey = k;
    if (this.map?.n !== n) {
      if (this.map) {
        this.gl.deleteFramebuffer(this.map.fb);
        this.gl.deleteTexture(this.map.tex);
      }
      this.map = this.depthMap(n);
    }
    this.renderDepth(this.map as NonNullable<typeof this.map>, this.light.m);
  }

  /** 今の光源の、細かいシャドウマップ */
  private fineMap(): NonNullable<typeof this.fmap> {
    this.fmap ??= this.depthMap(IDEAL_N);
    const k = JSON.stringify(this.def);
    if (k !== this.fineKey) this.renderDepth(this.fmap, this.light.m);
    this.fineKey = k;
    return this.fmap;
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.ms) {
      gl.deleteFramebuffer(this.ms.fb);
      gl.deleteRenderbuffer(this.ms.c);
      gl.deleteRenderbuffer(this.ms.d);
      this.drop(this.one);
      for (const A of [this.accA, this.accB]) {
        this.drop(A.a);
        this.drop(A.b);
      }
    }
    const fb = gl.createFramebuffer(),
      c = gl.createRenderbuffer(),
      d = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.bindRenderbuffer(gl.RENDERBUFFER, c);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    this.ms = { fb, c, d };
    this.one = this.target(w, h, gl.RGBA16F);
    const acc = (): Acc => ({ a: this.target(w, h, gl.RGBA32F), b: this.target(w, h, gl.RGBA32F), n: 0 });
    this.accA = acc();
    this.accB = acc();
    this.keyA = '';
    this.keyB = '';
  }

  private viewM(cam: Cam, asp: number): M4 {
    return cam.m ?? mulM(persp((cam.fov * Math.PI) / 180, asp, 0.05, 400), look(cam.eye, cam.at, cam.up));
  }

  private scene(
    L: LightView,
    map: WebGLTexture,
    n: number,
    o: ShadowOpt,
    d: Draw,
    vm: M4,
    turn: number,
    ideal: boolean,
  ): void {
    const gl = this.gl,
      { p, u } = this.P.scene,
      k = this.look;
    gl.bindFramebuffer(gl.FRAMEBUFFER, (this.ms as NonNullable<typeof this.ms>).fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.enable(gl.DEPTH_TEST);
    /* 「深度」では、空も記録のない所と同じ暗さにする */
    const [r, g, b] = k.fog.map((v) => v + (0.02 - v) * d.show[1]);
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p);
    this.lightU(u, L, n);
    gl.uniformMatrix4fv(u.uV, false, vm);
    gl.uniform1f(u.uSize, L.persp ? o.size : 2 * Math.tan((o.size * Math.PI) / 360));
    gl.uniform1f(u.uBias, ideal ? 0.004 : o.bias);
    gl.uniform1f(u.uSlope, ideal ? 1.4 : o.slope);
    gl.uniform1f(u.uKern, o.kern);
    gl.uniform1i(u.uFilt, ideal ? 0 : o.filter);
    gl.uniform1f(u.uTurn, turn);
    gl.uniform3fv(u.uDir, L.dir);
    gl.uniform3fv(u.uPos, L.pos);
    gl.uniform3fv(u.uEye, d.fogEye);
    gl.uniform2f(u.uRange, d.range[0], d.range[1]);
    gl.uniform3fv(u.uSun, k.sun);
    gl.uniform3fv(u.uSky, k.sky);
    gl.uniform3fv(u.uGnd, k.gnd);
    gl.uniform3fv(u.uFog, k.fog);
    gl.uniform1f(u.uFogD, k.fogD);
    gl.uniform1f(u.uAmb, k.amb);
    gl.uniform2f(u.uCut, k.cut?.[0] ?? -2, k.cut?.[1] ?? -1.5);
    gl.uniform2f(u.uShow, d.show[0], d.show[1]);
    gl.uniform1f(u.uHatch, 11 * d.dpr);
    gl.uniform3f(u.uInk, 0.95, 0.36, 0.06);
    gl.uniform1f(u.uSat, k.sat);
    gl.uniform1f(u.uGrid, !ideal && d.grid ? 1 : 0);
    this.bind(0, map, u.uMap);
    this.bind(1, (this.ao as Target).tex, u.uAO);
    this.bind(2, this.texArr, u.uTex, gl.TEXTURE_2D_ARRAY);
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.cast, gl.UNSIGNED_INT, 0);
    if (d.back > 0 && this.count > this.cast) {
      gl.enable(gl.SAMPLE_COVERAGE);
      gl.sampleCoverage(d.back, false);
      gl.drawElements(gl.TRIANGLES, this.count - this.cast, gl.UNSIGNED_INT, this.cast * 4);
      gl.disable(gl.SAMPLE_COVERAGE);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, (this.ms as NonNullable<typeof this.ms>).fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.one.fb);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }
  private lightU(u: U, L: LightView, n: number): void {
    const gl = this.gl;
    gl.uniformMatrix4fv(u.uL, false, L.m);
    gl.uniform1f(u.uN, n);
    gl.uniform1f(u.uNear, L.near);
    gl.uniform1f(u.uFar, L.far);
    gl.uniform1f(u.uSpan, L.span);
    gl.uniform1i(u.uPersp, L.persp ? 1 : 0);
  }
  private full(): void {
    this.gl.disable(this.gl.DEPTH_TEST);
    this.gl.bindVertexArray(this.tri);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
  private push(A: Acc): void {
    const gl = this.gl,
      { p, u } = this.P.mix;
    gl.bindFramebuffer(gl.FRAMEBUFFER, A.b.fb);
    gl.useProgram(p);
    this.bind(0, A.a.tex, u.uA);
    this.bind(1, this.one.tex, u.uB);
    A.n++;
    gl.uniform1f(u.uK, 1 / A.n);
    this.full();
    [A.a, A.b] = [A.b, A.a];
  }

  /**
   * 1 コマ描く。止まっている間は少しずつずらして足し合わせ、縁と理想の影をなめらかにする。
   * まだ足りなければ true を返す。per は 1 コマで足す理想の影の枚数
   */
  frame(d: Draw, per: number): boolean {
    const vm = this.viewM(d.cam, this.w / this.h),
      o = this.opt,
      at = JSON.stringify([Array.from(vm), this.def, this.look, d.show, d.range, d.back, o.size]),
      ka = `${at}${JSON.stringify([o, d.grid, d.fine])}`;
    if (this.keyA !== ka) this.accA.n = 0;
    if (this.keyB !== at) this.accB.n = 0;
    this.keyA = ka;
    this.keyB = at;
    const jit = (n: number): M4 => {
      if (!n) return vm;
      const x = (2 * halton(n, 2) - 1) / this.w,
        y = (2 * halton(n, 3) - 1) / this.h;
      return mulM(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, 0, 1]), vm);
    };
    const map = d.fine ? this.fineMap() : (this.map as NonNullable<typeof this.map>);
    if (this.accA.n < AA_MAX) {
      this.scene(this.light, map.tex, map.n, o, d, jit(this.accA.n), this.accA.n * 2.4, d.fine);
      this.push(this.accA);
    }
    let more = this.accA.n < AA_MAX;
    if (d.split < 1) {
      this.tmap ??= this.depthMap(IDEAL_N);
      const R = this.light.persp ? o.size / 2 : Math.tan((o.size * Math.PI) / 360);
      for (let k = 0; k < per && this.accB.n < IDEAL_MAX; k++) {
        const n = this.accB.n,
          r = Math.sqrt(halton(n, 5)),
          t = 2 * Math.PI * halton(n, 7),
          L = lightView(
            this.def,
            [R * r * Math.cos(t), R * r * Math.sin(t)],
            [halton(n, 2) - 0.5, halton(n, 3) - 0.5],
            IDEAL_N,
          );
        this.renderDepth(this.tmap, L.m);
        this.scene(L, this.tmap.tex, IDEAL_N, o, d, jit(n % AA_MAX), 0, true);
        this.push(this.accB);
      }
      more ||= this.accB.n < IDEAL_MAX;
    }
    const gl = this.gl,
      { p, u } = this.P.out;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(p);
    this.bind(0, this.accA.a.tex, u.uA);
    this.bind(1, this.accB.a.tex, u.uB);
    gl.uniform1f(u.uSplit, d.split);
    gl.uniform1f(u.uExp, this.look.exp);
    this.full();
    return more;
  }

  /** シャドウマップの (x, y) から w×h 画素の深度 [m]。何も写っていない所は Infinity */
  private depths(x: number, y: number, w: number, h: number): number[] {
    const gl = this.gl,
      { p, u } = this.P.read,
      buf = new Float32Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rd.fb);
    gl.viewport(0, 0, 64, 64);
    gl.useProgram(p);
    gl.uniform2i(u.uAt, x, y);
    this.bind(0, (this.map as NonNullable<typeof this.map>).tex, u.uMap);
    this.full();
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, buf);
    return Array.from({ length: w * h }, (_, k) =>
      buf[k * 4] >= 1 ? Number.POSITIVE_INFINITY : metres(this.light, buf[k * 4]),
    );
  }
  /** 深度の絵の明暗の範囲。写っている物の深度に合わせる */
  span(): readonly [number, number] {
    const n = this.opt.n,
      k = Math.min(16, n >> 2),
      z: number[] = [];
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++)
        z.push(
          ...this.depths(Math.floor(((x + 0.5) / 4) * n - k / 2), Math.floor(((y + 0.5) / 4) * n - k / 2), k, k).filter(
            Number.isFinite,
          ),
        );
    z.sort((a, b) => a - b);
    return z.length
      ? [z[Math.floor(z.length * 0.01)] * 0.97, z[Math.floor(z.length * 0.99)] * 1.02]
      : [this.light.near, this.light.far];
  }
  get size(): readonly [number, number] {
    return [this.w, this.h];
  }
}

/** 注視点のまわりを回る視点 */
export const orbit = (at: V3, yaw: number, pitch: number, dist: number, fov: number): Cam => ({
  eye: add(at, mul([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], dist)),
  at,
  fov,
});
