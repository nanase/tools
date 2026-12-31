/** 立体図を WebGL2 で描く。影・ガラスと鏡の映り込み・断面・半透明を扱う。長さは mm */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { look, type M4, norm, ortho, type P3 } from '@lib/gfx/solid';
import { type Cam, mul, scale } from './matrix';
import { FRAG, SHADOW_FRAG, SHADOW_VERT, VERT } from './shader';
import { MATS, type Mat } from './surface';

/** 塗り方。番号はシェーダの定数と同じ */
export const KIND = { plain: 0, shell: 1, screen: 2, light: 3, desk: 4, board: 5, ball: 6 } as const;
export interface Look {
  readonly color?: P3;
  readonly metal?: number;
  readonly rough?: number;
  readonly kind?: keyof typeof KIND;
  readonly alpha?: number;
  /** この x より右を切る（部品の座標） */
  readonly cut?: number;
  /** 前にある物に隠さずに描く */
  readonly over?: boolean;
  /** 影を落とさない */
  readonly bare?: boolean;
}
interface Item {
  readonly part: string;
  readonly m: M4;
  readonly look: Look;
}
export interface Shot {
  readonly cam: Cam;
  /** 影を計算する範囲の中心と、半分の幅 */
  readonly focus: P3;
  readonly reach: number;
  readonly mat: Mat;
  /** 面の範囲（中心と半分の大きさ） */
  readonly pad: readonly [number, number, number, number];
  /** センサの真下の位置 [x, z] と、もれる赤い光の強さ */
  readonly glow: readonly [number, number];
  readonly red: number;
  /** 動かせる範囲の点線を描くか */
  readonly line: boolean;
  /** 端に着いた合図（0〜1） */
  readonly hit: number;
}

/** 影の絵の大きさ [px]。shader.ts の sunlight と同じ */
const SHADOW = 2048;
/** 光の向きと、影を写す視点までの距離・奥行き */
const SUN = norm([-0.55, 1, 0.12]);
const SUN_FAR = 900;
const SUN_DEPTH = [200, 1300] as const;
const FLIP = scale(1, -1, 1);
/** 頂点は位置と法線の 6 つの数 */
const STRIDE = 24;

interface Part {
  readonly vao: WebGLVertexArrayObject;
  readonly buf: WebGLBuffer;
  n: number;
}
type Uniforms = (name: string) => WebGLUniformLocation | null;
export type Picture = 'pic' | 'trail';

export class Painter {
  private readonly parts = new Map<string, Part>();
  /** reshape で最後に作ったときの条件 */
  private readonly keys = new Map<string, string>();
  private readonly shadow: WebGLTexture;
  private readonly shadowTo: WebGLFramebuffer;
  private readonly pics: Readonly<Record<Picture, WebGLTexture>>;
  private items: Item[] = [];

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext,
    private readonly main: WebGLProgram,
    private readonly depth: WebGLProgram,
    shapes: Readonly<Record<string, readonly number[]>>,
  ) {
    this.shadow = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadow);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    this.wrap(gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowTo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.pics = { pic: this.blank(), trail: this.blank() };
    for (const [name, v] of Object.entries(shapes)) this.shape(name, v);
  }
  /** WebGL2 が使えなければ失敗する */
  static async make(canvas: HTMLCanvasElement, shapes: Readonly<Record<string, readonly number[]>>): Promise<Painter> {
    const gl = getGL2(canvas, { antialias: true, alpha: false }),
      main = startProgram(gl, VERT, FRAG, 'pos'),
      depth = startProgram(gl, SHADOW_VERT, SHADOW_FRAG, 'pos');
    await Promise.all([programReady(gl, main), programReady(gl, depth)]);
    return new Painter(canvas, gl, main, depth, shapes);
  }

  private wrap(min: number): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  private blank(): WebGLTexture {
    const { gl } = this,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.wrap(gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  /** 条件 key が前と変わったときだけ、形を作って差し替える */
  reshape(name: string, key: string, make: () => readonly number[]): void {
    if (this.keys.get(name) === key) return;
    this.shape(name, make());
    this.keys.set(name, key);
  }
  /** 形を入れるか、差し替える */
  shape(name: string, v: readonly number[]): void {
    const { gl } = this;
    this.keys.delete(name);
    let p = this.parts.get(name);
    if (!p) {
      p = { vao: gl.createVertexArray(), buf: gl.createBuffer(), n: 0 };
      this.parts.set(name, p);
      gl.bindVertexArray(p.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, p.buf);
      for (const [at, off] of [
        [0, 0],
        [gl.getAttribLocation(this.main, 'nor'), STRIDE / 2],
      ]) {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 3, gl.FLOAT, false, STRIDE, off);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, p.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    p.n = v.length / 6;
  }
  /** ディスプレイの画面か、面の上の線の絵を替える */
  paint(which: Picture, src: HTMLCanvasElement): void {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.pics[which]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  /** 次に描く部品を足す */
  add(part: string, m: M4, look: Look = {}): void {
    this.items.push({ part, m, look });
  }

  private readonly found = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private uniforms(p: WebGLProgram): Uniforms {
    const { gl, found } = this,
      list = found.get(p) ?? new Map<string, WebGLUniformLocation | null>();
    found.set(p, list);
    return (name) => {
      let at = list.get(name);
      if (at === undefined) {
        at = gl.getUniformLocation(p, name);
        list.set(name, at);
      }
      return at;
    };
  }
  private draw(u: Uniforms, { part, look: o }: Item, m: M4): void {
    const { gl } = this,
      p = this.parts.get(part);
    if (!p) return;
    gl.uniformMatrix4fv(u('uModel'), false, m);
    gl.uniform1f(u('uCut'), o.cut ?? 1e6);
    gl.uniform3f(u('uColor'), ...(o.color ?? [0.5, 0.5, 0.5]));
    gl.uniform1f(u('uMetal'), o.metal ?? 0);
    gl.uniform1f(u('uRough'), o.rough ?? 0.45);
    gl.uniform1f(u('uAlpha'), o.alpha ?? 1);
    gl.uniform1i(u('uKind'), KIND[o.kind ?? 'plain']);
    gl.bindVertexArray(p.vao);
    gl.drawArrays(gl.TRIANGLES, 0, p.n);
  }

  /** 足した部品を描く */
  render(s: Shot): void {
    const { gl, items, canvas } = this,
      u = this.uniforms(this.main),
      [near, far] = SUN_DEPTH,
      f = s.focus,
      eye: P3 = [f[0] + SUN[0] * SUN_FAR, f[1] + SUN[1] * SUN_FAR, f[2] + SUN[2] * SUN_FAR],
      sun = mul(ortho(s.reach, s.reach, near, far), look(eye, f)),
      clear = (i: Item): boolean => (i.look.alpha ?? 1) < 1,
      desk = items.filter((i) => i.look.kind === 'desk'),
      light = items.filter((i) => i.look.kind === 'light'),
      body = items.filter((i) => i.look.kind !== 'desk' && i.look.kind !== 'light'),
      solid = body.filter((i) => !clear(i));
    this.items = [];
    resizeCanvas(canvas, canvas.clientWidth, canvas.clientHeight, pixelRatio(2));
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    this.castShadows(sun, body);

    gl.viewport(0, 0, canvas.width, canvas.height);
    if (s.mat === 'mirror') gl.clearColor(0.5, 0.54, 0.57, 1);
    else gl.clearColor(0.42, 0.31, 0.235, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.main);
    gl.uniformMatrix4fv(u('uView'), false, s.cam.view);
    gl.uniformMatrix4fv(u('uSunView'), false, sun);
    gl.uniform3f(u('uEye'), ...s.cam.eye);
    gl.uniform3f(u('uSun'), ...SUN);
    gl.uniform4f(u('uPad'), ...s.pad);
    gl.uniform2f(u('uGlow'), ...s.glow);
    gl.uniform1f(u('uRed'), s.red);
    gl.uniform1f(u('uLine'), s.line ? 1 : 0);
    gl.uniform1f(u('uHit'), s.hit);
    gl.uniform1i(u('uMat'), MATS.indexOf(s.mat));
    [['uPic', this.pics.pic] as const, ['uTrail', this.pics.trail] as const, ['uShadow', this.shadow] as const].forEach(
      ([name, tex], i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(u(name), i);
      },
    );
    gl.activeTexture(gl.TEXTURE0);

    const mirror = s.mat === 'glass' || s.mat === 'mirror';
    gl.uniform1i(u('uMirror'), mirror ? 1 : 0);
    if (mirror) {
      /* 裏返した絵を先に描き、その上に机を半透明で重ねる */
      gl.frontFace(gl.CW);
      for (const i of solid) this.draw(u, i, mul(FLIP, i.m));
      gl.frontFace(gl.CCW);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
    for (const i of desk) this.draw(u, i, i.m);
    gl.disable(gl.BLEND);
    for (const i of solid) this.draw(u, i, i.m);

    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (const i of light) {
      if (i.look.over) gl.disable(gl.DEPTH_TEST);
      this.draw(u, i, i.m);
      gl.enable(gl.DEPTH_TEST);
    }
    /* 半透明の部品は、裏の面・表の面の順に描く */
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);
    for (const i of body.filter(clear)) {
      gl.cullFace(gl.FRONT);
      this.draw(u, i, i.m);
      gl.cullFace(gl.BACK);
      this.draw(u, i, i.m);
    }
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  private castShadows(sun: M4, body: readonly Item[]): void {
    const { gl, depth } = this,
      u = this.uniforms(depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTo);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depth);
    gl.uniformMatrix4fv(u('uSunView'), false, sun);
    for (const i of body) if (!i.look.bare && (i.look.alpha ?? 1) > 0.6) this.draw(u, i, i.m);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
}
