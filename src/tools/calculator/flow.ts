/** ゆっくり再生: 直前の計算のキーを初めから押し直し、中の動きを短い動きの列にして順に進める */

import type { Take } from './desk';
import { isDigit, WIRE } from './keys';
import type { DigitStep, Ev, Key, Num, Op, Snap } from './machine';
import { STEP_S } from './time';

export type Beat = {
  key: Key;
  /** 見せる長さ [s] */
  dur: number;
  /** 実物の何倍遅いか。決められない動きでは 0 */
  slow: number;
  /** 初めのキーと同じ手順を速く済ませる間。文は 1 つにまとめる */
  brief?: boolean;
} & (
  | { kind: 'scan'; d: number }
  | { kind: 'code' }
  | { kind: 'ev'; ev: Ev; prev: Snap; step: DigitStep | null; at: number }
  | { kind: 'light'; after: Num; op: Op | null; error: boolean }
);
/** 動きのうち、加算器を 1 けたが通るもの */
export type AddBeat = Beat & { kind: 'ev'; step: DigitStep };
export const isAdd = (b: Beat | null): b is AddBeat => b?.kind === 'ev' && b.step !== null;

/** 映像に渡す電卓の姿 */
export interface View {
  beat: Beat | null;
  /** いまの動きの進み 0〜1 */
  u: number;
  regs: Snap;
  /** 表示している数。計算の間は前の数のまま */
  shown: Num;
  /** 表示している演算の記号。数と一緒に変わる */
  op: Op | null;
  error: boolean;
  /** 沈んでいるキー */
  held: Key | null;
}
const copy = (n: Num): Num => ({ m: [...n.m], e: n.e });
export const copySnap = (s: Snap): Snap => ({ ...s, A: copy(s.A), B: copy(s.B), C: copy(s.C) });

/** 1 つのキーの動き。rate は長さの倍率 */
function beatsOf(key: Key, evs: readonly Ev[], start: Snap, end: Snap, error: boolean, rate: number): Beat[] {
  const { d } = WIRE[key],
    o: Beat[] = [
      { kind: 'scan', key, d, dur: 0.16 + 0.055 * d, slow: 0.055 / STEP_S },
      { kind: 'code', key, dur: 0.55, slow: 0 },
    ],
    /* 同じ動きは 1 回目だけゆっくり見せ、くり返すほど速くする */
    seen = { pass: 0, move: 0 };
  let prev = start;
  for (const ev of evs) {
    if (ev.d) {
      const cmp = ev.t === 'cmp',
        n = cmp ? 5 : seen.pass++,
        base = n === 0 ? 1.1 : n === 1 ? 0.5 : n < 5 ? 0.07 : 0.02,
        dur = ev.d.map((s) => (cmp ? 0.02 : quiet(s) ? Math.min(0.1, base) : base)),
        slow = dur.reduce((a, b) => a + b, 0) / STEP_S;
      for (const [at, step] of ev.d.entries()) o.push({ kind: 'ev', key, ev, prev, step, at, dur: dur[at], slow });
    } else {
      /* 置き場所が変わる動きは、文を読める長さにする。1 けたずつの移動は速く送る */
      const shift = ev.t === 'shl' || ev.t === 'shr',
        dur = !shift ? 0.9 : /justify|show|norm/.test(ev.why) ? 0.11 : seen.move++ < 6 ? 0.3 : 0.1;
      o.push({ kind: 'ev', key, ev, prev, step: null, at: 0, dur, slow: 0 });
    }
    prev = ev.s;
  }
  o.push({ kind: 'light', key, after: copy(end.A), op: end.op, error, dur: 0.8, slow: 0.64 / 9 / STEP_S });
  return rate === 1 ? o : o.map((b) => ({ ...b, dur: b.dur * rate, slow: b.slow * rate, brief: true }));
}
/** 0 と 0 を足して 0 のままのけた */
const quiet = (s: DigitStep): boolean => !(s.x || s.y || s.out || s.carry);

export class Flow {
  readonly beats: Beat[] = [];
  private i = 0;
  private t = 0;
  private regs: Snap;
  private shown: Num;
  private op: Op | null;
  private error = false;

  constructor(take: Take) {
    const m = take.from.clone();
    this.regs = m.snap();
    this.shown = copy(this.regs.A);
    this.op = this.regs.op;
    for (const [n, key] of take.keys.entries()) {
      const start = m.snap(),
        evs = m.press(key),
        /* 最初のキーと計算をゆっくり見せ、残りの数字は速く入れる */
        rate = n === 0 || evs.some((e) => e.d) || key === '=' ? 1 : isDigit(key) || key === '.' ? 0.22 : 0.45;
      this.beats.push(...beatsOf(key, evs, start, m.snap(), m.error, rate));
    }
  }
  get beat(): Beat | null {
    return this.beats[this.i] ?? null;
  }
  get busy(): boolean {
    return this.i < this.beats.length;
  }
  get view(): View {
    const { beat } = this,
      held = beat && (beat.kind === 'scan' || beat.kind === 'code') ? beat.key : null;
    return {
      beat,
      u: beat ? Math.min(1, this.t / beat.dur) : 0,
      regs: this.regs,
      shown: this.shown,
      op: this.op,
      error: this.error,
      held,
    };
  }
  tick(dt: number): void {
    this.t += dt;
    for (let b = this.beat; b && this.t >= b.dur; b = this.beat) {
      this.t -= b.dur;
      this.next();
    }
  }
  /** いまの動きを終わらせて、次へ移る */
  private next(): void {
    const b = this.beat;
    if (!b) return;
    if (b.kind === 'ev') {
      if (b.step && b.at < 8) {
        if (b.ev.t !== 'cmp') this.regs[b.ev.r].m[b.step.i] = b.step.out;
      } else this.regs = copySnap(b.ev.s);
    } else if (b.kind === 'light') {
      this.shown = copy(b.after);
      this.op = b.op;
      this.error = b.error;
    }
    this.i++;
  }
  /** 止めて見る所か。加算器の 1 けたと最後の表示。計算のない間は、キーの番号 */
  private stop(b: Beat): boolean {
    if (isAdd(b)) return b.ev.t !== 'cmp' && !quiet(b.step);
    return b === this.beats.at(-1) || (b.kind === 'code' && !this.beats.some(isAdd));
  }
  /** 次に止めて見る所まで進める。残りがなければ終わりまで進む */
  stepOne(): void {
    do this.next();
    while (this.beat && !this.stop(this.beat));
    /* そのけたの答えが出た所まで進めておく */
    this.t = this.beat ? this.beat.dur * 0.84 : 0;
  }
}
