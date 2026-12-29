/**
 * 立体図を描く（WebGL2）。1 枚のキャンバスを区切って、視点の違う映像をいくつも描く。
 * 光は、影を落とす太陽 1 つと、空と地面からの明るさ。ABS のページの図と同じ組み立てで、区切って描く所が違う
 */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { type Geo, type RGB, STRIDE, type V3 } from '@lib/street/car-geo';
import { type Mat, mul } from './matrix';
import { FRAG, SHADOW_FRAG, SHADOW_VERT, VERT } from './shaders';
import { type Cam, lens, lookAt, type Rect } from './view';

/** GPU に渡した形 */
export interface Part {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  /** 描く頂点の数 */
  n: number;
}
export interface Item {
  m: Part;
  at: Mat;
  /** 全体に掛ける色と、光に関係なく元の色で見せる割合 */
  tint?: RGB;
  glow?: number;
  alpha?: number;
  /** 影を落とさない */
  flat?: boolean;
}
export interface Look {
  dark: boolean;
  wet: boolean;
}

/** 太陽の向き。影の図もこの向きから描く */
const SUN: V3 = [0.359, 0.499, 0.788];
/** 影を写す範囲の半分 [m]・影の図の 1 辺 [px]・遠くを空の色に近づけ始める距離と、空の色になる距離 [m] */
const SPAN = 22,
  SIZE = 2048,
  FOG = [300, 1000] as const;
/** 配色ごとの空の色と、上からの光・下からの光・太陽の強さ */
const LIGHT: Record<'day' | 'dark', Record<'sky' | 'up' | 'down' | 'sun', RGB>> = {
  day: { sky: [0.7, 0.775, 0.785], up: [0.72, 0.76, 0.8], down: [0.44, 0.43, 0.4], sun: [0.5, 0.47, 0.41] },
  dark: { sky: [0.105, 0.135, 0.16], up: [0.5, 0.56, 0.62], down: [0.2, 0.21, 0.22], sun: [0.44, 0.42, 0.38] },
};
const WHITE: RGB = [1, 1, 1];

/** 太陽から見た、at のまわりの奥行きの行列 */
function sunView(at: V3): Mat {
  const [a, b, c] = SUN,
    l = Math.hypot(a, b),
    x: V3 = [b / l, -a / l, 0],
    y: V3 = [-c * x[1], c * x[0], a * x[1] - b * x[0]],
    box = new Float32Array(16);
  box[0] = 1 / SPAN;
  box[5] = 1 / SPAN;
  box[10] = -1 / (SPAN * 2);
  box[15] = 1;
  return mul(box, lookAt(x, y, SUN, at));
}

type Uniforms = Record<string, WebGLUniformLocation | null>;
export class Scene {
  private readonly gl: WebGL2RenderingContext;
  private readonly main: WebGLProgram;
  private readonly depth: WebGLProgram;
  private u: Uniforms = {};
  private du: Uniforms = {};
  private readonly shadow: WebGLTexture;
  private readonly target: WebGLFramebuffer;
  /** キャンバスの大きさ [px] */
  w = 0;
  h = 0;

  /** WebGL2 を使えなければ投げる（getGL2） */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { alpha: false, antialias: true });
    this.gl = gl;
    this.main = startProgram(gl, VERT, FRAG);
    this.depth = startProgram(gl, SHADOW_VERT, SHADOW_FRAG);
    this.shadow = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SIZE, SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** シェーダの準備を待つ。終わるまで draw を呼ばない */
  async prepare(): Promise<void> {
    const { gl } = this;
    await Promise.all([programReady(gl, this.main), programReady(gl, this.depth)]);
    const all = (p: WebGLProgram): Uniforms => {
      const o: Uniforms = {};
      for (let i = 0; i < (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number); i++) {
        const n = gl.getActiveUniform(p, i)?.name ?? '';
        o[n] = gl.getUniformLocation(p, n);
      }
      return o;
    };
    this.u = all(this.main);
    this.du = all(this.depth);
  }

  part(g: Geo): Part {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.d), gl.STATIC_DRAW);
    let at = 0;
    for (const [i, n] of [3, 3, 3, 1].entries()) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, at * 4);
      at += n;
    }
    gl.bindVertexArray(null);
    return { vao, buf, n: g.count };
  }
  /** 条件が変わったときに作り直す形 */
  refill(p: Part, g: Geo): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, p.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.d), gl.STATIC_DRAW);
    p.n = g.count;
  }

  /** 1 コマの初めに呼ぶ。大きさを合わせ、映像の間を bg で塗る。隠れていれば false */
  begin(bg: RGB): boolean {
    const { canvas, gl } = this;
    this.w = canvas.clientWidth;
    this.h = canvas.clientHeight;
    if (!this.w || !this.h) return false;
    resizeCanvas(canvas, this.w, this.h, pixelRatio(2));
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(...bg, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return true;
  }

  /** 四角 rect の中に、cam から見た映像を描く */
  draw(cam: Cam, rect: Rect, items: readonly Item[], look: Look): void {
    const { gl, canvas, u } = this,
      { eye, vp } = lens(cam, rect),
      sun = sunView(cam.at),
      light = LIGHT[look.dark ? 'dark' : 'day'];
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    this.drawShadow(items, sun);
    const q = canvas.width / this.w,
      box = [rect.x, this.h - rect.y - rect.h, rect.w, rect.h].map((v) => Math.round(v * q)) as [
        number,
        number,
        number,
        number,
      ];
    gl.viewport(...box);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(...box);
    gl.clearColor(...light.sky, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main);
    gl.uniformMatrix4fv(u.vp, false, vp);
    gl.uniformMatrix4fv(u.sh, false, sun);
    for (const [k, v] of Object.entries({ eye, focus: cam.at, dir: SUN, ...light }))
      gl.uniform3f(u[k], v[0], v[1], v[2]);
    gl.uniform2f(u.fog, ...FOG);
    gl.uniform1f(u.road, look.wet ? 1 : 0);
    gl.uniform1f(u.dark, look.dark ? 1 : 0);
    gl.uniform1i(u.shadow, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    this.paint(items.filter((i) => (i.alpha ?? 1) === 1));
    /* 透ける形は、奥行きを書かずに後から重ねる */
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.paint(items.filter((i) => (i.alpha ?? 1) < 1));
    gl.depthMask(true);
    gl.bindVertexArray(null);
    gl.disable(gl.SCISSOR_TEST);
  }
  private paint(items: readonly Item[]): void {
    const { gl, u } = this;
    for (const { m, at, tint = WHITE, glow = 0, alpha = 1 } of items) {
      if (!m.n) continue;
      gl.uniformMatrix4fv(u.m, false, at);
      gl.uniform3f(u.tint, tint[0], tint[1], tint[2]);
      gl.uniform1f(u.glow, glow);
      gl.uniform1f(u.alpha, alpha);
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
  }
  private drawShadow(items: readonly Item[], sun: Mat): void {
    const { gl, du } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth);
    gl.uniformMatrix4fv(du.sh, false, sun);
    for (const { m, at, flat } of items) {
      if (flat || !m.n) continue;
      gl.uniformMatrix4fv(du.m, false, at);
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
