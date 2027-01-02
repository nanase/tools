/**
 * 立体の描画（WebGL2）。影の地図 → 法線と奥行き → すき間の暗さ → 背景 → 材質 → 選んだ部品の縁取り、の順に描く。
 * 部品の番号と鍵の番号も奥行きと一緒に描き、押した場所の部品を調べるのに使う
 */
import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { look, type M4, mul, norm, ortho, type P3, persp } from '@lib/gfx/solid';
import type { Build } from './build';
import { PACK, SHADERS, SHADOW } from './shaders';
import { STRIDE } from './shape';

/** 形を 1 つ置く。x・y・a は部品の軸の位置と角度、z は置く所、dz は z に足すずれ（鍵では後ろの端だけをずらす）、n は鍵の番号（全体に通る部品は -1） */
export interface Inst {
  x: number;
  y: number;
  a: number;
  z: number;
  dz: number;
  n: number;
}
/** Inst の数の並びの長さ */
const INST = 6;
export interface Cam {
  eye: P3;
  to: P3;
  /** 画角（大きいほど狭い） */
  f: number;
  /** 図の中心をずらす量（-1〜1） */
  sh?: readonly [number, number];
  near?: number;
  far?: number;
}
/** 目立たせる部品の集まり（部品の番号のビット）と鍵、ほかの部品を薄くする濃さ（0〜1） */
export interface Emph {
  keep: Uint32Array;
  n: number;
  fade: number;
}
/** 縁取る部品 */
export interface Sel {
  part: number;
  n: number;
  body: string;
  ink: P3;
  /** 線の幅 [px] と濃さ */
  w: number;
  a: number;
}
/** 1 コマの描き方 */
export interface Shot {
  cam: Cam;
  /** 色分けをするか */
  tint: boolean;
  /** 分解の度合い */
  boom?: number;
  /** 影を描く範囲の中心と半径 [mm] */
  lit: { c: P3; r: number };
  sel?: Sel | null;
  emph?: Emph | null;
}

/** 材質: 色・金属・粗さ。並びは build.ts の M */
const MATS: readonly (readonly [string, number, number])[] = [
  ['#e4d2ac', 0, 0.62],
  ['#d9b98a', 0, 0.55],
  ['#d9b98a', 0, 0.55],
  ['#dedacb', 0, 0.2],
  ['#15151a', 0, 0.2],
  ['#efece2', 0, 0.97],
  ['#7c8a4e', 0, 0.97],
  ['#b3262c', 0, 0.95],
  ['#2f7350', 0, 0.96],
  ['#c39a68', 0, 0.82],
  ['#e0b25a', 1, 0.24],
  ['#c9ccd0', 1, 0.24],
  ['#c3c7cc', 1, 0.42],
  ['#767a80', 1, 0.55],
  ['#f2f0ea', 0, 0.97],
  ['#17171b', 0, 0.22],
  ['#c77a4a', 1, 0.34],
  ['#b98d5f', 0, 0.6],
  ['#b39a5e', 1, 0.52],
  ['#f4f2ec', 0, 0.95],
  ['#d9d2bc', 0, 0.9],
];
/** 色分けの色。並びは、動かない部品・鍵・ウィッペン・ジャック・レペティションレバー・ハンマー・ダンパー・弦 */
export const GROUPS = ['#8a8f98', '#c79455', '#4f8fd6', '#46b27c', '#e0b437', '#a67bd8', '#93a3ae', '#9aa1ab'];
/** 本体ごとの、色分けの種類 */
const GROUP: Record<string, number> = {
  fixed: 0,
  rail: 0,
  key: 1,
  whippen: 2,
  jack: 3,
  rep: 4,
  hammer: 5,
  dlever: 6,
  dhead: 6,
  string: 7,
};
/** 背景の色。実物の質感・色分け */
const BACK: P3 = [0.118, 0.122, 0.133],
  BACK_TINT: P3 = [0.098, 0.11, 0.129];
const LIGHT = norm([0.38, 0.82, 0.5]);
const lin = (h: string) => [1, 3, 5].map((i) => (Number.parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const MAT_COLOR = MATS.flatMap((m) => lin(m[0])),
  MAT_KIND = MATS.flatMap((m) => [m[1], m[2]]),
  GROUP_COLOR = GROUPS.map(lin);
const NONE = new Uint32Array(4);

type U = Record<string, WebGLUniformLocation | null>;
type Name = keyof typeof SHADERS;
interface Prog {
  p: WebGLProgram;
  u: U;
}
interface Item {
  body: string;
  vao: WebGLVertexArrayObject;
  /** 頂点の数とバッファ */
  n: number;
  buf: WebGLBuffer;
  /** 置く数・バッファ・確保した数 */
  count: number;
  ib: WebGLBuffer;
  cap: number;
}
/** 図の大きさに合わせて作る描き先 */
interface Targets {
  w: number;
  h: number;
  geo: WebGLFramebuffer;
  geoTex: WebGLTexture;
  depth: WebGLRenderbuffer;
  ao: WebGLFramebuffer;
  aoTex: WebGLTexture;
  blur: WebGLFramebuffer;
  blurTex: WebGLTexture;
  pick: WebGLFramebuffer;
  pickTex: WebGLTexture;
}

export class Scene {
  private readonly gl: WebGL2RenderingContext;
  private progs!: Record<Name, Prog>;
  private readonly items = new Map<string, Item>();
  private readonly tri: WebGLVertexArrayObject;
  private readonly shadowTex: WebGLTexture;
  private readonly shadow: WebGLFramebuffer;
  private to: Targets | null = null;
  /** 最後に描いた三角形の数 */
  tris = 0;

  /** 使えないブラウザでは例外を投げる（gl.ts の getGL2） */
  constructor(readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { antialias: true, alpha: false, powerPreference: 'high-performance' }, { float: true });
    this.gl = gl;
    this.tri = createFullscreenTriangle(gl).vao;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [a, b] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, a, b);
    this.shadow = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
  }
  /** シェーダを用意する。終わるまで描けない */
  async init(): Promise<void> {
    const { gl } = this,
      names = Object.keys(SHADERS) as Name[],
      list = names.map((k) => startProgram(gl, SHADERS[k][0], SHADERS[k][1]));
    for (const p of list) await programReady(gl, p);
    this.progs = Object.fromEntries(names.map((k, i) => [k, { p: list[i], u: this.uniforms(list[i]) }])) as Record<
      Name,
      Prog
    >;
  }
  private uniforms(p: WebGLProgram): U {
    const { gl } = this,
      u: U = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)?.name ?? '';
      u[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    return u;
  }

  /* ---------- 形と置き方 ---------- */
  /** 形 b を id の名前で登録し、list の所に置く。同じ id の形は入れ替える */
  mesh(id: string, b: Build, list: readonly Inst[] = []): void {
    const { gl } = this;
    let it = this.items.get(id);
    if (!it) {
      it = {
        body: b.body,
        vao: gl.createVertexArray(),
        n: 0,
        buf: gl.createBuffer(),
        count: 0,
        ib: gl.createBuffer(),
        cap: 0,
      };
      this.items.set(id, it);
      this.layout(it);
    }
    it.n = b.s.d.length / STRIDE;
    gl.bindBuffer(gl.ARRAY_BUFFER, it.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(b.s.d), gl.STATIC_DRAW);
    this.place(id, list);
  }
  private layout(it: Item): void {
    const { gl } = this;
    gl.bindVertexArray(it.vao);
    const attribs = (buf: WebGLBuffer, first: number, sizes: readonly number[], stride: number, div: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let o = 0;
      for (const [i, n] of sizes.entries()) {
        gl.enableVertexAttribArray(first + i);
        gl.vertexAttribPointer(first + i, n, gl.FLOAT, false, stride * 4, o);
        gl.vertexAttribDivisor(first + i, div);
        o += n * 4;
      }
    };
    attribs(it.buf, 0, [3, 3, 2, 3], STRIDE, 0);
    attribs(it.ib, 4, [4, 2], INST, 1);
    gl.bindVertexArray(null);
  }
  place(id: string, list: readonly Inst[]): void {
    const { gl } = this,
      it = this.items.get(id);
    if (!it) return;
    it.count = list.length;
    if (!list.length) return;
    const f = new Float32Array(list.length * INST);
    for (const [k, i] of list.entries()) f.set([i.x, i.y, i.a, i.z, i.dz, i.n], k * INST);
    gl.bindBuffer(gl.ARRAY_BUFFER, it.ib);
    if (f.length > it.cap) {
      gl.bufferData(gl.ARRAY_BUFFER, f, gl.DYNAMIC_DRAW);
      it.cap = f.length;
    } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, f);
  }
  has(id: string): boolean {
    return this.items.has(id);
  }
  drop(id: string): void {
    const it = this.items.get(id);
    if (!it) return;
    this.gl.deleteBuffer(it.buf);
    this.gl.deleteBuffer(it.ib);
    this.gl.deleteVertexArray(it.vao);
    this.items.delete(id);
  }

  /* ---------- 描き先 ---------- */
  /** 大きさが w × h の描き先。変わったときだけ作り直す */
  private targets(w: number, h: number): Targets {
    const { gl, to } = this;
    if (to && to.w === w && to.h === h) return to;
    if (to) {
      for (const t of [to.geoTex, to.aoTex, to.blurTex, to.pickTex]) gl.deleteTexture(t);
      for (const f of [to.geo, to.ao, to.blur, to.pick]) gl.deleteFramebuffer(f);
      gl.deleteRenderbuffer(to.depth);
    }
    this.cv.width = w;
    this.cv.height = h;
    const tex = (format: number): WebGLTexture => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      return t;
    };
    const frame = (t: WebGLTexture, d?: WebGLRenderbuffer): WebGLFramebuffer => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (d) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      return f;
    };
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const geoTex = tex(gl.RGBA32F),
      aoTex = tex(gl.RGBA8),
      blurTex = tex(gl.RGBA8),
      pickTex = tex(gl.R8);
    this.to = {
      w,
      h,
      geo: frame(geoTex, depth),
      geoTex,
      depth,
      ao: frame(aoTex),
      aoTex,
      blur: frame(blurTex),
      blurTex,
      pick: frame(pickTex),
      pickTex,
    };
    return this.to;
  }
  /** 図の点（0〜1、左上が原点）にある部品と鍵の番号。何もなければ null */
  pick(u: number, v: number): { part: number; n: number } | null {
    const { gl, to } = this,
      f = new Float32Array(4);
    if (!to) return null;
    const at = (x: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(x * n)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.geo);
    gl.readPixels(at(u, to.w), at(1 - v, to.h), 1, 1, gl.RGBA, gl.FLOAT, f);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const id = Math.round(f[3]);
    return f[2] > 0 ? { part: id % PACK, n: Math.floor(id / PACK) - 1 } : null;
  }

  /* ---------- 描く ---------- */
  private use(name: Name): U {
    const { p, u } = this.progs[name];
    this.gl.useProgram(p);
    return u;
  }
  /** unit 番のテクスチャを結ぶ */
  private bind(u: U, name: string, unit: number, tex: WebGLTexture): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(u[name], unit);
  }
  private full(): void {
    this.gl.bindVertexArray(this.tri);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
  /** 置いた部品を全部描く。body があれば、その本体だけ */
  private solids(u: U, body?: string): void {
    const { gl } = this;
    this.tris = 0;
    for (const it of this.items.values()) {
      if (!it.count || (body && it.body !== body)) continue;
      gl.uniform1f(u.key, it.body === 'key' ? 1 : 0);
      if (u.gc) {
        const g = GROUP[it.body];
        gl.uniform3fv(u.gc, GROUP_COLOR[g]);
        gl.uniform1f(u.grp, g);
      }
      gl.bindVertexArray(it.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, it.n, it.count);
      this.tris += (it.n / 3) * it.count;
    }
  }
  /** w × h の大きさで 1 コマ描き、画面の位置に直す行列を返す */
  draw(w: number, h: number, { cam, tint, boom = 0, lit, sel, emph }: Shot): M4 {
    const { gl } = this,
      to = this.targets(w, h),
      sh = cam.sh ?? [0, 0],
      asp = w / h,
      view = look(cam.eye, cam.to),
      proj = persp(cam.f, asp, cam.near ?? 20, cam.far ?? 6000),
      bg = tint ? BACK_TINT : BACK;
    proj[8] -= sh[0];
    proj[9] -= sh[1];
    const vp = mul(proj, view),
      sun: P3 = [lit.c[0] + LIGHT[0] * 1500, lit.c[1] + LIGHT[1] * 1500, lit.c[2] + LIGHT[2] * 1500],
      lm = mul(ortho(lit.r, lit.r, 10, 3000), look(sun, lit.c));

    /* 影の地図 */
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    let u = this.use('shadow');
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(u.vp, false, lm);
    gl.uniform1f(u.boom, boom);
    this.solids(u);

    /* 法線・奥行き・番号 */
    u = this.use('geo');
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.geo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(u.vp, false, vp);
    gl.uniformMatrix4fv(u.vw, false, view);
    gl.uniform1f(u.boom, boom);
    this.solids(u);

    /* すき間の暗さ */
    gl.disable(gl.DEPTH_TEST);
    u = this.use('ao');
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.ao);
    this.bind(u, 'g', 0, to.geoTex);
    gl.uniform2f(u.res, w, h);
    gl.uniform2f(u.pr, asp / cam.f, 1 / cam.f);
    gl.uniform2f(u.sh, sh[0], sh[1]);
    gl.uniform1f(u.rad, 16);
    this.full();
    u = this.use('blur');
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.blur);
    this.bind(u, 'a', 0, to.aoTex);
    this.bind(u, 'g', 1, to.geoTex);
    this.full();

    /* 背景と材質 */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    u = this.use('back');
    gl.uniform3fv(u.c, bg);
    gl.uniform2f(u.res, w, h);
    this.full();
    gl.enable(gl.DEPTH_TEST);
    u = this.use('main');
    gl.uniformMatrix4fv(u.vp, false, vp);
    gl.uniformMatrix4fv(u.lm, false, lm);
    gl.uniform1f(u.boom, boom);
    gl.uniform3fv(u.eye, cam.eye);
    gl.uniform3fv(u.light, LIGHT);
    gl.uniform1f(u.tint, tint ? 1 : 0);
    gl.uniform3fv(
      u.bg,
      bg.map((v) => v ** 2.2),
    );
    gl.uniform3fv(u.mc, MAT_COLOR);
    gl.uniform2fv(u.mp, MAT_KIND);
    gl.uniform4uiv(u.keep, emph?.keep ?? NONE);
    gl.uniform1f(u.kn, emph?.n ?? -1);
    gl.uniform1f(u.fade, emph?.fade ?? 0);
    this.bind(u, 'sm', 0, this.shadowTex);
    this.bind(u, 'ao', 1, to.blurTex);
    this.solids(u);

    if (sel) this.edge(to, sel, vp, view, boom);
    gl.bindVertexArray(null);
    return vp;
  }
  /** 選んだ部品を縁取る */
  private edge(to: Targets, sel: Sel, vp: M4, view: M4, boom: number): void {
    const { gl } = this;
    gl.disable(gl.DEPTH_TEST);
    let u = this.use('pick');
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.pick);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix4fv(u.vp, false, vp);
    gl.uniformMatrix4fv(u.vw, false, view);
    gl.uniform1f(u.boom, boom);
    gl.uniform2f(u.sel, sel.part, sel.n);
    this.solids(u, sel.body);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    u = this.use('edge');
    this.bind(u, 's', 0, to.pickTex);
    this.bind(u, 'g', 1, to.geoTex);
    gl.uniform3fv(u.ink, sel.ink);
    gl.uniform1f(u.w, sel.w);
    gl.uniform1f(u.a, sel.a);
    gl.uniform2f(u.sel, sel.part, sel.n);
    this.full();
    gl.disable(gl.BLEND);
  }
}
/** 図の中の点 p を、w × h の画面の位置に直す */
export function project(vp: M4, p: P3, w: number, h: number): [number, number] {
  const q = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return [
    (((vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / q) * 0.5 + 0.5) * w,
    (0.5 - ((vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / q) * 0.5) * h,
  ];
}
