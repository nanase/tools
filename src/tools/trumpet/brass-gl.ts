/**
 * トランペットの立体を描く（WebGL2）。金属は、決めた部屋（上の大きな照明・暗い壁・床の照り返し）の映り込みで塗る。
 * 気柱は映り込みを付けず、圧力の色をそのまま塗る。影は光の向きから見た奥行きの絵で付ける
 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { AIR_POINTS } from './brass';
import { cross, dot, FLOATS, type Geo, unit, type V3 } from './mesh';
import { basis, type ShadowBox, type View } from './solid-view';

export type RGB = readonly [number, number, number];
export interface Colors {
  /** 気柱の色: 0・正・負（sRGB 0〜1） */
  zero: RGB;
  pos: RGB;
  neg: RGB;
  dark: boolean;
}
const BOX: ShadowBox = { at: [490, -190, 0], w: 640, h: 330, d: 620, light: unit([-0.38, 0.8, 0.55]) };
const SIZE = [2560, 1320] as const;

const VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 q;
uniform mat4 m, lm;
uniform vec3 press;
uniform float lid;
// 唇の動き: 先のカップの側へのずれ・開きの半分・軸の高さ
uniform vec3 lip;
out vec3 nn, ls;
out float air, cover;
flat out int mat;
void main(){
  int g = int(round(q.z));
  vec3 w = p;
  bool hide = false;
  for(int i=0;i<3;i++){
    bool on = press[i] > .5;
    if(g == i+1) hide = !on;
    if(g == -i-1) hide = on;
    if(g == i+4) w.y -= 19.*press[i];
    if(g == i+8) hide = !on;
  }
  if(int(round(q.x)) == 9) w.xy += vec2(min(q.y, 1.)*lip.x, max(q.y - 1., 0.)*lip.y*sign(w.y - lip.z));
  cover = g >= 7 ? q.y : 9.;
  if(g >= 7 && lid >= 1.) hide = true;
  nn = n; air = q.y; mat = int(round(q.x));
  ls = (lm*vec4(w, 1.)).xyz*.5 + .5;
  gl_Position = hide ? vec4(2., 2., 2., 1.) : m*vec4(w, 1.);
}`;
const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 nn, ls;
in float air, cover;
flat in int mat;
uniform float lid;
uniform vec3 dir, light, zero, pos, neg;
uniform float dark;
uniform sampler2D wave;
uniform sampler2DShadow depth;
out vec4 o;
const float PI = 3.14159265;
float band(float x, float a, float b, float s){ return smoothstep(a-s, a+s, x)*(1.-smoothstep(b-s, b+s, x)); }
// 部屋の映り込み。r の向きから来る光（線形の明るさ）
float room(vec3 r, float s){
  float e = r.y, a = atan(r.x, r.z);
  float v = mix(.09, .46, smoothstep(-.12-s, .34+s, e));      // 壁: 下ほど暗い
  v += .20*smoothstep(-.35, -.95, e);                          // 床の照り返し
  float lamp = band(e, .56, .86, .07+s);                       // 上の細長い照明
  v += lamp*(.62 + .16*cos(a*2.+.6))*1.25;
  v += .34*band(e, .10, .26, .12+s)*band(a, -1.5, .5, .5+s);   // 奥の窓
  v += .42*band(abs(a), .60, .88, .16+s)*band(e, -.5, .35, .3);  // 縦の円柱に映る横の照明
  return v;
}
float lit(){
  vec3 q = ls; float s = 0.;
  vec2 t = 1.25/vec2(textureSize(depth, 0));
  for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) s += texture(depth, vec3(q.xy + vec2(i,j)*t, q.z - .0022));
  return s/25.;
}
vec3 srgb(vec3 c){ return mix(12.92*c, 1.055*pow(max(c, vec3(1e-5)), vec3(1./2.4)) - .055, step(.0031308, c)); }
void main(){
  if(lid > 0. && cover < lid) discard;
  vec3 v = dir, n = normalize(nn);
  if(dot(n, v) < 0.) n = -n;
  float f = dot(n, v);
  if(mat == 5){
    // 気柱: 圧力の色。くぼみが分かるだけの弱い陰影
    float x = max(air, 0.); int i = int(floor(x)), last = textureSize(wave, 0).x - 1;
    float w = mix(texelFetch(wave, ivec2(min(i, last), 0), 0).r, texelFetch(wave, ivec2(min(i+1, last), 0), 0).r, fract(x));
    vec3 c = mix(zero, w < 0. ? neg : pos, min(1., abs(w)));
    o = vec4(c*mix(.62, 1., smoothstep(.05, .85, f)), 1.);
    return;
  }
  float sh = lit();
  float kd = max(0., dot(n, light))*sh;
  vec3 base = vec3(1., .635, .185); float rough = .02, metal = 1.;
  if(mat == 1) base = vec3(.80, .79, .76);
  if(mat == 8){
    base = vec3(.80, .79, .76);
    float k = air*46.; n = normalize(n + .55*sin(k)*normalize(cross(n, vec3(0., 1., 0.)))); rough = .12;
  }
  if(mat == 6 || mat == 7){
    // 切り口: 平らな面に、角の細い光
    // 暗い配色では圧力の色が真ちゅうに近づくので、内側の縁を黒い筋にして境目を見せる
    if(mat == 6 && dark > .5){ o = vec4(srgb(mix(vec3(.80, .52, .19)*(.5 + .4*sh), vec3(.004), smoothstep(.18, .42, air))), 1.); return; }
    vec3 c = mat == 6 ? vec3(.86, .56, .20) : vec3(.40, .41, .41);
    float w = fwidth(air)*1.3, k = max(1. - smoothstep(0., w, air), smoothstep(1. - w, 1., air));
    o = vec4(srgb(c*(.48 + .45*sh*max(0., dot(n, light)) + .8*k*float(mat == 7))), 1.); return;
  }
  if(mat == 9){
    // 唇: つやのない、回り込みのある光
    float w = max(0., (dot(n, light) + .35)/1.35);
    o = vec4(srgb(vec3(.66, .27, .23)*(.46 + .62*w*mix(.55, 1., sh))*mix(1., .62, dark)), 1.); return;
  }
  if(mat == 2){ o = vec4(srgb(vec3(.78, .77, .72)*(.42 + .5*kd) + .25*room(reflect(-v, n), .05)*.6), 1.); return; }
  if(mat == 3){ o = vec4(srgb(vec3(.045)*(.5 + kd)), 1.); return; }
  if(mat == 4){ o = vec4(srgb(vec3(.42, .24, .12)*(.35 + .6*kd)), 1.); return; }
  float e = room(reflect(-v, n), rough), fr = pow(1. - f, 5.);
  vec3 c = mix(base, vec3(1.), .5*fr)*e*mix(.5, 1., sh) + base*(.09 + .34*kd);
  // 真ちゅうの暗い所は赤みへ寄せる（緑に濁らせない）
  if(mat == 0) c *= mix(vec3(1.12, .86, .62), vec3(1.), smoothstep(.05, .55, c.r));
  // 明るい所ほど色を淡くしすぎない
  c = c/(1. + .28*c);
  o = vec4(srgb(c*mix(1., .86, dark)), 1.);
}`;
const DEPTH_FRAG = `#version 300 es
void main(){}`;
type At = Record<string, WebGLUniformLocation | null>;

export class BrassGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly body: WebGLProgram;
  private readonly shadow: WebGLProgram;
  private bodyAt: At = {};
  private shadowAt: At = {};
  private readonly buf: WebGLBuffer;
  private readonly idx: WebGLBuffer;
  private readonly wave: WebGLTexture;
  private readonly depth: WebGLTexture;
  private readonly fb: WebGLFramebuffer;
  private count = 0;
  private pressed = '';
  private readonly lm: Float32Array;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly box: ShadowBox = BOX,
  ) {
    const gl = getGL2(canvas, { alpha: true, antialias: true, premultipliedAlpha: true });
    this.gl = gl;
    this.body = startProgram(gl, VERT, FRAG);
    this.shadow = startProgram(gl, VERT, DEPTH_FRAG);
    this.buf = gl.createBuffer();
    this.idx = gl.createBuffer();
    this.wave = gl.createTexture();
    this.depth = gl.createTexture();
    this.fb = gl.createFramebuffer();
    const T = gl.TEXTURE_2D;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(T, this.wave);
    gl.texStorage2D(T, 1, gl.R32F, AIR_POINTS, 1);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(T, this.depth);
    gl.texStorage2D(T, 1, gl.DEPTH_COMPONENT24, ...SIZE);
    gl.texParameteri(T, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(T, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(T, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, T, this.depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    /* 光の向きから見る行列 */
    const LIGHT = box.light,
      r = unit(cross([0, 0, 1], LIGHT)),
      u = cross(LIGHT, r),
      a = box.at;
    this.lm = rows([r, box.w, a], [u, box.h, a], [[-LIGHT[0], -LIGHT[1], -LIGHT[2]], box.d, a]);
  }

  /** もう描かないときに、GPU の資源を手放す */
  release(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  async prepare(): Promise<void> {
    const { gl } = this,
      find = (p: WebGLProgram, s: string): At =>
        Object.fromEntries(s.split(' ').map((n) => [n, gl.getUniformLocation(p, n)]));
    await Promise.all([this.body, this.shadow].map((p) => programReady(gl, p)));
    this.bodyAt = find(this.body, 'm lm press dir light zero pos neg dark wave depth lid lip');
    this.shadowAt = find(this.shadow, 'm press lid');
  }

  setMesh({ data, index }: Geo): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    this.count = index.length;
    this.pressed = '';
  }

  private solids(): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, FLOATS * 4, i * 12);
    }
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
  }

  /** air は読む点ごとの圧力（目盛りの最大を ±1 とする）、open は切り口の開き具合（0 で閉じ、1 で開く）、lip は唇の動き */
  draw(v: View, air: Float32Array, press: readonly number[], c: Colors, open: number, lip: V3 = [0, 0, 0]): void {
    const { gl, canvas, bodyAt: b, shadowAt: s } = this,
      key = press.join();
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    if (key !== this.pressed) {
      this.pressed = key;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.viewport(0, 0, ...SIZE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.shadow);
      gl.uniformMatrix4fv(s.m, false, this.lm);
      gl.uniform3f(s.press, press[0], press[1], press[2]);
      gl.uniform1f(s.lid, 1);
      this.solids();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const { c: d, r, u } = basis(v),
      at: V3 = [v.at[0], -v.at[1], v.at[2]],
      m = rows([r, v.w / 2, at], [u, v.h / 2, at], [[-d[0], -d[1], -d[2]], 700, at]);
    gl.useProgram(this.body);
    gl.activeTexture(gl.TEXTURE0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AIR_POINTS, 1, gl.RED, gl.FLOAT, air);
    gl.uniform1i(b.wave, 0);
    gl.uniform1i(b.depth, 1);
    gl.uniformMatrix4fv(b.m, false, m);
    gl.uniformMatrix4fv(b.lm, false, this.lm);
    gl.uniform3f(b.press, press[0], press[1], press[2]);
    gl.uniform1f(b.lid, open);
    gl.uniform3f(b.lip, ...lip);
    gl.uniform3f(b.dir, ...d);
    gl.uniform3f(b.light, ...this.box.light);
    gl.uniform3f(b.zero, ...c.zero);
    gl.uniform3f(b.pos, ...c.pos);
    gl.uniform3f(b.neg, ...c.neg);
    gl.uniform1f(b.dark, Number(c.dark));
    this.solids();
  }
}

/** 行ごとに（向き・半分の幅・中心）から、列の順の行列を作る */
function rows(...q: readonly (readonly [V3, number, V3])[]): Float32Array {
  const m = new Float32Array(16);
  q.forEach(([d, s, a], i) => {
    for (let j = 0; j < 3; j++) m[j * 4 + i] = d[j] / s;
    m[12 + i] = -dot(d, a) / s;
  });
  m[15] = 1;
  return m;
}
