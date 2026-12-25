/**
 * 露光の計算（WebGL2）。写真を像のずれのとおりに動かしながら光を足し込み、平均してぶれた写真にする。
 * 描く場所は 1 つの見えないキャンバスで、できた絵を 2D のキャンバスへ写す
 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Slide } from './slides';
import type { Area } from './subjects';

const VERT = `#version 300 es
out vec2 q;void main(){q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(q*2.-1.,0.,1.);}`;
/** 1 回に足し込む数 */
const N = 48;
/* 写真は sRGB のテクスチャで読むので、足し込むのは光の量になる */
const ADD = `#version 300 es
precision highp float;in vec2 q;out vec4 o;
uniform sampler2D base,mover,mask;uniform vec4 at[${N}];uniform int n;uniform vec4 area;uniform float glow;uniform bool go;
vec2 on(vec2 d){vec2 p=q+d;return area.xy+vec2(p.x,1.-p.y)*area.zw;}
void main(){vec3 s=vec3(0.);
 for(int i=0;i<n;i++){
  vec3 c=texture(base,on(at[i].xy)).rgb;
  if(go){vec2 u=on(at[i].zw);c=mix(c,texture(mover,u).rgb,texture(mask,u).r);}
  /* 白く飛んだ明かりは、実際には写真の白よりずっと明るい */
  float m=max(c.r,max(c.g,c.b));
  s+=c*(1.+glow*smoothstep(.55,1.,m));}
 o=vec4(s,float(n));}`;
const SHOW = `#version 300 es
precision highp float;out vec4 o;uniform sampler2D sum;
vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){vec4 s=texelFetch(sum,ivec2(gl_FragCoord.xy),0);vec3 c=s.rgb/max(1.,s.a);
 o=vec4(enc(min(c,1.)),1.);}`;

/** 像の位置（写真の幅・高さに対する割合）: 景色の x・y、動く被写体の x・y */
export type Spot = readonly [number, number, number, number];
/** 何をどの範囲で写すか */
export interface View {
  slide: Slide;
  /** 読んだ段の中で、写る範囲の左上と幅・高さ（段の全体を 1 とする） */
  area: readonly [x: number, y: number, w: number, h: number];
  glow: number;
}
/** 光を足し込む先 */
export interface Sum {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}
/** 段 crop の中での、範囲 a の位置。tall は縦の割合を横の何倍にするか */
export const areaIn = (crop: Area, a: Area, tall: number): View['area'] => [
  (a.x - crop.x) / crop.size,
  (a.y - crop.y) / crop.size,
  a.size / crop.size,
  (a.size * tall) / crop.size,
];

/** GPU に置いておく写真の数 */
const KEEP = 6;

export class Darkroom {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private programs: { add: WebGLProgram; show: WebGLProgram } | null = null;
  /** 使った順に並ぶ */
  private readonly kept = new Map<ImageBitmap, WebGLTexture>();

  /** WebGL2 か浮動小数点の描画が使えなければ例外を投げる */
  constructor() {
    this.gl = getGL2(this.canvas, { antialias: false, alpha: false, preserveDrawingBuffer: true }, { float: true });
    /* 16 ビットの描き先へ足し込むだけでも、この拡張が要る環境がある */
    this.gl.getExtension('EXT_float_blend');
  }
  async init(): Promise<void> {
    const { gl } = this,
      add = startProgram(gl, VERT, ADD),
      show = startProgram(gl, VERT, SHOW);
    await Promise.all([add, show].map((p) => programReady(gl, p)));
    gl.bindVertexArray(gl.createVertexArray());
    this.programs = { add, show };
  }
  get usable(): boolean {
    return !!this.programs;
  }
  /** 描くのをやめる（文脈を失ったとき） */
  drop(): void {
    this.programs = null;
    this.kept.clear();
  }

  /** rate なら、色ではなく混ぜる割合として読む（sRGB から光の量に直さない） */
  private texture(img: ImageBitmap, rate: boolean): WebGLTexture {
    const { gl, kept } = this,
      old = kept.get(img);
    if (old) {
      kept.delete(img);
      kept.set(img, old);
      return old;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(
      gl.TEXTURE_2D,
      Math.floor(Math.log2(Math.max(img.width, img.height))) + 1,
      rate ? gl.RGBA8 : gl.SRGB8_ALPHA8,
      img.width,
      img.height,
    );
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT],
      [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const [first] = kept;
    if (kept.size >= KEEP && first) {
      gl.deleteTexture(first[1]);
      kept.delete(first[0]);
    }
    kept.set(img, t);
    return t;
  }

  sheet(w: number, h: number): Sum {
    const { gl } = this,
      tex = gl.createTexture(),
      fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  }
  free(s: Sum): void {
    this.gl.deleteFramebuffer(s.fb);
    this.gl.deleteTexture(s.tex);
  }
  clear(s: Sum): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  /** 像の位置の並びの分だけ、光を足し込む */
  expose(s: Sum, { slide, area, glow }: View, spots: readonly Spot[]): void {
    if (!this.programs) return;
    const { gl } = this,
      p = this.programs.add,
      { base, mover = base, mask } = slide,
      tex = [this.texture(base, false), this.texture(mover, false), this.texture(mask ?? base, !!mask)],
      at = (k: string): WebGLUniformLocation | null => gl.getUniformLocation(p, k);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.viewport(0, 0, s.w, s.h);
    gl.useProgram(p);
    ['base', 'mover', 'mask'].forEach((k, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex[i]);
      gl.uniform1i(at(k), i);
    });
    gl.uniform4f(at('area'), ...area);
    gl.uniform1f(at('glow'), glow);
    gl.uniform1i(at('go'), slide.mover ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 0; i < spots.length; i += N) {
      const part = spots.slice(i, i + N);
      gl.uniform4fv(at('at'), part.flat());
      gl.uniform1i(at('n'), part.length);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
  }
  /** 足し込んだ光を平均し、2D のキャンバスへ写す */
  print(s: Sum, to: HTMLCanvasElement): void {
    if (!this.programs) return;
    const { gl, canvas: cv } = this,
      p = this.programs.show;
    if (cv.width < s.w || cv.height < s.h) {
      cv.width = Math.max(cv.width, s.w);
      cv.height = Math.max(cv.height, s.h);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, s.w, s.h);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.uniform1i(gl.getUniformLocation(p, 'sum'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (to.width !== s.w || to.height !== s.h) Object.assign(to, { width: s.w, height: s.h });
    to.getContext('2d')?.drawImage(cv, 0, cv.height - s.h, s.w, s.h, 0, 0, s.w, s.h);
  }
}
