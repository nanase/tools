/**
 * 1 本のテープを録って読む（DOM に依存しない）。どのサンプルも位置だけで決まるので、
 * 画面の図と、Worker が作る音は同じ関数から出る
 */
import { dbToAmp } from '@lib/num/db';
import { AHEAD, grains, hole, LAP, lift, onTrack, printed, slip, slipMax, spots } from './flaws';
import { conv, FS, fir, type Gap, HALF, HEAD, response, sinc } from './head';
import { curveOf, magnet, makeup, NORMAL } from './magnet';

export interface Tape extends Gap {
  /** 録音レベル [dB]。0 がふつう */
  level: number;
  /** バイアスの強さ [%]。100 がふつう */
  bias: number;
  /** 回転むら [%] */
  wow: number;
  /** 磁性体のはがれと、しわ [1 分あたりの数] */
  drop: number;
  fold: number;
  /** 転写 [dB]。NO_PRINT 以下は無し */
  print: number;
  /** ダビングの回数。0 は録ったままのテープ */
  dub: number;
}
const NO_PRINT = -90;
/** 調整の合ったデッキで録って読んだテープ */
export const STD: Tape = { ...HEAD, level: 0, bias: 100, wow: 0.05, drop: 0, fold: 0, print: NO_PRINT, dub: 0 };

/** ヒスノイズの実効値（基準の磁気の正弦波から −50 dB） */
const HISS = Math.SQRT1_2 * dbToAmp(-50);
/** 録音の前に 1 kHz から上を持ち上げる回路の係数。10 kHz の頭打ちが 315 Hz より早く来る */
const PRE = 1 - Math.exp((-2 * Math.PI * 1000) / FS);
/** しわの山で、テープがヘッドから離れる距離 [µm] と、そのときの音の大きさ。仮の値 */
const FOLD_SPACE = 14,
  FOLD_GAIN = 0.8;
/** はがれが通り道から外れているときに、それでも失われる割合。仮の値 */
const ASIDE = 0.3;

/** サンプルの間を読む係数。高い音まで大きさを保つ */
const TAPS = 16,
  PHASES = 128,
  SHIFT = Float32Array.from({ length: (PHASES + 1) * TAPS }, (_, i) => {
    const x = (i % TAPS) - TAPS / 2 + 1 - Math.floor(i / TAPS) / PHASES;
    return sinc(x) * (Math.abs(x) >= TAPS / 2 ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * x) / (TAPS / 2)));
  });
/** 配列 z の、端数のある位置 q の値 */
function between(z: Float32Array, q: number): number {
  const j = Math.floor(q),
    p = Math.round((q - j) * PHASES) * TAPS;
  let v = 0;
  for (let o = 0; o < TAPS; o++) v += SHIFT[p + o] * (z[j - TAPS / 2 + 1 + o] ?? 0);
  return v;
}

/** サンプル i の、元の音 */
export type Src = (i: number) => number;
export interface Part {
  /** テープに残った磁気 */
  m: Float32Array;
  /** 読んだ音。録音レベルの分は戻す */
  y: Float32Array;
}
/** 磁気の配列の両端に足す長さと、持ち上げる回路を落ち着かせる長さ [サンプル] */
const PAD = HALF + 8,
  WARM = 96;

/** 録る。a から n サンプルの、テープに残る磁気 */
function record(src: Src, t: Tape, ch: number, g: number, a: number, n: number): Float32Array {
  const k = NORMAL * dbToAmp(t.level),
    c = curveOf(t.bias),
    m = new Float32Array(n);
  let before = src(a - WARM - 1) * k,
    u = before;
  for (let i = -WARM; i < n; i++) {
    const x = src(a + i) * k;
    u += PRE * (magnet((x - (1 - PRE) * before) / PRE, c) - u);
    before = x;
    if (i >= 0) m[i] = u;
  }
  const hiss = grains(a, n, ch + g * 2);
  for (let i = 0; i < n; i++) m[i] += HISS * hiss[i];
  return m;
}
/** 巻いて重なった前後の層から移った磁気を足す */
function printOn(m: Float32Array, src: Src, t: Tape, a: number): void {
  if (t.print <= NO_PRINT) return;
  const n = m.length,
    c = fir('print', printed),
    k = NORMAL * dbToAmp(t.level + t.print),
    lap = Math.round(LAP * FS);
  for (const [away, gain] of [
    [lap, k * AHEAD],
    [-lap, k],
  ]) {
    const w = Float32Array.from({ length: n + 2 * HALF }, (_, i) => src(a + i + away - HALF));
    for (let i = 0; i < n; i++) m[i] += gain * conv(w, i + HALF, c);
  }
}
/** 磁性体のはがれた所の磁気を消す */
function peel(m: Float32Array, t: Tape, ch: number, a: number): void {
  const n = m.length;
  for (const s of spots('drop', t.drop, a / FS, (a + n) / FS)) {
    const g = onTrack(s, ch) ? 1 : ASIDE,
      end = Math.min(n, Math.ceil((s.at + s.w) * FS) - a);
    for (let i = Math.max(0, Math.floor((s.at - s.w) * FS) - a); i < end; i++) m[i] *= 1 - g * hole(s, (a + i) / FS);
  }
}
/** 同じ速さで読む。z[i] は、磁気の PAD + i 番目がヘッドに来たときの音 */
function read(m: Float32Array, t: Tape, a: number): Float32Array {
  const n = m.length - 2 * PAD,
    from = a + PAD,
    key = `${t.gap},${t.azi},${t.bias}`,
    near = fir(`${t.space},${key}`, (f) => response(f, t, t.bias)),
    folds = spots('fold', t.fold, from / FS, (from + n) / FS),
    off = folds.length
      ? fir(`fold,${t.space},${key}`, (f) => response(f, { ...t, space: t.space + FOLD_SPACE }, t.bias) * FOLD_GAIN)
      : near,
    z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    z[i] = conv(m, i + PAD, near);
    const up = folds.reduce((h, s) => Math.max(h, lift(s, (from + i) / FS)), 0);
    if (up > 0) z[i] += Math.sqrt(up) * (conv(m, i + PAD, off) - z[i]);
  }
  return z;
}

/** src を 1 回録って読む。from から n サンプル。g はダビングの何回目か（0 が最初） */
function pass(src: Src, t: Tape, ch: number, g: number, from: number, n: number): Part {
  const reach = Math.ceil(slipMax(t.wow) * FS) + TAPS,
    a = from - reach - PAD,
    m = record(src, t, ch, g, a, n + 2 * (reach + PAD));
  printOn(m, src, t, a);
  peel(m, t, ch, a);
  const z = read(m, t, a),
    k = makeup(t.bias) / (NORMAL * dbToAmp(t.level)),
    y = Float32Array.from({ length: n }, (_, i) => k * between(z, i + reach + slip((from + i) / FS, t.wow, g) * FS));
  return { m: m.slice(PAD + reach, PAD + reach + n), y };
}

/** 元の音 src を録り、ダビングを繰り返したテープの from から n サンプル。steps を渡すと、途中のテープも入れる */
export function play(src: Src, t: Tape, ch: number, from: number, n: number, steps?: Part[]): Part {
  const rest = Math.ceil(slipMax(t.wow) * FS) + TAPS + PAD + WARM + 8,
    go = (g: number, a: number, len: number): Part => {
      if (g === 0) return pass(src, t, ch, 0, a, len);
      const p = go(g - 1, a - rest, len + 2 * rest),
        o = from - (a - rest);
      steps?.push({ m: p.m.slice(o, o + n), y: p.y.slice(o, o + n) });
      return pass((i) => p.y[i - a + rest] ?? 0, t, ch, g, a, len);
    };
  return go(t.dub, from, n);
}
