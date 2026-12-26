/** 1 コマを描く。空と地球 → 街 → 宇宙の線 → 衛星 → 街の中の光 → 霧 の順に重ねる */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Camera, M4 } from './camera';
import type { Ink } from './ink';
import { type Mesh, TEX } from './mesh';
import { person, satellite } from './models';
import type { V3 } from './orbit';
import { BODY_F, BODY_V, CLOUD_F, FULL_V, HAZE_F, INK_F, INK_V, SKY_F } from './shaders';
import { buildTown, type Town } from './town';

interface Prog {
  p: WebGLProgram;
  u: (n: string) => WebGLUniformLocation | null;
}
interface Buf {
  vao: WebGLVertexArrayObject;
  n: number;
}
export interface Craft {
  /** 衛星を置く行列（カメラからの相対、地球に固定した軸） */
  m: M4;
  tint: number;
  fade: number;
}
/** 地面に描く、衛星から同じ距離の輪。c は衛星の位置 [m] */
export interface Ring {
  c: V3;
  r: number;
  a: number;
  hue: V3;
}
export interface Shot {
  cam: Camera;
  /** 街の座標でのカメラと、街の軸（地球に固定した座標） */
  eye: V3;
  frame: readonly [V3, V3, V3];
  /** 地上の空の割合 */
  low: number;
  town: number;
  haze: number;
  zoom: number;
  high: number;
  sun: V3;
  drift: number;
  rings: readonly Ring[];
  crafts: readonly Craft[];
  craftVP: M4;
  /** 人の体・左足・右足の行列 */
  body: readonly M4[];
  space: Ink;
  shade: Ink;
  street: Ink;
}
export const GLOW: V3 = [Math.sin(-0.26), 0, -Math.cos(-0.26)];

const img = async (src: string): Promise<HTMLImageElement> => {
  const r = await fetch(src),
    i = new Image();
  if (!r.ok) throw new Error(src);
  i.src = URL.createObjectURL(await r.blob());
  await i.decode();
  URL.revokeObjectURL(i.src);
  return i;
};

export class Painter {
  private readonly gl: WebGL2RenderingContext;
  private sky!: Prog;
  private bodyP!: Prog;
  private inkP!: Prog;
  private hazeP!: Prog;
  private tri!: WebGLVertexArrayObject;
  private inkVao!: WebGLVertexArrayObject;
  private inkBuf!: WebGLBuffer;
  private mesh!: Record<'town' | 'tree' | 'sat' | 'body' | 'leg', Buf>;
  private tex!: Record<'day' | 'night' | 'cloud' | 'mat', WebGLTexture>;
  private trees = 0;
  town!: Town;

  constructor(private readonly cv: HTMLCanvasElement) {
    this.gl = getGL2(cv, { antialias: true, alpha: false, powerPreference: 'high-performance' });
  }
  async load(base: string): Promise<void> {
    const { gl } = this,
      start = (v: string, f: string): WebGLProgram => startProgram(gl, v, f),
      ps = [
        start(FULL_V, SKY_F),
        start(BODY_V, BODY_F),
        start(INK_V, INK_F),
        start(FULL_V, HAZE_F),
        start(FULL_V, CLOUD_F),
      ],
      pics = Promise.all(['earth', 'lights', ...Object.keys(TEX)].map((n) => img(`${base}gps/${n}.webp`)));
    await new Promise((r) => setTimeout(r));
    this.town = buildTown();
    const man = person(),
      put = (m: Mesh, at?: Float32Array): Buf => this.upload(m, at);
    const { trees, tree, mesh } = this.town;
    this.trees = trees.length;
    this.mesh = {
      town: put(mesh),
      tree: put(tree, new Float32Array(trees.flatMap((t, k) => [...t, k * 2.4]))),
      sat: put(satellite()),
      body: put(man.body),
      leg: put(man.leg),
    };
    this.tri = gl.createVertexArray();
    gl.bindVertexArray(this.tri);
    bindFullscreenTriangle(gl);
    this.inkVao = gl.createVertexArray();
    gl.bindVertexArray(this.inkVao);
    this.inkBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inkBuf);
    [3, 2, 4, 1].reduce((o, n, k) => {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, n, gl.FLOAT, false, 40, o * 4);
      return o + n;
    }, 0);
    for (const p of ps) await programReady(gl, p);
    const wrap = (p: WebGLProgram): Prog => {
      const m = new Map<string, WebGLUniformLocation | null>();
      return {
        p,
        u: (n) => {
          let l = m.get(n);
          if (l === undefined) {
            l = gl.getUniformLocation(p, n);
            m.set(n, l);
          }
          return l;
        },
      };
    };
    [this.sky, this.bodyP, this.inkP, this.hazeP] = ps.map(wrap);
    const [day, night, ...mat] = await pics;
    this.tex = { day: this.flat(day), night: this.flat(night), cloud: this.clouds(ps[4]), mat: this.layers(mat) };
  }
  private upload(m: Mesh, at?: Float32Array): Buf {
    const { gl } = this,
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
    [3, 3, 2, 3, 1].reduce((o, n, k) => {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, n, gl.FLOAT, false, 48, o * 4);
      return o + n;
    }, 0);
    if (at) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 16, 0);
      gl.vertexAttribDivisor(5, 1);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW);
    return { vao, n: m.i.length };
  }
  private flat(i: HTMLImageElement): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, i);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private layers(p: readonly HTMLImageElement[]): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.SRGB8_ALPHA8, 512, 512, p.length);
    p.forEach((i, k) => {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, i);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const e = gl.getExtension('EXT_texture_filter_anisotropic');
    if (e) gl.texParameterf(gl.TEXTURE_2D_ARRAY, e.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  private clouds(p: WebGLProgram): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture(),
      f = gl.createFramebuffer(),
      [w, h] = [2048, 1024];
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 11, gl.R8, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.bindVertexArray(this.tri);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(f);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private ink(k: Ink): void {
    if (!k.n) return;
    const { gl } = this;
    gl.useProgram(this.inkP.p);
    gl.bindVertexArray(this.inkVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inkBuf);
    gl.bufferData(gl.ARRAY_BUFFER, k.v.subarray(0, k.n), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, k.n / 10);
  }
  draw(s: Shot): void {
    const { gl, cv } = this,
      { cam } = s,
      R = 1e-6,
      f3 = (p: Prog, n: string, v: V3, k = 1): void => gl.uniform3f(p.u(n), v[0] * k, v[1] * k, v[2] * k),
      f1 = (p: Prog, n: string, v: number): void => gl.uniform1f(p.u(n), v);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    /* 空と地球 */
    const k = this.sky,
      [X, Y, Z] = cam.ax;
    gl.useProgram(k.p);
    f3(k, 'uEye', cam.pos, R);
    f3(k, 'uX', X, cam.tan * cam.asp);
    f3(k, 'uY', Y, cam.tan);
    const o = cam.tan * cam.asp * cam.ox,
      q = cam.tan * cam.oy;
    f3(k, 'uZ', [-Z[0] - X[0] * o - Y[0] * q, -Z[1] - X[1] * o - Y[1] * q, -Z[2] - X[2] * o - Y[2] * q]);
    f3(k, 'uSun', s.sun);
    f3(k, 'uE', s.frame[0]);
    f3(k, 'uU', s.frame[1]);
    f3(k, 'uN', s.frame[2]);
    f3(k, 'uGlow', GLOW);
    f1(k, 'uPix', (2 * cam.tan) / cv.height);
    f1(k, 'uLow', s.low);
    f1(k, 'uDrift', s.drift);
    for (let i = 0; i < 4; i++) {
      const c = s.rings[i];
      f3(k, `uC[${i}]`, c?.c ?? [0, 0, 0], R);
      f3(k, `uCol[${i}]`, c?.hue ?? [0, 0, 0]);
      gl.uniform2f(k.u(`uRad[${i}]`), (c?.r ?? 0) * R, c?.a ?? 0);
    }
    (['day', 'night', 'cloud'] as const).forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[n]);
      gl.uniform1i(k.u(['uDay', 'uNight', 'uCloud'][i]), i);
    });
    gl.bindVertexArray(this.tri);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const b = this.bodyP,
      mat = (n: string, m: M4): void => gl.uniformMatrix4fv(b.u(n), false, m),
      I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
      show = (m: Buf, inst = 0): void => {
        gl.uniform1i(b.u('uInst'), inst ? 1 : 0);
        gl.bindVertexArray(m.vao);
        if (inst) gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, inst);
        else gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0);
      },
      body = (): void => {
        gl.useProgram(b.p);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
      };
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    /* 街 */
    if (s.town > 0) {
      body();
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex.mat);
      gl.uniform1i(b.u('uTex'), 3);
      mat('uVP', cam.matrix(s.frame, s.eye));
      mat('uM', I);
      f3(b, 'uEye', s.eye);
      f3(b, 'uGlow', GLOW);
      f1(b, 'uFade', s.town);
      f1(b, 'uTall', 1);
      gl.uniform1i(b.u('uSpace'), 0);
      gl.enable(gl.CULL_FACE);
      show(this.mesh.town);
      gl.disable(gl.CULL_FACE);
      show(this.mesh.tree, this.trees);
      s.body.forEach((m, i) => {
        mat('uM', m);
        show(i ? this.mesh.leg : this.mesh.body);
      });
    }
    const soft = (): void => {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    };
    /* 宇宙の線 */
    soft();
    gl.disable(gl.DEPTH_TEST);
    this.ink(s.space);
    /* 衛星 */
    if (s.crafts.length) {
      body();
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
      gl.uniform1i(b.u('uSpace'), 1);
      f3(b, 'uEye', [0, 0, 0]);
      f3(b, 'uSunL', s.sun);
      mat('uVP', s.craftVP);
      for (const c of s.crafts) {
        mat('uM', c.m);
        f1(b, 'uFade', c.fade);
        f3(b, 'uTint', [c.tint, c.tint, c.tint]);
        show(this.mesh.sat);
      }
    }
    /* 街の中の光。物に隠れる所は薄く透かす */
    soft();
    gl.enable(gl.DEPTH_TEST);
    this.ink(s.shade);
    this.ink(s.street);
    /* 霧 */
    gl.disable(gl.DEPTH_TEST);
    if (s.haze > 0.003) {
      const h = this.hazeP;
      gl.useProgram(h.p);
      f1(h, 'uA', s.haze);
      f1(h, 'uZoom', s.zoom);
      f1(h, 'uAsp', cam.asp);
      f1(h, 'uHi', s.high);
      gl.bindVertexArray(this.tri);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.depthMask(true);
  }
}
