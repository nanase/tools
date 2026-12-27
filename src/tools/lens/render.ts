/**
 * WebGL2 の描画: 浮動小数点のテクスチャ 2 枚を交互に使って光線の和をためていき、表示の画面に平均を出す。
 * 設定が変わったらやり直す。操作している間は解像度を下げ、止まったら全解像度で目標の本数までためる
 */

import { createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { ContextLostError, programReady, startProgram } from '@lib/gfx/gl-program';
import { perfNow } from '@lib/num/clock';
import { PLAZA } from './plaza';
import { DISPLAY_FRAG, LIT, traceFrag, VERT } from './shader';
import { placeholder, type Raw, type Sky } from './sky-tex';
import { worldData } from './world';

/** 天体の地図の uniform の名前（テクスチャの 1〜5 番） */
const SKY_TEX = ['uTexMoon', 'uTexJup', 'uTexSat', 'uTexRing', 'uTexMars'] as const;

/** レンズとピントで決まる値（変わったらやり直す） */
export interface LensU {
  ns: number;
  S: Float32Array;
  B: Float32Array;
  C: Float32Array;
  P: Float32Array;
  hmax: number;
  /** センサの z、射出瞳の面の z、正規化 1/(π r²)、回折の実効 F 値（0 は入れない） */
  opt: [number, number, number, number];
  /** 外接円の半径・羽根の枚数・cos(π/n) */
  stop: [number, number, number];
  mode: 0 | 1;
  ideal: [number, number, number, number];
  chrom: boolean;
}

/** 向きと描く範囲 */
export interface ViewU {
  view: [number, number, number, number];
  right: number[];
  up: number[];
  fwd: number[];
  eye: number[];
  /** 時間帯（0 昼・1 夕暮れ・2 夜） */
  tod: number;
}

interface Target {
  tex: WebGLTexture;
  fb: WebGLFramebuffer;
}

/** 全解像度でためる本数の目標と、操作中に下げる解像度の倍率 */
const GOAL = 2000,
  LOW = 0.5,
  IDLE_MS = 280;

type Prog = { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> };

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  /** 面の数ごとの追跡のシェーダ。null は準備中か、準備に失敗したもの */
  private progs = new Map<number, Prog | null>();
  /** 追跡のシェーダの準備に失敗した面の数と、その理由（作り直さない） */
  private failed = new Map<number, { e: unknown }>();
  /** いまのレンズが失敗しているものとして知らせ済みの失敗 */
  private told: { e: unknown } | null = null;
  private disp: Prog | null = null;
  private vao: WebGLVertexArrayObject;
  private tg: Target[] = [];
  private w = 0;
  private h = 0;
  private cur = 0;
  private lens: LensU | null = null;
  private vw: ViewU | null = null;
  private samples = 0;
  private spp = 1;
  private scale = 1;
  /** 画面が消えている（大きさが変わった直後）。最初の 1 枚をすぐ出す */
  private blank = true;
  private lastChange = -1e9;
  private raf = 0;
  private lastT = 0;
  private visible = true;
  /** 文脈を失った。失ったら描くのをやめる（戻ったあとの作り直しはしない） */
  private lost = false;
  /** 映像を 1 度でも出した */
  private drawn = false;
  /** 天体の地図（月・木星・土星・環）と明るさの倍率 */
  private skyTex: WebGLTexture[] = [];
  private skyK: Sky['k'] = [1, 1, 1, 1, 1];
  /** 表示の明るさ（2 の露出の乗） */
  private exposure = 1;
  /** ためた本数を知らせる */
  onProgress?: (spp: number, w: number, h: number, done: boolean) => void;
  /** シェーダの準備を待っているかを知らせる */
  onWait?: (on: boolean) => void;
  /** 表示用のシェーダを用意できなかった（映像を出せない） */
  onFail?: (e: unknown) => void;
  /** いまのレンズの追跡のシェーダが使えるかが変わったことを知らせる。使えないレンズでは映像を出せないが、ほかのレンズなら出せる */
  onLensFail?: (failed: boolean, e?: unknown) => void;
  /** 文脈を失った（準備の途中に失ったときも、準備の失敗ではなくこちらで知らせる）。drawn は、失う前に映像を 1 度でも出したか */
  onLost?: (drawn: boolean) => void;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = getGL2(
      canvas,
      { antialias: false, depth: false, alpha: false, premultipliedAlpha: false },
      { float: true },
    );
    this.gl = gl;
    this.vao = createFullscreenTriangle(gl).vao;
    this.setSky(placeholder());
    /* 場面の部品の数値（GLSL の World） */
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer());
    gl.bufferData(gl.UNIFORM_BUFFER, worldData(PLAZA), gl.STATIC_DRAW);
    this.program(
      DISPLAY_FRAG,
      ['uAcc', 'uSrc', 'uDst', 'uExp'],
      (pr) => {
        this.disp = pr;
      },
      (e) => this.onFail?.(e),
    );
    new IntersectionObserver((es) => {
      this.visible = es[es.length - 1].isIntersecting;
      if (this.visible) this.kick();
    }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.kick());
  }

  /** シェーダの準備を始める。終わったら渡して描き直す */
  private program(frag: string, names: string[], done: (pr: Prog) => void, fail: (e: unknown) => void): void {
    const gl = this.gl;
    const p = startProgram(gl, VERT, frag, 'aPos');
    programReady(gl, p).then(
      () => {
        const bi = gl.getUniformBlockIndex(p, 'World');
        if (bi !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, bi, 0);
        done({ p, u: new Map(names.map((n) => [n, gl.getUniformLocation(p, n)])) });
        this.kick();
      },
      (e) => (e instanceof ContextLostError ? this.lose() : fail(e)),
    );
  }

  /** 文脈を失った。描くのをやめ（更新も待ちの知らせも続けない）、知らせる */
  lose(): void {
    if (this.lost) return;
    this.lost = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.onLost?.(this.drawn);
  }

  /** 面の数に合う追跡のシェーダ。準備中は null（初めての面の数なら準備を始める） */
  private traceProg(ns: number): Prog | null {
    const pr = this.progs.get(ns);
    if (pr !== undefined) return pr;
    this.progs.set(ns, null);
    this.program(
      traceFrag(ns),
      [
        'uPrev',
        'uReset',
        'uS',
        'uB',
        'uC',
        'uP',
        'uHmax',
        'uOpt',
        'uStop',
        'uView',
        'uRes',
        'uBase',
        'uSpp',
        'uRight',
        'uUp',
        'uFwd',
        'uEye',
        'uMode',
        'uIdeal',
        'uChrom',
        'uTod',
        ...SKY_TEX,
        'uTexK',
        'uTexKM',
      ],
      (next) => this.progs.set(ns, next),
      (e) => {
        this.failed.set(ns, { e });
        /* メッセージは tick が出す */
        this.kick();
      },
    );
    return null;
  }

  /** 天体の地図を入れ替えて描き直す */
  setSky(sky: Sky): void {
    const gl = this.gl;
    const srcs = [sky.moon, sky.jupiter, sky.saturn, sky.ring, sky.mars];
    srcs.forEach((src, i) => {
      if (!this.skyTex[i]) this.skyTex[i] = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.skyTex[i]);
      if ('data' in src) {
        const r = src as Raw;
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.SRGB8_ALPHA8,
          r.w,
          r.h,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          new Uint8Array(r.data),
        );
      } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      /* 木星と火星の地図は経度の向きにつなぐ */
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, i === 1 || i === 4 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    });
    this.skyK = sky.k;
    this.redraw();
  }

  /** 表示の明るさ（EV）。ためた光はそのままで、表示だけを描き直す */
  setExposure(ev: number): void {
    const e = 2 ** ev;
    if (e === this.exposure) return;
    this.exposure = e;
    if (this.samples > 0 && this.samples % LIT === 0 && this.lens && this.vw) this.show();
  }

  /** 描く大きさ（ためるテクスチャ）を合わせる */
  private alloc(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    const gl = this.gl;
    for (const t of this.tg) {
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fb);
    }
    this.tg = [0, 1].map(() => {
      const tex = gl.createTexture(),
        fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb };
    });
    this.w = w;
    this.h = h;
  }

  /** 面が ns 枚のレンズの追跡のシェーダの準備を始める。値がそろう前に呼ぶと、最初の表示が早くなる */
  prepare(ns: number): void {
    this.traceProg(ns);
  }

  /** レンズ・向きを変える。やり直し、しばらくは解像度を下げて描く */
  set(lens: LensU, vw: ViewU): void {
    this.lens = lens;
    this.vw = vw;
    this.samples = 0;
    this.lastChange = perfNow();
    this.kick();
  }

  /** ためたものを捨てて描き直す（キャンバスの大きさが変わったときなど） */
  redraw(): void {
    this.samples = 0;
    this.blank = true;
    this.kick();
  }

  private kick(): void {
    if (!this.raf && !this.lost) this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (t: number): void => {
    this.raf = 0;
    if (this.lost || !this.lens || !this.vw || !this.visible || document.hidden) return;
    /* いまのレンズの追跡のシェーダが使えるかが変わったら知らせる。使えないレンズは待たない（ほかのレンズなら描ける） */
    const bad = this.failed.get(this.lens.ns) ?? null;
    if (bad !== this.told) {
      this.told = bad;
      this.onLensFail?.(!!bad, bad?.e);
    }
    if (bad) {
      this.onWait?.(false);
      return;
    }
    /* 準備中は前の絵を残して待つ（終わると program が描き直しを頼む） */
    const wait = !this.traceProg(this.lens.ns) || !this.disp;
    this.onWait?.(wait);
    if (wait) return;
    const busy = perfNow() - this.lastChange < IDLE_MS;
    const sc = busy ? LOW : 1;
    if (sc !== this.scale) {
      /* 画素の数が変わるぶん、1 回の本数も変える */
      this.spp = Math.max(1, Math.round((this.spp * (this.scale * this.scale)) / (sc * sc)));
      this.scale = sc;
      this.samples = 0;
    }
    const goal = busy ? 13 * LIT : GOAL;
    if (this.samples >= goal) {
      if (busy) this.raf = requestAnimationFrame(this.tick);
      return;
    }
    /* 前の回からの間隔で、1 回に追跡する本数を調整する（20〜34 ms に収める） */
    const dt = t - this.lastT;
    this.lastT = t;
    if (this.samples > 0 && dt > 0) {
      if (dt < 22) this.spp = Math.min(32, Math.ceil(this.spp * 1.3));
      else if (dt > 36) this.spp = Math.max(1, Math.floor(this.spp * 0.7));
    }
    if (this.samples === 0 && busy) this.spp = Math.min(this.spp, 4);
    const W = Math.max(1, Math.round(this.canvas.width * sc)),
      H = Math.max(1, Math.round(this.canvas.height * sc));
    this.alloc(W, H);
    /* 照明の光線は LIT 本に 1 回なので、LIT の倍数にそろったときだけ画面に出す。遅い GPU では何回かに分けて追跡する */
    const rest = LIT - (this.samples % LIT);
    let n = rest === LIT && this.spp >= LIT ? this.spp - (this.spp % LIT) : Math.min(this.spp, rest);
    /* 操作中は変わるたびにやり直すので、1 回でそろえる */
    if (this.samples === 0 && (busy || this.blank)) n = LIT;
    this.trace(Math.min(n, goal - this.samples));
    if (this.samples % LIT === 0) {
      this.blank = false;
      this.show();
      this.onProgress?.(this.samples, W, H, this.samples >= goal && !busy);
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  private trace(spp: number): void {
    const gl = this.gl,
      L = this.lens,
      V = this.vw;
    if (!L || !V) return;
    const pr = this.traceProg(L.ns);
    if (!pr) return;
    const u = (n: string) => pr.u.get(n) ?? null;
    const src = this.tg[this.cur],
      dst = this.tg[1 - this.cur];
    gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, this.w, this.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(u('uPrev'), 0);
    gl.uniform1i(u('uReset'), this.samples === 0 ? 1 : 0);
    gl.uniform4fv(u('uS'), L.S);
    gl.uniform4fv(u('uB'), L.B);
    gl.uniform4fv(u('uC'), L.C);
    gl.uniform4fv(u('uP'), L.P);
    gl.uniform1f(u('uHmax'), L.hmax);
    gl.uniform4fv(u('uOpt'), L.opt);
    gl.uniform3fv(u('uStop'), L.stop);
    gl.uniform4fv(u('uView'), V.view);
    gl.uniform2f(u('uRes'), this.w, this.h);
    gl.uniform1ui(u('uBase'), this.samples);
    gl.uniform1i(u('uSpp'), spp);
    gl.uniform3fv(u('uRight'), V.right);
    gl.uniform3fv(u('uUp'), V.up);
    gl.uniform3fv(u('uFwd'), V.fwd);
    gl.uniform3fv(u('uEye'), V.eye);
    gl.uniform1i(u('uMode'), L.mode);
    gl.uniform4fv(u('uIdeal'), L.ideal);
    gl.uniform1f(u('uChrom'), L.chrom ? 1 : 0);
    gl.uniform1i(u('uTod'), V.tod);
    SKY_TEX.forEach((n, i) => {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.skyTex[i]);
      gl.uniform1i(u(n), 1 + i);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4fv(u('uTexK'), this.skyK.slice(0, 4));
    gl.uniform1f(u('uTexKM'), this.skyK[4]);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = 1 - this.cur;
    this.samples += spp;
  }

  private show(): void {
    if (!this.disp) return;
    const gl = this.gl,
      { p, u } = this.disp;
    /* 失ったあとの描画は画面に届かない（失ったことの通知は、このあとにイベントで届く） */
    if (!gl.isContextLost()) this.drawn = true;
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tg[this.cur].tex);
    gl.uniform1i(u.get('uAcc') ?? null, 0);
    gl.uniform2f(u.get('uSrc') ?? null, this.w, this.h);
    gl.uniform2f(u.get('uDst') ?? null, this.canvas.width, this.canvas.height);
    gl.uniform1f(u.get('uExp') ?? null, 1.25 * this.exposure);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
