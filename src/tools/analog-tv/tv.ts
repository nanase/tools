/** 受像機とブラウン管。電子ビームが今どこを光らせているかを、信号のサンプルの数で進める */
import { ACT, ACT_END, FIELD, FRAME, type Picture, Signal, SPL } from './ntsc';
import { type Cond, type Line, newLine, Receiver, RH, RW } from './receiver';

/** 絵の 1 行目が来る、走査の表の行 */
const TOP = 34;
/** 画面に見える所。端の少しは、実際のテレビと同じく画面の外に出る */
export const VIEW = { x0: (ACT + 13) / SPL, x1: (ACT_END - 13) / SPL, r0: TOP + 11, r1: TOP + 484 - 11 };

export class Tv {
  private readonly sig = new Signal();
  private readonly rx = new Receiver(this.sig);
  /** 走査線の表（RW × RH の RGBA）と、まだ描いていない行の範囲 */
  readonly ras = new Uint8Array(RW * RH * 4);
  dirty: [number, number] = [0, RH];
  /** 行ごとの、最後に光らせた時刻 [サンプル] */
  private readonly born = new Float64Array(RH).fill(-1e12);
  private now = 0;
  /** 今引いている走査線と、その中で済んだサンプルの数 */
  cur: Line = newLine();
  private i = 0;
  /** 選んだ行の、最後に引き終えた走査線 */
  held: Line | null = null;
  private spare: Line = newLine();
  /** 選んだ行。引き終えた走査線を held に残す */
  sel = 344;

  constructor() {
    this.rx.next(this.cur);
    this.advance(FRAME * 2.6);
    this.rx.mark();
  }
  show(pic: Picture, keep = false): void {
    this.sig.show(pic, keep);
  }
  get c(): Cond {
    return this.rx.c;
  }
  /** 条件を替える。align なら、同期が合っている所から始める */
  set(c: Partial<Cond>, align = false): void {
    Object.assign(this.rx.c, c);
    if (align) this.rx.align();
  }
  /** ビームの位置。x は水平の位相 0〜1 */
  get beam(): { row: number; x: number } {
    return { row: this.cur.row, x: Math.min(1, this.cur.p0 + this.i * this.cur.inc) };
  }
  /** 走査を n サンプルだけ進める */
  advance(n: number): void {
    while (n > 0) {
      const l = this.cur;
      const k = Math.min(n, l.n - this.i);
      const px = (i: number): number => Math.max(0, Math.min(RW, Math.floor((l.p0 + i * l.inc) * RW)));
      const a = px(this.i) * 4;
      const b = px(this.i + k) * 4;
      if (b > a) this.ras.set(l.rgb.subarray(a, b), l.row * RW * 4 + a);
      this.born[l.row] = this.now;
      if (l.row < this.dirty[0]) this.dirty[0] = l.row;
      if (l.row >= this.dirty[1]) this.dirty[1] = l.row + 1;
      this.i += k;
      this.now += k;
      n -= k;
      if (this.i >= l.n) this.turn();
    }
  }
  /** 次の走査線へ移る */
  private turn(): void {
    const l = this.cur;
    let next = this.spare;
    if (Math.abs(l.row - this.sel) <= 1) {
      next = this.held ?? newLine();
      this.held = l;
    } else this.spare = l;
    this.cur = next;
    this.rx.next(next);
    this.i = 0;
  }
  /** 1 フレームを計算せずに飛ばす（計算が間に合わないとき） */
  skip(): void {
    this.rx.skip();
  }
  /** 絵を止めたまま f を行う（結果を先に見せるための走査で、映像が進まないようにする） */
  frozen(f: () => void): void {
    this.sig.freeze = true;
    f();
    this.sig.freeze = false;
  }
  /** ビームが row の行の、位相 x に来る所まで進める */
  seek(row: number, x: number): void {
    for (let k = 0; k < 1400; k++) {
      const l = this.cur;
      if (Math.abs(l.row - row) <= 1 && this.i === 0) {
        this.advance(Math.max(1, Math.min(l.n - 1, (x - l.p0) / l.inc)));
        return;
      }
      this.advance(l.n - this.i);
    }
  }
  /** 行の明るさ 0〜255。今のフィールドは明るく、その前は prev（0〜1）の明るさで残す */
  glow(out: Uint8Array, prev: number): void {
    for (let r = 0; r < RH; r++) {
      const a = (this.now - this.born[r]) / FIELD;
      const k = a < 1.03 ? 1 : a < 2.2 ? prev : a < 4 ? (prev * (4 - a)) / 1.8 : 0;
      out[r] = 255 * Math.min(1, k);
    }
  }
}
