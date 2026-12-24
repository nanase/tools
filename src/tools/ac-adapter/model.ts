/**
 * ACアダプタの計算。フライバック方式の 5 V・2.4 A の小さなアダプタを、不連続モード（次のオンまでにトランスが空になる）で扱う。
 * 値の出どころは SOURCES.md にある
 */
import { mod } from '@lib/num/mod';

/** コンセントの周波数 [Hz] */
export const HZ = 50,
  /** スイッチの周波数 [Hz] */
  FSW = 65e3,
  /** 100 V 側のコイルのインダクタンス [H] と、5 V 側に対する巻数の比 */
  LP = 600e-6,
  NR = 14,
  /** 出力ダイオードの順電圧 [V] */
  VF = 0.5,
  /** トランスに入れた電力のうち、機器に届く割合。出力ダイオードの損失も含む */
  EFF = 0.8,
  /** 整流ダイオード 2 本の順電圧 [V] */
  VB = 1.8,
  /** 平滑コンデンサと出力コンデンサ [F] */
  CIN = 33e-6,
  COUT = 1000e-6,
  /** オン時間の上限 [s] */
  TON_MAX = 0.45 / FSW;
const PK = Math.SQRT2;
/** コンセントの電圧の最大値 [V] */
export const peak = (vac: number): number => vac * PK;

export interface Opt {
  /** コンセントの電圧（実効値）[V] */
  vac: number;
  /** 機器が使う電流 [A] */
  load: number;
  /** 平滑コンデンサがある */
  cap: boolean;
  /** 出力の電圧を見て調整する */
  fb: boolean;
}
export interface Run {
  /** コンセントの 1 周期を分けた数 */
  n: number;
  /** 1 周期の電圧 [V]: コンセント・整流後・平滑後・出力 */
  ac: Float32Array;
  rect: Float32Array;
  bus: Float32Array;
  out: Float32Array;
  /** 整流ダイオードを通る電流 [A] */
  ibr: Float32Array;
  /** オン時間 [s] と電流の山 [A]（1 周期の平均） */
  ton: number;
  ipk: number;
  busMin: number;
  busMax: number;
  outMin: number;
  outMax: number;
  outAvg: number;
}
/** 自動調整を切ったときのオン時間 [s]。100 V・1 A のとき（平滑後の平均は 134 V）に 5 V になる */
const TON0 = Math.sqrt((2 * 5) / EFF / LP / FSW) * (LP / 134);
/** 出力の部品が壊れるとみなす電圧 [V]。計算はここで止める */
export const V_BREAK = 12;

/** コンセントの 1 周期を細かく分け、値がくり返すまで計算する。スイッチの 1 回ごとの波は平均で扱う */
export function run(o: Opt): Run {
  const n = 400,
    dt = 1 / HZ / n,
    f = () => new Float32Array(n),
    r: Run = {
      n,
      ac: f(),
      rect: f(),
      bus: f(),
      out: f(),
      ibr: f(),
      ton: 0,
      ipk: 0,
      busMin: 1e9,
      busMax: 0,
      outMin: 1e9,
      outMax: 0,
      outAvg: 0,
    };
  let bus = peak(o.vac) - VB,
    vo = 5,
    pin = 5;
  for (let c = 0; c < 40; c++) {
    const last = c === 39;
    if (last) r.ton = r.ipk = r.outAvg = 0;
    for (let i = 0; i < n; i++) {
      const v = peak(o.vac) * Math.sin((2 * Math.PI * i) / n),
        a = Math.max(0, Math.abs(v) - VB);
      let ib = 0;
      /* 平滑コンデンサは、整流後の電圧が上回る間だけ充電される */
      if (o.cap) {
        const q = Math.sqrt(Math.max(1, bus * bus - (2 * pin * dt) / CIN));
        if (a > q) {
          ib = (CIN * (a - bus)) / dt + pin / a;
          bus = a;
        } else bus = q;
      } else {
        bus = a;
        ib = pin / Math.max(20, a);
      }
      let ton = TON0;
      if (o.fb) {
        /* 出力が 5 V から離れるほど、送る電力を増減する */
        const want = Math.max(0, vo * (o.load + 60 * (5 - vo)));
        ton = bus > 8 ? Math.min(TON_MAX, (Math.sqrt((2 * want) / EFF / LP / FSW) * LP) / bus) : 0;
      }
      const ip = (bus * ton) / LP;
      pin = 0.5 * LP * ip * ip * FSW;
      const is = (pin * EFF) / Math.max(vo, 1),
        il = o.load * Math.min(1, vo / 1.5);
      vo = Math.max(0, Math.min(V_BREAK, vo + ((is - il) * dt) / COUT));
      if (last) {
        r.ac[i] = v;
        r.rect[i] = a;
        r.bus[i] = bus;
        r.out[i] = vo;
        r.ibr[i] = ib;
        r.ton += ton / n;
        r.outAvg += vo / n;
        r.busMin = Math.min(r.busMin, bus);
        r.busMax = Math.max(r.busMax, bus);
        r.outMin = Math.min(r.outMin, vo);
        r.outMax = Math.max(r.outMax, vo);
      }
    }
  }
  r.ipk = (((r.busMin + r.busMax) / 2) * r.ton) / LP;
  return r;
}

export interface Hf {
  /** トランスの 100 V 側（p）と 5 V 側（s）の電圧 [V] と電流 [A] */
  vp: number;
  vs: number;
  ip: number;
  is: number;
  on: boolean;
}
/** スイッチの 1 周期の中の、u（0〜1）の時点。vdc は平滑後の電圧、vo は出力の電圧 */
export function hf(u: number, vdc: number, ton: number, vo: number): Hf {
  const T = 1 / FSW,
    t = mod(u, 1) * T,
    ipk = (vdc * ton) / LP,
    vr = NR * (vo + VF),
    tr = (LP * ipk) / vr;
  if (t < ton) return { vp: vdc, vs: -vdc / NR, ip: (vdc * t) / LP, is: 0, on: true };
  if (t < ton + tr) {
    const k = 1 - (t - ton) / tr;
    return { vp: -vr, vs: vr / NR, ip: 0, is: ipk * NR * k, on: false };
  }
  /* トランスが空になった後は、次のオンまで電圧が揺れながら 0 に近づく */
  const q = t - ton - tr,
    r = -vr * Math.cos((2 * Math.PI * q) / 1.9e-6) * Math.exp(-q / 1.6e-6);
  return { vp: r, vs: -r / NR, ip: 0, is: 0, on: false };
}
