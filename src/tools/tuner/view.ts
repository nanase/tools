/**
 * 表示の形（DOM に依存しない）: 直線のメータの目盛り・合格の帯・針の位置、入力の波形、12 音のストロボの帯の縞。
 * メータの位置は、目盛りの左端（−目盛りの端 セント）を 0、右端を 1 とする割合。
 * 目盛りの線は viewBox 1000 × 100 に描き、横だけ伸ばして枠の幅に合わせる（上下に同じ刻みを向かい合わせに描く）
 */

import { findTrig } from '@lib/audio-input/trigger';

const f1 = (v: number) => v.toFixed(1);

/** ずれ cents [セント] の位置（目盛りの端 ±scale を 0・1 に） */
export const meterX = (cents: number, scale: number): number => 0.5 + cents / (2 * scale);

/** 目盛り: 枠と 10 セントごとの縦の線、細かい刻み（1 セント）、中くらいの刻み（5 セント）、太い刻み（10 セント） */
export function meterTicks(scale: number): { grid: string; minor: string; mid: string; major: string } {
  const tick = (x: number, h: number) => `M${f1(x)} 0V${h}M${f1(x)} 100V${100 - h}`;
  let grid = 'M0 0H1000M0 100H1000',
    minor = '',
    mid = '',
    major = '';
  for (let c = -scale; c <= scale; c++) {
    const x = 1000 * meterX(c, scale);
    if (c % 10 === 0) {
      major += tick(x, 30);
      grid += `M${f1(x)} 30V70`;
    } else if (c % 5 === 0) mid += tick(x, 20);
    else minor += tick(x, 11);
  }
  return { grid, minor, mid, major };
}

/** 合格の帯（±tol セント）の左右の端の位置。目盛りの外へははみ出さない */
export function zoneSpan(tol: number, scale: number): { x0: number; x1: number } {
  const t = Math.min(tol, scale);
  return { x0: meterX(-t, scale), x1: meterX(t, scale) };
}

/** 針の位置。端を少し越えたら止める */
export const needleX = (cents: number, scale: number): number =>
  meterX(Math.max(-1.04 * scale, Math.min(1.04 * scale, cents)), scale);

/* ---------- 入力の波形 ---------- */

/** 横軸の全体 [s] */
const OSC_SPAN = 0.01;
/** トリガを探し、縦の倍率を決める範囲 [s]。横軸の全体に、最も低い音（26 Hz）の 1 周期を足しても余る長さ */
const OSC_LOOK = 0.08;
/** 縦の倍率の上限を決める振幅。これより小さい音は拡大せず、無音の雑音を大きく見せない */
const OSC_FLOOR = 0.01;

/**
 * 入力の波形の線（viewBox 100 × 100）。x の末尾から、0 を上向きに横切る最も新しい点を左端にして描く。
 * 横切る点がなければ末尾をそのまま描く。音の有無を見るための表示なので、縦は振れ幅に合わせて拡大する
 */
export function oscTrace(x: Float64Array, fs: number): string {
  const v = x.subarray(-Math.round(OSC_LOOK * fs)),
    n = Math.round(OSC_SPAN * fs),
    end = v.length - n - 1;
  let pk = 0;
  for (const q of v) pk = Math.max(pk, Math.abs(q));
  const t = findTrig(v, 0, 'up', 0.3 * pk, 0, end),
    c = t < 0 ? end : t,
    k = 42 / Math.max(pk, OSC_FLOOR),
    i0 = Math.floor(c);
  let d = '';
  for (let i = i0; i <= i0 + n + 1; i++)
    d += `${d ? 'L' : 'M'}${((100 * (i - c)) / n).toFixed(2)} ${(50 - k * v[Math.min(i, v.length - 1)]).toFixed(1)}`;
  return d;
}

/* ---------- 12 音のストロボ ---------- */

/** 窓（viewBox 100 × 104）の帯 o（下から 0〜3 = 2〜5 オクターブ）の上端 */
export const bandY = (o: number): number => 78 - 25 * o;
/** 帯 o の縞の周期（上の帯ほど細かい。円盤の外側ほど区画が多いのと同じ） */
export const bandPeriod = (o: number): number => 48 / 2 ** o;

/** 帯 o の縞（位相 ph [周]。1 周で縞 1 本ぶん右へ動く）。窓の内側 x 3〜97 で切る */
export function stripes(o: number, ph: number): string {
  const P0 = bandPeriod(o),
    y0 = bandY(o),
    off = (((ph % 1) + 1) % 1) * P0;
  let d = '';
  for (let x = 3 - P0 + off; x < 97; x += P0) {
    const x0 = Math.max(3, x),
      x1 = Math.min(97, x + P0 / 2);
    if (x1 > x0) d += `M${f1(x0)} ${y0}H${f1(x1)}V${y0 + 23}H${f1(x0)}Z`;
  }
  return d;
}

/** 窓 p（ピッチクラス）・帯 o の基準の周波数 [Hz]。dev はピッチクラスごとの音律のずれ [セント] */
export function bandHz(p: number, o: number, a4: number, dev: readonly number[] | null): number {
  const n = 12 * (o + 3) + p;
  return a4 * 2 ** ((n - 69) / 12 + (dev ? dev[p] : 0) / 1200);
}

/**
 * 復調の低域通過（1 次を 2 段）の時定数 [s]。縞の遅れはおよそこの 2 倍。基準からずれた音ほど複素振幅が速く回って
 * 低域通過で弱まる。60 fps の画面では目のぼけが起きないので、さらに blur で速く流れる縞を薄くする
 */
export const STROBE_TAU = 0.03;
/** 復調する帯の数: 窓ごとに 2〜7 オクターブ（表示は 2〜5。上の 2 つは 1/2・1/4 の重ね写し用） */
const NO = 6;
/**
 * 帯 o には、1 つ上・2 つ上の帯の音も、縞が二重・四重に写って薄く止まって見える（機械式の円盤で、区画が点滅の 1/2・1/4 の帯）。
 * その見え方の重み。縞は帯 o の周期で描き、上の帯の位相の 1/2・1/4 で動かす（二重の縞が 1 本ぶん動くと、帯 o の縞の半分）
 */
const SUBS = [1, 0.3, 0.15] as const;
/** 音とみなす範囲: いちばん強い帯の振幅が、入力全体の振幅のこの割合を下回ると灰色、上回ると縞をはっきり描く */
const GATE = [0.08, 0.2] as const;
/** 入力全体の振幅の下限（これより静かなら灰色） */
const FLOOR = 1e-4;
/** 縞の濃さに掛けるぼけ: 毎秒 1.5 本より速いとぶれて薄くなり、7.5 本でほぼ灰色（機械式で、目が追えずにぼけるのと同じ） */
export const blur = (rate: number): number => {
  const a = Math.abs(rate);
  return a < 1.5 ? 1 : Math.max(0.1, 1 - (a - 1.5) / 6);
};
/** A4 で 1 セント = 0.254 Hz。「セント」の縞の速さは、周波数の差 × 439.7 / 帯の基準 */
const CENT_RATE = (0.254 * 1200) / Math.LN2;

/**
 * 12 音のストロボ（帯は窓 p・帯 o で p * 4 + o）。機械式で、入力で点滅するランプが基準の速さで回る円盤を照らすのと同じく、
 * 帯の基準の周波数 fb で入力を直交復調し、低域通過した複素振幅の角度を縞の位置に、大きさを縞の濃さにする。
 * 音高の推定を待たないので、鳴らした直後から写り、和音なら鳴っている音の窓がそれぞれ止まる。
 * feed に入力を標本の通し番号つきで渡し（位相を続けるため、番号は抜けなく続ける）、描画ごとに frame で縞を求める
 */
export class Strobe {
  /** 縞の位相 [周]・濃さ（0〜1） */
  readonly ph = new Float64Array(48);
  readonly c = new Float64Array(48);
  private readonly fb = new Float64Array(12 * NO);
  /** 2 段の低域通過の状態（実部・虚部） */
  private readonly z = new Float64Array(12 * NO * 4);
  /** 縞の位相（積算、1/2・1/4 にしても続くよう 4 周で折り返す）[周] と、前の frame の角度 [周] */
  private readonly acc = new Float64Array(12 * NO);
  private readonly prev = new Float64Array(12 * NO);
  private readonly q = new Float64Array(12 * NO);
  /** 縞の速さ [本/s]（ならした値） */
  private readonly rate = new Float64Array(12 * NO);
  /** 入力の 2 乗の低域通過（2 段） */
  private p1 = 0;
  private p2 = 0;
  private spd: 'hz' | 'cent' = 'hz';
  /** 最後に feed してからの時間 [s] */
  private age = Number.POSITIVE_INFINITY;

  /** 基準の周波数と縞の速さの決め方 */
  tune(a4: number, dev: readonly number[] | null, spd: 'hz' | 'cent'): void {
    for (let p = 0; p < 12; p++) for (let o = 0; o < NO; o++) this.fb[p * NO + o] = bandHz(p, o, a4, dev);
    this.spd = spd;
  }

  /** 前の入力を忘れる（入力元を変えたとき） */
  reset(): void {
    this.z.fill(0);
    this.p1 = this.p2 = 0;
  }

  /** x[from, to) を通す。pos0 は x[from] の通し番号、fs は標本化周波数 */
  feed(x: ArrayLike<number>, from: number, to: number, pos0: number, fs: number): void {
    if (to <= from) return;
    const al = 1 - Math.exp(-1 / (STROBE_TAU * fs)),
      z = this.z;
    for (let d = 0; d < 12 * NO; d++) {
      const f = this.fb[d] / fs,
        /* 基準の位相は通し番号から求める（frame ごとの区切り方に依らない） */
        th = 2 * Math.PI * ((f * pos0) % 1),
        cw = Math.cos(2 * Math.PI * f),
        sw = Math.sin(2 * Math.PI * f);
      let c = Math.cos(th),
        s = Math.sin(th),
        r1 = z[4 * d],
        i1 = z[4 * d + 1],
        r2 = z[4 * d + 2],
        i2 = z[4 * d + 3];
      for (let n = from; n < to; n++) {
        const v = x[n];
        r1 += al * (v * c - r1);
        i1 -= al * (v * s + i1);
        r2 += al * (r1 - r2);
        i2 += al * (i1 - i2);
        const c2 = c * cw - s * sw;
        s = s * cw + c * sw;
        c = c2;
      }
      z[4 * d] = r1;
      z[4 * d + 1] = i1;
      z[4 * d + 2] = r2;
      z[4 * d + 3] = i2;
    }
    let p1 = this.p1,
      p2 = this.p2;
    for (let n = from; n < to; n++) {
      p1 += al * (x[n] * x[n] - p1);
      p2 += al * (p1 - p2);
    }
    this.p1 = p1;
    this.p2 = p2;
    this.age = 0;
  }

  /** 描画ごとに、縞の位相と濃さを求める。入力が来なくなったら（停止）、縞は薄れて灰色に戻る */
  frame(dt: number): void {
    this.age += dt;
    if (this.age > 0.1) {
      for (let i = 0; i < 48; i++) this.c[i] *= Math.exp(-dt / 0.3);
      return;
    }
    const z = this.z,
      /* 正弦波 A sin の複素振幅は A/2、全体の √(平均の 2 乗 / 2) も A/2 */
      amp = Math.sqrt(Math.max(0, this.p2) / 2);
    let m = 0;
    for (let d = 0; d < 12 * NO; d++) {
      const r = z[4 * d + 2],
        i = z[4 * d + 3],
        a = Math.atan2(i, r) / (2 * Math.PI);
      let da = a - this.prev[d];
      da -= Math.round(da);
      this.prev[d] = a;
      const dv = da * (this.spd === 'hz' ? 1 : CENT_RATE / this.fb[d]);
      this.acc[d] = (this.acc[d] + dv) % 4;
      if (dt > 0) this.rate[d] += (dv / dt - this.rate[d]) * Math.min(1, dt / 0.05);
      this.q[d] = amp > FLOOR ? Math.hypot(r, i) / amp : 0;
      m = Math.max(m, this.q[d]);
    }
    const gate = Math.max(0, Math.min(1, (m - GATE[0]) / (GATE[1] - GATE[0]))),
      M = Math.max(m, 1e-12);
    for (let p = 0; p < 12; p++)
      for (let o = 0; o < 4; o++) {
        let best = 0,
          k = 0;
        SUBS.forEach((w, j) => {
          const d = p * NO + o + j,
            /* 1/2・1/4 の重ね写しは、帯 o の縞としては 1/2・1/4 の速さ */
            g = ((w * this.q[d]) / M) * blur(this.rate[d] / 2 ** j);
          if (g > best) {
            best = g;
            k = j;
          }
        });
        const i = p * 4 + o;
        this.c[i] = Math.min(1, 1.15 * best) * gate;
        this.ph[i] = this.acc[p * NO + o + k] / 2 ** k;
      }
  }
}
