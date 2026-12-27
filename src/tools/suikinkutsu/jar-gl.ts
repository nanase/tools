/** 庭と地下の図を描く。動かない部分は一度だけ描いて使い回し、水・しずく・音の揺れを毎回重ねる */

import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { basis, type Cam, FOC, type Ladle, REST } from './camera';
import { BEADS } from './drops';
import { FIELD_FS, FIELD_VS, STATIC, VS, WATER } from './glsl';
import type { Mesh } from './mesh';
import { CEIL, type Curve, type Jar, radiusAt } from './shapes';

export interface Scene {
  cam: Cam;
  jar: Jar;
  time: number;
  /** 落ちたしずくの [経過 s, 強さ] */
  hits: readonly (readonly [number, number])[];
  /** しずく [x, y, z, 半径] */
  drops: readonly (readonly [number, number, number, number])[];
  /** 三角形の点ごとの空気の圧力と、色にするときの倍率 */
  field: Float32Array | null;
  amp: number;
  /** 注いでいる柄杓。なければ手水鉢の上に置く */
  ladle: Ladle | null;
  /** 穴から出た音の、離れた所ごとの圧力（0〜1 m の 64 点）と倍率 */
  sig: Float32Array | null;
  sigK: number;
}
/** 内側の線を 36 点に取り直す */
function outline(c: Curve, a: number, h: number): Float32Array {
  const p = c.map(([r, y]) => [r * a, y * h] as const),
    s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const o = new Float32Array(72),
    /* 角を落とさないように、もとの点が少ない形ではそのまま使う */
    keep = p.length <= 36;
  for (let k = 0; k < 36; k++) {
    if (keep) {
      o.set(p[Math.min(k, p.length - 1)], k * 2);
      continue;
    }
    const x = (k / 35) * s[s.length - 1];
    let i = 1;
    while (i < p.length - 1 && s[i] < x) i++;
    const t = (x - s[i - 1]) / (s[i] - s[i - 1] || 1);
    o.set([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t], k * 2);
  }
  return o;
}
type U = Record<string, WebGLUniformLocation | null>;
export class JarGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly p: WebGLProgram[] = [];
  private u: U[] = [];
  private readonly vao: WebGLVertexArrayObject;
  private readonly prof: WebGLTexture;
  private readonly tex: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;
  private fv: { vao: WebGLVertexArrayObject; a: WebGLBuffer; bufs: WebGLBuffer[]; n: number; mesh: Mesh } | null = null;
  private key = '';
  private shape = '';
  private size = '';
  ready = false;

  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: false, antialias: true, preserveDrawingBuffer: false });
    this.gl = gl;
    this.p = [startProgram(gl, VS, STATIC), startProgram(gl, VS, WATER), startProgram(gl, FIELD_VS, FIELD_FS)];
    this.vao = createFullscreenTriangle(gl).vao;
    this.prof = this.texture(gl.NEAREST);
    this.tex = this.texture(gl.LINEAR);
    this.fbo = gl.createFramebuffer();
  }
  private texture(f: number): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, f],
      [gl.TEXTURE_MAG_FILTER, f],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  async init(): Promise<void> {
    const { gl } = this;
    await Promise.all(this.p.map((p) => programReady(gl, p)));
    this.u = this.p.map((p) => {
      const o: U = {},
        n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const { name } = gl.getActiveUniform(p, i) as WebGLActiveInfo;
        o[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
      }
      return o;
    });
    this.ready = true;
  }
  /** 音の揺れを描く点の並びを替える */
  setMesh(m: Mesh): void {
    const { gl } = this,
      n = m.nu * m.nv,
      q = new Float32Array(n * 2),
      ix = new Uint16Array((m.nu - 1) * (m.nv - 1) * 6);
    for (let i = 0; i < n; i++) {
      q[i * 2] = m.r[i] * 100;
      q[i * 2 + 1] = m.z[i] * 100;
    }
    let k = 0;
    for (let j = 0; j < m.nv - 1; j++)
      for (let i = 0; i < m.nu - 1; i++) {
        const a = j * m.nu + i;
        ix.set([a, a + 1, a + m.nu, a + 1, a + m.nu + 1, a + m.nu], k);
        k += 6;
      }
    const vao = gl.createVertexArray(),
      a = gl.createBuffer(),
      at = gl.createBuffer(),
      ib = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, at);
    gl.bufferData(gl.ARRAY_BUFFER, q, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, a);
    gl.bufferData(gl.ARRAY_BUFFER, n * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    if (this.fv) {
      for (const b of this.fv.bufs) gl.deleteBuffer(b);
      gl.deleteVertexArray(this.fv.vao);
    }
    this.fv = { vao, a, bufs: [a, at, ib], n: ix.length, mesh: m };
  }
  draw(s: Scene, w: number, h: number, dpr: number): void {
    if (!this.ready) return;
    const { gl, cv } = this,
      W = Math.max(2, Math.round(w * dpr)),
      H = Math.max(2, Math.round(h * dpr));
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const b = basis(s.cam),
      Y0 = CEIL - s.jar.h,
      common = (u: U): void => {
        gl.uniform2f(u.res, W, H);
        gl.uniform3fv(u.eye, b.eye);
        gl.uniform3fv(u.fw, b.fw);
        gl.uniform3fv(u.rt, b.rt);
        gl.uniform3fv(u.up, b.up);
        gl.uniform1f(u.foc, FOC);
        gl.uniform1i(u.prof, 0);
        gl.uniform1f(u.HJ, s.jar.h);
        gl.uniform1f(u.Y0, Y0);
        gl.uniform1f(u.WL, Y0 + s.jar.w);
        gl.uniform4fv(u.lad, s.ladle?.at ?? REST);
        if (u.hasLad) gl.uniform1i(u.hasLad, s.ladle ? 0 : 1);
        if (u.pl) gl.uniform2fv(u.pl, outline(s.jar.curve, s.jar.a, s.jar.h));
      };
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.prof);
    const shape = `${s.jar.a}|${s.jar.curve.join()}`;
    if (shape !== this.shape) {
      this.shape = shape;
      const d = Float32Array.from({ length: 128 }, (_, i) => radiusAt(s.jar.curve, i / 127) * s.jar.a);
      /* 平らな天井では、いちばん上だけ半径が 0 になる。天井の手前の値でそろえる */
      if (d[126] > s.jar.a * 0.3) d[127] = d[126];
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 128, 1, 0, gl.RED, gl.FLOAT, d);
    }
    gl.bindVertexArray(this.vao);
    const size = `${W}x${H}`;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (size !== this.size) {
      this.size = size;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.key = '';
    }
    const key = `${JSON.stringify(s.cam)}|${shape}|${s.jar.h}|${s.jar.w}|${!s.ladle}`;
    if (key !== this.key) {
      this.key = key;
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
      gl.useProgram(this.p[0]);
      common(this.u[0]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
    }
    const u = this.u[1];
    gl.useProgram(this.p[1]);
    common(u);
    gl.uniform1i(u.base, 1);
    const hits = new Float32Array(16).fill(-1),
      drops = new Float32Array(BEADS * 4);
    for (const [i, q] of s.hits.slice(-4).entries()) hits.set(q, i * 4);
    for (const [i, q] of s.drops.slice(0, BEADS).entries()) drops.set(q, i * 4);
    gl.uniform1f(u.time, s.time % 100);
    gl.uniform1i(u.pour, s.ladle ? 1 : 0);
    if (s.ladle) {
      gl.uniform3fv(u.stream, s.ladle.stream);
      gl.uniform1fv(u.flow, s.ladle.flow);
    }
    gl.uniform1f(u.sigK, s.sig ? s.sigK : 0);
    if (s.sig) gl.uniform1fv(u.sig, s.sig);
    gl.uniform4fv(u.hits, hits);
    gl.uniform4fv(u.drops, drops);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const { fv } = this;
    if (s.field && fv && s.field.length === fv.mesh.nu * fv.mesh.nv && s.amp > 0) {
      const q = this.u[2];
      gl.useProgram(this.p[2]);
      gl.uniform2f(q.res, W, H);
      gl.uniform3fv(q.eye, b.eye);
      gl.uniform3fv(q.fw, b.fw);
      gl.uniform3fv(q.rt, b.rt);
      gl.uniform3fv(q.up, b.up);
      gl.uniform1f(q.foc, FOC);
      gl.uniform1f(q.wl, Y0 + s.jar.w);
      gl.uniform1f(q.amp, s.amp);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(fv.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, fv.a);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.field);
      for (const k of [1, -1]) {
        gl.uniform1f(q.side, k);
        gl.drawElements(gl.TRIANGLES, fv.n, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }
}
