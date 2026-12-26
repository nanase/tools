/** 立体の図を描く（WebGL2）。不透明な物を描いてから、奥から順に透明な板と波を重ねる */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { type Mesh, STRIDE } from './mesh';
import { DEPTH_F, DEPTH_V, LINE_F, LINE_V, PLATE_F, PLATE_V, SHADOW, SOLID_F, SOLID_V } from './shaders';
import { EYE4, lookAt, type M4, mul, mul4, ortho, type P3, unit } from './vec';
import { LINE_STRIDE, type Ribbon } from './waves';

/** 透明な板の種類。番号はシェーダと合わせる */
export const KIND = { pol: 0, wave: 1, screen: 2, glass: 3, water: 4 } as const;
export interface Plate {
  k: keyof typeof KIND;
  /** 中心と、横・縦の半分の長さの向き */
  o: P3;
  ex: P3;
  ey: P3;
  round?: boolean;
  /** 透過軸の向き [rad] */
  a?: number;
  tint?: P3;
  /** スクリーンに当たる光 */
  spot?: P3;
}
export type Layer = Plate | Ribbon;
export interface View {
  vp: M4;
  eye: P3;
  /** 物を照らす光源の場所と強さ */
  lamp: readonly [number, number, number, number];
  /** 画素の密度。線の太さをそろえる */
  dpr: number;
}
type Prog = 'solid' | 'plate' | 'line' | 'depth';
interface Buf {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
}
const TINT: P3 = [0.5, 0.6, 0.66];
const SUN = unit([-0.32, 1, 0.42]);

export class BenchGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly pr: Record<Prog, WebGLProgram>;
  private readonly loc = new Map<string, WebGLUniformLocation | null>();
  private readonly solid: Record<'fixed' | 'moving' | 'marks', Buf>;
  private readonly line: Buf;
  private readonly quad: Buf;
  private readonly shadow: WebGLTexture;
  private readonly fb: WebGLFramebuffer;
  /** 回る目盛り。頂点の範囲と、置き方 */
  private spins: { from: number; n: number; m: M4 }[] = [];
  private readonly sm = mul4(ortho(7.6, 1, 30), lookAt(mul(SUN, 14), [0, 0, 0]));
  private stale = true;

  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { antialias: true, alpha: false });
    this.gl = gl;
    this.pr = {
      solid: startProgram(gl, SOLID_V, SOLID_F),
      plate: startProgram(gl, PLATE_V, PLATE_F),
      line: startProgram(gl, LINE_V, LINE_F),
      depth: startProgram(gl, DEPTH_V, DEPTH_F),
    };
    this.solid = {
      fixed: this.buffer([3, 3, 3, 2]),
      moving: this.buffer([3, 3, 3, 2]),
      marks: this.buffer([3, 3, 3, 2]),
    };
    this.line = this.buffer([3, 3, 1, 4]);
    this.quad = this.buffer([2]);
    this.fill(this.quad, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), 2, gl.STATIC_DRAW);
    this.shadow = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fb = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  async prepare(): Promise<void> {
    for (const p of Object.values(this.pr)) await programReady(this.gl, p);
  }

  private buffer(parts: readonly number[]): Buf {
    const { gl } = this;
    const vao = gl.createVertexArray() as WebGLVertexArrayObject;
    const buf = gl.createBuffer() as WebGLBuffer;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = parts.reduce((a, b) => a + b, 0) * 4;
    let at = 0;
    for (const [i, n] of parts.entries()) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at * 4);
      at += n;
    }
    gl.bindVertexArray(null);
    return { vao, buf, n: 0 };
  }
  private fill(b: Buf, data: Float32Array, stride: number, usage: number): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    b.n = data.length / stride;
  }
  /** 物の形を替える。影は次に描くときに作り直す */
  mesh(part: 'fixed' | 'moving', m: Mesh): void {
    this.fill(this.solid[part], new Float32Array(m.d), STRIDE, this.gl.DYNAMIC_DRAW);
    this.stale = true;
  }
  /** 回る目盛りの形を替える */
  marks(ms: readonly Mesh[]): void {
    let from = 0;
    this.spins = ms.map((m) => {
      const s = { from, n: m.count, m: EYE4 };
      from += m.count;
      return s;
    });
    this.fill(this.solid.marks, new Float32Array(ms.flatMap((m) => m.d)), STRIDE, this.gl.DYNAMIC_DRAW);
  }
  /** 目盛りを回す */
  turn(ms: readonly M4[]): void {
    for (const [i, s] of this.spins.entries()) s.m = ms[i] ?? EYE4;
  }

  private u(p: Prog, n: string): WebGLUniformLocation | null {
    const k = `${p}.${n}`;
    let l = this.loc.get(k);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.pr[p], n);
      this.loc.set(k, l);
    }
    return l;
  }
  private solids(): void {
    const { gl } = this;
    for (const k of ['fixed', 'moving'] as const) {
      if (!this.solid[k].n) continue;
      gl.bindVertexArray(this.solid[k].vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.solid[k].n);
    }
  }
  private castShadow(): void {
    const { gl } = this;
    this.stale = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 4);
    gl.useProgram(this.pr.depth);
    gl.uniformMatrix4fv(this.u('depth', 'sm'), false, this.sm);
    this.solids();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** layers は奥から順 */
  draw(v: View, layers: readonly Layer[]): void {
    const { gl, cv } = this;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (this.stale) this.castShadow();
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0.1, 0.115, 0.135, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.pr.solid);
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    const u = (n: string): WebGLUniformLocation | null => this.u('solid', n);
    gl.uniformMatrix4fv(u('vp'), false, v.vp);
    gl.uniformMatrix4fv(u('sm'), false, this.sm);
    gl.uniform3fv(u('eye'), v.eye);
    gl.uniform3fv(u('sun'), SUN);
    gl.uniform4fv(u('lamp'), v.lamp);
    gl.uniformMatrix4fv(u('mm'), false, EYE4);
    this.solids();
    gl.bindVertexArray(this.solid.marks.vao);
    for (const s of this.spins) {
      gl.uniformMatrix4fv(u('mm'), false, s.m);
      gl.drawArrays(gl.TRIANGLES, s.from, s.n);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const l of layers) {
      if ('data' in l) this.ribbon(v, l);
      else this.plate(v, l);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }
  private ribbon(v: View, { data, w }: Ribbon): void {
    const { gl, cv, line } = this;
    gl.useProgram(this.pr.line);
    gl.uniformMatrix4fv(this.u('line', 'vp'), false, v.vp);
    gl.uniform2f(this.u('line', 'res'), cv.width, cv.height);
    gl.uniform1f(this.u('line', 'w'), w * (0.5 + v.dpr / 2));
    this.fill(line, data, LINE_STRIDE, gl.STREAM_DRAW);
    gl.bindVertexArray(line.vao);
    gl.drawArrays(gl.TRIANGLES, 0, line.n);
  }
  private plate(v: View, p: Plate): void {
    const { gl } = this;
    const u = (n: string): WebGLUniformLocation | null => this.u('plate', n);
    gl.useProgram(this.pr.plate);
    gl.uniformMatrix4fv(u('vp'), false, v.vp);
    gl.uniform3fv(u('eye'), v.eye);
    gl.uniform3fv(u('o0'), p.o);
    gl.uniform3fv(u('ex'), p.ex);
    gl.uniform3fv(u('ey'), p.ey);
    gl.uniform3fv(u('tint'), p.tint ?? TINT);
    gl.uniform3fv(u('uI'), p.spot ?? [0, 0, 0]);
    gl.uniform2f(u('uS'), 1.9 * Math.hypot(...p.ex), 1.9 * Math.hypot(...p.ey));
    gl.uniform1i(u('uK'), KIND[p.k]);
    gl.uniform1f(u('uA'), p.a ?? 0);
    gl.uniform1f(u('uR'), p.round ? 1 : 0);
    gl.bindVertexArray(this.quad.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.quad.n);
  }
}
