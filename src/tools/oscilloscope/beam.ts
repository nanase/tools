/**
 * アナログの画面の描画（WebGL2）。電子ビームの当たった所を光らせ、残光の時間で薄くしていく。
 * 光は「描いた瞬間の光」と「残光」の 2 つに分け、それぞれを 2 本の線（A・B）で持つ。RGBA の 4 つに A の残光・B の残光・A の瞬間・B の瞬間を入れる。
 * 1 サンプルぶんの光の量は一定で、線が長い（速く動く）ほど薄く広がる。座標は表示窓の SVG の単位
 */
import { buildProgram, getGL2 } from '@lib/gfx/gl';

export type RGB = readonly [number, number, number];
export interface BeamOpt {
  /** 残光の明るさが 10 % に落ちるまでの時間 [s] と、残光の強さ（0〜1） */
  decay: number;
  after: number;
  gain: number;
  /** 線の太さ [CSS の画素] */
  width: number;
  /** 速い線を暗くする強さ。1 で実物と同じ、0 で速さによらず一定 */
  speed: number;
  glow: number;
  /** 描いた瞬間の光の色（A・B）と、残光の色（A・B） */
  flash: readonly [RGB, RGB];
  trail: readonly [RGB, RGB];
  /** 明るい地に濃い線で描く */
  light: boolean;
}

/** 1 フレームに描く点の上限と、1 点の値の数（x・y・A の量・B の量・描き終わりまでの時間） */
const MAX = 60000,
  STRIDE = 5;
/** 描いた瞬間の光が 10 % に落ちるまでの時間 [s]。短い残光でも図形の全体が見えるよう、目が光をならす時間ほどにする */
const FLASH = 0.05;
/** 描く速さの基準 [単位/s]。速度の影響が 0 のとき、この速さの線の明るさにそろえる */
const V0 = 1e5;
/** 止まった図形の明るさの係数（描いた瞬間の光・残光）。見た目で決めた値 */
const K_FLASH = 1300,
  K_TRAIL = 2600;

const LINE_V = `#version 300 es
layout(location=0) in vec4 a;
layout(location=1) in vec4 b;
layout(location=2) in float age;
uniform vec4 view;
uniform float s;
uniform vec4 k;
out vec2 p;
flat out float l;
flat out vec4 e;
void main(){
  vec2 d = b.xy - a.xy;
  l = length(d);
  d = l > 1e-6 ? d / l : vec2(1, 0);
  float r = 3. * s;
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  p = vec2(mix(-r, l + r, c.x), mix(-r, r, c.y));
  e = vec4(b.zw * k.x * exp(-age * k.y), b.zw * k.z * exp(-age * k.w));
  vec2 q = (a.xy + d * p.x + vec2(-d.y, d.x) * p.y - view.xy) / view.zw * 2. - 1.;
  gl_Position = b.z + b.w > 0. ? vec4(q.x, -q.y, 0, 1) : vec4(2, 2, 2, 1);
}`;
/* 断面がガウス分布の点を、線分に沿って動かしたときの光の合計（誤差関数の差） */
const LINE_F = `#version 300 es
precision highp float;
in vec2 p;
flat in float l;
flat in vec4 e;
uniform float s;
out vec4 o;
float erf(float x){
  float a = abs(x), t = 1. + a * (.278393 + a * (.230389 + a * (.000972 + a * .078108)));
  t *= t;
  return sign(x) * (1. - 1. / (t * t));
}
void main(){
  float k = .70710678 / s;
  float h = l < .02 * s ? exp(-p.x * p.x * k * k) * k * .5642 : (erf(p.x * k) - erf((p.x - l) * k)) / (2. * l);
  o = e * exp(-p.y * p.y * k * k) * h;
}`;
const QUAD_V = `#version 300 es
out vec2 u;
void main(){
  u = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(u * 2. - 1., 0, 1);
}`;
const FADE_F = `#version 300 es
precision highp float;
out vec4 o;
void main(){ o = vec4(0); }`;
const DOWN_F = `#version 300 es
precision highp float;
in vec2 u;
uniform sampler2D t;
uniform vec2 d;
out vec4 o;
void main(){
  o = .25 * (texture(t, u - d) + texture(t, u + d) + texture(t, u + d * vec2(1, -1)) + texture(t, u + d * vec2(-1, 1)));
}`;
const BLUR_F = `#version 300 es
precision highp float;
in vec2 u;
uniform sampler2D t;
uniform vec2 d;
out vec4 o;
void main(){
  vec4 c = vec4(0);
  float w = 0.;
  for (int i = -9; i <= 9; i++) {
    float f = float(i), g = exp(-f * f / 32.);
    c += g * texture(t, u + d * f);
    w += g;
  }
  o = c / w;
}`;
/* 光の量を 1 − exp(−I) で明るさにする。暗い画面では濃い所を白へ寄せ、明るい画面では線の色のまま濃さだけを変える */
const SHOW_F = `#version 300 es
precision highp float;
in vec2 u;
uniform sampler2D t, g;
uniform vec3 f0, f1, t0, t1;
uniform float glow, light;
out vec4 o;
void main(){
  vec4 I = texture(t, u), k = 1. - exp(-(I + texture(g, u) * glow));
  vec4 r = 1. - k;
  float al = 1. - r.x * r.y * r.z * r.w;
  vec3 c = t0 * k.x + t1 * k.y + f0 * k.z + f1 * k.w;
  if (light > .5) {
    o = vec4(c / max(1e-4, k.x + k.y + k.z + k.w) * al, al);
    return;
  }
  c /= max(1., max(c.r, max(c.g, c.b)));
  o = vec4(mix(c, vec3(1), smoothstep(1.2, 6., I.x + I.y + I.z + I.w) * .55), al);
}`;

interface Target {
  tex: WebGLTexture;
  fb: WebGLFramebuffer;
  w: number;
  h: number;
}
type Prog = (name: string) => WebGLUniformLocation | null;

export class Beam {
  private readonly gl: WebGL2RenderingContext;
  private readonly progs: Record<'line' | 'fade' | 'down' | 'blur' | 'show', { p: WebGLProgram; u: Prog }>;
  private readonly lines: WebGLVertexArrayObject;
  private readonly quad: WebGLVertexArrayObject;
  private readonly pts = new Float32Array((MAX + 1) * STRIDE);
  private n = 0;
  /** 光の量・縮めてぼかした光（にじみ）・ぼかしの途中 */
  private tg: [Target, Target, Target] | null = null;
  /** 描く範囲（SVG の viewBox） */
  view: readonly [number, number, number, number] = [0, 0, 1, 1];
  /** 線を描く範囲（同じ単位の x・y・幅・高さ）。にじみだけは外へ広がる */
  clip: readonly [number, number, number, number] = [0, 0, 1, 1];

  /** WebGL2 か浮動小数点の描画がなければ例外を投げる（getGL2） */
  constructor(
    private readonly cv: HTMLCanvasElement,
    public opt: BeamOpt,
  ) {
    const gl = getGL2(cv, { alpha: true, antialias: false, depth: false }, { float: true });
    this.gl = gl;
    const prog = (v: string, f: string) => {
      const p = buildProgram(gl, v, f),
        at = new Map<string, WebGLUniformLocation | null>();
      const u: Prog = (name) => {
        if (!at.has(name)) at.set(name, gl.getUniformLocation(p, name));
        return at.get(name) ?? null;
      };
      return { p, u };
    };
    this.progs = {
      line: prog(LINE_V, LINE_F),
      fade: prog(QUAD_V, FADE_F),
      down: prog(QUAD_V, DOWN_F),
      blur: prog(QUAD_V, BLUR_F),
      show: prog(QUAD_V, SHOW_F),
    };
    this.quad = gl.createVertexArray();
    this.lines = gl.createVertexArray();
    gl.bindVertexArray(this.lines);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.pts.byteLength, gl.DYNAMIC_DRAW);
    /* 点の並びを 1 点ずらして 2 度読み、となり合う 2 点を 1 本の線分にする */
    for (const [at, size, off] of [
      [0, 4, 0],
      [1, 4, STRIDE],
      [2, 1, STRIDE + 4],
    ]) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, STRIDE * 4, off * 4);
      gl.vertexAttribDivisor(at, 1);
    }
  }

  /** キャンバスの画素の数を合わせる。変わったら絵は消え、真を返す */
  resize(w: number, h: number): boolean {
    if (!w || !h || (this.tg && this.cv.width === w && this.cv.height === h)) return false;
    this.cv.width = w;
    this.cv.height = h;
    for (const t of this.tg ?? []) {
      this.gl.deleteTexture(t.tex);
      this.gl.deleteFramebuffer(t.fb);
    }
    const q = (v: number) => Math.max(1, Math.round(v / 4));
    this.tg = [this.target(w, h), this.target(q(w), q(h)), this.target(q(w), q(h))];
    this.clear();
    return true;
  }
  private target(w: number, h: number): Target {
    const { gl } = this,
      tex = gl.createTexture(),
      fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  /** たまった光を消す（画面に出るのは次の draw から） */
  clear(): void {
    this.n = 0;
    if (!this.tg) return;
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tg[0].fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** 線を始める（前の線とつながない）。line より先に呼ぶ */
  move(x: number, y: number): void {
    this.put(x, y, 0, 0, 0);
  }
  /** 前の点から線を引く。dt はかかった時間、age は描き終わりまでの残り時間 [s]、b は B の線か */
  line(x: number, y: number, dt: number, age: number, b: boolean): void {
    const i = (this.n - 1) * STRIDE,
      v = Math.hypot(x - this.pts[i], y - this.pts[i + 1]) / dt / V0,
      e = dt * Math.max(1e-3, v) ** (1 - this.opt.speed);
    this.put(x, y, b ? 0 : e, b ? e : 0, age);
  }
  private put(x: number, y: number, a: number, b: number, age: number): void {
    if (this.n <= MAX) this.pts.set([x, y, a, b, age], this.n++ * STRIDE);
  }

  /** dt [s] のぶんだけ薄くしてから、たまった線を足して映す */
  draw(dt: number): void {
    if (!this.tg) return;
    const { gl, opt: o } = this,
      { line, fade, down, blur, show } = this.progs,
      [lit, half, tmp] = this.tg,
      te = o.decay / Math.LN10,
      tf = FLASH / Math.LN10;
    const into = (t: Target | null) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fb ?? null);
      gl.viewport(0, 0, (t ?? lit).w, (t ?? lit).h);
    };
    into(lit);
    gl.enable(gl.BLEND);
    if (dt > 0) {
      gl.useProgram(fade.p);
      gl.bindVertexArray(this.quad);
      const trail = Math.exp(-dt / te);
      gl.blendColor(trail, trail, Math.exp(-dt / tf), Math.exp(-dt / tf));
      gl.blendFuncSeparate(gl.ZERO, gl.CONSTANT_COLOR, gl.ZERO, gl.CONSTANT_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (this.n > 1) {
      gl.useProgram(line.p);
      gl.bindVertexArray(this.lines);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pts, 0, this.n * STRIDE);
      gl.uniform4f(line.u('view'), ...this.view);
      gl.uniform1f(line.u('s'), ((o.width / 2) * this.view[2]) / Math.max(1, this.cv.clientWidth));
      /* 時間で割り、止まった図形が残光の長さによらずほぼ同じ明るさに落ち着くようにする。残光は長いほど少し濃くたまる（0.8 乗） */
      gl.uniform4f(
        line.u('k'),
        (o.after * o.gain * K_TRAIL) / (te ** 0.8 * 0.0434 ** 0.2),
        1 / te,
        (o.gain * K_FLASH) / tf,
        1 / tf,
      );
      gl.blendFunc(gl.ONE, gl.ONE);
      const [cx, cy, cw, ch] = this.clip,
        q = lit.w / this.view[2];
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor((cx - this.view[0]) * q, lit.h - (cy + ch - this.view[1]) * q, cw * q, ch * q);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n - 1);
      gl.disable(gl.SCISSOR_TEST);
    }
    this.n = 0;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    const pass = (g: typeof down, from: Target, to: Target, dx: number, dy: number) => {
      gl.useProgram(g.p);
      into(to);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      gl.uniform2f(g.u('d'), dx, dy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    pass(down, lit, half, 1 / lit.w, 1 / lit.h);
    pass(blur, half, tmp, 1 / half.w, 0);
    pass(blur, tmp, half, 0, 1 / half.h);
    into(null);
    gl.useProgram(show.p);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, half.tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, lit.tex);
    gl.uniform1i(show.u('g'), 1);
    for (const i of [0, 1]) {
      gl.uniform3f(show.u(`f${i}`), ...o.flash[i]);
      gl.uniform3f(show.u(`t${i}`), ...o.trail[i]);
    }
    gl.uniform1f(show.u('glow'), o.glow * 2.5);
    gl.uniform1f(show.u('light'), o.light ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
