/** 雷鳴のページの図の下地: canvas の大きさ合わせと、描いたものを取っておく裏の canvas */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';

export type G = CanvasRenderingContext2D;

/** canvas の大きさを CSS の幅と決めた高さ [px] に合わせ、前の絵を消す */
export function sizeCanvas(cv: HTMLCanvasElement, h: number): [G, number, number] {
  const w = cv.clientWidth;
  if (cv.style.height !== `${h}px`) cv.style.height = `${h}px`;
  const g = fitContext(cv, w, h, pixelRatio(Infinity), 1) as G;
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}

/** 裏の canvas（同じ鍵なら描き直さない） */
export class Layer {
  readonly cv = document.createElement('canvas');
  private key = '';
  /** 鍵が変わったときだけ draw を呼ぶ。w・h は CSS の px、q は CSS の 1 px あたりの画素 */
  get(key: string, w: number, h: number, draw: (g: G) => void, q = pixelRatio(Infinity)): HTMLCanvasElement {
    const k = `${key}|${w}|${h}|${q}`;
    if (k !== this.key) {
      this.key = k;
      this.cv.width = Math.max(1, Math.round(w * q));
      this.cv.height = Math.max(1, Math.round(h * q));
      const g = this.cv.getContext('2d') as G;
      g.setTransform(q, 0, 0, q, 0, 0);
      g.lineCap = g.lineJoin = 'round';
      draw(g);
    }
    return this.cv;
  }
}

/** 毎回描き直す粗い canvas。広げて描くと、ぼかしたように見える */
export class Coarse {
  readonly cv = document.createElement('canvas');
  draw(w: number, h: number, q: number, f: (g: G) => void): HTMLCanvasElement {
    const W = Math.max(1, Math.round(w * q)),
      H = Math.max(1, Math.round(h * q));
    if (this.cv.width !== W || this.cv.height !== H) {
      this.cv.width = W;
      this.cv.height = H;
    }
    const g = this.cv.getContext('2d') as G;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    g.setTransform(W / w, 0, 0, H / h, 0, 0);
    f(g);
    return this.cv;
  }
}

/** f の絵をぼかし、明るさを足して重ねる。levels は粗さ（CSS の 1 px あたりの画素）と濃さの組 */
export function bloom(g: G, w: number, h: number, levels: readonly [q: number, al: number][], f: (g: G) => void): void {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.imageSmoothingQuality = 'high';
  for (const [q, al] of levels) {
    let c = new Coarse().draw(w, h, q, (b) => {
      b.lineCap = b.lineJoin = 'round';
      f(b);
    });
    /* 一度に広げると画素の四角い跡が残るので、2 倍ずつ広げる */
    for (let k = q * 2; k < 0.6; k *= 2) {
      const p = c;
      c = new Coarse().draw(w, h, k, (b) => {
        b.imageSmoothingQuality = 'high';
        b.drawImage(p, 0, 0, w, h);
      });
    }
    g.globalAlpha = al;
    g.drawImage(c, 0, 0, w, h);
  }
  g.restore();
}
