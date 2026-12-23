/**
 * 立体の図を描く（WebGL2）: 光から見た深さ → 地面 → 物の順に描く。
 * 毎コマの仕事を減らすため、地面の動かない模様はテクスチャに、物の形は頂点バッファに残して使い回す
 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Pose } from './figures';
import { FLOATS, type RGB } from './mesh';
import type { Shore, Stream } from './scenery';
import { BASE_FRAG, BODY_FRAG, BODY_VERT, GROUND_FRAG, GROUND_VERT, SHADOW_FRAG } from './shaders';

const MAP = 2048;
/** 場所に置いたままの三角形の層。場所（建物・壁）・障害物・木 */
const LAYERS = ['place', 'things', 'plants'] as const;
export type Layer = (typeof LAYERS)[number];
/** 木の層の 1 頂点の数（位置・法線・色・光り方のあとに、根元の位置と番号） */
export const PLANT_FLOATS = FLOATS + 3;
/** 木の数の上限（シェーダの grow の長さ） */
export const MAX_PLANTS = 96;

/** 音源・聞き手・石の置き方。key の形を、場所の座標 [m] で置く */
export interface Figure extends Pose {
  key: string;
}
/** 頂点バッファ 1 つ分の形 */
interface Shape {
  buf: WebGLBuffer;
  vao: WebGLVertexArrayObject;
  count: number;
}

/** 1 回の描画の値（名前はシェーダの uniform と同じ） */
export interface Frame {
  view: Float32Array;
  area: readonly [number, number, number, number];
  bias: number;
  unit: number;
  sunDir: RGB;
  sunCol: RGB;
  ambSky: RGB;
  ambGround: RGB;
  lamps: readonly { at: readonly [number, number, number, number]; col: RGB }[];
  gridStep: number;
  gridInk: number;
  time: number;
  kind: number;
  size: readonly [number, number];
  outside: RGB;
  streams: readonly Stream[];
  shores: readonly Shore[];
  /** 木ごとの大きさ（0〜1） */
  grow: readonly number[];
  rains: readonly (readonly [number, number, number])[];
  fan: readonly [number, number, number, number];
  waterSky: RGB;
  figures: readonly Figure[];
}
const LIGHT_AT = [
  'bias',
  'sunDir',
  'sunCol',
  'ambSky',
  'ambGround',
  'shadowMap',
  'sunMat',
  'lampPos',
  'lampCol',
  'lamps',
  'view',
  'grow',
  'pose',
  'spin',
] as const;
const GROUND_AT = [
  'base',
  'beach',
  'area',
  'unit',
  'gridStep',
  'gridInk',
  'time',
  'kind',
  'size',
  'outside',
  'streams',
  'streamCount',
  'shores',
  'shoreCount',
  'rains',
  'rainCount',
  'fan',
  'waterSky',
] as const;
type Locs = Record<string, WebGLUniformLocation | null>;

/** 光の向き d から見た平行投影の行列。床の範囲 area と高さ tall を収める */
function sunMatrix(d: RGB, area: Frame['area'], tall: number): Float32Array {
  const l = Math.hypot(d[0], d[1]) || 1,
    r = [-d[1] / l, d[0] / l, 0],
    u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]],
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const x of [area[0], area[1]])
    for (const y of [area[2], area[3]])
      for (const z of [0, tall])
        [r, u, d].forEach((a, i) => {
          const v = a[0] * x + a[1] * y + a[2] * z;
          lo[i] = Math.min(lo[i], v);
          hi[i] = Math.max(hi[i], v);
        });
  const m = new Float32Array(16);
  [r, u, d].forEach((a, i) => {
    const s = (i === 2 ? -2 : 2) / (hi[i] - lo[i]);
    m[i] = a[0] * s;
    m[i + 4] = a[1] * s;
    m[i + 8] = a[2] * s;
    m[i + 12] = -((hi[i] + lo[i]) / 2) * s;
  });
  m[15] = 1;
  return m;
}

export class SceneGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly body: WebGLProgram;
  private readonly ground: WebGLProgram;
  private readonly depth: WebGLProgram;
  private readonly base: WebGLProgram;
  private at: { body: Locs; ground: Locs; depth: Locs; base: Locs } | null = null;
  private readonly shapes = new Map<string, Shape>();
  private readonly square: WebGLVertexArrayObject;
  /** 地面の模様（色と、砂の色）と、描いたときの条件 */
  private baked: { tex: WebGLTexture[]; fb: WebGLFramebuffer; w: number; h: number; key: string } | null = null;
  private readonly map: WebGLTexture;
  private readonly fb: WebGLFramebuffer;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { alpha: false, antialias: true });
    this.gl = gl;
    this.body = startProgram(gl, BODY_VERT, BODY_FRAG);
    this.ground = startProgram(gl, GROUND_VERT, GROUND_FRAG);
    this.depth = startProgram(gl, BODY_VERT, SHADOW_FRAG);
    this.base = startProgram(gl, GROUND_VERT, BASE_FRAG);
    this.square = gl.createVertexArray();
    gl.bindVertexArray(this.square);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.map = gl.createTexture();
    const T = gl.TEXTURE_2D;
    gl.bindTexture(T, this.map);
    gl.texStorage2D(T, 1, gl.DEPTH_COMPONENT24, MAP, MAP);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(T, k, v);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, T, this.map, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** 使えないと分かったときに、GPU の資源を返す */
  release(): void {
    this.at = null;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    const { gl } = this,
      find = (p: WebGLProgram, names: readonly string[]): Locs =>
        Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    await Promise.all([this.body, this.ground, this.depth, this.base].map((p) => programReady(gl, p)));
    this.at = {
      body: find(this.body, [...LIGHT_AT, 'alpha']),
      ground: find(this.ground, [...LIGHT_AT, ...GROUND_AT]),
      depth: find(this.depth, ['view', 'grow', 'pose', 'spin']),
      base: find(this.base, ['view', 'area', 'unit', 'kind', 'size', 'waterSky']),
    };
  }

  /** 形の三角形を入れ替える。名前が層か、置く物（Figure）の key になる。木の層だけは、頂点ごとに根元の位置と番号も持つ */
  load(key: string, data: Float32Array): void {
    const { gl } = this,
      n = key === 'plants' ? PLANT_FLOATS : FLOATS;
    let s = this.shapes.get(key);
    if (!s) {
      s = { buf: gl.createBuffer(), vao: gl.createVertexArray(), count: 0 };
      this.shapes.set(key, s);
      gl.bindVertexArray(s.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
      [3, 3, 4].forEach((c, a) => {
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, c, gl.FLOAT, false, n * 4, a * 12);
      });
      if (n === PLANT_FLOATS) {
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 3, gl.FLOAT, false, n * 4, FLOATS * 4);
      }
      gl.bindVertexArray(null);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    s.count = data.length / n;
  }
  has(key: string): boolean {
    return this.shapes.has(key);
  }

  private put(key: string): void {
    const { gl } = this,
      s = this.shapes.get(key);
    if (!s?.count) return;
    gl.bindVertexArray(s.vao);
    gl.drawArrays(gl.TRIANGLES, 0, s.count);
  }
  /** 場所に置いたままの層を描く */
  private still(l: Locs): void {
    const { gl } = this;
    /* 木でない形の番号 */
    gl.vertexAttrib3f(3, 0, 0, -1);
    gl.uniform4f(l.pose, 0, 0, 0, 1);
    gl.uniform4f(l.spin, 1, 0, 0, 1);
    for (const q of LAYERS) this.put(q);
  }
  /** 音源・聞き手・石を描く */
  private figures(l: Locs, f: Frame): void {
    const { gl } = this;
    gl.vertexAttrib3f(3, 0, 0, -1);
    for (const q of f.figures) {
      gl.uniform4f(l.pose, q.x, q.y, q.z, q.scale);
      gl.uniform4f(l.spin, Math.cos(q.turn), Math.sin(q.turn), q.lean, q.stretch);
      this.put(q.key);
    }
  }

  /** 地面の動かない模様を描いておく。条件（key）と画面の大きさが同じなら、前に描いたものを使う */
  private bake(l: Locs, f: Frame, key: string): WebGLTexture[] {
    const { gl, canvas } = this,
      { width: w, height: h } = canvas,
      T = gl.TEXTURE_2D;
    let b = this.baked;
    if (b && (b.w !== w || b.h !== h)) {
      for (const t of b.tex) gl.deleteTexture(t);
      gl.deleteFramebuffer(b.fb);
      b = null;
    }
    if (!b) {
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      const tex = [0, 1].map((i) => {
        const t = gl.createTexture();
        gl.bindTexture(T, t);
        gl.texStorage2D(T, 1, gl.RGBA8, w, h);
        gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, T, t, 0);
        return t;
      });
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      b = { tex, fb, w, h, key: '' };
    }
    if (b.key !== key) {
      gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb);
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.base);
      gl.uniformMatrix4fv(l.view, false, f.view);
      gl.uniform4f(l.area, f.area[0], f.area[2], f.area[1], f.area[3]);
      gl.uniform1f(l.unit, f.unit);
      gl.uniform1i(l.kind, f.kind);
      gl.uniform2f(l.size, ...f.size);
      gl.uniform3f(l.waterSky, ...f.waterSky);
      gl.bindVertexArray(this.square);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      b.key = key;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.baked = b;
    return b.tex;
  }

  private readonly sizes = new Float32Array(MAX_PLANTS);
  private grow(l: Locs, f: Frame): void {
    this.sizes.set(f.grow);
    this.gl.uniform4fv(l.grow, this.sizes);
  }

  private light(l: Locs, f: Frame, sun: Float32Array): void {
    const { gl } = this;
    gl.uniform1i(l.shadowMap, 0);
    gl.uniform1f(l.bias, f.bias);
    gl.uniform3f(l.sunDir, ...f.sunDir);
    gl.uniform3f(l.sunCol, ...f.sunCol);
    gl.uniform3f(l.ambSky, ...f.ambSky);
    gl.uniform3f(l.ambGround, ...f.ambGround);
    gl.uniformMatrix4fv(l.sunMat, false, sun);
    gl.uniformMatrix4fv(l.view, false, f.view);
    gl.uniform1i(l.lamps, f.lamps.length);
    if (f.lamps.length) {
      gl.uniform4fv(
        l.lampPos,
        f.lamps.flatMap((p) => p.at),
      );
      gl.uniform3fv(
        l.lampCol,
        f.lamps.flatMap((p) => p.col),
      );
    }
    this.grow(l, f);
  }

  /**
   * 1 コマを描く。
   * @param base 地面の動かない模様の条件
   * @param shadow 影を描き直すか。動きだけを進めるコマでは、前の影を使う
   */
  draw(f: Frame, tall: number, base: string, shadow: boolean): void {
    const { gl, canvas, at } = this;
    if (!at) return;
    const T = gl.TEXTURE_2D,
      sun = sunMatrix(f.sunDir, f.area, tall);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(T, null);
    const tex = this.bake(at.base, f, base);
    gl.enable(gl.DEPTH_TEST);
    if (shadow) {
      gl.bindTexture(T, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.viewport(0, 0, MAP, MAP);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.depth);
      gl.uniformMatrix4fv(at.depth.view, false, sun);
      this.grow(at.depth, f);
      this.still(at.depth);
      this.figures(at.depth, f);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    [this.map, ...tex].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(T, t);
    });
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...f.outside, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    /* 物を先に描き、隠れた地面の計算を省く */
    const b = at.body;
    gl.useProgram(this.body);
    this.light(b, f, sun);
    gl.uniform1f(b.alpha, 1);
    this.still(b);

    const g = at.ground;
    gl.useProgram(this.ground);
    this.light(g, f, sun);
    gl.uniform1i(g.base, 1);
    gl.uniform1i(g.beach, 2);
    gl.uniform4f(g.area, f.area[0], f.area[2], f.area[1], f.area[3]);
    gl.uniform1f(g.unit, f.unit);
    gl.uniform1f(g.gridStep, f.gridStep);
    gl.uniform1f(g.gridInk, f.gridInk);
    gl.uniform1f(g.time, f.time);
    gl.uniform1i(g.kind, f.kind);
    gl.uniform2f(g.size, ...f.size);
    gl.uniform3f(g.outside, ...f.outside);
    gl.uniform1i(g.streamCount, f.streams.length);
    if (f.streams.length) gl.uniform4fv(g.streams, f.streams.flat());
    gl.uniform1i(g.shoreCount, f.shores.length);
    if (f.shores.length) gl.uniform3fv(g.shores, f.shores.flat());
    gl.uniform1i(g.rainCount, f.rains.length);
    if (f.rains.length) gl.uniform3fv(g.rains, f.rains.flat());
    gl.uniform4f(g.fan, ...f.fan);
    gl.uniform3f(g.waterSky, ...f.waterSky);
    gl.bindVertexArray(this.square);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    /* 家具の向こうの音源と聞き手は、薄く透かして見せる */
    gl.useProgram(this.body);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.depthFunc(gl.GREATER);
    gl.uniform1f(b.alpha, 0.4);
    this.figures(b, f);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1f(b.alpha, 1);
    this.figures(b, f);
    gl.bindVertexArray(null);
  }
}
