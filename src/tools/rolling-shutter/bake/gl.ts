/**
 * 立体を 1 枚の絵に焼く（WebGL2）。太陽と空の向きを少しずつ変えながら影つきで何度も描き、平均する。
 * 影の縁がやわらかくなり、くぼみが暗くなり、画素の段も消える。
 * 焼きは 1 段ずつ進むジェネレータで、GPU へ一度に積む量を呼び出し側（render.ts）が決める
 */
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { norm, type Part, STRIDE, type V3 } from './mesh';

/**
 * 見る向き。o は、手前へ 1 m 出た点が画面で動く量（斜めの平行投影）。k は遠近（1 / 目までの距離、0 は平行）。
 * z = 0 の面は、どの向きでも画面の座標とそのまま重なる
 */
export interface Eye {
  o: readonly [number, number];
  k?: number;
}
export interface Light {
  /** 太陽の向きと色・ぼけの大きさ */
  sun: V3;
  sunCol: V3;
  soft: number;
  /** 空の上・地平線・地面の色 */
  top: V3;
  hor: V3;
  gnd: V3;
}
export interface Bake {
  /** 絵の範囲（左下 x・y、幅、高さ）と画素の数 */
  rect: readonly [number, number, number, number];
  w: number;
  h: number;
  mesh: Part;
  eye: Eye;
  light: Light;
  /** 影を計算する範囲の中心と半径 */
  c: V3;
  r: number;
  /** 1 なら模様と映り込みを付けない塗り */
  flat: 0 | 1;
  /** 後ろに空を描くか。値は地平線の y */
  sky?: number;
  /** 看板とプレートの画像 */
  atlas?: HTMLCanvasElement;
  /** 遠くのぼけ */
  lens?: number;
  passes?: number;
  /** 遠くを空の色に溶かす強さ（1 m あたり） */
  haze?: number;
  /** 同じ立体を向きを変えて何度も焼くとき、GPU に置いた立体を残す */
  keep?: boolean;
  /** z 軸のまわりに回してから焼く角（中心は原点） */
  turn?: number;
}

const VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec4 n;
layout(location=2) in vec4 c;
layout(location=3) in vec2 t;
layout(location=4) in float id;
uniform vec4 uRect;
uniform vec3 uO;
uniform vec4 uZ;
uniform vec2 uJit;
uniform mat4 uSun, uSky;
uniform float uNb, uTurn;
vec3 tz(vec3 v){ float c = cos(uTurn), s = sin(uTurn); return vec3(c*v.x - s*v.y, s*v.x + c*v.y, v.z); }
out vec3 P; out vec3 N; out vec3 C; flat out vec3 M; out vec2 T; out vec3 A; out vec3 B; out vec3 W;
void main(){
  vec3 pp = tz(p), nn = tz(n.xyz);
  P = p; N = nn; C = c.rgb; M = vec3(c.a, n.w, id); T = t; W = pp;
  float w = 1.0 - uO.z*p.z;
  vec2 s = pp.xy + uO.xy*p.z;
  // 画面の座標 [m] → −1〜1
  vec2 q = (s - uRect.xy*w)/uRect.zw*2.0 - w + uJit*w;
  gl_Position = id == 17.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(q, uZ.x*p.z + uZ.y, w);
  // 面の表側へ少しずらして、自分の影が自分に落ちないようにする
  vec3 v = uO.z > 0.0 ? vec3(-uO.xy, 1.0)/uO.z - pp : vec3(-uO.xy, 1.0);
  vec3 g = pp + nn*(dot(nn, v) < 0.0 ? -uNb : uNb);
  A = (uSun*vec4(g, 1.0)).xyz*0.5 + 0.5;
  B = (uSky*vec4(g, 1.0)).xyz*0.5 + 0.5;
}`;
const SHADOW_VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=4) in float id;
uniform mat4 uM; uniform float uTurn;
vec3 tz(vec3 v){ float c = cos(uTurn), s = sin(uTurn); return vec3(c*v.x - s*v.y, s*v.x + c*v.y, v.z); }
void main(){ gl_Position = id == 10.0 || id == 18.0 ? vec4(2.0, 2.0, 2.0, 1.0) : uM*vec4(tz(p), 1.0); }`;
const SHADOW_FRAG = `#version 300 es
precision mediump float;
void main(){}`;

const ENV = `
uniform vec3 uTop, uHor, uGnd, uSunD, uSunC;
vec3 env(vec3 d){
  float y = d.y;
  vec3 s = mix(uHor*1.15, uTop, pow(clamp(y, 0.0, 1.0), 0.5));
  // 地平線の近くの暗い並び（木立や建物の映り込み）と、足元の地面
  float b = 0.5 + 0.5*sin(d.x*9.0 + 2.0*sin(d.x*5.0 + d.z*3.0));
  s = mix(s, uGnd*0.45, smoothstep(0.10 + 0.07*b, 0.07 + 0.05*b, y));
  vec3 g = mix(uGnd*1.0, uGnd*0.55, smoothstep(0.0, -0.8, y));
  return mix(s, g, smoothstep(0.0, -0.02, y));
}`;
const NOISE = `
float h3(vec3 p){ p = fract(p*vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y)*p.z); }
float n3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for(int i = 0; i < 5; i++){ s += a*n3(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 P; in vec3 N; in vec3 C; flat in vec3 M; in vec2 T; in vec3 A; in vec3 B; in vec3 W;
uniform sampler2DShadow uShA, uShB;
uniform sampler2D uAtlas;
uniform vec3 uO, uDirA, uDirB;
uniform float uFlat, uSeed, uFill, uCatch, uHaze;
out vec4 o;
${NOISE}
${ENV}
float hit(sampler2DShadow s, vec3 q){
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  return texture(s, vec3(q.xy, q.z - 0.0006));
}
void main(){
  vec3 V = uO.z > 0.0 ? normalize(vec3(-uO.xy/uO.z, 1.0/uO.z) - W) : normalize(vec3(-uO.xy, 1.0));
  vec3 n = normalize(N);
  if (dot(n, V) < 0.0) n = -n;
  vec3 c = C;
  float r = M.x, metal = M.y, k = 1.0;
  int id = int(M.z + 0.5);
  float d = 1.0 - uFlat;
  if (id == 9) { vec4 t = texture(uAtlas, T); if (t.a < 0.5) discard; c = pow(t.rgb/t.a, vec3(2.2)); }
  if (d > 0.5) {
    vec3 b = vec3(0.0);
    if (id == 1) { float f = n3(P*170.0), g = n3(P*70.0); c *= 0.72 + 0.4*f + 0.22*g + 0.3*(fbm(P*0.9) - 0.5); b = (vec3(n3(P*150.0 + 3.0), 0.5, n3(P*150.0 + 9.0)) - 0.5)*0.5; }
    if (id == 2) { float f = n3(P*vec3(60.0, 20.0, 26.0)), g = fbm(P*1.6); c *= 0.55 + 0.5*f + 0.8*(g - 0.2); c = mix(c, c*vec3(1.35, 1.1, 0.6), smoothstep(0.45, 0.75, fbm(P*3.1 + 5.0))); b = (vec3(n3(P*42.0), 0.5, n3(P*42.0 + 9.0)) - 0.5)*1.1; }
    if (id == 7) { float f = fbm(P*7.0), g = n3(P*60.0); c *= 0.55 + 0.7*f + 0.3*g; b = (vec3(fbm(P*11.0 + 3.0), 0.5, fbm(P*11.0 + 9.0)) - 0.5)*1.8; }
    if (id == 6) { c *= 0.82 + 0.25*fbm(P*3.0) + 0.14*n3(P*70.0); b = (vec3(n3(P*60.0), n3(P*60.0 + 5.0), n3(P*60.0 + 9.0)) - 0.5)*0.12; }
    if (id == 5) { float w = fbm(vec3(P.x*2.0, P.y*30.0, P.z*30.0)); c *= 0.6 + 0.8*w; }
    if (id == 13) { b = (vec3(fbm(P*vec3(9.0, 5.0, 9.0)), fbm(P*vec3(9.0, 5.0, 9.0) + 5.0), fbm(P*6.0 + 9.0)) - 0.48)*0.7; c *= 0.94 + 0.12*n3(P*260.0); }
    if (id == 15) { b = vec3((fbm(vec3(P.x*0.9, P.y*1.3, 1.0)) - 0.48)*0.10, (fbm(vec3(P.x*0.7, P.y*2.1, 7.0)) - 0.48)*0.34 + (n3(vec3(P.x*3.0, P.y*260.0, P.z)) - 0.5)*0.03, 0.0); }
    n = normalize(n + b);
  }
  if (id == 4) { float s = sin(P.y*6.2831853/0.085); n = normalize(n + vec3(0.0, s*0.30*(1.0 - 0.4*uFlat), 0.0)); }
  if (id == 14) { float s = fract(P.y/0.045); n = normalize(n + vec3(0.0, (s - 0.5)*1.4, 0.0)); c *= 0.55 + 0.6*s; }
  if (id == 18) {
    // 透けるガラス: 回ごとに画素を間引いて、濃さの割合だけ残す。色は空の映り込み
    float fr = 0.05 + 0.95*pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
    float g = smoothstep(0.42, 0.62, fbm(vec3((P.x + P.y*0.6)*1.1, P.y*0.5, 3.0)));
    vec3 q = env(vec3(0.0, 0.35, 0.94))*(0.30 + 0.75*g) + env(reflect(-V, n))*fr*1.5;
    float a = r + 0.16*g + fr;
    if (h3(vec3(gl_FragCoord.xy, uSeed*3.1 + 11.0)) > a) discard;
    o = vec4(mix(q*(fr + 0.16)/a, C, 0.25), 1.0); return;
  }
  if (id == 8) { o = vec4(c, 1.0); return; }
  float va = hit(uShA, A), vb = hit(uShB, B);
  float la = max(dot(n, uDirA), 0.0), lb = max(dot(n, uDirB), 0.0);
  // 空の色は、向きの高さで地平線から天頂へ変わる。1 回ごとに 1 つの向きから照らす
  vec3 sky = mix(uHor, uTop, sqrt(clamp(uDirB.y, 0.0, 1.0)));
  vec3 e = uSunC*la*va + sky*2.0*lb*vb + uGnd*uFill*(0.5 - 0.5*n.y) + uHor*uFill*0.25;
  if (id == 10) {
    // 影だけを残す地面。何もないときの明るさ uCatch から減った分を、黒の濃さにする
    float full = dot(uSunC*max(uDirA.y, 0.0) + sky*2.0*uDirB.y, vec3(0.33));
    float now = dot(uSunC*max(uDirA.y, 0.0)*va + sky*2.0*uDirB.y*vb, vec3(0.33));
    o = vec4(0.0, 0.0, 0.0, (full - now)/uCatch); return;
  }
  vec3 dif = c*(1.0 - metal)*e;
  if (uFlat > 0.5) { o = vec4(c*e, 1.0); return; }
  vec3 f0 = mix(vec3(0.04), c, metal);
  float fr = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
  vec3 F = f0 + (max(vec3(1.0 - r), f0) - f0)*fr;
  // 粗さの分だけ反射の向きを散らし、回を重ねてぼかす
  vec3 s = vec3(h3(vec3(gl_FragCoord.xy, uSeed)), h3(vec3(gl_FragCoord.yx, uSeed + 3.7)), h3(vec3(gl_FragCoord.xy + 91.0, uSeed + 7.3))) - 0.5;
  vec3 R = normalize(reflect(-V, n) + s*r*r*2.6);
  float occ = mix(0.35, 1.0, lb > 0.0 ? vb : 0.6);
  vec3 H = normalize(V + uDirA);
  float a = max(r*r, 0.004), a2 = a*a, nh = max(dot(n, H), 0.0), q = nh*nh*(a2 - 1.0) + 1.0;
  float D = min(a2/(3.14159*q*q), 60.0);
  vec3 res = dif*(1.0 - F*0.6) + F*(env(R)*occ + uSunC*D*la*va*0.25);
  o = vec4(mix(uHor*0.92, res, exp(min(P.z, 0.0)*uHaze)), 1.0);
}`;

const FULL_VERT = `#version 300 es
in vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
const COPY_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uT; uniform float uK; out vec4 o;
void main(){ o = texelFetch(uT, ivec2(gl_FragCoord.xy), 0)*uK; }`;
const END_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uT; uniform vec2 uR; uniform vec4 uRect; uniform float uSkyY, uSkyOn, uFlat;
out vec4 o;
${NOISE}
${ENV}
vec3 tone(vec3 c){ if (uFlat > 0.5) return min(c, 1.0); vec3 x = max(c, 0.0); return clamp(x*(2.45*x + 0.05)/(x*(2.3*x + 0.58) + 0.13), 0.0, 1.0); }
vec3 sky(vec2 u){
  vec2 m = uRect.xy + u*uRect.zw;
  float H = uRect.w, y = (m.y - uSkyY)/H;
  vec3 c = mix(uHor*1.05, uTop*0.82, pow(clamp(y*1.7, 0.0, 1.0), 0.7));
  // 雲: 下ほど詰まって平たく見える層。日の当たる側を明るくする
  vec2 q = vec2((m.x - uRect.x - 0.5*uRect.z)/H, 1.0)/(y + 0.32);
  vec3 p = vec3(q.x*1.05 + 3.0, q.y*2.1, 1.7);
  float d = fbm(p) , e = fbm(p + vec3(-0.10, -0.16, 0.0));
  float a = smoothstep(0.50, 0.74, d)*smoothstep(0.0, 0.16, y);
  vec3 w = mix(uHor*0.80, uSunC*0.30 + uHor*0.66, clamp(0.5 + (d - e)*4.5, 0.0, 1.0));
  return mix(c, w, a*0.92);
}
void main(){
  vec4 c = texelFetch(uT, ivec2(gl_FragCoord.xy), 0);
  c.a = clamp(c.a, 0.0, 1.0);
  if (uSkyOn > 0.5) { c.rgb += (1.0 - c.a)*sky(gl_FragCoord.xy/uR); c.a = 1.0; }
  vec3 t = c.a > 0.0 ? tone(c.rgb/c.a)*c.a : vec3(0.0);
  float n = (h3(vec3(gl_FragCoord.xy, 5.0)) - 0.5)/255.0;
  o = vec4(pow(t, vec3(1.0/2.2)) + n*c.a, c.a);
}`;

/** 0〜1 に一様に散る数の列 */
const halton = (i: number, b: number): number => {
  let f = 1;
  let r = 0;
  for (let n = i + 1; n > 0; n = Math.floor(n / b)) {
    f /= b;
    r += f * (n % b);
  }
  return r;
};
/** 向き d から、中心 c・半径 r の範囲を写す行列（列優先） */
function lightMat(d: V3, c: V3, r: number, jx: number, jy: number): Float32Array {
  const t: V3 = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const x = norm([t[1] * d[2] - t[2] * d[1], t[2] * d[0] - t[0] * d[2], t[0] * d[1] - t[1] * d[0]]);
  const y: V3 = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
  const s = 1 / r;
  const dt = (a: V3) => -(a[0] * c[0] + a[1] * c[1] + a[2] * c[2]) * s;
  return new Float32Array([
    x[0] * s,
    y[0] * s,
    -d[0] * s,
    0,
    x[1] * s,
    y[1] * s,
    -d[1] * s,
    0,
    x[2] * s,
    y[2] * s,
    -d[2] * s,
    0,
    dt(x) + jx,
    dt(y) + jy,
    -dt(d),
    1,
  ]);
}

/** 影の絵の 1 辺の画素の数 */
const SH = 2048;
/** 立体を 1 段で送る量 [バイト] */
const CHUNK = 4 << 20;
interface Geometry {
  vao: WebGLVertexArrayObject;
  vb: WebGLBuffer;
}

export class Baker {
  private readonly main: WebGLProgram;
  private readonly shadow: WebGLProgram;
  private readonly copy: WebGLProgram;
  private readonly end: WebGLProgram;
  readonly ready: Promise<void>;
  private readonly loc = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private readonly sh: { tex: WebGLTexture; fb: WebGLFramebuffer }[] = [];
  private readonly full: WebGLVertexArrayObject;

  constructor(private readonly gl: WebGL2RenderingContext) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
      throw new Error('float');
    gl.getExtension('EXT_float_blend');
    // 看板とプレートの画像は、透けた縁の色がにじまないように、濃さを掛けて送る
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.main = startProgram(gl, VERT, FRAG);
    this.shadow = startProgram(gl, SHADOW_VERT, SHADOW_FRAG);
    this.copy = startProgram(gl, FULL_VERT, COPY_FRAG, 'p');
    this.end = startProgram(gl, FULL_VERT, END_FRAG, 'p');
    this.ready = Promise.all([this.main, this.shadow, this.copy, this.end].map((p) => programReady(gl, p))).then(
      () => undefined,
    );
    this.full = gl.createVertexArray();
    gl.bindVertexArray(this.full);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }
  private u(p: WebGLProgram, n: string): WebGLUniformLocation | null {
    let m = this.loc.get(p);
    if (!m) {
      m = new Map();
      this.loc.set(p, m);
    }
    if (!m.has(n)) m.set(n, this.gl.getUniformLocation(p, n));
    return m.get(n) ?? null;
  }
  private target(
    w: number,
    h: number,
    depth: boolean,
  ): { tex: WebGLTexture; fb: WebGLFramebuffer; rb: WebGLRenderbuffer | null } {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb: WebGLRenderbuffer | null = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    return { tex, fb, rb };
  }
  private shadowMaps(): void {
    const gl = this.gl;
    while (this.sh.length < 2) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      this.sh.push({ tex, fb });
    }
  }

  /** 立体を GPU へ送る。大きいので、少しずつ送る */
  private *upload(mesh: Part): Generator<void, Geometry> {
    const gl = this.gl;
    const vb = gl.createBuffer();
    const vao = gl.createVertexArray();
    let done = false;
    try {
      const all = new Uint8Array(mesh.data);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, all.length, gl.STATIC_DRAW);
      for (let o = 0; o < all.length; o += CHUNK) {
        gl.bindBuffer(gl.ARRAY_BUFFER, vb);
        gl.bufferSubData(gl.ARRAY_BUFFER, o, all.subarray(o, o + CHUNK));
        yield;
      }
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      for (const [i, n, type, unit, at] of [
        [0, 3, gl.FLOAT, false, 0],
        [1, 4, gl.SHORT, true, 12],
        [2, 4, gl.UNSIGNED_SHORT, true, 20],
        [3, 2, gl.UNSIGNED_SHORT, true, 28],
        [4, 1, gl.UNSIGNED_BYTE, false, 32],
      ] as const) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, type, unit, STRIDE, at);
      }
      gl.bindVertexArray(null);
      done = true;
      return { vao, vb };
    } finally {
      if (!done) this.free({ vao, vb });
    }
  }
  /** keep で GPU に残した立体を消す */
  release(mesh: Part): void {
    const g = this.kept.get(mesh);
    if (g) this.free(g);
    this.kept.delete(mesh);
  }
  private free(g: Geometry): void {
    this.gl.deleteBuffer(g.vb);
    this.gl.deleteVertexArray(g.vao);
  }
  private readonly kept = new Map<Part, Geometry>();

  drop(t: WebGLTexture | null): void {
    this.gl.deleteTexture(t);
  }
  /**
   * 絵を焼いて、ミップマップ付きのテクスチャにする。ready の後に呼ぶ。
   * 段と段の間に、同じ文脈へほかの描画が入ってよい。途中でやめるときは return() で後始末をする
   */
  *bake(b: Bake): Generator<void, WebGLTexture> {
    const gl = this.gl;
    const { w, h, light: L, mesh } = b;
    const N = b.passes ?? 64;
    this.shadowMaps();
    let geo = this.kept.get(mesh);
    if (!geo) {
      geo = yield* this.upload(mesh);
      if (b.keep) this.kept.set(mesh, geo);
    }
    const { vao } = geo;
    const tmp = this.target(w, h, true);
    const acc = this.target(w, h, false);
    const atlas = gl.createTexture();
    const out = gl.createTexture();
    const fb = gl.createFramebuffer();
    let done = false;
    try {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b.atlas ?? new ImageData(1, 1));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      yield;

      // 奥行きの範囲
      const k = b.eye.k ?? 0;
      const zF = mesh.z[0] - 0.05;
      const zN = (k > 0 ? Math.min(mesh.z[1], 1 / k - 0.15) : mesh.z[1]) + 0.05;
      const wN = 1 - k * zN;
      const wF = 1 - k * zF;
      const za = (wN + wF) / (zF - zN);
      const zb = wF - za * zF;
      const sun = norm(L.sun);
      const dirs = Array.from({ length: N }, (_, i) => {
        const y = halton(i, 2);
        const a = 2 * Math.PI * halton(i, 3);
        const s = Math.sqrt(1 - y * y);
        const sky: V3 = [s * Math.cos(a), Math.max(0.02, y), s * Math.sin(a)];
        const q = L.soft * Math.sqrt(halton(i, 5));
        const f = 2 * Math.PI * halton(i, 7);
        const su = norm([sun[0] + q * Math.cos(f), sun[1], sun[2] + q * Math.sin(f)]);
        return { sky, su };
      });
      // 影のない地面の明るさ（影だけを残す地面の基準）
      let catchE = 0;
      for (const { sky, su } of dirs)
        for (let c = 0; c < 3; c++)
          catchE +=
            (0.33 * (L.sunCol[c] * su[1] + (L.hor[c] + (L.top[c] - L.hor[c]) * Math.sqrt(sky[1])) * 2 * sky[1])) / N;
      for (let i = 0; i < N; i++) {
        this.pass(b, vao, tmp.fb, i, dirs[i], [k, za, zb], [atlas, catchE]);
        // 足し込む
        gl.bindVertexArray(this.full);
        gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
        gl.useProgram(this.copy);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tmp.tex);
        gl.uniform1i(this.u(this.copy, 'uT'), 0);
        gl.uniform1f(this.u(this.copy, 'uK'), 1 / N);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindVertexArray(null);
        yield;
      }
      // 仕上げ: 空を敷き、明るさを整えて 8 ビットにする
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, out);
      gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(Math.max(w, h))), gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
      gl.viewport(0, 0, w, h);
      gl.bindVertexArray(this.full);
      const E = this.end;
      gl.useProgram(E);
      gl.bindTexture(gl.TEXTURE_2D, acc.tex);
      gl.uniform1i(this.u(E, 'uT'), 0);
      gl.uniform2f(this.u(E, 'uR'), w, h);
      gl.uniform4f(this.u(E, 'uRect'), ...b.rect);
      gl.uniform1f(this.u(E, 'uSkyOn'), b.sky === undefined ? 0 : 1);
      gl.uniform1f(this.u(E, 'uSkyY'), b.sky ?? 0);
      gl.uniform1f(this.u(E, 'uFlat'), b.flat);
      this.envOf(E, L);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, out);
      gl.generateMipmap(gl.TEXTURE_2D);
      done = true;
      return out;
    } finally {
      for (const t of [tmp, acc]) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
        gl.deleteRenderbuffer(t.rb);
      }
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(atlas);
      if (!done) gl.deleteTexture(out);
      if (!b.keep) this.free(geo);
    }
  }
  /** 1 つの太陽と空の向きで、影つきの絵を fb に描く */
  private pass(
    b: Bake,
    vao: WebGLVertexArrayObject,
    fb: WebGLFramebuffer,
    i: number,
    { sky, su }: { sky: V3; su: V3 },
    [k, za, zb]: readonly [number, number, number],
    [atlas, catchE]: readonly [WebGLTexture, number],
  ): void {
    const gl = this.gl;
    const { w, h, mesh } = b;
    const M = this.main;
    const jx = (halton(i, 11) - 0.5) * (2 / SH);
    const jy = (halton(i, 13) - 0.5) * (2 / SH);
    const mA = lightMat(su, b.c, b.r, jx, jy);
    const mB = lightMat(sky, b.c, b.r, jx, jy);
    gl.bindVertexArray(vao);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(this.shadow);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    gl.viewport(0, 0, SH, SH);
    gl.uniform1f(this.u(this.shadow, 'uTurn'), b.turn ?? 0);
    for (const [j, m] of [mA, mB].entries()) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sh[j].fb);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(this.u(this.shadow, 'uM'), false, m);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(M);
    const lr = (b.lens ?? 0) * Math.sqrt(halton(i, 2));
    const la = 2 * Math.PI * halton(i, 3);
    gl.uniform4f(this.u(M, 'uRect'), ...b.rect);
    gl.uniform3f(this.u(M, 'uO'), b.eye.o[0] + lr * Math.cos(la), b.eye.o[1] + lr * Math.sin(la), k);
    gl.uniform4f(this.u(M, 'uZ'), za, zb, 0, 0);
    gl.uniform2f(this.u(M, 'uJit'), ((halton(i, 2) - 0.5) * 2.4) / w, ((halton(i, 3) - 0.5) * 2.4) / h);
    gl.uniformMatrix4fv(this.u(M, 'uSun'), false, mA);
    gl.uniformMatrix4fv(this.u(M, 'uSky'), false, mB);
    gl.uniform1f(this.u(M, 'uTurn'), b.turn ?? 0);
    gl.uniform1f(this.u(M, 'uNb'), Math.max(0.004, (b.r * 4.5) / SH));
    gl.uniform3f(this.u(M, 'uDirA'), ...su);
    gl.uniform3f(this.u(M, 'uDirB'), ...sky);
    this.envOf(M, b.light);
    gl.uniform1f(this.u(M, 'uFlat'), b.flat);
    gl.uniform1f(this.u(M, 'uSeed'), i * 1.37);
    gl.uniform1f(this.u(M, 'uHaze'), b.haze ?? 0);
    gl.uniform1f(this.u(M, 'uFill'), b.flat ? 0.55 : 0.32);
    gl.uniform1f(this.u(M, 'uCatch'), catchE * 1.12);
    gl.uniform1i(this.u(M, 'uShA'), 0);
    gl.uniform1i(this.u(M, 'uShB'), 1);
    gl.uniform1i(this.u(M, 'uAtlas'), 2);
    for (const [t, x] of [this.sh[0].tex, this.sh[1].tex, atlas].entries()) {
      gl.activeTexture(gl.TEXTURE0 + t);
      gl.bindTexture(gl.TEXTURE_2D, x);
    }
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    gl.disable(gl.DEPTH_TEST);
  }
  private envOf(p: WebGLProgram, L: Light): void {
    const gl = this.gl;
    gl.uniform3f(this.u(p, 'uTop'), ...L.top);
    gl.uniform3f(this.u(p, 'uHor'), ...L.hor);
    gl.uniform3f(this.u(p, 'uGnd'), ...L.gnd);
    gl.uniform3f(this.u(p, 'uSunD'), ...norm(L.sun));
    gl.uniform3f(this.u(p, 'uSunC'), ...L.sunCol);
  }
}
