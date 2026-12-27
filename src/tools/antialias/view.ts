/**
 * アンチエイリアスの映像の描画。選んだ手法で画像を作り、比較では境目の右に 2 つ目の手法を描く。
 * 工程の重ね（明るさ・縁・混ぜる量・揺らした 1 枚）と、画素を大きく見せる拡大鏡も描く
 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { fillCells, gridLines } from '@lib/gfx/pixel-cells';
import { perfNow } from '@lib/num/clock';
import type { Method, Overlay, SceneKey } from './data';
import { fxaa, pat, renderSS, type Scene, SH, SW, scale, smaa, type TaaResult, taaMaker, toRGBA } from './methods';
import { scene } from './scenes';

/** 1 つの手法で作った結果。重ねに使う途中の画像も持つ */
export interface Run {
  img: Float32Array;
  /** 手法をかける前の画像（FXAA・SMAA） */
  base?: Float32Array;
  shades?: number;
  edge?: Float32Array;
  eh?: Uint8Array;
  ev?: Uint8Array;
  wgt?: Float32Array;
  raw?: Float32Array;
  jits?: [number, number][];
}

export interface ViewState {
  mode: 'one' | 'cmp';
  m: [Method, Method];
  n: number;
  /** 映像の 1 画素を画面の何画素分で描くか */
  px: number;
  moving: boolean;
  /** 比較の境目（図の幅に対する割合） */
  split: number;
  ov: Overlay;
  /** 拡大する所（図の幅・高さに対する割合） */
  loupe: { x: number; y: number };
  scene: SceneKey;
}

/** 描く間隔の下限 [ms]（CPU で描くので 1 秒に 22 回まで） */
const MIN_MS = 45;
/** 拡大鏡の横の画素の数 */
const LOUPE_NX = 10;

export class AAView {
  readonly s: ViewState = {
    mode: 'one',
    m: ['none', 'fxaa'],
    n: 4,
    px: 3,
    moving: true,
    split: 0.5,
    ov: 'none',
    loupe: { x: 0.66, y: 0.3 },
    scene: 'hill',
  };
  private ctx: CanvasRenderingContext2D;
  private off = document.createElement('canvas');
  private octx: CanvasRenderingContext2D;
  private taa = [taaMaker(), taaMaker()];
  private last: { L: { r: Run; m: Method; st: unknown } | null; R: { r: Run; m: Method; st: unknown } | null } = {
    L: null,
    R: null,
  };
  private W = 0;
  private H = 0;
  private t0 = perfNow();
  private tFrozen = 0;
  /** 絵の用意が済んだ場面 */
  private ready = new Set<SceneKey>();
  /** 場面の絵を用意している間は true（描かない） */
  private wait = false;
  private lastDraw = 0;
  private visible = true;
  /** 拡大鏡で見ている範囲（画像の画素） */
  rect: { x0: number; y0: number; nx: number; ny: number } | null = null;
  /** 拡大鏡を描くか */
  loupeOn = false;
  /** 描くたびに呼ぶ（計算結果の表示） */
  onFrame: (L: Run, R: Run | null) => void = () => {};

  constructor(
    private cv: HTMLCanvasElement,
    private lp: HTMLCanvasElement,
    /** 場面の絵を用意している間に出す輪 */
    private busy: HTMLElement,
    /** 動きを減らす設定のとき true */
    private still: () => boolean,
  ) {
    this.ctx = cv.getContext('2d') as CanvasRenderingContext2D;
    this.octx = this.off.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    new IntersectionObserver(
      (es) => {
        this.visible = es[es.length - 1].isIntersecting;
      },
      { rootMargin: '100px' },
    ).observe(cv);
    requestAnimationFrame((t) => this.frame(t));
  }

  private get sc(): Scene<unknown> {
    return scene(this.s.scene);
  }

  /**
   * 場面の絵を用意する。0.1〜0.4 秒ほど画面が止まるので、前の場面の絵を消して輪を出し、それが画面に出てから始める。
   * 待つ間に別の場面が選ばれたら、始めるときに選ばれている場面だけを用意する
   */
  private prepare(): void {
    if (this.wait || this.ready.has(this.s.scene)) return;
    this.wait = true;
    this.ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    this.lp.getContext('2d')?.clearRect(0, 0, this.lp.width, this.lp.height);
    this.busy.hidden = false;
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (!this.ready.has(this.s.scene)) this.sc.init();
        this.ready.add(this.s.scene);
        this.wait = false;
        this.busy.hidden = true;
        this.redraw();
      }),
    );
  }

  set(p: Partial<ViewState>): void {
    const reset = 'm' in p || 'n' in p || 'px' in p || 'scene' in p;
    Object.assign(this.s, p);
    if ('scene' in p) this.prepare();
    if (reset) this.taa = [taaMaker(), taaMaker()];
    this.redraw();
  }

  /** 画像の大きさを図の大きさの 1/px にする。CSS の画素を単位にして、粗さを端末の画素密度に依らせない */
  private size(): void {
    /* 全画面では図の領域が 16:9 でないので、収まる幅で描く（はみ出す分は CSS の object-fit で余白にする） */
    const cw = this.cv.clientWidth || 600,
      ch = this.cv.clientHeight,
      w = ch ? Math.min(cw, (ch * SW) / SH) : cw;
    this.W = Math.max(60, Math.round(w / this.s.px));
    this.H = Math.round((this.W * SH) / SW);
    if (this.cv.width !== this.W || this.cv.height !== this.H) {
      this.cv.width = this.off.width = this.W;
      this.cv.height = this.off.height = this.H;
    }
  }

  private run(side: number, m: Method, st: unknown): Run {
    const { W, H } = this,
      sc = this.sc,
      n = this.s.n;
    switch (m) {
      case 'ssaa':
        return { img: renderSS(sc, W, H, st, n).img };
      case 'msaa': {
        const r = renderSS(sc, W, H, st, n, true);
        return { img: r.img, shades: r.shades };
      }
      case 'fxaa': {
        const b = renderSS(sc, W, H, st, 1).img;
        return { ...fxaa(b, W, H), base: b };
      }
      case 'smaa': {
        const b = renderSS(sc, W, H, st, 1).img;
        return { ...smaa(b, W, H), base: b };
      }
      case 'taa':
        return this.taa[side](sc, W, H, st) as TaaResult;
      default:
        return { img: renderSS(sc, W, H, st, 1).img };
    }
  }

  /** 工程の重ね。手法をかける前の画像を暗くし、縁や混ぜる量を色で載せる */
  private overlay(r: Run): Float32Array {
    const N = this.W * this.H,
      ov = this.s.ov;
    if (ov === 'raw' && r.raw) return r.raw;
    const src = r.base ?? r.img,
      Y = (i: number) => 0.299 * src[i * 3] + 0.587 * src[i * 3 + 1] + 0.114 * src[i * 3 + 2];
    if (ov === 'luma') {
      const im = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) im[i * 3] = im[i * 3 + 1] = im[i * 3 + 2] = Y(i);
      return im;
    }
    const put = (f: (i: number, l: number) => [number, number, number]) => {
      const im = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const c = f(i, 0.2 * Y(i));
        im[i * 3] = c[0];
        im[i * 3 + 1] = c[1];
        im[i * 3 + 2] = c[2];
      }
      return im;
    };
    const { edge, eh, ev, wgt } = r;
    if (ov === 'edge' && edge) return put((i, l) => [l + edge[i] * 0.95, l + edge[i] * 0.25, l + edge[i] * 0.7]);
    if (ov === 'edge' && eh && ev)
      return put((i, l) => [l + (eh[i] ? 0.85 : 0), l + (ev[i] ? 0.8 : 0) + (eh[i] ? 0.15 : 0), l + (ev[i] ? 0.9 : 0)]);
    if (ov === 'weight' && wgt) return put((i, l) => [l + wgt[i] * 0.95, l + wgt[i] * 0.85, l + wgt[i] * 0.2]);
    return r.img;
  }

  private put(g: CanvasRenderingContext2D, im: Float32Array): void {
    const d = g.createImageData(this.W, this.H);
    toRGBA(im, d.data);
    g.putImageData(d, 0, 0);
  }

  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    if (this.wait || !this.visible || now - this.lastDraw < MIN_MS) return;
    const moving = this.s.moving && !this.still();
    /* 止まっている間は、設定を変えたとき（lastDraw = 0）と TAA が落ち着くまでだけ描く */
    if (!moving && this.lastDraw && !this.settling()) return;
    this.lastDraw = now;
    this.size();
    if (moving) this.tFrozen = (now - this.t0) / 1000;
    else this.t0 = now - this.tFrozen * 1000;
    const st = this.sc.state(this.tFrozen, moving),
      mL = this.s.m[0],
      mR = this.s.mode === 'cmp' ? this.s.m[1] : null;
    const rL = this.run(0, mL, st);
    this.put(this.octx, this.overlay(rL));
    this.last.L = { r: rL, m: mL, st };
    if (mR) {
      const rR = this.run(1, mR, st),
        tmp = document.createElement('canvas');
      tmp.width = this.W;
      tmp.height = this.H;
      this.put(tmp.getContext('2d') as CanvasRenderingContext2D, this.overlay(rR));
      const xs = Math.round(this.W * this.s.split);
      this.octx.drawImage(tmp, xs, 0, this.W - xs, this.H, xs, 0, this.W - xs, this.H);
      this.last.R = { r: rR, m: mR, st };
    } else this.last.R = null;
    this.ctx.drawImage(this.off, 0, 0);
    this.settle++;
    this.onFrame(rL, this.last.R?.r ?? null);
    if (this.loupeOn) {
      this.drawLoupe();
      const r = this.rect;
      if (r) {
        this.ctx.strokeStyle = '#ffd24a';
        this.ctx.lineWidth = 1;
        this.ctx.strokeRect(r.x0 - 0.5, r.y0 - 0.5, r.nx + 1, r.ny + 1);
      }
    } else this.rect = null;
  }

  /** 止まっている間も TAA は何枚か重ねてから止める */
  private settle = 0;
  private settling(): boolean {
    const taa = this.s.m[0] === 'taa' || (this.s.mode === 'cmp' && this.s.m[1] === 'taa');
    return taa && this.settle < 24;
  }
  /** 止まっている間に描き直す（拡大する所を動かしたときなど） */
  redraw(): void {
    this.lastDraw = 0;
    this.settle = 0;
  }

  /** 拡大鏡: 画像の一部を画素のマスで描き、サンプル点を重ねる */
  private drawLoupe(): void {
    const c = this.lp,
      cw = c.clientWidth || 300,
      ch = c.clientHeight || 200,
      g = fitContext(c, cw, ch, pixelRatio(2)) as CanvasRenderingContext2D;
    const { W, H, s } = this,
      nx = LOUPE_NX,
      cell = cw / nx,
      ny = Math.max(1, Math.floor(ch / cell)),
      p = s.loupe,
      side = s.mode === 'cmp' && p.x >= s.split && this.last.R ? this.last.R : this.last.L;
    if (!side) return;
    const x0 = Math.max(0, Math.min(W - nx, Math.round(p.x * W - nx / 2))),
      y0 = Math.max(0, Math.min(H - ny, Math.round(p.y * H - ny / 2)));
    this.rect = { x0, y0, nx, ny };
    const d = this.octx.getImageData(x0, y0, nx, ny).data;
    g.clearRect(0, 0, cw, ch);
    fillCells(g, d, nx, ny, cell, { pad: 0.5 });
    gridLines(g, nx, ny, cell, { style: 'rgb(0 0 0 / .55)', edges: true });
    /* サンプル点 */
    const { m, st, r } = side,
      sc = this.sc,
      { kx, ky } = scale(W, H),
      rad = Math.max(2.5, cell * 0.09);
    const dot = (cx: number, cy: number, col: string, ring: string, rr = rad) => {
      g.beginPath();
      g.arc(cx, cy, rr, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = ring;
      g.stroke();
    };
    const colAt = (x: number, y: number) => {
      const sx = x * kx,
        sy = y * ky,
        c = sc.shade(sc.top(sx, sy, st), sx, sy, st);
      return `rgb(${Math.min(255, c[0] * 255) | 0},${Math.min(255, c[1] * 255) | 0},${Math.min(255, c[2] * 255) | 0})`;
    };
    const P = pat(s.n);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const X = x0 + i,
          Y = y0 + j,
          bx = i * cell,
          by = j * cell;
        if (m === 'none' || m === 'fxaa' || m === 'smaa')
          dot(bx + cell / 2, by + cell / 2, colAt(X + 0.5, Y + 0.5), '#fff');
        else if (m === 'ssaa' || m === 'msaa') {
          const ids = new Set<number>();
          for (const [ox, oy] of P) {
            dot(
              bx + (0.5 + ox) * cell,
              by + (0.5 + oy) * cell,
              colAt(X + 0.5 + ox, Y + 0.5 + oy),
              m === 'ssaa' ? '#fff' : '#9cc0f0',
              Math.max(2, cell * 0.07),
            );
            ids.add(sc.top((X + 0.5 + ox) * kx, (Y + 0.5 + oy) * ky, st));
          }
          if (m === 'msaa') {
            /* 色を計算する所（画素の中心）。覆う物の数だけ計算する */
            const q = cell * 0.1,
              cx = bx + cell / 2,
              cy = by + cell / 2;
            g.strokeStyle = '#fff';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(cx - q, cy - q);
            g.lineTo(cx + q, cy + q);
            g.moveTo(cx + q, cy - q);
            g.lineTo(cx - q, cy + q);
            g.stroke();
            if (ids.size > 1) {
              g.fillStyle = '#fff';
              g.font = `700 ${Math.max(13, cell * 0.2)}px ui-monospace,monospace`;
              g.fillText(String(ids.size), bx + 3, by + Math.max(13, cell * 0.24));
            }
          }
        } else if (m === 'taa') {
          const J = r.jits ?? [];
          J.forEach(([ox, oy], k) => {
            const now = k === J.length - 1;
            dot(
              bx + (0.5 + ox) * cell,
              by + (0.5 + oy) * cell,
              now ? '#ffd24a' : 'rgb(0 0 0 / 0)',
              now ? '#fff' : '#ffd24a',
              Math.max(2, cell * 0.06),
            );
          });
        }
      }
  }
}
