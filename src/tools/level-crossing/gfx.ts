/** 立体図を描く（WebGL2）。シャドウマップ → 本番の描画 → 架線 →「しくみ」の線 → ランプの光の順に描く。小さな拡大図も同じ画面に重ねて描ける */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { add, clamp, ident, lookAt, type M4, mul, norm, ortho, persp, scl, sub, type V3 } from './math';
import { FL } from './mesh';
import { DFS, DVS, FS, HFS, HVS, LFS, LVS, SFS, SVS, TFS, VS } from './shaders';

/** 送った形。m に入れた行列の数だけ描く */
export interface Part {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
  m: M4[];
  /** 光る物の明るさ */
  glow?: number;
}
interface Look {
  sunDir: V3;
  sun: V3;
  amb: V3;
  ground: V3;
  zenith: V3;
  horizon: V3;
  fogNear: number;
  fogFar: number;
}
/** 線の並び。col は画面の色、dash は [周期, 濃い所の割合, 進んだ長さ] [m] */
export interface Line {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
  m: M4[];
  col: V3;
  width: number;
  alpha: number;
  dash?: V3;
  /** 透かした面を描いた後に描く */
  late?: boolean;
  /** 手前の物に隠さない */
  top?: boolean;
}
/** ランプの光のにじみ。r は半径 [m]、least は遠くでも残す大きさ [px] */
export interface Halo {
  at: V3;
  r: number;
  col: V3;
  a: number;
  least?: number;
  /** 光を出す向き。横と裏からは見えない */
  dir?: V3;
  /** 上に覆いがあり、高い所から見えない */
  hood?: boolean;
}
/** 1 色で塗る形 */
export interface Tint extends Part {
  col: V3;
  a?: number;
}
/** 「しくみ」の見せ方。w は 0（ふつう）〜1（白い景色）、paper は白の明るさ */
export interface Xray {
  w: number;
  paper: number;
  shell: Part[];
  fade: Part[];
  fill: Tint[];
  lines: Line[];
  /** 透かした面の濃さ */
  a: number;
}
export interface Cam {
  eye: V3;
  at: V3;
  fov: number;
  near?: number;
}
export interface Frame {
  parts: readonly Part[];
  cam: Cam;
  time: number;
  /** シャドウマップの中心と半径 */
  shade: { at: V3; r: number };
  wires: readonly Line[];
  halos: readonly Halo[];
  xray: Xray | null;
}
/** 図の一部に重ねる拡大図。位置と大きさは [px] */
export interface Inset {
  cam: Cam;
  x: number;
  y: number;
  w: number;
  h: number;
  xray: Xray | null;
  parts: readonly Part[];
  halos?: Halo[];
}

/** 昼の光と空 */
const DAY: Look = {
  sunDir: [-0.5, -0.62, 0.62],
  sun: [2.35, 2.1, 1.72],
  amb: [0.5, 0.58, 0.7],
  ground: [0.27, 0.26, 0.23],
  zenith: [0.2, 0.38, 0.68],
  horizon: [0.72, 0.79, 0.85],
  fogNear: 170,
  fogFar: 1150,
};
interface Prog {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}
/** シャドウマップの 1 辺の画素の数 */
const SHADOW = 2048;
const SOURCES = {
  body: [VS, FS],
  depth: [DVS, DFS],
  sky: [SVS, SFS],
  line: [LVS, LFS],
  tint: [VS, TFS],
  halo: [HVS, HFS],
} as const;
type Name = keyof typeof SOURCES;
const NAMES = Object.keys(SOURCES) as Name[];

export class Gfx {
  w = 0;
  h = 0;
  private readonly gl: WebGL2RenderingContext;
  private readonly made: Record<Name, WebGLProgram>;
  private prog = {} as Record<Name, Prog>;
  private readonly full: WebGLVertexArrayObject;
  private readonly none: WebGLVertexArrayObject;
  private readonly shadowTo: WebGLFramebuffer;
  private readonly shadow: WebGLTexture;
  private vp: M4 = ident();
  private vp2: M4 = ident();
  private box2 = { x: 0, y: 0, w: 1, h: 1 };

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(canvas, { antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.gl = gl;
    this.made = Object.fromEntries(NAMES.map((n) => [n, startProgram(gl, SOURCES[n][0], SOURCES[n][1])])) as Record<
      Name,
      WebGLProgram
    >;
    this.none = gl.createVertexArray();
    this.full = gl.createVertexArray();
    gl.bindVertexArray(this.full);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.shadow = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowTo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0);
    gl.drawBuffers([gl.NONE]);
  }
  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    const { gl } = this;
    await Promise.all(NAMES.map((n) => programReady(gl, this.made[n])));
    for (const n of NAMES) {
      const p = this.made[n],
        u: Prog['u'] = {},
        count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < count; i++) {
        const a = gl.getActiveUniform(p, i);
        if (a) u[a.name] = gl.getUniformLocation(p, a.name);
      }
      this.prog[n] = { p, u };
    }
  }
  private send(d: Float32Array, floats: number, at: readonly (readonly [number, number])[], each: number) {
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
  /** 面の並び（Mesh の d）を送る */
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
  /** 線の並び [a, b, 始まりの長さ] を送る */
  lines(d: Float32Array, o: Omit<Line, 'vao' | 'buf' | 'n' | 'm'>, m: M4[] = [ident()]): Line {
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
      n: d.length / 7,
      m,
      ...o,
    };
  }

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
  /** どのシェーダにも渡す、光・霧・影の値 */
  private common({ p, u }: Prog, f: Pick<Frame, 'cam' | 'time' | 'shade'>, x: Xray | null, light: M4, sun: V3): void {
    const { gl } = this,
      v3 = (n: string, v: V3): void => {
        if (u[n]) gl.uniform3f(u[n], v[0], v[1], v[2]);
      },
      f1 = (n: string, v: number): void => {
        if (u[n]) gl.uniform1f(u[n], v);
      };
    gl.useProgram(p);
    v3('sunDir', sun);
    v3('sunC', DAY.sun);
    v3('amb', DAY.amb);
    v3('gnd', DAY.ground);
    v3('zen', DAY.zenith);
    v3('hor', DAY.horizon);
    v3('eye', f.cam.eye);
    f1('fogA', DAY.fogNear);
    f1('fogB', DAY.fogFar);
    f1('time', f.time);
    f1('W', x?.w ?? 0);
    f1('paper', x?.paper ?? 1);
    f1('shadowScale', clamp(f.shade.r / 60, 0.25, 6));
    if (u.lightM) gl.uniformMatrix4fv(u.lightM, false, light);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    if (u.shadowT) gl.uniform1i(u.shadowT, 0);
  }
  /** シャドウマップを描き、光から見た行列を返す。中心は画素の間隔に丸め、影の縁を揺らさない */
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
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return light;
  }
  draw(f: Frame, ratio: number, inset: Inset | null = null): void {
    const { gl, canvas } = this,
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
    const sun = norm(DAY.sunDir),
      x = f.xray;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const light = this.drawShadow(f, sun, x ? [...f.parts, ...x.shell, ...(x.w < 0.5 ? x.fade : [])] : f.parts);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.vp = this.view(f, f.cam, f.parts, x, light, sun, w, h, dpr);
    if (inset) {
      const X = Math.round(inset.x * dpr),
        Y = Math.round(h - (inset.y + inset.h) * dpr),
        W = Math.round(inset.w * dpr),
        H = Math.round(inset.h * dpr);
      this.box2 = inset;
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(X, Y, W, H);
      gl.viewport(X, Y, W, H);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.vp2 = this.view(
        { ...f, halos: inset.halos ?? [], wires: [] },
        inset.cam,
        inset.parts,
        inset.xray,
        light,
        sun,
        W,
        H,
        dpr,
      );
      gl.disable(gl.SCISSOR_TEST);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  /** 1 つの視点の絵を、今の描画範囲に描く */
  private view(
    f: Frame,
    cam: Cam,
    parts: readonly Part[],
    x: Xray | null,
    light: M4,
    sun: V3,
    w: number,
    h: number,
    dpr: number,
  ): M4 {
    const { gl } = this,
      asp = w / h,
      view = lookAt(cam.eye, cam.at),
      vp = mul(
        persp(cam.fov, asp, cam.near ?? clamp(Math.hypot(...sub(cam.eye, cam.at)) * 0.02, 0.06, 0.6), 3000),
        view,
      ),
      { sky, body, line, halo } = this.prog,
      t = Math.tan(cam.fov / 2),
      g = { ...f, cam };
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this.common(sky, g, x, light, sun);
    gl.uniform3f(sky.u.rx, view[0] * t * asp, view[4] * t * asp, view[8] * t * asp);
    gl.uniform3f(sky.u.ry, view[1] * t, view[5] * t, view[9] * t);
    gl.uniform3f(sky.u.rz, -view[2], -view[6], -view[10]);
    gl.depthMask(false);
    gl.bindVertexArray(this.full);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    this.common(body, g, x, light, sun);
    gl.uniformMatrix4fv(body.u.vp, false, vp);
    gl.uniform1f(body.u.A, 1);
    this.each(body.u, parts);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const strokes = (ls: readonly Line[], k: number): void => {
      const { u } = line;
      gl.useProgram(line.p);
      gl.uniformMatrix4fv(u.vp, false, vp);
      gl.uniform2f(u.res, w, h);
      for (const l of ls) {
        if (!l.n || l.alpha * k <= 0) continue;
        const d = l.dash ?? [0, 1, 0];
        if (l.top) gl.disable(gl.DEPTH_TEST);
        else gl.enable(gl.DEPTH_TEST);
        gl.bindVertexArray(l.vao);
        gl.uniform1f(u.wid, l.width * dpr);
        gl.uniform3f(u.col, l.col[0], l.col[1], l.col[2]);
        gl.uniform1f(u.al, l.alpha * k);
        gl.uniform3f(u.dash, d[0], d[1], d[2]);
        for (const m of l.m) {
          gl.uniformMatrix4fv(u.m, false, m);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, l.n);
        }
      }
      gl.enable(gl.DEPTH_TEST);
    };
    strokes(f.wires, 1 - (x?.w ?? 0) * 0.75);
    if (x) this.drawXray(g, x, light, sun, vp, strokes);
    if (f.halos.length) {
      const { u } = halo;
      gl.useProgram(halo.p);
      gl.bindVertexArray(this.none);
      gl.uniformMatrix4fv(u.vp, false, vp);
      gl.uniform2f(u.res, w, h);
      for (const q of f.halos) {
        /* ランプの横と裏には光が出ない。覆いのあるランプは、高い所からも見えない */
        let al = q.a;
        if (q.dir) {
          const v = norm(sub(cam.eye, q.at));
          al *= clamp((v[0] * q.dir[0] + v[1] * q.dir[1] + v[2] * q.dir[2] - 0.25) / 0.4);
          if (q.hood) al *= 1 - clamp((v[2] - 0.5) / 0.25);
        }
        if (al <= 0.003) continue;
        gl.uniform3f(u.at, q.at[0], q.at[1], q.at[2]);
        gl.uniform1f(u.rad, q.r);
        gl.uniform1f(u.least, (q.least ?? 0) * dpr);
        gl.uniform3f(u.col, q.col[0], q.col[1], q.col[2]);
        gl.uniform1f(u.al, al);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    return vp;
  }
  private drawXray(
    f: Frame,
    x: Xray,
    light: M4,
    sun: V3,
    vp: M4,
    strokes: (l: readonly Line[], k: number) => void,
  ): void {
    const { gl } = this,
      { body, depth, tint } = this.prog;
    const solid = (a: number, list: readonly Part[]): void => {
      this.common(body, f, x, light, sun);
      gl.uniformMatrix4fv(body.u.vp, false, vp);
      gl.uniform1f(body.u.A, a);
      this.each(body.u, list);
    };
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    if (x.w < 1) solid(1 - x.w, x.fade);
    gl.useProgram(tint.p);
    gl.uniformMatrix4fv(tint.u.vp, false, vp);
    for (const p of x.fill) {
      gl.uniform1f(tint.u.al, (p.a ?? 0.8) * x.w);
      gl.uniform3f(tint.u.col, p.col[0], p.col[1], p.col[2]);
      this.each(tint.u, [p]);
    }
    gl.depthMask(false);
    strokes(
      x.lines.filter((l) => !l.late),
      x.w,
    );
    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.useProgram(depth.p);
    gl.uniformMatrix4fv(depth.u.vp, false, vp);
    this.each(depth.u, x.shell);
    gl.depthMask(false);
    gl.colorMask(true, true, true, true);
    solid(1 + (x.a - 1) * x.w, x.shell);
    strokes(
      x.lines.filter((l) => l.late),
      x.w,
    );
    gl.depthFunc(gl.LESS);
  }
  private at(m: M4, p: V3): [number, number, number] | null {
    const r = (i: number): number => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i],
      w = r(3);
    return w <= 0.01 ? null : [(1 + r(0) / w) / 2, (1 - r(1) / w) / 2, w];
  }
  /** 点が図のどこに見えるか [px] と奥行き [m]。後ろなら null */
  project(p: V3): [number, number, number] | null {
    const q = this.at(this.vp, p);
    return q && [q[0] * this.w, q[1] * this.h, q[2]];
  }
  /** 重ねた拡大図の中での位置 */
  project2(p: V3): [number, number, number] | null {
    const q = this.at(this.vp2, p),
      b = this.box2;
    return q && [b.x + q[0] * b.w, b.y + q[1] * b.h, q[2]];
  }
}
