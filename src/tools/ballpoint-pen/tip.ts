/** 先端の拡大図（WebGL2） */
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { INKS } from './ink';
import { drawSegment } from './ink-draw';
import { TIP_FRAG, TIP_VERT } from './tip-shader';
import type { TipView } from './tip-view';
import type { Dir, Stroke, Writing } from './writing';

/** 紙に貼る線の絵の画素数と、その範囲 [mm] */
const SIZE = 640,
  SPAN = 7;
const linear = (v: number): number => (v / 255) ** 2.2;

type Mat3 = readonly [number, number, number, number, number, number, number, number, number];

export class Tip {
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: WebGLProgram;
  private readonly spots = new Map<string, WebGLUniformLocation | null>();
  private readonly lines: CanvasRenderingContext2D | null;
  private spin: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  /** 描けるようになったか */
  ready = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    /* 書いていない間は描き直さないので、描いた絵を残す */
    const gl = getGL2(canvas, { antialias: false, alpha: false, preserveDrawingBuffer: true });
    this.gl = gl;
    this.prog = startProgram(gl, TIP_VERT, TIP_FRAG, 'a');
    bindFullscreenTriangle(gl);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const cv = document.createElement('canvas');
    cv.width = cv.height = SIZE;
    this.lines = cv.getContext('2d');
  }

  async load(): Promise<void> {
    await programReady(this.gl, this.prog);
    this.ready = true;
  }

  /** 進む向き dir へ角度 a だけボールを転がす */
  roll([dx, dy]: Dir, a: number): void {
    const x = dy,
      z = -dx,
      c = Math.cos(a),
      s = Math.sin(a),
      t = 1 - c,
      m: Mat3 = [t * x * x + c, -s * z, t * x * z, s * z, c, -s * x, t * x * z, s * x, t * z * z + c],
      r = this.spin,
      at = (i: number, j: number): number => m[i * 3] * r[j] + m[i * 3 + 1] * r[3 + j] + m[i * 3 + 2] * r[6 + j];
    this.spin = [at(0, 0), at(0, 1), at(0, 2), at(1, 0), at(1, 1), at(1, 2), at(2, 0), at(2, 1), at(2, 2)];
  }

  /** 紙の (x, y) のまわりの線を、紙に貼る絵へ描く */
  private trace(strokes: readonly Stroke[], x: number, y: number): void {
    const c = this.lines;
    if (!c) return;
    const half = SPAN / 2,
      far = half + 0.4;
    c.clearRect(0, 0, SIZE, SIZE);
    for (const { ink, dots } of strokes) {
      const color = `rgb(${INKS[ink].rgb.join(' ')})`;
      for (let i = dots.length - 1; i > 0; i--) {
        const a = dots[i - 1],
          b = dots[i];
        if (Math.abs(b.x - x) > far && Math.abs(a.x - x) > far) continue;
        if (Math.abs(b.y - y) > far && Math.abs(a.y - y) > far) continue;
        drawSegment(c, a, b, SIZE / SPAN, x - half, y - half, color);
      }
    }
  }

  /** sharp は CSS の 1 px あたりの画素、blur は流れる長さ [mm] */
  draw(w: Writing, strokes: readonly Stroke[], view: TipView, sharp: number, blur: number): void {
    if (!this.ready || !this.lines) return;
    const { gl, canvas } = this,
      { rgb } = INKS[w.ink];
    this.trace(strokes, w.pos.x, w.pos.y);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(this.prog);
    /* 線の縁の色が黒ずまないよう、色に濃さを掛けて渡す。シェーダで割り戻す */
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.lines.canvas);
    const one = (name: string, v: number): void => gl.uniform1f(this.spot(name), v),
      two = (name: string, a: number, b: number): void => gl.uniform2f(this.spot(name), a, b);
    two('uRes', canvas.width, canvas.height);
    two('uPos', w.pos.x, w.pos.y);
    two('uDir', w.dir[0], w.dir[1]);
    two('uC', view.at[0], view.at[1]);
    one('uPx', view.px * sharp);
    one('uR', w.radius);
    one('uTilt', w.tilt);
    one('uRoll', view.roll);
    one('uBlur', blur);
    one('uAir', w.air);
    one('uBlob', w.blob);
    one('uWet', 1);
    one('uSpan', SPAN);
    one('uW', w.width / 2);
    gl.uniform3f(this.spot('uInk'), linear(rgb[0]), linear(rgb[1]), linear(rgb[2]));
    /* 列優先で渡すと転置、つまり逆回転になり、ボールに固定した座標が出る */
    gl.uniformMatrix3fv(this.spot('uBall'), false, this.spin);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private spot(name: string): WebGLUniformLocation | null {
    let u = this.spots.get(name);
    if (u === undefined) {
      u = this.gl.getUniformLocation(this.prog, name);
      this.spots.set(name, u);
    }
    return u;
  }
}
