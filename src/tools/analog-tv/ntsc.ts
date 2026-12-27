/**
 * NTSC の映像信号を作る。1 サンプルは色副搬送波の 1/4 周期（14.318 MHz）で、1 本の走査線が 910 サンプルになる。
 * 明るさは消去を 0・白を 1 とし、同期の先端は −0.4。数値の出典は SOURCES.md
 */
export const FS = (315 / 22) * 1e6;
/** 1 本の走査線のサンプルの数と、1 フレーム・1 フィールドの長さ */
export const SPL = 910;
export const LINES = 525;
export const FRAME = SPL * LINES;
export const FIELD = FRAME / 2;
/** 走査線の中の区切り [サンプル]。0 は同期パルスの前の縁 */
export const SYNC = 67;
export const BURST = 76;
export const BURST_END = 112;
export const ACT = 135;
export const ACT_END = 888;
/** 画像の 1 行のサンプルの数と行の数（2 フィールド分） */
export const PW = ACT_END - ACT;
export const PH = 484;
/** フィールドの中で映像が始まる走査線 */
export const V0 = 21;
/** サンプルの番号の下 2 ビットに対する副搬送波の sin・cos */
export const SIN = [0, 1, 0, -1] as const;
export const COS = [1, 0, -1, 0] as const;
const BURST_AMP = 0.2;

/** 映す絵。フィールドごと、行ごとに信号の材料を書き出す */
export interface Picture {
  /** 絵の数（フィールドの数）。静止画は 2。偶数で、偶数番目が上から 1 行目を含むフィールド */
  readonly fields: number;
  /** field 番目のフィールドの row 行目の明るさ y（0〜1）と、色の 2 成分 u・v を PW 個ずつ書く */
  row(field: number, row: number, y: Float32Array, u: Float32Array, v: Float32Array): void;
}
/** 絵がまだないとき。黒だけを送る */
export const BLACK: Picture = {
  fields: 2,
  row(_f, _r, y, u, v) {
    y.fill(0);
    u.fill(0);
    v.fill(0);
  },
};

/** 1 フレームぶんの同期の信号。垂直同期とその前後の等化パルスは半分の走査線ごとに入る */
export function syncFrame(): Float32Array {
  const o = new Float32Array(FRAME);
  for (let half = 0; half < 2 * LINES; half++) {
    const u = half % LINES;
    const at = half * (SPL / 2);
    const equal = u < 6 || (u >= 12 && u < 18);
    const w = equal ? 33 : u < 12 ? 388 : half % 2 === 0 ? SYNC : 0;
    o.fill(-0.4, at, at + w);
  }
  /* 縁をなだらかにする（約 0.2 µs） */
  const raw = o.slice();
  for (let s = 0; s < FRAME; s++)
    o[s] = 0.25 * raw[(s + FRAME - 1) % FRAME] + 0.5 * raw[s] + 0.25 * raw[(s + 1) % FRAME];
  return o;
}
const TEMPLATE = syncFrame();

/** 1 フレームの中の走査線 line が運ぶ絵の行。絵がなければ null。half は走査線の半分だけに絵があるとき */
export function rowOf(line: number): { odd: 0 | 1; row: number; half: '' | 'left' | 'right' } | null {
  const odd = line < 263 ? 0 : 1;
  const r = Math.round((line - (odd ? 262.5 : 0) - V0) * 2);
  if (r < -1 || r >= PH) return null;
  return { odd, row: Math.max(0, r) >> 1, half: r === -1 ? 'right' : line === 262 ? 'left' : '' };
}
const ROWS = Array.from({ length: LINES }, (_, l) => rowOf(l));

/** 信号の表の長さ。2 フレームぶんを回して使う（受像機が読むのは先頭のごく近くだけ） */
export const RING = 2 * FRAME;

/** 送り続ける信号。受像機が読む所まで、走査線を 1 本ずつ作る */
export class Signal {
  /** サンプル s の値は ring[s % RING] */
  readonly ring = new Float32Array(RING);
  /** 絵を進めない（走査だけを進めて結果を見せる間に使う） */
  freeze = false;
  /** 次に作る走査線の通し番号 */
  private line = 0;
  /** 今のフレームの絵の番号（偶数） */
  private at = 0;
  private pic: Picture = BLACK;
  private readonly y = new Float32Array(PW);
  private readonly u = new Float32Array(PW);
  private readonly v = new Float32Array(PW);

  /** 映す絵を替える。動く映像は初めから送る。keep なら続きから */
  show(pic: Picture, keep = false): void {
    this.pic = pic;
    if (!keep) this.at = 0;
  }
  /** 1 フレームを送らずに飛ばす（計算が間に合わないとき） */
  skip(): void {
    this.line += LINES;
    this.step();
  }
  private step(): void {
    if (!this.freeze) this.at += 2;
    if (this.at >= this.pic.fields) this.at = 0;
  }
  /** サンプル end の手前まで作る */
  ensure(end: number): void {
    while (this.line * SPL < end) this.make();
  }
  private make(): void {
    const { ring, y, u, v } = this;
    const line = this.line % LINES;
    const s0 = this.line * SPL;
    const o = s0 % RING;
    if (line === 0 && this.line > 0) this.step();
    ring.set(TEMPLATE.subarray(line * SPL, (line + 1) * SPL), o);
    /* カラーバースト。垂直同期の間は送らない */
    if ((line < 263 ? line : line - 262.5) >= 9.5)
      for (let s = BURST; s < BURST_END; s++) ring[o + s] -= BURST_AMP * SIN[(s0 + s) & 3];
    const at = ROWS[line];
    if (at) {
      this.pic.row(this.at + at.odd, at.row, y, u, v);
      const a = at.half === 'right' ? SPL / 2 - ACT : 0;
      const b = at.half === 'left' ? SPL / 2 - ACT : PW;
      for (let x = a; x < b; x++) {
        const s = ACT + x;
        const k = (s0 + s) & 3;
        const edge = x < 3 ? (x + 1) / 4 : x > PW - 4 ? (PW - x) / 4 : 1;
        ring[o + s] += edge * (y[x] + SIN[k] * u[x] + COS[k] * v[x]);
      }
    }
    this.line++;
  }
}
