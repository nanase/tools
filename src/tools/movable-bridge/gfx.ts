/** 立体図を描く（WebGL2）。シャドウマップ → 水に映る像 → 本番の描画 → 水面 →「しくみ」の線の順に描く */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { add, clamp, ident, lookAt, type M4, mul, norm, ortho, persp, scl, sub, type V3 } from './math';
import { FL, Mesh } from './mesh';
import { DFS, DVS, FS, LFS, LVS, SFS, SVS, TFS, VS, WFS } from './shaders';

/** 送った形。m に入れた行列の数だけ描く */
export interface Part {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
  m: M4[];
  /** 光る物の明るさ */
  glow?: number;
}
export interface Look {
  sunDir: V3;
  sun: V3;
  amb: V3;
  ground: V3;
  zenith: V3;
  horizon: V3;
  water: V3;
  /** 水の濁り。大きいほど、水に沈んだ物が早く見えなくなる */
  clear: number;
  ripple: number;
  fogNear: number;
  fogFar: number;
}
export interface Wake {
  x: number;
  y: number;
  dir: number;
  len: number;
  wid: number;
  v: number;
}
/** 線の並び。col は画面の色、dash は [周期, 濃い所の割合, 進んだ長さ] [m]。late は透かした面を描いた後に描く */
export interface Line {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
  m: M4[];
  col: V3;
  width: number;
  alpha: number;
  dash?: V3;
  late?: boolean;
  /** 水の下に入った所を薄くする割合 */
  sea?: number;
}
/** 「しくみ」の見せ方。w は 0（ふつう）〜1（白い景色）、paper は白の明るさ */
export interface Xray {
  w: number;
  paper: number;
  shell: Part[];
  fade: Part[];
  fill: (Part & { col: V3 })[];
  lines: Line[];
  /** 透かした面の濃さ */
  a: number;
}
export interface Cam {
  eye: V3;
  at: V3;
  fov: number;
}
export interface Frame {
  parts: readonly Part[];
  cam: Cam;
  look: Look;
  time: number;
  wakes: readonly Wake[];
  /** 影の地図の中心と半径 */
  shade: { at: V3; r: number };
  xray: Xray | null;
}

export const DAY: Look = {
  sunDir: [-0.45, -0.62, 0.64],
  sun: [2.5, 2.3, 1.95],
  amb: [0.5, 0.6, 0.74],
  ground: [0.26, 0.25, 0.22],
  zenith: [0.17, 0.36, 0.7],
  horizon: [0.66, 0.77, 0.86],
  water: [0.05, 0.16, 0.19],
  clear: 0.35,
  ripple: 0.5,
  fogNear: 260,
  fogFar: 1500,
};

interface Prog {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}
/** 影の地図の 1 辺の画素の数 */
const SHADOW = 2048;
/** 水面の 1 辺の半分と、分ける数 */
const SEA = 2600,
  SEA_N = 8;
const SOURCES = {
  body: [VS, FS],
  depth: [DVS, DFS],
  sky: [SVS, SFS],
  water: [VS, WFS],
  line: [LVS, LFS],
  tint: [VS, TFS],
} as const;
type Name = keyof typeof SOURCES;

function seaMesh(): Mesh {
  const m = new Mesh(),
    f = (a: number): number => ((a / SEA_N) * 2 - 1) * SEA;
  for (let i = 0; i < SEA_N; i++)
    for (let j = 0; j < SEA_N; j++)
      m.quad([f(i), f(j), 0], [f(i + 1), f(j), 0], [f(i + 1), f(j + 1), 0], [f(i), f(j + 1), 0], '#ffffff');
  return m;
}

export class Gfx {
  /** 図の大きさ [px] */
  w = 0;
  h = 0;
  private readonly gl: WebGL2RenderingContext;
  private readonly made: Record<Name, WebGLProgram>;
  private prog = {} as Record<Name, Prog>;
  private readonly full: WebGLVertexArrayObject;
  private readonly sea: Part;
  private readonly shadowTo: WebGLFramebuffer;
  private readonly shadow: WebGLTexture;
  private readonly mirrorTo: WebGLFramebuffer;
  private readonly mirror: WebGLTexture;
  private readonly mirrorDepth: WebGLRenderbuffer;
  private mw = 0;
  private mh = 0;
  private vp: M4 = ident();

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.gl = gl;
    const start = (n: Name): WebGLProgram => startProgram(gl, SOURCES[n][0], SOURCES[n][1]);
    this.made = {
      body: start('body'),
      depth: start('depth'),
      sky: start('sky'),
      water: start('water'),
      line: start('line'),
      tint: start('tint'),
    };
    this.full = gl.createVertexArray();
    gl.bindVertexArray(this.full);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.sea = this.part(seaMesh().d);

    this.shadow = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    this.smooth();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowTo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0);
    gl.drawBuffers([gl.NONE]);
    this.mirrorTo = gl.createFramebuffer();
    this.mirror = gl.createTexture();
    this.mirrorDepth = gl.createRenderbuffer();
  }
  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    const { gl } = this,
      names = Object.keys(this.made) as Name[];
    await Promise.all(names.map((n) => programReady(gl, this.made[n])));
    for (const n of names) {
      const p = this.made[n],
        u: Prog['u'] = {},
        count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < count; i++) {
        const a = gl.getActiveUniform(p, i);
        if (a) u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name);
      }
      this.prog[n] = { p, u };
    }
  }

  private smooth(): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /* ---------- 形を送る ---------- */
  private send(
    d: Float32Array,
    floats: number,
    at: readonly (readonly [number, number])[],
    each: number,
  ): { vao: WebGLVertexArrayObject; buf: WebGLBuffer } {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
    at.forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, floats * 4, offset * 4);
      gl.vertexAttribDivisor(i, each);
    });
    return { vao, buf };
  }
  /** 面の並び（Mesh の d か sh）を送る */
  part(d: Float32Array, m: M4[] = [ident()]): Part {
    return {
      ...this.send(
        d,
        FL,
        [
          [3, 0],
          [3, 3],
          [4, 6],
        ],
        0,
      ),
      n: d.length / FL,
      m,
    };
  }
  /** 線の並び [a, b, 始まりの長さ] を送る。old を渡すと書き直す */
  lines(d: Float32Array, o: Omit<Line, 'vao' | 'buf' | 'n' | 'm'>, old?: Line): Line {
    const { gl } = this,
      n = d.length / 7;
    if (old) {
      gl.bindBuffer(gl.ARRAY_BUFFER, old.buf);
      gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
      return Object.assign(old, o, { n });
    }
    return {
      ...this.send(
        d,
        7,
        [
          [3, 0],
          [3, 3],
          [1, 6],
        ],
        1,
      ),
      n,
      m: [ident()],
      ...o,
    };
  }
  /** 使わなくなった形を捨てる */
  free(list: Iterable<{ vao: WebGLVertexArrayObject; buf: WebGLBuffer }>): void {
    for (const { vao, buf } of list) {
      this.gl.deleteVertexArray(vao);
      this.gl.deleteBuffer(buf);
    }
  }

  /* ---------- 描く ---------- */
  private each(u: Prog['u'], list: readonly Part[]): void {
    const { gl } = this;
    for (const p of list) {
      if (!p.n || !p.m.length) continue;
      gl.bindVertexArray(p.vao);
      if (u.glow) gl.uniform1f(u.glow, p.glow ?? 1);
      for (const m of p.m) {
        gl.uniformMatrix4fv(u.m, false, m);
        gl.drawArrays(gl.TRIANGLES, 0, p.n);
      }
    }
  }
  private fitMirror(w: number, h: number): void {
    if (w === this.mw && h === this.mh) return;
    const { gl } = this;
    this.mw = w;
    this.mh = h;
    gl.bindTexture(gl.TEXTURE_2D, this.mirror);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.smooth();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.mirrorDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.mirrorTo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.mirror, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.mirrorDepth);
  }
  /** どのシェーダにも渡す、光・霧・影の値 */
  private common({ p, u }: Prog, f: Frame, light: M4, sun: V3): void {
    const { gl } = this,
      { look, xray } = f,
      v3 = (n: string, v: V3): void => {
        if (u[n]) gl.uniform3f(u[n], v[0], v[1], v[2]);
      },
      f1 = (n: string, v: number): void => {
        if (u[n]) gl.uniform1f(u[n], v);
      };
    gl.useProgram(p);
    v3('sunDir', sun);
    v3('sunC', look.sun);
    v3('amb', look.amb);
    v3('gnd', look.ground);
    v3('zen', look.zenith);
    v3('hor', look.horizon);
    v3('eye', f.cam.eye);
    v3('waterC', look.water);
    f1('fogA', look.fogNear);
    f1('fogB', look.fogFar);
    f1('time', f.time);
    f1('clearW', look.clear);
    f1('W', xray?.w ?? 0);
    f1('paper', xray?.paper ?? 1);
    f1('shadowScale', clamp(f.shade.r / 90, 0.25, 6));
    if (u.lightM) gl.uniformMatrix4fv(u.lightM, false, light);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    if (u.shadowT) gl.uniform1i(u.shadowT, 0);
  }
  /** 影の地図を描き、光から見た行列を返す。中心は画素の間隔に丸め、影の縁を揺らさない */
  private drawShadow(f: Frame, sun: V3, all: readonly Part[]): M4 {
    const { gl } = this,
      { r } = f.shade,
      { p, u } = this.prog.depth,
      snap = (v: number): number => Math.round(v / (r / 256)) * (r / 256),
      at: V3 = [snap(f.shade.at[0]), snap(f.shade.at[1]), f.shade.at[2]],
      light = mul(ortho(r, 1, r * 4), lookAt(add(at, scl(sun, r * 2)), at));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTo);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.vp, false, light);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 3);
    this.each(u, all);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    return light;
  }
  draw(f: Frame, ratio: number): void {
    const { gl, canvas } = this,
      { cam, look } = f,
      dpr = Math.min(devicePixelRatio || 1, ratio),
      w = Math.round(canvas.clientWidth * dpr),
      h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    this.w = canvas.clientWidth;
    this.h = canvas.clientHeight;
    const asp = w / h,
      view = lookAt(cam.eye, cam.at),
      proj = persp(cam.fov, asp, clamp(Math.hypot(...sub(cam.eye, cam.at)) * 0.02, 0.15, 2), 5000),
      vp = mul(proj, view),
      sun = norm(look.sunDir),
      x = f.xray,
      all = x ? [...f.parts, ...x.shell, ...x.fade] : f.parts;
    this.vp = vp;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const light = this.drawShadow(f, sun, all);

    const scene = (m: M4, view: M4, clip: number, list: readonly Part[]): void => {
      const { sky, body } = this.prog,
        t = Math.tan(cam.fov / 2),
        u = sky.u;
      this.common(sky, f, light, sun);
      gl.uniform3f(u.rx, view[0] * t * asp, view[4] * t * asp, view[8] * t * asp);
      gl.uniform3f(u.ry, view[1] * t, view[5] * t, view[9] * t);
      gl.uniform3f(u.rz, -view[2], -view[6], -view[10]);
      gl.depthMask(false);
      gl.bindVertexArray(this.full);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      this.common(body, f, light, sun);
      gl.uniformMatrix4fv(body.u.vp, false, m);
      gl.uniform1f(body.u.clip, clip);
      gl.uniform1f(body.u.A, 1);
      this.each(body.u, list);
    };
    /* 水に映る絵。水面で上下を反対にして、半分の細かさで描く */
    this.fitMirror(Math.max(2, w >> 1), Math.max(2, h >> 1));
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.mirrorTo);
    gl.viewport(0, 0, this.mw, this.mh);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!x || x.w < 1) {
      const flip = ident();
      flip[10] = -1;
      const below = mul(view, flip);
      gl.frontFace(gl.CW);
      scene(mul(proj, below), below, 1, all);
      gl.frontFace(gl.CCW);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    scene(vp, view, 0, f.parts);

    this.common(this.prog.water, f, light, sun);
    this.drawSea(f, vp, w, h);
    if (x) this.drawXray(f, x, light, sun, w, h, dpr);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  private drawSea(f: Frame, vp: M4, w: number, h: number): void {
    const { gl } = this,
      { u } = this.prog.water,
      a = new Float32Array(8),
      b = new Float32Array(8);
    gl.uniformMatrix4fv(u.vp, false, vp);
    gl.uniformMatrix4fv(u.m, false, ident());
    gl.uniform1f(u.ripple, f.look.ripple);
    gl.uniform2f(u.res, w, h);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.mirror);
    gl.uniform1i(u.mir, 1);
    f.wakes.slice(0, 2).forEach((k, i) => {
      a.set([k.x, k.y, k.dir, k.len], i * 4);
      b.set([k.wid, k.v, 0, 0], i * 4);
    });
    gl.uniform4fv(u.wk, a);
    gl.uniform4fv(u.wk2, b);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.sea.vao);
    /* 透かすときは、水に沈んだ部分も見えるように奥行きを残さない */
    if (f.xray) gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, this.sea.n);
  }
  private drawXray(f: Frame, x: Xray, light: M4, sun: V3, w: number, h: number, dpr: number): void {
    const { gl, vp } = this,
      { body, depth, tint, line } = this.prog;
    const solid = (a: number, list: readonly Part[]): void => {
      this.common(body, f, light, sun);
      gl.uniformMatrix4fv(body.u.vp, false, vp);
      gl.uniform1f(body.u.clip, 0);
      gl.uniform1f(body.u.A, a);
      this.each(body.u, list);
    };
    const strokes = (late: boolean): void => {
      const { u } = line;
      gl.useProgram(line.p);
      gl.uniformMatrix4fv(u.vp, false, vp);
      gl.uniform2f(u.res, w, h);
      for (const l of x.lines) {
        if (!!l.late !== late || !l.n) continue;
        const d = l.dash ?? [0, 1, 0];
        gl.bindVertexArray(l.vao);
        gl.uniform1f(u.wid, l.width * dpr);
        gl.uniform3f(u.col, l.col[0], l.col[1], l.col[2]);
        gl.uniform1f(u.al, l.alpha * x.w);
        gl.uniform3f(u.dash, d[0], d[1], d[2]);
        gl.uniform1f(u.sea, l.sea ?? 0);
        for (const m of l.m) {
          gl.uniformMatrix4fv(u.m, false, m);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.n);
        }
      }
    };
    gl.depthFunc(gl.LEQUAL);
    if (x.w < 1) solid(1 - x.w, x.fade);
    gl.useProgram(tint.p);
    gl.uniformMatrix4fv(tint.u.vp, false, vp);
    gl.uniform1f(tint.u.al, 0.26 * x.w);
    for (const p of x.fill) {
      gl.uniform3f(tint.u.col, p.col[0], p.col[1], p.col[2]);
      this.each(tint.u, [p]);
    }
    strokes(false);
    /* 透かす面は、先に奥行きだけを描き、手前の 1 枚だけを薄く塗る */
    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.useProgram(depth.p);
    gl.uniformMatrix4fv(depth.u.vp, false, vp);
    this.each(depth.u, x.shell);
    gl.depthMask(false);
    gl.colorMask(true, true, true, true);
    solid(1 + (x.a - 1) * x.w, x.shell);
    strokes(true);
    gl.depthFunc(gl.LESS);
  }
  /** 点が図のどこに見えるか [px]。後ろなら null */
  project(p: V3): [number, number] | null {
    const m = this.vp,
      r = (i: number): number => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i],
      w = r(3);
    return w <= 0.01 ? null : [((1 + r(0) / w) / 2) * this.w, ((1 - r(1) / w) / 2) * this.h];
  }
}
