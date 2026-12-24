/**
 * 戻る光を 0 と 1 に直す。
 * ピントのずれは回転の間も変わるので、決まったずれごとの信号を先に求めておき、間は直線で補う
 */
import { clamp } from '@lib/num/clamp';
import { mod } from '@lib/num/mod';
import { mulberry32 } from '@lib/num/rng';
import { returned, SAMPLES, SUB } from './optics';
import { BITS, matches, SYMBOLS } from './tracks';

/** 先に求めておくピントのずれ [µm]。これより大きいずれは、最後の値と同じとみなす */
const GRID = [0, 1, 2, 2.5, 3, 4, 6];
export const BLUR_MAX = GRID[GRID.length - 1];
/** 信号に混じる雑音の幅。ピットのない所の強さを 1 とする */
const NOISE = 0.06;
const HISS = (() => {
  const f = mulberry32(7);
  return Float32Array.from({ length: SAMPLES }, () => NOISE * (f() + f() + f() - 1.5));
})();

/** 1 つのピントのずれでの読み取り */
export interface Reading {
  /** 雑音の混じった信号 */
  signal: Float32Array;
  /** 明るいか暗いかを分ける強さ */
  level: number;
  /** 14 ビットのまとまりのうち、正しく読めた割合 */
  rate: number;
  /** 明暗の差。明るい所の強さに対する割合 */
  contrast: number;
}

/** 信号が level を横切る所を、いちばん近いビットの境目に置く */
function slice(signal: Float32Array, level: number): Uint8Array {
  const bits = new Uint8Array(BITS);
  for (let s = 1; s < SAMPLES; s++) {
    const a = signal[s - 1] - level,
      b = signal[s] - level;
    if (a > 0 === b > 0) continue;
    const i = Math.round((s - 0.5 + a / (a - b)) / SUB);
    if (i < BITS) bits[i] ^= 1;
  }
  return bits;
}
export function readAt(depth: number, off: number, focus: number): Reading {
  const clean = returned({ depth, off, focus }),
    signal = clean.map((v, i) => v + HISS[i]),
    /* ピットと平らな所の量はそろえて記録してあるので、中央の値で分けられる */
    level = signal.slice().sort()[SAMPLES >> 1],
    bits = slice(signal, level),
    sorted = clean.slice().sort(),
    high = sorted[Math.floor(SAMPLES * 0.97)],
    low = sorted[Math.floor(SAMPLES * 0.03)];
  let ok = 0;
  for (let i = 0; i < SYMBOLS; i++) if (matches(bits, i)) ok++;
  return { signal, level, rate: ok / SYMBOLS, contrast: (high - low) / high };
}

/**
 * 読めた割合がこれより低いと、誤り訂正でも音に戻せないとみなす。
 * 誤りがばらばらに起き、CIRC の C1 で 2 個、C2 で位置の分かった 4 個まで直すとすると、直せない符号語は 98 % で約 0.07 %、97 % で約 4 %、95 % で約 75 % になる
 */
const ENOUGH = 0.97;

export class Reader {
  /** 読んだ信号とビット。輪にして上書きする */
  readonly signal = new Float32Array(SAMPLES);
  readonly bits = new Uint8Array(BITS);
  level = 0.5;
  /** 1 回転をならした、読めた割合と明暗の差 */
  rate = 1;
  contrast = 1;
  private readonly rows: Reading[] = [];
  /** 次に求める行と、残りの行の数。初めはどの行もない */
  private next = 0;
  private left = GRID.length;
  private head = 0;

  constructor(
    private depth: number,
    private off: number,
  ) {}
  /** どの行も 1 度は求めたか。求めるまでは読めない */
  ready = false;
  /** ピットの高さとトラックのずれ [µm] を変える。求め直しは work が進める */
  set(depth: number, off: number): void {
    if (depth === this.depth && off === this.off) return;
    this.depth = depth;
    this.off = off;
    /* 続きの行から 1 周する。変え続けても、どの行も順に新しくなる */
    this.left = GRID.length;
  }
  /** 求め直しを 1 行だけ進める。画面が止まらないよう 1 コマに 1 回呼ぶ。進めたら true */
  work(): boolean {
    if (!this.left) return false;
    const i = this.next;
    this.rows[i] = readAt(this.depth, this.off, GRID[i]);
    this.next = (i + 1) % GRID.length;
    if (!--this.left) this.ready = true;
    return true;
  }
  /** ピントのずれ err [µm] をはさむ 2 行と、その間の割合 */
  private between(err: number): [Reading, Reading, number] {
    const e = Math.min(BLUR_MAX, Math.abs(err));
    let i = 0;
    while (i < GRID.length - 2 && GRID[i + 1] < e) i++;
    return [this.rows[i], this.rows[i + 1], clamp((e - GRID[i]) / (GRID[i + 1] - GRID[i]), 0, 1)];
  }
  /** 回転の角度ごとのピントのずれ errAt から、1 回転をならした割合を求める */
  survey(errAt: (angle: number) => number): void {
    if (!this.ready) return;
    const n = 90;
    let rate = 0,
      contrast = 0;
    for (let i = 0; i < n; i++) {
      const [a, b, f] = this.between(errAt((i / n) * 2 * Math.PI));
      rate += a.rate + (b.rate - a.rate) * f;
      contrast += a.contrast + (b.contrast - a.contrast) * f;
    }
    this.rate = rate / n;
    this.contrast = contrast / n;
  }
  /** 誤り訂正で音に戻せるか */
  get audible(): boolean {
    return this.ready && this.rate >= ENOUGH;
  }
  private take(s: number, err: number): void {
    const [a, b, f] = this.between(err),
      { signal, bits } = this,
      i = mod(s, SAMPLES),
      before = signal[mod(s - 1, SAMPLES)] - this.level;
    this.level = a.level + (b.level - a.level) * f;
    signal[i] = a.signal[i] + (b.signal[i] - a.signal[i]) * f;
    /* これから読むビットは、前の周の値を消しておく */
    if (i % SUB === 0) bits[mod(i / SUB + 2, BITS)] = 0;
    const now = signal[i] - this.level;
    if (before > 0 !== now > 0) bits[mod(Math.round((s - 0.5 + before / (before - now)) / SUB), BITS)] ^= 1;
  }
  /** at [ビット] まで読み進める。errAt は、前の位置から今の位置までの割合に対するピントのずれ */
  advance(at: number, errAt: (u: number) => number): void {
    if (!this.ready) return;
    const to = Math.floor(at * SUB),
      n = to - this.head;
    for (let i = 1; i <= n; i++) this.take(this.head + i, errAt(i / n));
    this.head = to;
  }
  /** 今の条件で、at の少し前から読み直す */
  restart(at: number, err: number): void {
    this.bits.fill(0);
    this.head = Math.floor(at * SUB) - SAMPLES + 4 * SUB;
    this.advance(at, () => err);
  }
}
