/**
 * 距離ごとに分けた写真の層を、撮像素子に写る像にする WebGL2 の描画。
 * レンズの円の中の点ごとに像の位置をずらして足し、左半分と右半分を通った光の像を 2 枚に分けて残す。
 * 2 枚の平均がふつうの写真で、測る範囲を読み出すとピント合わせの信号になる
 */

import { linearToSrgb, srgbToLinear } from '@lib/gfx/color';
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { mulberry32 } from '@lib/num/rng';
import type { Sample } from './af';
import { imageAt, pupil, SENSOR } from './optic';

export interface Layer {
  tex: HTMLCanvasElement;
  /** 画面に出す物の名前 */
  name: string;
  /** 物までの距離 [m] */
  u: number;
  /** 写真の中の中心と大きさ [mm]。写真の中央が原点で、y は上が正 */
  x: number;
  y: number;
  w: number;
  h: number;
}
/** レンズの位置と絞り */
export interface Shot {
  s: number;
  N: number;
}
/** 見せ方。photo はふつうの写真、tint は左右に色を付けて重ねた写真、left・right・both は明るさだけの像 */
export type Mode = 'photo' | 'tint' | 'left' | 'right' | 'both';
type Vec3 = readonly [number, number, number];
type Vec4 = readonly [number, number, number, number];
/** 左側と右側を通った光の色。足すと白になる */
export const TINT = { L: [1, 0.42, 0.04], R: [0, 0.58, 0.96] } as const satisfies Record<string, Vec3>;

/** 像の大きさ [画素] */
export const IMG = { w: 1080, h: 720 } as const;
const PX = IMG.w / SENSOR.w;
/** 円の中の点の数の上限。点ごとに反対側の点も使うので、実際はこの 2 倍になる */
const MAX_POINTS = 96;
const VERT = `#version 300 es
in vec2 p;out vec2 q;void main(){q=p*.5+.5;gl_Position=vec4(p,0,1);}`;
/** 層を 1 枚ぼかす。rc は層の中心と大きさ、r はぼけの半径（符号はピントのずれ）、n は点の数 */
const EXPOSE = `#version 300 es
precision highp float;in vec2 q;layout(location=0) out vec4 oL;layout(location=1) out vec4 oR;
uniform sampler2D t;uniform vec2 sz;uniform vec4 rc;uniform float r,lod;uniform int n;
void main(){vec2 p=(q-.5)*sz;vec4 a=vec4(0),b=vec4(0);float m=float(n);
for(int i=0;i<${MAX_POINTS};i++){if(i>=n)break;float g=float(i)*2.399963;vec2 h=sqrt((float(i)+.5)/m)*vec2(cos(g),sin(g));
for(int k=0;k<2;k++){vec2 u=(p+h*r-rc.xy)/rc.zw+.5;vec4 c=vec4(0);
if(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.)c=textureLod(t,vec2(u.x,1.-u.y),lod);
if(h.x<0.)a+=c;else b+=c;h=-h;}}
oL=a/m;oR=b/m;}`;
/** 2 枚の像に色を付けて足し、ノイズを加えて画面の明るさに直す */
const SHOW = `#version 300 es
precision highp float;in vec2 q;out vec4 o;uniform sampler2D L,R;uniform vec3 cl,cr;uniform float gain,noise,seed,mono,off;uniform vec4 crop;
float h(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031+seed);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float g(vec2 p){return h(p)+h(p+17.3)+h(p+41.7)-1.5;}
void main(){vec2 u=crop.xy+q*crop.zw,d=vec2(off,0);vec3 a=texture(L,u+d).rgb,b=texture(R,u-d).rgb,y=vec3(.2126,.7152,.0722);
if(mono>.5){a=vec3(dot(a,y));b=vec3(dot(b,y));}vec3 c=(a*cl+b*cr)*gain;
vec2 e=floor(gl_FragCoord.xy);c=max(c+noise*sqrt(max(c,vec3(.004)))*vec3(g(e),g(e+7.),g(e+13.)),0.);
o=vec4(mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)),1);}`;

const NONE: Vec3 = [0, 0, 0],
  HALVES: Vec3 = [0.5, 0.5, 0.5];
const COLORS: Record<Mode, readonly [Vec3, Vec3]> = {
  photo: [HALVES, HALVES],
  tint: [TINT.L, TINT.R],
  both: [TINT.L, TINT.R],
  left: [TINT.L, NONE],
  right: [NONE, TINT.R],
};

export interface ShowOptions {
  /** 明るさの倍率 */
  gain?: number;
  noise?: number;
  /** 写真の中の範囲（0〜1、左下から） */
  crop?: Vec4;
  /** ノイズの種 */
  seed?: number;
  /** 右側の像をずらす量 [mm] */
  shift?: number;
}
/** 写真の中の測る範囲 [mm] */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
  /** ずらして探す幅（片側） */
  search: number;
}

/** 使う uniform の場所を、名前ごとに 1 度だけ調べる */
const places = (gl: WebGL2RenderingContext, p: WebGLProgram) => {
  const got = new Map<string, WebGLUniformLocation | null>();
  return (name: string): WebGLUniformLocation | null => {
    if (!got.has(name)) got.set(name, gl.getUniformLocation(p, name));
    return got.get(name) ?? null;
  };
};

export class Blur {
  private readonly texs = new Map<HTMLCanvasElement, WebGLTexture>();
  private readonly fb: WebGLFramebuffer;
  private readonly half: readonly [WebGLTexture, WebGLTexture];
  private readonly ue: ReturnType<typeof places>;
  private readonly us: ReturnType<typeof places>;
  private readonly rand = mulberry32(7);

  private constructor(
    readonly cv: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    private readonly exposer: WebGLProgram,
    private readonly shower: WebGLProgram,
  ) {
    this.ue = places(gl, exposer);
    this.us = places(gl, shower);
    bindFullscreenTriangle(gl);
    this.half = [this.target(), this.target()];
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    this.half.forEach((t, i) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    });
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  }
  /** 使える WebGL2 がなければ断る（lib/gfx/gl.ts の isUnsupportedGL） */
  static async create(cv: HTMLCanvasElement): Promise<Blur> {
    const gl = getGL2(cv, { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
      throw new Error('float');
    const ps = [EXPOSE, SHOW].map((f) => startProgram(gl, VERT, f, 'p'));
    for (const p of ps) await programReady(gl, p);
    return new Blur(cv, gl, ps[0], ps[1]);
  }

  private clampEdge(min: number): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  private target(): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, IMG.w, IMG.h);
    this.clampEdge(gl.LINEAR);
    return t;
  }
  private bind({ tex }: Layer): void {
    const { gl } = this,
      had = this.texs.get(tex);
    if (had) {
      gl.bindTexture(gl.TEXTURE_2D, had);
      return;
    }
    const t = gl.createTexture();
    this.texs.set(tex, t);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, premultiplied(tex));
    gl.generateMipmap(gl.TEXTURE_2D);
    this.clampEdge(gl.LINEAR_MIPMAP_LINEAR);
  }
  /** 送った写真を GPU から消す。場面か昼夜を替えるときに呼ぶ */
  release(): void {
    for (const t of this.texs.values()) this.gl.deleteTexture(t);
    this.texs.clear();
  }

  /** 左右の像を作る。layers は奥から手前の順。area を渡すと、その範囲（像の画素、左下から）だけを描く */
  expose(layers: readonly Layer[], { s, N }: Shot, area: Vec4 = [0, 0, IMG.w, IMG.h]): void {
    const { gl, ue } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, IMG.w, IMG.h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(...area);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.exposer);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(ue('sz'), SENSOR.w, SENSOR.h);
    gl.activeTexture(gl.TEXTURE0);
    for (const l of layers) {
      const v = imageAt(l.u),
        r = ((pupil(N) / 2) * (v - s)) / v,
        px = l.tex.width / l.w,
        box = reach(l, Math.abs(r), area);
      if (!box) continue;
      this.bind(l);
      /* 点の数は、点の間隔が元の写真の 1 画素になるまで増やす。上限で足りない分は、縮めた写真を使ってなめらかにつなぐ */
      const n = Math.min(MAX_POINTS, Math.max(12, Math.ceil((r * px) ** 2 * (Math.PI / 2)))),
        gap = Math.abs(r) * Math.sqrt(Math.PI / (2 * n)) * px;
      gl.scissor(...box);
      gl.uniform4f(ue('rc'), l.x, l.y, l.w, l.h);
      gl.uniform1f(ue('r'), r);
      gl.uniform1i(ue('n'), n);
      gl.uniform1f(ue('lod'), Math.log2(Math.max(1, px / PX, gap * 1.15)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** 直前の expose を、大きさ w × h の cv に出す。次の描画までに写し取る */
  show(mode: Mode, w: number, h: number, o: ShowOptions = {}): HTMLCanvasElement {
    const { gl, us, cv } = this,
      [cl, cr] = COLORS[mode];
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.shower);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.half[1]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.half[0]);
    gl.uniform1i(us('L'), 0);
    gl.uniform1i(us('R'), 1);
    gl.uniform3f(us('cl'), ...cl);
    gl.uniform3f(us('cr'), ...cr);
    gl.uniform1f(us('mono'), mode === 'photo' || mode === 'tint' ? 0 : 1);
    gl.uniform1f(us('off'), (o.shift ?? 0) / 2 / SENSOR.w);
    gl.uniform1f(us('gain'), o.gain ?? 1);
    gl.uniform1f(us('noise'), o.noise ?? 0);
    gl.uniform1f(us('seed'), o.seed ?? 0);
    gl.uniform4f(us('crop'), ...(o.crop ?? ([0, 0, 1, 1] as const)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return cv;
  }

  /** 範囲 a だけを写して信号にする。noise は 1 画素のノイズ（明るさ 1 のとき） */
  measure(layers: readonly Layer[], shot: Shot, a: Area, noise: number): Sample {
    const { gl } = this,
      m = Math.round(a.search * PX),
      n = Math.round(a.w * PX),
      rows = Math.max(4, Math.round(a.h * PX)),
      cols = n + 2 * m,
      from = (v: number, full: number, size: number) => Math.min(full - size, Math.max(0, Math.round(v - size / 2))),
      /* 探す幅が写真の外へ出ても、測る範囲の中央は動かさない。外の列は信号から外す */
      x0 = Math.round((a.x / SENSOR.w + 0.5) * IMG.w - cols / 2),
      y0 = from((a.y / SENSOR.h + 0.5) * IMG.h, IMG.h, rows);
    this.expose(layers, shot, [x0, y0, cols, rows]);
    const rgba = new Float32Array(cols * rows * 4),
      gray = [0, 1].map((i) => {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
        gl.readPixels(x0, y0, cols, rows, gl.RGBA, gl.FLOAT, rgba);
        return Float32Array.from(
          { length: cols * rows },
          (_, j) => 0.2126 * rgba[4 * j] + 0.7152 * rgba[4 * j + 1] + 0.0722 * rgba[4 * j + 2],
        );
      });
    return signal(
      gray[0],
      gray[1],
      { cols, rows, n, m, lo: Math.max(0, -x0), hi: Math.min(cols, IMG.w - x0) },
      noise,
      this.rand,
    );
  }
}

/** 明るさに透明度を掛けた画像。sRGB の値のまま掛けると半透明の縁が暗くなるので、光の量に直して掛ける */
function premultiplied(cv: HTMLCanvasElement): ImageData {
  const c = cv.getContext('2d');
  if (!c) throw new Error('2d');
  const im = c.getImageData(0, 0, cv.width, cv.height),
    d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 255) continue;
    for (let k = i; k < i + 3; k++) d[k] = linearToSrgb((srgbToLinear(d[k] / 255) * a) / 255) * 255;
  }
  return im;
}

/** 層がぼけの半径 r だけ広がって届く範囲と area の重なり。重ならなければ null */
function reach(l: Layer, r: number, [ax, ay, aw, ah]: Vec4): Vec4 | null {
  const at = (v: number, size: number) => (v + size / 2) * PX,
    x0 = Math.max(ax, Math.floor(at(l.x - l.w / 2 - r, SENSOR.w)) - 1),
    y0 = Math.max(ay, Math.floor(at(l.y - l.h / 2 - r, SENSOR.h)) - 1),
    x1 = Math.min(ax + aw, Math.ceil(at(l.x + l.w / 2 + r, SENSOR.w)) + 1),
    y1 = Math.min(ay + ah, Math.ceil(at(l.y + l.h / 2 + r, SENSOR.h)) + 1);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

export interface Grid {
  cols: number;
  rows: number;
  /** 測る範囲の列の数と、その両側に付く列の数 */
  n: number;
  m: number;
  /** 写真の中にある列は lo 以上 hi 未満 */
  lo: number;
  hi: number;
}
/** 左右の像の明るさ（行ごとに並べた画素）から、ピント合わせに使う信号を作る。明るさは平均が 1 になるよう割っておく */
export function signal(
  l: Float32Array,
  r: Float32Array,
  { cols, rows, n, m, lo, hi }: Grid,
  noise: number,
  rand: () => number,
): Sample {
  let mean = 0;
  for (let i = 0; i < l.length; i++) if (i % cols >= lo && i % cols < hi) mean += (l[i] + r[i]) / 2;
  mean = Math.max(1e-3, mean / (rows * (hi - lo)));
  /* ノイズは明るさの平方根に比例する */
  const px = noise / Math.sqrt(mean),
    line = px / Math.sqrt(rows),
    gauss = (): number => {
      let a = 0;
      for (let i = 0; i < 6; i++) a += rand();
      return (a - 3) * Math.SQRT2;
    },
    column = (y: Float32Array): Float32Array => {
      const o = new Float32Array(cols);
      for (let i = 0; i < y.length; i++) o[i % cols] += y[i];
      for (let x = 0; x < cols; x++) o[x] = x < lo || x >= hi ? Number.NaN : o[x] / rows / mean + gauss() * line;
      return o;
    };
  const L = column(l),
    R = column(r);
  /* 明暗差。2 画素離れた明るさの差の 2 乗を、縦と横の両方で平均する */
  const at = (i: number): number => (l[i] + r[i]) / 2 / mean;
  let sum = 0,
    count = 0;
  for (let y = 0; y + 2 < rows; y++)
    for (let x = m; x < m + n; x++) {
      const i = y * cols + x,
        a = at(i);
      sum += (at(i + 2) - a) ** 2 + (at(i + 2 * cols) - a) ** 2;
      count++;
    }
  const contrast = Math.max(0, sum / count + (gauss() * 2 * px * px) / Math.sqrt(count));
  return { L, R, n, m, pitch: 1 / PX, noise: line, contrast, mean };
}

/** 1 画素のノイズ。光の量の平方根に反比例し、12 EV・F1.4 で 0.12 % になる */
export const noiseOf = (ev: number, N: number): number => 0.0012 * (N / 1.4) * 2 ** ((12 - ev) / 2);
