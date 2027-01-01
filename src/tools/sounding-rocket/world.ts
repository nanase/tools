/** 地面と空の描画。目のすぐ近くから地平線の先までを、目のまわりの放射状の網 1 枚で描く */
import { createFullscreenTriangle } from '@lib/gfx/gl';
import { MH, MW, multiTable, RE, skyLight, TH, TW, transTable } from './air';
import { VS_QUAD } from './glsl';
import { EXT, HN, type Pics } from './land';
import { FS_DET, FS_LAND, FS_LUT, FS_NRM, FS_SKY, FS_UNPACK, VS_LAND } from './land-shaders';
import type { Prog } from './prog';
import { add, cross, dot, norm, type V3 } from './vec';

export interface View {
  /** 目の位置（打ち上げ点が原点。y は上） */
  eye: V3;
  /** 向き。f は前、u は画面の上 */
  f: V3;
  u: V3;
  /** 縦の画角の半分の正接 */
  tan: number;
}
/** 網の輪の数と、1 周の分け方 */
const MESH_N = 250,
  MESH_M = 220;
/** 空の色の表の画素数 */
const LW = 96,
  LH = 160;
export interface Frame {
  cam: Float32Array;
  h0: number;
  up: V3;
  tx: number;
  ty: number;
}
/** 太陽の高さと方位 [°] */
const SUN = { elev: 42, azim: 128 };
/** 地面に落ちる影を求めるときの、雲の高さ [m] */
const SHADE_H = 2800;
/** 地面の画像の 1 辺の画素数 */
const CN = 1024;
/** 使うシェーダ */
export const LAND_SRC = {
  land: [VS_LAND, FS_LAND],
  lut: [VS_QUAD, FS_LUT],
  sky: [VS_QUAD, FS_SKY],
  det: [VS_QUAD, FS_DET],
  unpack: [VS_QUAD, FS_UNPACK],
  slope: [VS_QUAD, FS_NRM],
} as const;
export class World {
  readonly sun: V3;
  private readonly ev = 9;
  readonly sky: V3;
  readonly tr: WebGLTexture;
  readonly ms: WebGLTexture;
  private readonly tH: WebGLTexture;
  private readonly tC: WebGLTexture;
  private readonly tN: WebGLTexture;
  readonly tD: WebGLTexture;
  /** 波の時計 [s] と、波を数え始める所（着いた所。遠くでも細かい波が崩れないようにする） */
  wt = 0;
  spot: V3 = [0, 0, 0];
  /** 雲の量の絵（clouds.ts が描き込む） */
  readonly tCov: WebGLTexture;
  /** 雲が風で流れた分（東・南）[m] */
  drift: readonly [number, number] = [0, 0];
  private readonly tL: WebGLTexture;
  private readonly fb: WebGLFramebuffer;
  private readonly quad: WebGLVertexArrayObject;
  private readonly mesh: WebGLVertexArrayObject;
  private readonly count: number;
  private readonly lv = new Float32Array(28);
  w = 1;
  h = 1;

  constructor(
    readonly gl: WebGL2RenderingContext,
    private readonly progs: Record<keyof typeof LAND_SRC, Prog>,
    pics: Pics,
  ) {
    const e = (SUN.elev * Math.PI) / 180,
      a = (SUN.azim * Math.PI) / 180;
    this.sun = [Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a)];
    const tt = transTable(),
      mm = multiTable(tt, [0.33, 0.26, 0.19]);
    this.sky = skyLight(tt, mm, this.sun[1]);
    const tex = (
      w: number,
      h: number,
      f: number,
      data: Float32Array | null,
      mip = false,
      wrap: number = gl.CLAMP_TO_EDGE,
    ) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (data) gl.texImage2D(gl.TEXTURE_2D, 0, f, w, h, 0, gl.RGBA, gl.FLOAT, data);
      else gl.texStorage2D(gl.TEXTURE_2D, mip ? Math.log2(w) + 1 : 1, f, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      return t;
    };
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    const arr = (n: number, f: number) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(n) + 1, f, n, n, 7);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (an && f !== gl.RGBA16F) gl.texParameteri(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    };
    this.tr = tex(TW, TH, gl.RGBA16F, tt);
    this.ms = tex(MW, MH, gl.RGBA16F, mm);
    this.tL = tex(LW, LH, gl.RGBA16F, null);
    this.tH = arr(HN, gl.RGBA16F);
    this.tC = arr(CN, gl.RGBA8);
    this.tN = arr(CN, gl.RGBA8);
    this.tD = tex(512, 512, gl.RGBA8, null, true, gl.REPEAT);
    if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.tCov = tex(512, 512, gl.RGBA8, null, true, gl.REPEAT);
    this.fb = gl.createFramebuffer();
    this.quad = createFullscreenTriangle(gl).vao;
    /* 地面の網。外側の輪から順に描くので、奥行きの比較がなくても手前の山が奥の山を隠す */
    this.mesh = gl.createVertexArray();
    gl.bindVertexArray(this.mesh);
    const v = new Float32Array((MESH_N + 1) * (MESH_M + 1) * 2),
      ix = new Uint32Array(MESH_N * MESH_M * 6);
    let q = 0;
    for (let i = 0; i <= MESH_N; i++)
      for (let j = 0; j <= MESH_M; j++) {
        v[q++] = i;
        v[q++] = j / MESH_M;
      }
    q = 0;
    for (let i = MESH_N - 1; i >= 0; i--)
      for (let j = 0; j < MESH_M; j++) {
        const o = i * (MESH_M + 1) + j,
          p = o + MESH_M + 1;
        ix.set([o, p, o + 1, o + 1, p, p + 1], q);
        q += 6;
      }
    this.count = q;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    /* 細かい模様 */
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tD, 0);
    gl.viewport(0, 0, 512, 512);
    const { det } = progs;
    gl.useProgram(det.p);
    gl.uniform1f(det.u('uN'), 512);
    this.full();
    gl.bindTexture(gl.TEXTURE_2D, this.tD);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.photo(pics);
  }
  /** 画面の全体に描く */
  full(): void {
    this.gl.bindVertexArray(this.quad);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }
  private box: [number, number, number][] = [];
  /** 衛星画像と標高を入れる */
  private photo(o: Pics): void {
    const { gl } = this,
      { unpack: up, slope: nr } = this.progs,
      tmp = gl.createTexture();
    gl.disable(gl.BLEND);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    EXT.forEach((e, l) => {
      this.box[l] = [0, 0, e];
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tC);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, CN, CN, 1, gl.RGBA, gl.UNSIGNED_BYTE, o.col[l]);
      gl.bindTexture(gl.TEXTURE_2D, tmp);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, o.hgt[l]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tH, 0, l);
      gl.viewport(0, 0, HN, HN);
      gl.useProgram(up.p);
      gl.uniform1i(up.u('tI'), 0);
      this.full();
    });
    gl.useProgram(nr.p);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tH);
    gl.viewport(0, 0, CN, CN);
    EXT.forEach((e, l) => {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tN, 0, l);
      gl.uniform1i(nr.u('tA'), 0);
      gl.uniform1f(nr.u('uL'), l);
      gl.uniform1f(nr.u('uE'), e);
      gl.uniform1f(nr.u('uN'), CN);
      this.full();
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(tmp);
    this.levels();
  }
  /** 縮めた絵を作り、シェーダに渡す範囲を並べる */
  private levels(): void {
    const { gl } = this;
    for (const t of [this.tH, this.tC, this.tN]) {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    }
    this.box.forEach((b, l) => {
      this.lv.set([...b, l], l * 4);
    });
  }
  /** 目の位置から、共通の値を求める */
  frame(v: View): Frame {
    const c: V3 = [v.eye[0], v.eye[1] + RE, v.eye[2]],
      up = norm(c),
      x = v.eye[0],
      z = v.eye[2],
      q = v.eye[1] * (2 * RE + v.eye[1]) + x * x + z * z,
      h0 = q / (RE + Math.sqrt(RE * RE + q)),
      r = norm(cross(v.f, v.u)),
      u = cross(r, v.f);
    return { cam: new Float32Array([...r, ...u, ...v.f]), h0, up, tx: (v.tan * this.w) / this.h, ty: v.tan };
  }
  air(p: Prog, unit = 0): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.tr);
    gl.activeTexture(gl.TEXTURE1 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.ms);
    gl.uniform1i(p.u('tTr'), unit);
    gl.uniform1i(p.u('tMs'), unit + 1);
    gl.uniform3fv(p.u('uSun'), this.sun);
    gl.uniform1f(p.u('uEv'), this.ev);
  }
  cover(p: Prog, unit: number): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.tCov);
    gl.uniform1i(p.u('tCov'), unit);
    gl.uniform4f(p.u('uCld'), ...this.drift, SHADE_H, 1);
  }
  resize(w: number, h: number): void {
    this.w = this.gl.canvas.width = w;
    this.h = this.gl.canvas.height = h;
  }
  /** 空と地面を描く */
  draw(v: View): Frame {
    const { gl } = this,
      { lut, sky, land: P } = this.progs,
      f = this.frame(v),
      dip = Math.acos(RE / (RE + Math.max(0, f.h0)));
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tL, 0);
    gl.viewport(0, 0, LW, LH);
    gl.useProgram(lut.p);
    this.air(lut);
    const sz = dot(this.sun, f.up);
    gl.uniform3f(lut.u('uSun'), Math.sqrt(1 - sz * sz), sz, 0);
    gl.uniform1f(lut.u('uH0'), f.h0);
    gl.uniform1f(lut.u('uDip'), dip);
    gl.uniform2f(lut.u('uRes'), LW, LH);
    this.full();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.useProgram(sky.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tL);
    gl.uniform1i(sky.u('tL'), 0);
    gl.uniformMatrix3fv(sky.u('uCam'), false, f.cam);
    gl.uniform2f(sky.u('uAsp'), f.tx, f.ty);
    gl.uniform2f(sky.u('uRes'), this.w, this.h);
    gl.uniform2f(sky.u('uLut'), LW, LH);
    gl.uniform3fv(sky.u('uUp'), f.up);
    gl.uniform3fv(sky.u('uSun'), this.sun);
    gl.uniform3f(sky.u('uS0'), 1, 0.96, 0.9);
    gl.uniform1f(sky.u('uDip'), dip);
    gl.uniform1f(sky.u('uEv'), this.ev);
    this.full();
    /* 地面 */
    const far = RE * (dip + Math.acos(RE / (RE + 2600))),
      r0 = Math.max(
        0.6,
        f.h0 * 0.12,
        (0.4 * Math.max(0, f.h0)) /
          Math.tan(
            Math.max(0.004, Math.min(1.4, Math.atan(v.tan) - Math.asin(Math.min(1, Math.max(-1, dot(v.f, f.up)))))),
          ),
      ),
      k = Math.log(far / r0 + 1) / MESH_N,
      e1 = norm(add([1, 0, 0], f.up, -f.up[0])),
      e2 = cross(e1, f.up),
      cx = dot(v.f, e1),
      cz = dot(v.f, e2),
      /* 前を向いているときは、写る方位だけに網を寄せる */
      diag = Math.atan(Math.hypot(f.tx, f.ty)),
      pit = Math.asin(Math.min(1, Math.max(-1, dot(v.f, f.up)))),
      wide =
        Math.abs(pit) + diag > 1.35
          ? Math.PI * 2
          : Math.min(Math.PI * 2, 2.3 * Math.atan(Math.tan(diag) / Math.cos(Math.abs(pit) + diag))),
      enter = f.h0 > 100e3 ? (f.h0 - 100e3) * 0.98 : 0;
    gl.useProgram(P.p);
    this.air(P);
    this.cover(P, 6);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tH);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tC);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tN);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.tD);
    gl.uniform1i(P.u('tHt'), 2);
    gl.uniform1i(P.u('tC'), 3);
    gl.uniform1i(P.u('tN'), 4);
    gl.uniform1i(P.u('tD'), 5);
    gl.uniform4fv(P.u('uLv'), this.lv);
    gl.uniform1f(P.u('uH0'), f.h0);
    gl.uniform1f(P.u('uSpan'), 1 / MESH_M);
    gl.uniform1f(P.u('uEnter'), enter);
    gl.uniform3fv(P.u('uUp'), f.up);
    gl.uniform3fv(P.u('uE1'), e1);
    gl.uniform3fv(P.u('uE2'), e2);
    gl.uniform3fv(P.u('uSky'), this.sky);
    gl.uniform2f(P.u('uG'), RE * f.up[0], RE * f.up[2]);
    gl.uniform2f(P.u('uSeaO'), RE * f.up[0] - this.spot[0], RE * f.up[2] - this.spot[2]);
    gl.uniform1f(P.u('uWt'), this.wt % 3600);
    gl.uniform2f(P.u('uRing'), r0, k);
    gl.uniform2f(P.u('uAz'), Math.atan2(cz, cx), wide);
    gl.uniform2f(P.u('uAsp'), f.tx, f.ty);
    gl.uniformMatrix3fv(P.u('uCam'), false, f.cam);
    /* 地面を描いた所に印を付ける（雲を山の手前に重ねないため） */
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.ALWAYS, 1, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.bindVertexArray(this.mesh);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.STENCIL_TEST);
    return f;
  }
}
