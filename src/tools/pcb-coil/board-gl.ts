/** 基板の図の描画（WebGL2）。形か向きが変わったときだけ描き直し、電流の粒は毎フレーム上から重ねる */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { onContextLoss } from '@lib/gfx/context-loss';
import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import type { Board, Cam } from './board';
import { FINISH, HEAD, TAIL, VERT } from './board-shader';

/** 粒の間隔と半径・進む速さ（図の単位。1 秒に進む長さ） */
const DOT_GAP = 14,
  DOT_R = 1.35,
  DOT_MAX = 2.3,
  DOT_V = 10;
/** 描く配線の幅の半分の下限（図の単位） */
const TRACE_MIN = 0.4;
/** 動かしている間は粗く、止まってからこの時間 [ms] の後に細かく描く */
const SETTLE = 120;

export class BoardView {
  private gl: WebGL2RenderingContext;
  private main: WebGLProgram;
  private fin: WebGLProgram;
  private fb: WebGLFramebuffer;
  private tex: WebGLTexture[] = [];
  private loc = new Map<string, WebGLUniformLocation | null>();
  private ready = false;
  private dead = false;
  private seen = false;
  private cur = false;
  private scene: { b: Board; c: Cam } | null = null;
  private key = '';
  private time = 0;
  private fine: ReturnType<typeof setTimeout> | undefined;
  private loop = frameLoop(
    (dt) => {
      this.time += dt;
      this.finish();
      return this.moving();
    },
    { maxDt: 0.1 },
  );

  /**
   * WebGL2 を使えなければ例外を投げる。look は図ごとの描き方（render を定義する GLSL）、vw は図の横の長さ（図の単位）。
   * on.ready は初めて描いたとき、on.fail はシェーダを使えないか文脈を失って、もう描けないときに 1 回だけ呼ぶ
   */
  constructor(
    private cv: HTMLCanvasElement,
    look: string,
    private vw: number,
    on: { ready: () => void; fail: () => void },
  ) {
    const gl = getGL2(cv, { alpha: true, premultipliedAlpha: true, antialias: false });
    this.gl = gl;
    createFullscreenTriangle(gl);
    this.main = startProgram(gl, VERT, HEAD + look + TAIL, 'p');
    this.fin = startProgram(gl, VERT, FINISH, 'p');
    this.fb = gl.createFramebuffer();
    const fail = () => {
      if (this.dead) return;
      this.dead = true;
      this.ready = false;
      clearTimeout(this.fine);
      this.loop.cancel();
      on.fail();
    };
    onContextLoss(cv, { lost: fail });
    Promise.all([programReady(gl, this.main), programReady(gl, this.fin)]).then(
      () => {
        if (this.dead) return;
        this.ready = true;
        this.render();
        on.ready();
      },
      (e) => {
        console.warn(e);
        fail();
      },
    );
    new ResizeObserver(() => this.render()).observe(cv);
    new IntersectionObserver((es) => {
      this.seen = es[es.length - 1].isIntersecting;
      if (this.moving()) this.loop.resume();
    }).observe(cv);
    RM.addEventListener('change', () => this.current(this.cur));
  }

  draw(b: Board, c: Cam): void {
    /* 周波数や銅箔の厚さを変えても形は変わらない。同じ絵を粗く描き直してちらつかせない */
    const key = JSON.stringify([b, c]);
    if (key === this.key) return;
    this.key = key;
    this.scene = { b, c };
    this.render(true);
  }
  current(on: boolean): void {
    this.cur = on;
    if (this.moving()) this.loop.resume();
    this.finish();
  }
  private moving(): boolean {
    return this.cur && this.seen && this.ready && !RM.matches;
  }
  private at(p: WebGLProgram, n: string): WebGLUniformLocation | null {
    const k = (p === this.main ? 'm' : 'f') + n;
    let l = this.loc.get(k);
    if (l === undefined) {
      l = this.gl.getUniformLocation(p, n);
      this.loc.set(k, l);
    }
    return l;
  }

  private render(rough = false): void {
    const { gl, cv, scene } = this,
      w = cv.clientWidth,
      h = cv.clientHeight;
    if (!this.ready || !scene || !w || !h) return;
    clearTimeout(this.fine);
    if (rough) this.fine = setTimeout(() => this.render(), SETTLE);
    if (resizeCanvas(cv, w, h, pixelRatio(2)) || !this.tex.length) {
      for (const t of this.tex) gl.deleteTexture(t);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      this.tex = [0, 1].map((i) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, cv.width, cv.height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
        return t;
      });
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
    const { b, c } = scene,
      m = this.main,
      f1 = (n: string, v: number) => gl.uniform1f(this.at(m, n), v),
      pad = (a: number[], n: number) => new Float32Array(n).map((_, i) => a[i] ?? 0),
      /* 図の単位 → 画素 */
      px = cv.width / this.vw;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.useProgram(m);
    f1('uK', b.k);
    f1('uN', b.n);
    f1('uA0', b.a0);
    f1('uP', b.p);
    /* 細い配線は、画素の間に落ちて途切れない太さで描く */
    f1('uHw', Math.max(b.hw, Math.min(TRACE_MIN / c.sc, b.p * 0.3)));
    f1('uLen', b.len);
    f1('uVr', b.viaR);
    f1('uTr', b.termR);
    f1('uHc', b.hc);
    f1('uB', b.half);
    f1('uFilm', b.film);
    f1('uBot', b.bottom);
    f1('uMid', c.mid);
    f1('uSc', c.sc * px);
    f1('uDotR', this.dotR(b, c));
    f1('uDotP', DOT_GAP / c.sc);
    gl.uniform1i(this.at(m, 'uNL'), b.nl);
    gl.uniform1i(this.at(m, 'uNV'), b.via.length);
    gl.uniform1i(this.at(m, 'uAA'), rough ? 1 : 4);
    gl.uniform4fv(this.at(m, 'uM'), pad(b.mat, 24));
    gl.uniform2fv(this.at(m, 'uFl'), pad(b.flow, 12));
    gl.uniform4fv(this.at(m, 'uLk'), pad(b.link, 48));
    gl.uniform1fv(this.at(m, 'uLs'), pad(b.linkS, 12));
    gl.uniform4fv(this.at(m, 'uVia'), pad(b.via.flat(), 20));
    gl.uniform3fv(this.at(m, 'uTm'), pad(b.term.flat(), 6));
    gl.uniform1fv(this.at(m, 'uZ'), pad(b.z, 6));
    gl.uniform1fv(this.at(m, 'uTh'), pad(b.th, 6));
    gl.uniform4f(this.at(m, 'uCam'), c.ca, c.sa, c.ce, c.se);
    gl.uniform2f(this.at(m, 'uRes'), cv.width, cv.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.finish();
    if (this.moving()) this.loop.resume();
  }

  /** 粒の半径: 配線より少し細く、細い配線でも見える大きさ */
  private dotR(b: Board, c: Cam): number {
    return Math.max(DOT_R / c.sc, Math.min(b.hw * 0.62, DOT_MAX / c.sc));
  }

  /** 描いておいた絵に電流の粒を重ねて画面へ出す */
  private finish(): void {
    const { gl, cv, scene, fin } = this;
    if (!this.ready || !scene || !this.tex.length) return;
    const { b, c } = scene;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.useProgram(fin);
    gl.uniform1i(this.at(fin, 'uCol'), 0);
    gl.uniform1i(this.at(fin, 'uFlow'), 1);
    gl.uniform1f(this.at(fin, 'uT'), (this.time * DOT_V) / DOT_GAP);
    gl.uniform1f(this.at(fin, 'uDotP'), DOT_GAP / c.sc);
    gl.uniform1f(this.at(fin, 'uDotR'), this.dotR(b, c));
    gl.uniform1f(this.at(fin, 'uPx'), this.vw / cv.width / c.sc);
    gl.uniform1f(this.at(fin, 'uCur'), this.cur ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
