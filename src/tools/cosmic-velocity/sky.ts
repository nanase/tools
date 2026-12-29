/** 映像の背景。星・銀河系・太陽・地球を WebGL2 で描く */
import { resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { type Camera, FOCAL } from './camera';
import { galaxyPoints, POINT, starPoints } from './points';
import { BOX_V, DOT_F, DOT_V, EARTH_F, SUN_F } from './shaders';
import { AU, CENTER, fromGal, KPC, LY, R_E, R_S } from './space';
import { add, cross, mix, mul, smoothLog, unit, type V } from './vec';

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  p: WebGLProgram;
  u: Uniforms;
}
interface Points {
  vao: WebGLVertexArrayObject;
  n: number;
}
/** 点の描き方。k は大きさの倍率、min・max は大きさの範囲 [px]、part は描く割合 */
interface DotStyle {
  k: number;
  min: number;
  max: number;
  alpha: number;
  far?: boolean;
  soft?: boolean;
  part?: number;
}

const BASE = `${import.meta.env.BASE_URL}gps/`;
/** 地球の地図。読み終わるまでは 1 色で塗る */
const MAPS = [
  { name: 'earth.webp', first: [12, 36, 70, 255] },
  { name: 'lights.webp', first: [0, 0, 0, 255] },
] as const;
/** 大砲を置いて見せる場所の緯度と経度 [rad]。北緯 47 度・東経 128 度 */
const LAT = 0.82,
  LON = 2.234;

export class Sky {
  private readonly gl: WebGL2RenderingContext;
  private earth!: Program;
  private sun!: Program;
  private dot!: Program;
  private quad!: WebGLVertexArrayObject;
  private points!: Record<'far' | 'near' | 'galaxies' | 'stars' | 'haze', Points>;
  private readonly maps: WebGLTexture[] = [];

  private constructor(private readonly cv: HTMLCanvasElement) {
    this.gl = getGL2(cv, { alpha: false, antialias: false });
  }

  /** 用意する。wake は、後から届いた地図で描き直すときに呼ぶ */
  static async open(cv: HTMLCanvasElement, wake: () => void): Promise<Sky> {
    const s = new Sky(cv),
      { gl } = s,
      ps = [
        startProgram(gl, BOX_V, EARTH_F, 'p'),
        startProgram(gl, BOX_V, SUN_F, 'p'),
        startProgram(gl, DOT_V, DOT_F, 'p'),
      ];
    await Promise.all(ps.map((p) => programReady(gl, p)));
    [s.earth, s.sun, s.dot] = ps.map((p) => ({ p, u: s.uniforms(p) }));
    s.quad = gl.createVertexArray();
    gl.bindVertexArray(s.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const p = { ...starPoints(), ...galaxyPoints() };
    s.points = {
      far: s.upload(p.far),
      near: s.upload(p.near),
      galaxies: s.upload(p.galaxies),
      stars: s.upload(p.stars),
      haze: s.upload(p.haze),
    };
    for (const m of MAPS) s.maps.push(s.map(m.name, m.first, wake));
    return s;
  }

  private uniforms(p: WebGLProgram): Uniforms {
    const { gl } = this,
      u: Uniforms = {},
      n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)?.name;
      if (name) u[name] = gl.getUniformLocation(p, name);
    }
    return u;
  }

  private upload(data: Float32Array): Points {
    const { gl } = this,
      vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [name, size, from] of [
      ['p', 3, 0],
      ['c', 4, 12],
      ['s', 1, 28],
    ] as const) {
      const l = gl.getAttribLocation(this.dot.p, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, POINT * 4, from);
    }
    return { vao, n: data.length / POINT };
  }

  private map(name: string, first: readonly number[], wake: () => void): WebGLTexture {
    const { gl } = this,
      tex = gl.createTexture(),
      im = new Image();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(first));
    im.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      wake();
    };
    im.src = BASE + name;
    return tex;
  }

  /** axes は点の座標軸をカメラから見た向き、at は点の原点をカメラから見た位置 */
  private dots(name: keyof Sky['points'], axes: V[], at: V, cam: Camera, dpr: number, o: DotStyle): void {
    const { gl } = this,
      { p, u } = this.dot,
      b = this.points[name];
    gl.useProgram(p);
    gl.bindVertexArray(b.vao);
    gl.uniformMatrix3fv(u.M, false, axes.flat());
    gl.uniform3fv(u.O, at);
    this.place(u, cam, cam.cx, cam.cy, dpr);
    gl.uniform1f(u.size, cam.half * dpr);
    gl.uniform1f(u.k, o.k);
    gl.uniform1f(u.mn, o.min);
    gl.uniform1f(u.mx, o.max);
    gl.uniform1f(u.al, o.alpha);
    gl.uniform1f(u.dir, o.far ? 1 : 0);
    gl.uniform1f(u.soft, o.soft ? 1 : 0);
    gl.drawArrays(gl.POINTS, 0, Math.ceil(b.n * (o.part ?? 1)));
  }

  /** 図の中心を渡す。WebGL の y は下から測る */
  private place(u: Uniforms, cam: Camera, x: number, y: number, dpr: number): void {
    this.gl.uniform2f(u.res, this.cv.width, this.cv.height);
    this.gl.uniform2f(u.ctr, x * dpr, (cam.h - y) * dpr);
  }
  /** (x, y) を中心に、半分の長さが r の四角だけを塗る */
  private fill(u: Uniforms, cam: Camera, x: number, y: number, r: number): void {
    const { gl } = this,
      X = (v: number): number => (v / cam.w) * 2 - 1,
      Y = (v: number): number => 1 - (v / cam.h) * 2;
    gl.uniform4f(u.box, Math.max(-1, X(x - r)), Math.max(-1, Y(y + r)), Math.min(1, X(x + r)), Math.min(1, Y(y - r)));
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  draw(cam: Camera, dpr: number, earth: V, sun: V): void {
    const { gl } = this;
    resizeCanvas(this.cv, cam.w, cam.h, dpr);
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0.008, 0.012, 0.022, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.drawStars(cam, dpr, sun);
    this.drawSun(cam, dpr, sun);
    if ((R_E / cam.scale) * cam.half > 0.8) this.drawEarth(cam, dpr, earth, sun);
  }

  private drawStars(cam: Camera, dpr: number, sun: V): void {
    const s = cam.scale,
      galaxy = smoothLog(s, 2500 * LY, 4.5 * KPC),
      far = 1 - smoothLog(s, 3 * LY, 3000 * LY),
      ax = (k: number, x: V = [1, 0, 0], y: V = [0, 1, 0], z: V = [0, 0, 1]): V[] =>
        [x, y, z].map((v) => mul(cam.toward(v), k));
    const point = { k: dpr, min: 1, max: 8, far: true };
    if (far > 0.01) this.dots('far', ax(1), [0, 0, 0], cam, dpr, { ...point, alpha: far });
    if (galaxy > 0.01) this.dots('galaxies', ax(1), [0, 0, 0], cam, dpr, { ...point, alpha: galaxy });
    /* 近くの恒星。4 倍ずつ大きな球に散らし、引くにつれて順に入れ替える */
    const at = cam.relative(sun);
    for (let r = 10 * LY; r < 1.2e4 * LY; r *= 4) {
      const x = r / s,
        k = smoothLog(x, 1.1, 2.6) * (1 - smoothLog(x, 5, 18));
      if (k > 0.01)
        this.dots('near', ax(x), at, cam, dpr, { k: dpr, min: 1.2, max: 7, alpha: k * 0.8 * (1 - galaxy * 0.8) });
    }
    if (galaxy < 0.01) return;
    const k = KPC / s,
      px = k * cam.half * dpr,
      axes = ax(k, fromGal([1, 0, 0]), fromGal([0, 1, 0]), fromGal([0, 0, 1])),
      center = cam.relative(CENTER),
      haze = galaxy * 1.15 * Math.min(1, (16 * k) ** 0.4),
      part = Math.max(0.02, Math.min(1, ((px * 0.1) / (1.15 * dpr)) ** 2));
    this.dots('haze', axes, center, cam, dpr, { k: px * 2, min: 1, max: 1000, alpha: haze, soft: true });
    this.dots('stars', axes, center, cam, dpr, { k: px, min: 1.15 * dpr, max: 60, alpha: (galaxy * 1.5) / part, part });
  }

  private drawSun(cam: Camera, dpr: number, sun: V): void {
    const { gl } = this,
      { p, u } = this.sun,
      s = cam.scale,
      at = cam.project(sun),
      r = Math.max((R_S / s) * cam.half, 7 - 4 * smoothLog(s, 5 * AU, LY)),
      /* 地球の近くでは遠近を縮めているので、太陽を出さない */
      alpha = (1 - smoothLog(s, 30 * LY, 600 * LY)) * smoothLog(s, 8e6, 5e7);
    if (alpha < 0.01 || at[2] > FOCAL - 0.1) return;
    gl.useProgram(p);
    this.place(u, cam, at[0], at[1], dpr);
    gl.uniform1f(u.r, r * dpr);
    gl.uniform1f(u.al, alpha);
    this.fill(u, cam, at[0], at[1], r * 15);
  }

  private drawEarth(cam: Camera, dpr: number, earth: V, sun: V): void {
    const { gl } = this,
      { p, u } = this.earth,
      s = cam.scale,
      { up, side } = cam.site,
      K = s / R_E,
      north = cross(up, side),
      ground = add(earth, up, R_E),
      eye = add(cam.toward(mul(add(cam.target, ground, -1), 1 / s)), [0, 0, 1], FOCAL),
      up_ = cam.toward(up),
      near = 1 - smoothLog(s, 30, 1500);
    /* 地図の北極と、赤道の 2 つの向き。大砲の場所が LAT・LON になるように置く */
    const pole = add(mul(up, Math.sin(LAT)), north, Math.cos(LAT)),
      out = add(mul(up, Math.cos(LAT)), north, -Math.sin(LAT)),
      zero = add(mul(out, Math.cos(LON)), side, -Math.sin(LON)),
      east = add(mul(out, Math.sin(LON)), side, Math.cos(LON));
    /* 太陽系が見えるまでは、地面が明るく見える向きから照らす */
    const morning = unit(add(add(mul(up, 0.55), north, -0.72), side, -0.42)),
      light = unit(mix(morning, unit(add(sun, earth, -1)), smoothLog(s, 2.5e4, 4e5)));
    gl.useProgram(p);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.place(u, cam, cam.cx, cam.cy, dpr);
    gl.uniform1f(u.size, cam.half * dpr);
    gl.uniform1f(u.K, K);
    gl.uniform1f(
      u.C,
      (K / 2) * (eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2) + eye[0] * up_[0] + eye[1] * up_[1] + eye[2] * up_[2],
    );
    gl.uniform1f(u.scale, s);
    gl.uniform1f(u.air, Math.max(8.5, s / 85) / s);
    gl.uniform1f(u.near, near);
    gl.uniform3fv(u.Q, add(up_, eye, K));
    gl.uniform3fv(u.O, eye);
    for (const [name, v] of Object.entries({ hd: side, sd: north, sun: light, bx: zero, by: east, bz: pole, u: up }))
      gl.uniform3fv(u[name], cam.toward(v));
    for (const [i, name] of ['day', 'night'].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.maps[i]);
      gl.uniform1i(u[name], i);
    }
    const at = cam.project(earth);
    if (s < R_E * 3) this.fill(u, cam, cam.w / 2, cam.h / 2, Math.max(cam.w, cam.h));
    else this.fill(u, cam, at[0], at[1], (R_E / s) * cam.half * 1.8 + 6);
  }
}
