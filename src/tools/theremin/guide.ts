/**
 * 曲のガイド。次に鳴らす音を 1 つだけ持ち、弾く人がその音を鳴らしたときだけ先へ進む。
 * 時間では進めない。step に渡す dt は、合わせた高さを保った長さを測るためだけに使う
 */
import type { Song } from './songs';

export interface Note {
  m: number;
  /** 長さ [拍] と、曲の先頭からの位置 [拍] */
  b: number;
  at: number;
  /** ガイドの丸を置く高さ（音の大きさの目安。0〜1） */
  v: number;
  /** 前の音と同じ高さ */
  same: boolean;
}
/** 通り過ぎただけで進まないように、合わせた高さを保つ時間 [s] */
export const HOLD = 0.09;
/** 1 コマで保ったと数える長さの上限 [s]。描画が止まった 1 コマだけで進まないようにする */
const FRAME = 1 / 30;
/** これより速く動いている間は、通り過ぎているとみなす [半音/秒] */
const FAST = 16;
/** 丸を上下にずらす幅。同じ高さが続くとき、丸どうしが重ならないようにする */
const STEP = 0.27;
/** 2 つ先の丸が、いまの音と次の音を結ぶ線に重ならないようにずらす幅 */
const SIDE = 0.13;

export class Guide {
  notes: Note[] = [];
  /** 次に鳴らす音 */
  i = 0;
  /** いま鳴らしている音。なければ −1 */
  cur = -1;
  /** 合わせた高さを保っている割合（0〜1） */
  k = 0;
  /** 1 拍の長さの目安 [s]。弾く人の速さに寄せる */
  spb = 0.6;
  /** いまの音を鳴らし始めてからの時間 [s] */
  age = 0;
  lo = 55;
  hi = 79;
  private acc = 0;
  private last = 0;
  /** 今の音へは、同じ高さのまま音を切らずに上下に動かして移った */
  slid = false;
  /** 前の音の後に、音が切れた */
  private cut = true;

  load(s: Song | null): void {
    this.notes = [];
    if (s) {
      const ms = s.notes.filter((n) => n[0]).map((n) => n[0]),
        a = Math.min(...ms),
        b = Math.max(...ms);
      let at = 0,
        prev = null as Note | null;
      for (const [m, len] of s.notes) {
        if (m) {
          const same = prev?.m === m,
            two = this.notes.at(-2);
          let v: number =
            same && prev ? (prev.v > 0.6 ? prev.v - STEP : prev.v + STEP) : 0.42 + 0.36 * ((m - a) / (b - a || 1));
          if (!same && prev && two && two.m !== prev.m) {
            const t = (m - two.m) / (prev.m - two.m),
              on = two.v + (prev.v - two.v) * t;
            if (t >= 0 && t <= 1 && Math.abs(v - on) < SIDE) v = on > 0.6 ? on - SIDE : on + SIDE;
          }
          prev = { m, b: len, at, v, same };
          this.notes.push(prev);
        }
        at += len;
      }
      const pad = Math.max(2, Math.ceil((14 - (b - a)) / 2));
      this.lo = a - pad;
      this.hi = b + pad;
      this.spb = 60 / s.bpm;
    } else {
      this.lo = 55;
      this.hi = 79;
    }
    this.jump(0);
  }
  jump(i: number): void {
    this.i = Math.max(0, Math.min(this.notes.length, i));
    this.cur = -1;
    this.acc = 0;
    this.k = 0;
    this.cut = true;
  }
  get next(): Note | null {
    return this.notes[this.i] ?? null;
  }
  get done(): boolean {
    return !!this.notes.length && this.i >= this.notes.length;
  }
  /**
   * 1 コマ進める。次の音に移ったら true。
   * @param on 押していて、音が聞こえる大きさか
   * @param tol 合ったとみなす高さの幅 [半音]
   * @param tv 同じ高さが続くとき、丸に入ったとみなす上下の幅
   */
  step(dt: number, on: boolean, m: number, v: number, tol: number, tv: number): boolean {
    this.age += dt;
    const t = this.next,
      moving = Math.abs(m - this.last) / Math.max(dt, 0.004) > FAST;
    this.last = m;
    if (!on) {
      this.cut = true;
      this.cur = -1;
      this.acc = 0;
      this.k = 0;
      return false;
    }
    if (!t) return false;
    const off = Math.abs(m - t.m),
      was = this.notes[this.cur],
      /* 半音しか離れていない音へは、次の音のほうが近くなってから移る（補正で聞こえる音が替わる所と同じ） */
      near = !!was && !t.same && Math.abs(m - was.m) < Math.abs(t.m - was.m) * 0.5;
    if (t.same && off > tol * 1.3) this.cut = true;
    /* 同じ高さが続くときは、音を切るか、次の丸へ上下に動かすと次の音になる */
    const ok = !moving && off <= tol && !near && (!t.same || this.cut || Math.abs(v - t.v) <= tv);
    this.acc = ok ? this.acc + Math.min(dt, FRAME) : 0;
    this.k = Math.min(1, this.acc / HOLD);
    if (this.acc < HOLD) return false;
    const p = this.notes[this.i - 1];
    if (this.cur >= 0 && p) {
      const s = this.age / p.b;
      if (s > 0.12 && s < 3) this.spb += (s - this.spb) * 0.3;
    }
    this.slid = t.same && !this.cut;
    this.cur = this.i++;
    this.age = 0;
    this.acc = 0;
    this.k = 0;
    this.cut = false;
    return true;
  }
}
