/** 走査線の表を、ブラウン管の画面として描く（WebGL2） */

import { resizeCanvas } from '@lib/gfx/canvas';
import { bindFullscreenTriangle, buildProgram, getGL2 } from '@lib/gfx/gl';
import { RH, RW } from './receiver';
import type { Tv } from './tv';

const VERT = `#version 300 es
in vec2 aP;
void main() { gl_Position = vec4(aP, 0., 1.); }`;

/** 画面の 1 点の座標 p は（水平の位相, 走査の表の行） */
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uRas, uGlow;
uniform vec3 uBeam;  // 光点の位相・行・強さ
uniform vec4 uRect;  // 描く場所（左下と大きさ、画素）
uniform vec4 uWin;   // 見せる範囲（左上と右下）
uniform float uSig;  // 走査線の太さ（行の間隔を 1 とする）
uniform float uCurve; // 画面の丸み
out vec4 o;

vec3 scan(vec2 p) {
  vec3 c = vec3(0.);
  float w = 0., k0 = floor(p.y + .5);
  for (float k = k0 - 2.; k <= k0 + 2.; k++) {
    float d = (p.y - k) / uSig, g = exp(-.5 * d * d);
    float a = texelFetch(uGlow, ivec2(clamp(int(k), 0, ${RH - 1}), 0), 0).r;
    vec3 t = texture(uRas, vec2(p.x, (k + .5) / ${RH}.)).rgb;
    /* 今引いている走査線は、光点の左を明るく、まだ来ていない右を暗くする */
    if (uBeam.z > 0. && abs(k - uBeam.y) < .5) {
      if (p.x > uBeam.x) a *= .35;
      else t = t * 1.12 + .035;
    }
    c += t * a * g;
    w += g;
  }
  return c / max(w, uSig * 2.2);
}
/* q は 1 画素あたりの（位相, 行） */
vec3 spot(vec2 p, vec2 q) {
  if (uBeam.z <= 0.) return vec3(0.);
  vec2 d = (p - uBeam.xy) / q;
  float r = dot(d, d);
  return vec3(1., .97, .9) * uBeam.z * (exp(-r / 9.) + .35 * exp(-r / 90.));
}
void main() {
  vec2 u = (gl_FragCoord.xy - uRect.xy) / uRect.zw;
  u.y = 1. - u.y;
  vec2 c = u * 2. - 1.;
  /* 角の丸い四角で切り抜く */
  float r = min(uRect.z, uRect.w) * mix(.02, .075, uCurve);
  vec2 q = abs(c) * uRect.zw * .5 - (uRect.zw * .5 - r);
  float a = clamp(.5 - (length(max(q, 0.)) - r + min(max(q.x, q.y), 0.)), 0., 1.);
  if (a <= 0.) discard;
  vec2 k = c * (1. + uCurve * vec2(.022, .03) * c.yx * c.yx);
  vec2 p = mix(uWin.xy, uWin.zw, k * .5 + .5);
  vec3 t = scan(p) + spot(p, (uWin.zw - uWin.xy) / uRect.zw);
  /* ガラスの映り込みと、縁の暗がり */
  t += uCurve * vec3(.012, .014, .017) * (1. + 1.4 * smoothstep(1.2, -.2, length(c - vec2(-.5, -.75))));
  t *= 1. - uCurve * .16 * pow(max(abs(c.x), abs(c.y)), 6.);
  o = vec4(t * a, a);
}`;

/** 1 つの窓。x・y・w・h は CSS の画素、win は見せる範囲（位相と行の左上・右下） */
export interface Shot {
  x: number;
  y: number;
  w: number;
  h: number;
  win: readonly [number, number, number, number];
  sig: number;
  curve: number;
}

export class ScreenGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly u: (k: string) => WebGLUniformLocation | null;
  private readonly glow = new Uint8Array(RH);

  constructor(private readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: true, antialias: false, preserveDrawingBuffer: true });
    this.gl = gl;
    const p = buildProgram(gl, VERT, FRAG, 'aP');
    this.u = (k) => gl.getUniformLocation(p, k);
    gl.useProgram(p);
    bindFullscreenTriangle(gl);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const tex = (unit: number, w: number, h: number, format: number, filter: number): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    tex(0, RW, RH, gl.RGBA8, gl.LINEAR);
    tex(1, RH, 1, gl.R8, gl.NEAREST);
    gl.uniform1i(this.u('uRas'), 0);
    gl.uniform1i(this.u('uGlow'), 1);
  }

  /** prev は 1 つ前のフィールドの明るさ、spot は光点の強さ（0 なら出さない） */
  draw(tv: Tv, w: number, h: number, d: number, prev: number, spot: number, shots: readonly Shot[]): void {
    const { gl, u, cv } = this;
    resizeCanvas(cv, w, h, d);
    const [a, b] = tv.dirty;
    gl.activeTexture(gl.TEXTURE0);
    if (b > a) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a, RW, b - a, gl.RGBA, gl.UNSIGNED_BYTE, tv.ras, a * RW * 4);
    tv.dirty = [RH, 0];
    tv.glow(this.glow, prev);
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RH, 1, gl.RED, gl.UNSIGNED_BYTE, this.glow);
    const { x, row } = tv.beam;
    gl.uniform3f(u('uBeam'), x, row, spot);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    for (const s of shots) {
      const X = s.x * d;
      const Y = cv.height - (s.y + s.h) * d;
      gl.viewport(X, Y, s.w * d, s.h * d);
      gl.scissor(Math.floor(X), Math.floor(Y), Math.ceil(s.w * d) + 1, Math.ceil(s.h * d) + 1);
      gl.uniform4f(u('uRect'), X, Y, s.w * d, s.h * d);
      gl.uniform4f(u('uWin'), ...s.win);
      gl.uniform1f(u('uSig'), s.sig);
      gl.uniform1f(u('uCurve'), s.curve);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
}
