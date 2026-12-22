/**
 * 光線を足し込む浮動小数の画像。線の太さの分だけ画素に配り、1 − exp(−v) で明るさを丸めて黒地に出す。
 * 光線が集まる所ほど明るくなり、波長で分かれた所だけ色が見える
 */
import { LUT } from './spectral-color';

/** 描く範囲（画素）[x0, y0, x1, y1]。x1・y1 は含まない */
export type Clip = readonly [x0: number, y0: number, x1: number, y1: number];

export class LightBuffer {
  W = 0;
  H = 0;
  acc = new Float32Array(0);
  img: ImageData | null = null;

  resize(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    this.W = W;
    this.H = H;
    this.acc = new Float32Array(W * H * 3);
    this.img = ctx.createImageData(W, H);
    this.clear();
  }
  clear(): void {
    this.acc.fill(0);
  }
  /**
   * 線分を足し込む（座標は画素、hw は太さの半分）。長さあたりの強さが I になるよう、列ごとに配る。
   * clip を渡すと、その範囲の外には描かない
   */
  line(x0: number, y0: number, x1: number, y1: number, w: readonly number[], I: number, hw: number, clip?: Clip): void {
    let dx = x1 - x0,
      dy = y1 - y0;
    const steep = Math.abs(dy) > Math.abs(dx);
    if (steep) {
      [x0, y0] = [y0, x0];
      [x1, y1] = [y1, x1];
    }
    if (x0 > x1) {
      [x0, x1] = [x1, x0];
      [y0, y1] = [y1, y0];
    }
    dx = x1 - x0;
    dy = y1 - y0;
    if (dx < 1e-6) return;
    const { W, H, acc } = this,
      cx0 = clip ? clip[0] : 0,
      cy0 = clip ? clip[1] : 0,
      cx1 = clip ? clip[2] : W,
      cy1 = clip ? clip[3] : H,
      sl = dy / dx,
      len = Math.sqrt(1 + sl * sl),
      hm = hw * len,
      xs = Math.max(steep ? cy0 : cx0, Math.ceil(x0)),
      xe = Math.min((steep ? cy1 : cx1) - 1, Math.floor(x1)),
      ylo = steep ? cx0 : cy0,
      yhi = (steep ? cx1 : cy1) - 1,
      k = (I * len) / (2 * hm),
      wr = w[0] * k,
      wg = w[1] * k,
      wb = w[2] * k;
    for (let x = xs; x <= xe; x++) {
      const y = y0 + sl * (x - x0),
        a = y - hm,
        b = y + hm,
        p0 = Math.max(ylo, Math.floor(a)),
        p1 = Math.min(yhi, Math.floor(b));
      for (let p = p0; p <= p1; p++) {
        const cov = Math.min(b, p + 1) - Math.max(a, p);
        if (cov <= 0) continue;
        const i = (steep ? x * W + p : p * W + x) * 3;
        acc[i] += wr * cov;
        acc[i + 1] += wg * cov;
        acc[i + 2] += wb * cov;
      }
    }
  }
  /** 画像に出す（scale は明るさの倍率） */
  present(ctx: CanvasRenderingContext2D, scale: number): void {
    const img = this.img;
    if (!img) return;
    const d = img.data,
      n = this.W * this.H,
      acc = this.acc,
      sc = scale * 256;
    for (let i = 0, j = 0, q = 0; i < n; i++, j += 3, q += 4) {
      let v = acc[j] * sc;
      d[q] = LUT[v > 2047 ? 2047 : v | 0];
      v = acc[j + 1] * sc;
      d[q + 1] = LUT[v > 2047 ? 2047 : v | 0];
      v = acc[j + 2] * sc;
      d[q + 2] = LUT[v > 2047 ? 2047 : v | 0];
      d[q + 3] = 255;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(img, 0, 0);
  }
}
