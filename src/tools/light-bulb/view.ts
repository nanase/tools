/** 電球を実寸で描く WebGL2 の部品 */
import { buildProgram, createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { type Camera, FOCAL } from './camera';
import type { Kind } from './lamp';
import { glow, tint } from './light';
import type { Mesh } from './mesh';
import { BLUR, FULL, GLASS, PART, POST, SOLID, WALL, WIRE } from './shaders';
import { type Material, type Shape, shapeOf } from './shape';

/** 色・金属らしさ・表面の粗さ */
const MATERIALS: Record<Material, readonly [readonly [number, number, number], number, number]> = {
  nickel: [[0.66, 0.65, 0.62], 1, 0.35],
  copper: [[0.66, 0.4, 0.28], 1, 0.35],
  brass: [[0.78, 0.63, 0.36], 1, 0.4],
  moly: [[0.5, 0.5, 0.52], 1, 0.3],
  vitrite: [[0.075, 0.06, 0.09], 0, 0.3],
  solder: [[0.62, 0.64, 0.66], 1, 0.6],
};
const PROGRAMS = {
  solid: [PART, SOLID],
  glass: [PART, GLASS],
  wire: [PART, WIRE],
  wall: [FULL, WALL],
  blur: [FULL, BLUR],
  post: [FULL, POST],
} as const;
type Program = keyof typeof PROGRAMS;

/** 線に沿って色を分ける数 */
const ALONG = 256;
/** 温度から図の上の明るさを求めるときの指数。線の色と、まわりを照らす光 */
const LINE = 0.36;
const CAST = 0.55;
/** にじみに使う縮めた画像の枚数の上限 */
const LEVELS = 7;
/** 線を描く太さの下限 [px]。これより細くなる巻きは、大きい巻きの管で描く */
const THIN = 1.9;

export interface Look {
  /** 部屋の明るさ、フィラメントがまわりを照らす強さ、露出、にじみ、ガラスの濃さ */
  amb: number;
  light: number;
  expo: number;
  bloom: number;
  glass: number;
}
interface Buf {
  vao: WebGLVertexArrayObject;
  n: number;
}
interface Parts {
  solids: [Material, Buf][];
  glass: Buf;
  stem: Buf;
  wire: Buf[];
  fine: Buf;
}
/** 描き先の画像 */
interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

export class BulbView {
  private readonly gl: WebGL2RenderingContext;
  private readonly prog = new Map<Program, WebGLProgram>();
  private readonly loc = new Map<string, WebGLUniformLocation | null>();
  private readonly parts: Partial<Record<Kind, Parts>> = {};
  private readonly full: WebGLVertexArrayObject;
  /** 線に沿った光の色 */
  private readonly hue: WebGLTexture;
  /** 輪郭をなめらかにするための、複数の標本を持つ描き先 */
  private multi: { fb: WebGLFramebuffer; rb: WebGLRenderbuffer[] } | null = null;
  private plain: Target | null = null;
  private small: Target[] = [];
  private W = 0;
  private H = 0;
  /** 最後に描いたときの条件 */
  private drawn = '';

  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { antialias: false, alpha: false }, { float: true });
    this.gl = gl;
    for (const [k, [v, f]] of Object.entries(PROGRAMS)) this.prog.set(k as Program, buildProgram(gl, v, f));
    this.full = createFullscreenTriangle(gl).vao;
    this.hue = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.hue);
    this.soft();
  }

  /** 結んでいる画像を、端を延ばしてなめらかに読む */
  private soft(): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  private buf(m: Mesh): Buf {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    for (const [i, data, size] of [
      [0, m.pos, 3],
      [1, m.nor, 3],
      [2, m.ex, 2],
    ] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: m.idx.length };
  }
  private partsOf(kind: Kind, s: Shape): Parts {
    this.parts[kind] ??= {
      solids: s.solids.map((q) => [q.mat, this.buf(q.m)]),
      glass: this.buf(s.glass),
      stem: this.buf(s.stem),
      wire: s.wire.map((q) => this.buf(q.m)),
      fine: this.buf(s.fine),
    };
    return this.parts[kind];
  }
  private u(p: Program, name: string): WebGLUniformLocation | null {
    const k = `${p}.${name}`;
    let l = this.loc.get(k);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.prog.get(p) as WebGLProgram, name);
      this.loc.set(k, l);
    }
    return l;
  }

  private target(w: number, h: number): Target {
    const { gl } = this;
    const [tex, fb] = [gl.createTexture(), gl.createFramebuffer()];
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    this.soft();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  }
  /** この形式で使える標本の数の上限。0 なら複数の標本を使えない */
  private most(format: number): number {
    const { gl } = this;
    const list = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
    return list?.[0] ?? 0;
  }
  /** 描き先を W × H に作り直す */
  private resize(W: number, H: number): void {
    if (W === this.W && H === this.H) return;
    const { gl, cv } = this;
    [this.W, this.H] = [W, H];
    cv.width = W;
    cv.height = H;
    for (const r of this.multi?.rb ?? []) gl.deleteRenderbuffer(r);
    gl.deleteFramebuffer(this.multi?.fb ?? null);
    for (const t of [this.plain, ...this.small]) {
      gl.deleteFramebuffer(t?.fb ?? null);
      gl.deleteTexture(t?.tex ?? null);
    }
    const samples = Math.min(4, this.most(gl.RGBA16F), this.most(gl.DEPTH_COMPONENT24));
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const rb = (
      [
        [gl.RGBA16F, gl.COLOR_ATTACHMENT0],
        [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ] as const
    ).map(([format, slot]) => {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, W, H);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, r);
      return r;
    });
    this.multi = { fb, rb };
    this.plain = this.target(W, H);
    this.small = [];
    let [w, h] = [W, H];
    for (let i = 0; i < LEVELS && Math.min(w, h) > 12; i++) {
      w >>= 1;
      h >>= 1;
      this.small.push(this.target(w, h));
    }
  }

  /** 線に沿った温度を色にする。まわりを照らす光の色も返す */
  private colors(temp: (u: number) => number, expo: number): { line: Float32Array; cast: number[] } {
    const line = new Float32Array(ALONG * 4);
    const cast = [0, 0, 0];
    for (let i = 0; i < ALONG; i++) {
      const T = temp((i + 0.5) / ALONG);
      const c = tint(T);
      const [near, far] = [glow(T, LINE) * expo, glow(T, CAST) / ALONG];
      for (let j = 0; j < 3; j++) {
        line[i * 4 + j] = c[j] * near;
        cast[j] += c[j] * far;
      }
    }
    return { line, cast };
  }

  /** cam の向きで描く。temp は線に沿った位置（0〜1）の温度。前に描いた絵と同じになるときは描かない */
  draw(kind: Kind, cam: Camera, temp: (u: number) => number, dpr: number, look: Look): void {
    const { gl } = this;
    if (gl.isContextLost()) return;
    const { line, cast } = this.colors(temp, look.expo);
    /* 光らない温度まで冷えた後は、温度が変わっても絵が変わらない */
    const now = [kind, cam.w, cam.h, dpr, ...cam.m, ...Object.values(look), ...cast, ...line].join();
    if (now === this.drawn) return;
    this.drawn = now;
    const s = shapeOf(kind);
    const b = this.partsOf(kind, s);
    this.resize(Math.max(2, Math.round(cam.w * dpr)), Math.max(2, Math.round(cam.h * dpr)));
    const { multi, plain, small, W, H } = this;
    if (!multi || !plain) return;

    const lit = cast.map((v) => v * look.light);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.hue);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, ALONG, 1, 0, gl.RGBA, gl.FLOAT, line);
    const from = new Float32Array([0.2, 0.5, 0.8].flatMap((u) => s.axis(u)));
    const use = (p: Program): void => {
      gl.useProgram(this.prog.get(p) as WebGLProgram);
      gl.uniformMatrix4fv(this.u(p, 'M'), false, cam.m);
      gl.uniform3fv(this.u(p, 'eye'), cam.eye);
      gl.uniform3fv(this.u(p, 'Lp[0]'), from);
      gl.uniform3fv(this.u(p, 'Lc'), lit);
      gl.uniform1f(this.u(p, 'amb'), look.amb);
      gl.uniform1f(this.u(p, 'S'), s.h);
    };
    const put = (q: Buf): void => {
      if (!q.n) return;
      gl.bindVertexArray(q.vao);
      gl.drawElements(gl.TRIANGLES, q.n, gl.UNSIGNED_INT, 0);
    };

    gl.bindFramebuffer(gl.FRAMEBUFFER, multi.fb);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.disable(gl.DEPTH_TEST);
    use('wall');
    gl.uniformMatrix3fv(this.u('wall', 'R'), false, cam.axes.flat());
    gl.uniform2f(this.u('wall', 'fov'), cam.w / cam.h / FOCAL, 1 / FOCAL);
    gl.bindVertexArray(this.full);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    use('solid');
    for (const [mat, q] of b.solids) {
      const [base, metal, rough] = MATERIALS[mat];
      gl.uniform3fv(this.u('solid', 'base'), base);
      gl.uniform1f(this.u('solid', 'metal'), metal);
      gl.uniform1f(this.u('solid', 'rough'), rough);
      put(q);
    }

    use('wire');
    gl.uniform1i(this.u('wire', 'T'), 0);
    const mm = (cam.scale(s.focus) * H) / cam.h;
    const lv = Math.max(
      0,
      s.wire.findLastIndex((q) => q.r * 2 * mm > THIN),
    );
    gl.uniform1f(this.u('wire', 'cav'), lv ? 1 : 0);
    put(b.wire[lv]);
    if (lv === b.wire.length - 1) put(b.fine);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.CULL_FACE);
    use('glass');
    for (const [q, a] of [
      [b.stem, 1],
      [b.glass, look.glass],
    ] as const) {
      if (a <= 0.01) continue;
      gl.uniform1f(this.u('glass', 'gv'), a);
      for (const back of [1, 0]) {
        gl.cullFace(back ? gl.BACK : gl.FRONT);
        gl.uniform1f(this.u('glass', 'back'), back);
        put(q);
      }
    }
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, multi.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, plain.fb);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    this.spread(plain, small);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog.get('post') as WebGLProgram);
    gl.uniform1i(this.u('post', 't'), 0);
    gl.uniform1i(this.u('post', 'b'), 1);
    gl.uniform1f(this.u('post', 'bl'), look.bloom);
    gl.uniform2f(this.u('post', 'sz'), W, H);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, (small[0] ?? plain).tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, plain.tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** 明るい部分のにじみ。半分ずつ縮めてから、広げながら重ねて戻す */
  private spread(from: Target, small: readonly Target[]): void {
    const { gl } = this;
    gl.bindVertexArray(this.full);
    gl.useProgram(this.prog.get('blur') as WebGLProgram);
    gl.uniform1i(this.u('blur', 't'), 0);
    const pass = (to: Target, src: Target, px: number): void => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
      gl.viewport(0, 0, to.w, to.h);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform2f(this.u('blur', 'px'), px / src.w, px / src.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    gl.uniform1f(this.u('blur', 'up'), 0);
    for (const [i, t] of small.entries()) pass(t, i ? small[i - 1] : from, 0.5);
    gl.uniform1f(this.u('blur', 'up'), 1);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, 0.72);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    for (let i = small.length - 2; i >= 0; i--) pass(small[i], small[i + 1], 1);
    gl.disable(gl.BLEND);
  }
}
