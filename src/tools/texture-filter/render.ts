/**
 * 映像の描画（WebGL2）。空と地面を画面いっぱいに描き、道ばたの物を遠い順に重ねる。
 * コースごとのテクスチャ・面の並び・シェーダは、選ばれたときに作り、替わったら消す
 */
import { getGL2 } from '@lib/gfx/gl';
import { discardProgram, programReady, startProgram } from '@lib/gfx/gl-program';
import { type Course, lengthOf, type Paint } from './course/course';
import { Mesh, STRIDE } from './course/mesh';
import { CAM, LANE_X } from './drive';
import type { Filter } from './filter';
import { groundFrag, PROP_VERT, propFrag, SKY_VERT } from './shader';

/** 1 回の描画の設定。split は GL の画素座標の x（それより右を B で描く） */
export interface DriveState {
  /** 見下ろす角度 [°] */
  pitch: number;
  /** 進んだ距離 [m]・いまの道の曲率 [1/m]・道の向きの変化 [rad] */
  z: number;
  curv: number;
  head: number;
  trees: boolean;
  A: Filter;
  B?: Filter;
  split?: number;
  tint?: boolean;
  hi?: number;
}

type Prog = { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> };
/** 面の並び。z は奥の端で、大きい順 */
interface Batch {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  z: number[];
}
/** 1 つのコースの、GPU に置いた物 */
interface Scene {
  c: Course;
  len: number;
  /** 地面・道ばたの物のプログラム */
  progs: Prog[];
  /** 路面・地面・道ばたの物のテクスチャ */
  tex: WebGLTexture[];
  /** 木も入れた並びと、木を除いた並び。半透明の縁の奥が抜けないよう、木と物を分けずに遠い順に描く */
  batches: Batch[];
  /** 出だしの区間の路面の、段の絵の組 */
  road: readonly Uint8ClampedArray[];
}

const vec = (f: Filter): [number, number, number] => [f.b, f.m, f.a];
/** 奥の端がこれより遠い面は描かない余り [m]。長い面が急に現れないように */
const OVER = 160;
/** 絵を続けて作る時間の目安 [ms]。超えたら画面の描き直しに譲る */
const SLICE = 8;
const pause = () => new Promise<void>((r) => setTimeout(r));

export class DriveView {
  private readonly gl: WebGL2RenderingContext;
  private readonly sky: WebGLVertexArrayObject;
  private scene: Scene | null = null;
  /** load の通し番号。あとから呼ばれた load があれば、前の準備をやめる */
  private turn = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { antialias: false, alpha: false });
    this.gl = gl;
    this.sky = gl.createVertexArray();
    gl.bindVertexArray(this.sky);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  /** いまのコースの、出だしの区間の路面の段の絵の組 */
  get roadLevels(): readonly Uint8ClampedArray[] {
    return this.scene?.road ?? [];
  }

  /**
   * コースを用意して替える。用意ができるまでは前のコースを描き続ける。替えたら true、途中で別のコースが選ばれたら false。
   * シェーダが使えないときは断る
   */
  async load(c: Course): Promise<boolean> {
    const my = ++this.turn;
    /* 用意の途中で元のコースに戻したら、そのまま走り続ける */
    if (this.scene?.c === c) return false;
    const gl = this.gl,
      s: Scene = { c, len: lengthOf(c), progs: [], tex: [], batches: [], road: [] };
    const started = [
      startProgram(gl, SKY_VERT, groundFrag(c.look), 'a'),
      startProgram(gl, PROP_VERT, propFrag(c.look), 'a'),
    ];
    /* 失敗は下でまとめて受ける。絵を作る間に断られても、受け手のない失敗にしない */
    const linked = Promise.allSettled(started.map((p) => programReady(gl, p)));
    try {
      let t0 = performance.now();
      for (const layers of [c.roads, c.fields, c.props]) {
        let t: WebGLTexture | null = null;
        for (let k = 0; k < layers.length; k++) {
          const L = layers[k]();
          if (!s.road.length) s.road = L;
          if (!t) {
            t = this.newTexture(L, layers);
            /* 路面の左右の端の外は、地面の絵が受け持つ */
            if (layers === c.roads) gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            s.tex.push(t);
          }
          this.upload(t, L, k);
          if (performance.now() - t0 < SLICE) continue;
          await pause();
          if (my !== this.turn) return false;
          t0 = performance.now();
        }
      }
      const res = await linked;
      const bad = res.find((r) => r.status === 'rejected');
      if (bad) throw bad.reason;
      if (my !== this.turn) return false;
      const m = new Mesh(),
        trees = new Mesh();
      c.build(m, trees);
      s.batches = [m.with(trees), m].map((q) => this.batch(q, started[1]));
      s.progs = started.map((p) => ({ p, u: new Map() }));
      const old = this.scene;
      this.scene = s;
      if (old) this.free(old);
      return true;
    } finally {
      if (this.scene !== s) {
        this.free(s);
        void linked.then((res) => {
          res.forEach((r, i) => {
            /* 失敗したプログラムは programReady が消している */
            if (r.status === 'fulfilled') discardProgram(gl, started[i]);
          });
        });
      }
    }
  }

  /** GPU に置いた物を消す（プログラムは、替え終えたコースだけが持つ） */
  private free(s: Scene): void {
    const gl = this.gl;
    for (const t of s.tex) gl.deleteTexture(t);
    for (const b of s.batches) {
      gl.deleteVertexArray(b.vao);
      gl.deleteBuffer(b.buf);
    }
    for (const g of s.progs) discardProgram(gl, g.p);
  }

  private newTexture(L: readonly Uint8ClampedArray[], layers: readonly Paint[]): WebGLTexture {
    const gl = this.gl,
      t = gl.createTexture(),
      n = Math.sqrt(L[0].length / 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, L.length, gl.RGBA8, n, n, layers.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }
  /** 層 k にミップマップの組を置く */
  private upload(t: WebGLTexture, L: readonly Uint8ClampedArray[], k: number): void {
    const gl = this.gl,
      n = Math.sqrt(L[0].length / 4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    L.forEach((d, l) => {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, k, n >> l, n >> l, 1, gl.RGBA, gl.UNSIGNED_BYTE, d);
    });
  }

  private batch(m: Mesh, p: WebGLProgram): Batch {
    const gl = this.gl,
      { data, z } = m.build(),
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [name, n, off] of [
      ['a', 3, 0],
      ['t', 2, 3],
      ['k', 2, 5],
    ] as const) {
      const i = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4);
    }
    return { vao, buf, z };
  }

  private u(g: Prog, name: string): WebGLUniformLocation | null {
    let l = g.u.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(g.p, name);
      g.u.set(name, l);
    }
    return l;
  }

  /** 2 つのプログラムに共通の uniform */
  private common(g: Prog, s: DriveState, z: number, c: Course): void {
    const gl = this.gl,
      u = (n: string) => this.u(g, n);
    gl.useProgram(g.p);
    gl.uniform2f(u('res'), this.canvas.width, this.canvas.height);
    gl.uniform1f(u('split'), s.split ?? 1e6);
    gl.uniform3i(u('fA'), ...vec(s.A));
    gl.uniform3i(u('fB'), ...vec(s.B ?? s.A));
    gl.uniform1i(u('tint'), s.tint ? 1 : 0);
    gl.uniform1i(u('hi'), s.hi ?? -1);
    gl.uniform1f(u('pitch'), (s.pitch * Math.PI) / 180);
    gl.uniform1f(u('camY'), CAM.y);
    gl.uniform1f(u('th'), CAM.th);
    gl.uniform1f(u('z'), z);
    gl.uniform1f(u('curv'), s.curv);
    gl.uniform1f(u('laneX'), LANE_X);
    gl.uniform1f(u('head'), s.head);
    gl.uniform2f(u('far'), ...c.haze);
  }

  draw(s: DriveState): void {
    const sc = this.scene;
    if (!sc) return;
    const gl = this.gl,
      { c, len } = sc,
      [ground, prop] = sc.progs,
      z = s.z % len,
      bind = (unit: number, t: WebGLTexture) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      };
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.disable(gl.BLEND);
    this.common(ground, s, z, c);
    bind(1, sc.tex[1]);
    bind(0, sc.tex[0]);
    gl.uniform1i(this.u(ground, 'roads'), 0);
    gl.uniform1i(this.u(ground, 'fields'), 1);
    /* 前方の 4 区間 */
    const S = c.sections;
    let i = 0,
      end = S[0].len;
    while (end <= z) end += S[++i].len;
    const ends: number[] = [],
      sl: number[] = [],
      sr: number[] = [],
      road: number[] = [];
    for (let k = 0; k < 4; k++) {
      const q = S[(i + k) % S.length];
      if (k) end += q.len;
      ends.push(end - z);
      sl.push(...q.l);
      sr.push(...q.r);
      road.push(q.road, q.dim ?? 1);
    }
    gl.uniform4fv(this.u(ground, 'ends'), ends);
    gl.uniform3fv(this.u(ground, 'sl'), sl);
    gl.uniform3fv(this.u(ground, 'sr'), sr);
    gl.uniform2fv(this.u(ground, 'road'), road);
    gl.bindVertexArray(this.sky);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    /* 道ばたの物。1 周の継ぎ目をまたぐときは、次の周のぶんを先に描く */
    this.common(prop, s, z, c);
    bind(0, sc.tex[2]);
    gl.uniform1i(this.u(prop, 'props'), 0);
    gl.uniform1f(this.u(prop, 'reach'), c.reach);
    gl.uniform1f(this.u(prop, 'lap'), s.z - z);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const b = sc.batches[s.trees ? 0 : 1];
    gl.bindVertexArray(b.vao);
    for (const zoff of [len, 0]) {
      /* z は大きい順 */
      const from = b.z.findIndex((q) => q + zoff < z + c.reach + OVER);
      if (from < 0) continue;
      let to = b.z.findIndex((q) => q + zoff < z);
      if (to < 0) to = b.z.length;
      if (to <= from) continue;
      gl.uniform1f(this.u(prop, 'zoff'), zoff);
      gl.drawArrays(gl.TRIANGLES, from * 6, (to - from) * 6);
    }
    gl.disable(gl.BLEND);
  }
}
