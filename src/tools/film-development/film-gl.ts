/** フィルム・印画紙・粒を WebGL2 で描く */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { edgeMarks, grainAtlas } from './atlas';
import type { Film } from './process';
import { FILL_VERT, GEL_FRAG, GRAIN_FRAG, GRAIN_VERT, GRID, HALF, LAYERS, MARGIN, PHOTO_FRAG, TONES } from './shaders';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 見ている中心と幅 [µm] */
export interface Look {
  x: number;
  y: number;
  w: number;
}
/** 写真の中央値を、測光の基準に合わせる [段] */
const METER = -0.15;
/** 1 px がこの長さ [µm] より細かくなると、写真から粒の絵へ替え始める。FULL_UM で替わり終える */
const START_UM = 0.6,
  FULL_UM = 0.38;
/** 写真の明るさを調べる目の数 */
const NX = 192,
  NY = 128;

/** uniform を名前で引くプログラム */
class Program {
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private readonly gl: WebGL2RenderingContext,
    readonly p: WebGLProgram,
  ) {}
  use(): void {
    this.gl.useProgram(this.p);
  }
  set(name: string, ...v: number[]): void {
    const { gl } = this,
      at = this.loc(name);
    if (v.length === 1) gl.uniform1f(at, v[0]);
    else if (v.length === 2) gl.uniform2fv(at, v);
    else if (v.length === 3) gl.uniform3fv(at, v);
    else gl.uniform4fv(at, v);
  }
  loc(name: string): WebGLUniformLocation | null {
    let l = this.at.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.p, name);
      this.at.set(name, l);
    }
    return l;
  }
}
interface Parts {
  photo: Program;
  gel: Program;
  grain: Program;
  fill: WebGLVertexArrayObject;
  empty: WebGLVertexArrayObject;
  tex: { photo: WebGLTexture; edge: WebGLTexture; atlas: WebGLTexture };
}

export class FilmGL {
  private readonly gl: WebGL2RenderingContext;
  private parts: Parts | null = null;
  private dpr = 1;
  private stops = new Float32Array(NX * NY);

  constructor(private readonly cv: HTMLCanvasElement) {
    this.gl = getGL2(cv, { alpha: true, premultipliedAlpha: true, antialias: false });
  }
  /** シェーダと写真を用意する。終わるまで draw は何も描かない */
  async prepare(url: string): Promise<void> {
    const { gl } = this,
      im = new Image();
    im.src = url;
    const progs = [
      [FILL_VERT, PHOTO_FRAG],
      [FILL_VERT, GEL_FRAG],
      [GRAIN_VERT, GRAIN_FRAG],
    ].map(([v, f]) => startProgram(gl, v, f));
    await Promise.all([im.decode(), ...progs.map((p) => programReady(gl, p))]);
    this.stops = measure(im);
    const [photo, gel, grain] = progs.map((p) => new Program(gl, p));
    this.parts = {
      photo,
      gel,
      grain,
      fill: createFullscreenTriangle(gl).vao,
      empty: gl.createVertexArray(),
      tex: { photo: this.texture(im), edge: this.texture(edgeMarks(), true), atlas: this.texture(grainAtlas()) },
    };
  }
  get ready(): boolean {
    return this.parts !== null;
  }
  private texture(src: TexImageSource, repeat = false): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /** 大きさ [CSS の px] を合わせて消す */
  begin(w: number, h: number): void {
    const { gl } = this;
    this.dpr = pixelRatio(2);
    resizeCanvas(this.cv, w, h, this.dpr);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** at の場所に、写真から粒までを倍率に応じてつなげて描く。round なら丸い窓にする */
  draw(at: Rect, look: Look, film: Film, round = false): void {
    const { gl, dpr, parts } = this;
    if (!parts) return;
    const w = Math.round(at.w * dpr),
      h = Math.round(at.h * dpr),
      box = [Math.round(at.x * dpr), this.cv.height - Math.round(at.y * dpr) - h, w, h] as const,
      um = look.w / w,
      fade = clamp((START_UM - um * dpr) / (START_UM - FULL_UM), 0, 1);
    gl.viewport(...box);
    gl.scissor(...box);
    const begin = (p: Program): void => {
      p.use();
      p.set('uAt', ...box);
      p.set('uLook', look.x, look.y, um);
      p.set('uRound', round ? w / 2 : 0);
      p.set('uFade', fade);
    };
    gl.bindVertexArray(parts.fill);
    if (fade > 0) {
      begin(parts.gel);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      begin(parts.grain);
      this.film(parts.grain, film, um);
      this.bind(parts.grain, 'uAtlas', 1, parts.tex.atlas);
      const half = { x: (um * w) / 2 + 1, y: (um * h) / 2 + 1 },
        nx = Math.ceil((2 * half.x) / GRID) + 2,
        ny = Math.ceil((2 * half.y) / GRID) + 2;
      gl.uniform4i(
        parts.grain.loc('uCells'),
        Math.floor((look.x - half.x) / GRID) - 1,
        Math.floor((look.y - half.y) / GRID) - 1,
        nx,
        ny,
      );
      gl.bindVertexArray(parts.empty);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nx * ny * LAYERS);
      gl.bindVertexArray(parts.fill);
    }
    if (fade < 1) {
      begin(parts.photo);
      this.film(parts.photo, film, um);
      this.bind(parts.photo, 'uEdge', 1, parts.tex.edge);
      const side = HALF.x + MARGIN;
      parts.photo.set('uSplit', film.print > 0 ? side * (2 * film.print - 1) : -1e9);
      parts.photo.set('uStain', film.stain);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }
  private film(p: Program, f: Film, um: number): void {
    this.bind(p, 'uPhoto', 0, this.parts?.tex.photo);
    p.set('uMeter', METER);
    p.set('uLod', Math.max(0, Math.log2((um * 1536) / (2 * HALF.x))));
    p.set('uEv', f.ev);
    p.set('uShot', f.shot);
    p.set('uDev', f.dev);
    p.set('uLeak', f.leak);
    p.set('uHalide', f.halide);
  }
  private bind(p: Program, name: string, unit: number, t: WebGLTexture | undefined): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t ?? null);
    gl.uniform1i(p.loc(name), unit);
  }
  /** 写真の上の点の明るさ（基準の明るさからの段） */
  stopsAt(x: number, y: number): number {
    const i = clamp(Math.floor((x / HALF.x + 1) * (NX / 2)), 0, NX - 1),
      j = clamp(Math.floor((y / HALF.y + 1) * (NY / 2)), 0, NY - 1);
    return this.stops[j * NX + i];
  }
}

function measure(im: HTMLImageElement): Float32Array<ArrayBuffer> {
  const cv = document.createElement('canvas');
  cv.width = NX;
  cv.height = NY;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2d');
  g.drawImage(im, 0, 0, NX, NY);
  const d = g.getImageData(0, 0, NX, NY).data;
  return Float32Array.from({ length: NX * NY }, (_, i) => (d[i * 4] / 255) * TONES.range + TONES.low + METER);
}
