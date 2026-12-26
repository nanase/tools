/**
 * 空と惑星の絵を WebGL2 で描き、画面の 2D の canvas へ写す。
 * シェーダを 1 組で済ませるため、文脈は画面に出さない canvas に 1 つだけ作り、空の絵と惑星の絵で使い回す
 */
import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { BODY, TU, TV } from './air';
import { NANG } from './grid';
import { land, SECT } from './land';
import { MOON, MOON_R, moonDir, STAR, turnSky, ZH, ZW, zlTable } from './night';
import { MU, MV } from './scatter';
import { FS_LAND, FS_SKY, FS_STAR, VS_FULL, VS_LAND, VS_STAR } from './shader';
import { N, W_RGB } from './spectrum';
import { basis, cd, dir, exposure, lights, nightOf, RAD, type Shot, type Sky, SPACE, sky, skyE } from './view';

/** 水面に映す空の絵の大きさ */
const PANO = [256, 128] as const;
const flat = (o: Float64Array): Float32Array => Float32Array.from(o);

export interface DrawOpt {
  /** 露出。省くと写る範囲から決める */
  ev?: number;
  /** 目の真下の経度 [rad]（宇宙から見るとき）。pole のときは太陽の向きの経度 */
  lon?: number;
  /** 惑星を北極の真上から見る */
  pole?: boolean;
  /** 目の見え方にする */
  bare?: boolean;
}
/** 星の光を広げるぼけの幅 [px] */
const BLUR = 0.62;

export class SkyGL {
  readonly cv = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly sky: WebGLProgram;
  private readonly ground: WebGLProgram;
  private readonly star: WebGLProgram;
  private readonly tri: WebGLVertexArrayObject;
  private readonly tCol: WebGLTexture;
  private readonly tMs: WebGLTexture;
  private readonly tPh: WebGLTexture;
  private readonly tLand: WebGLTexture;
  private readonly tZl: WebGLTexture;
  private stars: { vao: WebGLVertexArrayObject; n: number } | null = null;
  private readonly pano: { fb: WebGLFramebuffer; tex: WebGLTexture };
  private readonly locs = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private readonly meshes = new Map<boolean, { vao: WebGLVertexArrayObject; per: number }>();
  private key = '';
  private airKey = '';

  constructor() {
    const gl = getGL2(this.cv, { antialias: true, alpha: false }, { float: true });
    this.gl = gl;
    this.sky = startProgram(gl, VS_FULL, FS_SKY, 'p');
    this.ground = startProgram(gl, VS_LAND, FS_LAND);
    this.star = startProgram(gl, VS_STAR, FS_STAR);
    this.tri = createFullscreenTriangle(gl).vao;
    this.tCol = this.texture(gl.TEXTURE_2D);
    this.tPh = this.texture(gl.TEXTURE_2D);
    this.tMs = this.texture(gl.TEXTURE_2D_ARRAY);
    this.tLand = this.texture(gl.TEXTURE_2D, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    this.tZl = this.texture(gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, ZW, ZH, 0, gl.RED, gl.FLOAT, zlTable);
    const tex = this.texture(gl.TEXTURE_2D, true);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, ...PANO);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    this.pano = { fb, tex };
  }
  /** シェーダの準備を待つ。終わるまで draw を呼ばない */
  async prepare(): Promise<void> {
    await Promise.all([this.sky, this.ground, this.star].map((p) => programReady(this.gl, p)));
  }

  private texture(kind: number, repeat = false): WebGLTexture {
    const gl = this.gl,
      t = gl.createTexture();
    gl.bindTexture(kind, t);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private loc(p: WebGLProgram, n: string): WebGLUniformLocation | null {
    let m = this.locs.get(p);
    if (!m) {
      m = new Map();
      this.locs.set(p, m);
    }
    if (!m.has(n)) m.set(n, this.gl.getUniformLocation(p, n));
    return m.get(n) ?? null;
  }
  private mesh(mars: boolean): { vao: WebGLVertexArrayObject; per: number } {
    const hit = this.meshes.get(mars);
    if (hit) return hit;
    const gl = this.gl,
      m = land(mars ? BODY.mars.R : BODY.earth.R, mars),
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    for (const [i, n, o] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 2, 24],
    ] as const) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    const r = { vao, per: m.sector };
    this.meshes.set(mars, r);
    return r;
  }
  /** 陸の形（経度・緯度の輪の組）を絵にして持つ */
  setLand(rings: readonly (readonly (readonly [number, number])[])[]): void {
    const c = document.createElement('canvas');
    c.width = 2048;
    c.height = 1024;
    const g = c.getContext('2d');
    if (!g) return;
    g.fillStyle = '#fff';
    g.beginPath();
    for (const r of rings) {
      r.forEach(([x, y], i) => {
        const X = ((x + 180) / 360) * c.width,
          Y = ((90 - y) / 180) * c.height;
        if (i) g.lineTo(X, Y);
        else g.moveTo(X, Y);
      });
      g.closePath();
    }
    g.fill('evenodd');
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tLand);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
  }
  /** 星の向きと明るさ（night.ts の readStars の並び） */
  setStars(v: Float32Array): void {
    const gl = this.gl,
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STAR * 4, i * 12);
    }
    this.stars = { vao, n: v.length / STAR };
  }
  /** 大気の表をテクスチャへ送る */
  private tables(k: Sky): void {
    if (k.key === this.key) return;
    const gl = this.gl,
      { a, c, ph } = k.o,
      airKey = a.planet + a.dust;
    gl.activeTexture(gl.TEXTURE0);
    if (airKey !== this.airKey) {
      gl.bindTexture(gl.TEXTURE_2D, this.tCol);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, TU, TV, 0, gl.RGBA, gl.FLOAT, c.t);
      const v = new Float32Array(NANG * N);
      for (let i = 0; i < N; i++)
        for (let j = 0; j < NANG; j++) v[4 * ((i >> 2) * NANG + j) + (i & 3)] = Math.log(ph[i][j]);
      gl.bindTexture(gl.TEXTURE_2D, this.tPh);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NANG, 3, 0, gl.RGBA, gl.FLOAT, v);
      this.airKey = airKey;
    }
    /* 夜の値は半精度の目の細かさに近いので、平方根にして送る */
    const W = MU + 1,
      m = new Float32Array(W * MV * N);
    for (let v = 0; v < MV; v++)
      for (let u = 0; u < W; u++)
        for (let i = 0; i < N; i++) {
          const x = u < MU ? k.ms[N * (v * MU + u) + i] : k.up[N * v + i];
          m[4 * (((i >> 2) * MV + v) * W + u) + (i & 3)] = Math.sqrt(Math.max(0, x));
        }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tMs);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA16F, W, MV, 3, 0, gl.RGBA, gl.FLOAT, m);
    this.key = k.key;
  }
  /** 3 つのプログラムで同じ、条件の値 */
  private common(p: WebGLProgram, s: Shot, k: Sky, ev: number, light: Float32Array, opt: DrawOpt): void {
    const gl = this.gl,
      { o } = k,
      B = BODY[s.air.planet],
      sun = dir(0, s.sun),
      cam = basis(s),
      g = nightOf(s),
      on = lights(s),
      l = (n: string) => this.loc(p, n);
    gl.useProgram(p);
    for (const [n, v] of [
      ['uR', B.R],
      ['uTop', B.top],
      ['uHr', B.hr],
      ['uHm', o.c.hm],
      ['uOz', s.air.planet === 'mars' ? 0 : 1],
      ['uEv', ev],
      ['uCamH', s.h],
      ['uSunR', B.sun],
      ['uTan', Math.tan((s.fov * RAD) / 2)],
      ['uLon', opt.lon ?? 2.1],
      ['uPole', opt.pole ? 1 : 0],
      ['uSunOn', on.some((q) => !q.moon) ? 1 : 0],
      ['uMoonOn', on.some((q) => q.moon) ? 1 : 0],
      ['uNight', g ? 1 : 0],
      ['uEye', opt.bare ? cd(s) : 0],
      ['uBow', g?.bow ?? 0],
      ['uFaint', this.stars ? 1 : 0],
    ] as const)
      gl.uniform1f(l(n), v);
    gl.uniform3fv(l('uSun'), sun);
    gl.uniform3fv(l('uMoon'), moonDir(s.sun));
    gl.uniform4fv(l('uEm'), flat(MOON));
    if (g) {
      gl.uniform3fv(l('uGal'), g.gal);
      gl.uniform3fv(l('uEcl'), g.ecl);
      for (const [n, v] of [
        ['uNm', g.mean],
        ['uAg', g.ag],
        ['uIs', g.is],
        ['uZl', g.zl],
      ] as const)
        gl.uniform4fv(l(n), flat(v));
    }
    for (const [n, v] of [
      ['uTr', o.r],
      ['uTm', o.m],
      ['uTx', o.mx],
      ['uTq', o.mq],
      ['uW', o.w],
      ['uTo', o.o],
      ['uAlb', o.alb],
    ] as const)
      gl.uniform4fv(l(n), flat(v));
    gl.uniform4fv(l('uEs'), light);
    gl.uniformMatrix4x3fv(l('uRgb'), false, W_RGB.flat());
    gl.uniformMatrix3fv(l('uCam'), false, cam.flat());
    for (const [i, n] of ['tCol', 'tMs', 'tPh', 'tPano', 'tLand', 'tZl'].entries()) gl.uniform1i(l(n), i);
  }
  private bind(unit: number, kind: number, t: WebGLTexture | null): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(kind, t);
  }

  /** 条件 s の絵を w × h 画素で描き、2D の文脈 to の (x, y) へ写す。使った露出を返す */
  draw(s: Shot, w: number, h: number, to: CanvasRenderingContext2D, x = 0, y = 0, opt: DrawOpt = {}): number {
    const gl = this.gl,
      k = sky(s.air),
      space = s.h > SPACE,
      mars = s.air.planet === 'mars',
      ev = opt.ev ?? exposure(s, k, opt.bare),
      light = flat(space ? new Float64Array(N) : skyE(s, k));
    /* canvas は大きい絵に合わせて広げるだけにし、左下の w × h に描く */
    if (this.cv.width < w || this.cv.height < h) {
      this.cv.width = Math.max(this.cv.width, w);
      this.cv.height = Math.max(this.cv.height, h);
    }
    this.tables(k);
    const T2 = gl.TEXTURE_2D;
    this.bind(3, T2, null);
    this.bind(0, T2, this.tCol);
    this.bind(1, gl.TEXTURE_2D_ARRAY, this.tMs);
    this.bind(2, T2, this.tPh);
    this.bind(4, T2, this.tLand);
    this.bind(5, T2, this.tZl);
    gl.bindVertexArray(this.tri);
    this.common(this.sky, s, k, ev, light, opt);
    const u = (n: string) => this.loc(this.sky, n),
      full = (W: number, H: number, pano: boolean, steps: number): void => {
        gl.viewport(0, 0, W, H);
        gl.uniform2f(u('uRes'), W, H);
        gl.uniform1f(u('uPano'), pano ? 1 : 0);
        gl.uniform1i(u('uN'), steps);
        /* 太陽と月は、水面のきらめきとして別に足す */
        gl.uniform1f(u('uSunR'), pano ? 0 : BODY[s.air.planet].sun);
        gl.uniform1f(u('uMoonR'), pano ? 0 : MOON_R);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
    gl.disable(gl.DEPTH_TEST);
    if (!space && !mars) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pano.fb);
      full(...PANO, true, 18);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    full(w, h, false, space ? 44 : 34);
    if (nightOf(s)) this.drawStars(s, k, ev, light, w, h, opt);
    if (!space) this.drawLand(s, k, ev, light, w / h, mars, opt);
    to.drawImage(this.cv, 0, this.cv.height - h, w, h, x, y, w, h);
    return ev;
  }
  /** 星の明るさは空と別に画面の色へ直し、明るいほうへ寄せて重ねる */
  private drawStars(s: Shot, k: Sky, ev: number, light: Float32Array, w: number, h: number, opt: DrawOpt): void {
    if (!this.stars) return;
    const gl = this.gl,
      p = this.star,
      tan = Math.tan((s.fov * RAD) / 2);
    this.common(p, s, k, ev / BODY[s.air.planet].e, light, { bare: opt.bare });
    gl.uniform1f(this.loc(p, 'uAsp'), w / h);
    gl.uniform1f(this.loc(p, 'uPx'), (2 * tan) / h);
    gl.uniform1f(this.loc(p, 'uSig'), BLUR * Math.max(1, h / 392));
    gl.uniformMatrix3fv(this.loc(p, 'uTurn'), false, turnSky(s.air.planet, s.sun).flat());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.bindVertexArray(this.stars.vao);
    gl.drawArrays(gl.POINTS, 0, this.stars.n);
    gl.disable(gl.BLEND);
  }
  private drawLand(
    s: Shot,
    k: Sky,
    ev: number,
    light: Float32Array,
    aspect: number,
    mars: boolean,
    opt: DrawOpt,
  ): void {
    const gl = this.gl;
    this.common(this.ground, s, k, ev, light, { bare: opt.bare });
    gl.uniform1f(this.loc(this.ground, 'uAsp'), aspect);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const m = this.mesh(mars),
      half = Math.atan(Math.tan((s.fov * RAD) / 2) * aspect) / RAD + Math.abs(s.el) * 0.8 + 6,
      step = 360 / SECT;
    this.bind(3, gl.TEXTURE_2D, this.pano.tex);
    gl.bindVertexArray(m.vao);
    /* カメラに写る向きの区画だけを描く */
    for (let i = 0; i < SECT; i++) {
      const c = (((((i + 0.5) * step - s.az + 540) % 360) + 360) % 360) - 180;
      if (Math.abs(c) < Math.min(180, half + step / 2))
        gl.drawElements(gl.TRIANGLES, m.per, gl.UNSIGNED_INT, i * m.per * 4);
    }
    this.bind(3, gl.TEXTURE_2D, null);
  }
}
