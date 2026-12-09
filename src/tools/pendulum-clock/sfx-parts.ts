/** 振り子時計の音: 機械の部品（軸・爪・歯車・箱の中の空気）から箱までの伝わり */

import type { EscType } from './esc';
import { GEO, type Pt, W } from './model';
import {
  BOTTOM,
  C0,
  type Cx,
  FEET,
  FRONT,
  farField,
  gradS,
  LIS,
  onBottom,
  type Panel,
  PLATE_P,
  type PlateMode,
  RHO0,
  res,
  SEAT,
  sinS,
  unbaffled,
} from './sfx-plate';

/* ===== 機械の部品 ===== */
/** 機械の座標 [mm] を地板の上の点 [m] へ */
const onPlate = ([x, y]: Pt): Pt => [(x - GEO.soundPlate[0]) / 1000, (y - GEO.soundPlate[1]) / 1000];
/** 機械の座標 [mm] を前板の上の点 [m] へ（地板の中心が前板の 0.15, 0.115） */
const onFront = ([x, y]: Pt): Pt => [0.15 + x / 1000, 0.115 + y / 1000];
/** 柱（地板の四隅から 6 mm 内）。前の端はねじで前板に留まる */
const PILLARS: Pt[] = [
  [-46, -44],
  [46, -44],
  [-46, 50],
  [46, 50],
];
/** 柱の長さ（地板の間）と、ほぞの力の線から前板の板厚の中までの腕 [m]（ねじのせん断が前板を曲げるモーメントの腕） */
const PILLAR_L = 0.04,
  SCREW_ARM = 0.03;
/**
 * 軸の横の曲げの型（両端をほぞで支えた鋼の軸に車が載る）。w は低い周波数で 1 になる重み。η は油のほぞで 0.05。
 * がんぎ車: 軸 φ1.5 mm・40 mm、車と かな 1.5 g を 1/3 の所 → 約 900 Hz と 3.6 kHz。
 * アンクル: 軸 φ1.5 mm、アンクル 1.5〜3 g → 型ごとに 600〜800 Hz
 */
export interface Arbor {
  f: number[];
  w: number[];
  eta: number;
}
export const ESC_ARBOR: Arbor = { f: [900, 3600], w: [0.85, 0.15], eta: 0.05 },
  /** 3 番車の軸（車 2 g） */
  W3_ARBOR: Arbor = { f: [850, 3400], w: [0.85, 0.15], eta: 0.05 };
/**
 * 歯の力はがんぎ車を回す向きの力積でもある。その大半はがんぎ車自身の慣性が受け、かな（6 枚、半径 0.9 mm）と
 * 3 番車のかみ合いに伝わるのは、先の輪列の慣性の分（3 番車 6e-8 kg·m² を歯数比 12 の 2 乗で割り、がんぎ車 5e-8 と比べて 0.0084）
 */
export const MESH = { share: 0.0084, rp: 0.0009 };
/** 型ごとのアンクル: 軸の型と、アンクル自身の面外の型 [f, 重み]（直に鳴る） */
export const ANCHOR: Record<EscType, { arbor: Arbor; own: [number, number][][]; S: number }> = {
  /* 鋼の帯（厚さ 1.5 mm）を曲げた「へ」の字: 腕の面外の曲げ（片持ち 13 mm と 11 mm）が 6〜8 kHz に来る */
  recoil: {
    arbor: { f: [700, 3000], w: [0.85, 0.15], eta: 0.05 },
    own: [
      [
        [6300, 1],
        [8900, 0.35],
      ],
      [
        [7900, 1],
        [6300, 0.3],
      ],
    ],
    S: 3e-4,
  },
  /* 厚い一枚のアンクルに焼き入れた爪: 自身の型は 12 kHz より上で、弱い */
  graham: {
    arbor: { f: [780, 3300], w: [0.85, 0.15], eta: 0.05 },
    own: [
      [
        [12500, 0.4],
        [15500, 0.3],
      ],
      [
        [12900, 0.4],
        [15500, 0.3],
      ],
    ],
    S: 4e-4,
  },
  /* 広い板（厚さ 2.5 mm）の両端にピン: 板の腕の面外の型が 9〜10 kHz */
  brocot: {
    arbor: { f: [620, 2800], w: [0.85, 0.15], eta: 0.05 },
    own: [
      [
        [9300, 1],
        [10400, 0.4],
      ],
      [
        [10100, 1],
        [9300, 0.4],
      ],
    ],
    S: 5e-4,
  },
};
/** がんぎ車: 半径 12 mm・厚さ 0.5 mm の真鍮の円板を中心で固定（λ² は中心固定・縁自由の円板）。η は軸への固定と爪との接触で 0.008 */
const WK = Math.sqrt((1e11 * 0.0005 ** 2) / (12 * (1 - 0.34 ** 2) * 8500)) / (2 * Math.PI * 0.012 ** 2);
const ETA_WHEEL = 0.008;
const WHEEL = [3.75, 5.2, 9.0, 20.9, 26.0].map((l, i) => ({
  f: l * WK,
  Q: 1 / ETA_WHEEL,
  w: [1, 0.6, 0.45, 0.25, 0.2][i],
}));
/** 機械の全体（0.6 kg）をねじ 4 本（横の硬さ 1 本 2.5e6 N/m ほど）で前板に留めた揺れ: 並進 600 Hz・回転 950 Hz（木のねじ穴、η 0.15） */
const MOUNT = { ft: 600, fr: 950, eta: 0.15 };
/** 面内の力のうち面外へ移る割合（軸の傾き 2° ほど・柱の曲げ）と、その向き */
const TILT = { k: 0.04, uE: [0.6, 0.8] as Pt, uP: [-0.8, 0.6] as Pt };
/** 結合の大きさ（直に鳴る部品）: 歯の面の傾きで車の面外へ移る割合 */
const K_WHEEL = 0.03,
  K_ANCHOR = 0.03,
  /* アンクルは振り子の竿とつながり、爪は歯に触れている: η 0.006 */
  ETA_ANCHOR = 0.006;
/** 箱の中の空気: 内のり 280×200×120 mm。型の Q は木の壁の吸音と隙間で 18。外へは裏戸の透かし（1000 mm²） */
const CAV = { L: [0.28, 0.2, 0.12], Q: 18, out: 0.008, fH: 140, etaH: 0.3 };
/** 地板の音が箱の外へ出る割合（ガラス・透かし・隙間） */
const T_CASE = 0.35;

/** 力の加わる所と向き（脱進機の座標 [mm]、がんぎ車の中心が原点）。n は歯が受ける力の向き */
export interface Hit {
  type: EscType;
  side: 0 | 1;
  p: Pt;
  n: Pt;
}
/** esc.ts の計算で測った、型ごと・左右ごとの最初の当たりの点・向き・近づく速さ [mm/s] */
export const NOM: Record<EscType, [{ p: Pt; n: Pt; v: number }, { p: Pt; n: Pt; v: number }]> = {
  recoil: [
    { p: [-8.72, 8.25], n: [0.16, -0.99], v: 43 },
    { p: [8.37, 8.6], n: [-1.0, -0.04], v: 54 },
  ],
  graham: [
    { p: [-8.84, 8.11], n: [-0.7, -0.71], v: 51 },
    { p: [8.11, 8.84], n: [-0.7, 0.71], v: 52 },
  ],
  brocot: [
    { p: [-8.86, 8.1], n: [0.17, -0.98], v: 89 },
    { p: [8.05, 8.9], n: [-0.98, -0.22], v: 76 },
  ],
};

/** 軸の横の曲げを通る、車の力からほぞの力への伝わり（低い周波数で 1） */
export function arborT(a: Arbor, w: number): Cx {
  let re = 0,
    im = 0;
  for (let i = 0; i < a.f.length; i++) {
    const w0 = 2 * Math.PI * a.f[i],
      r = res(w, w0, a.eta);
    re += a.w[i] * w0 * w0 * r[0];
    im += a.w[i] * w0 * w0 * r[1];
  }
  return [re, im];
}
/**
 * 機械の伝わりの基底: 点 at（機械の座標 mm）に向き n の面内の単位の力（frontAt があれば前板の点を面外に打つ）。
 * 周波数によらない係数（型の形の値）を前もって求めておく
 */
interface BasisDef {
  at: Pt;
  n: Pt;
  frontAt?: Pt;
}
interface BasisPre {
  /** 地板の型の一般化力（単位の力あたり）・軸の傾きで面外へ移る力・機械の全体へ掛かる力とモーメント */
  cP: Float64Array;
  fn: number;
  fx: number;
  fy: number;
  mz: number;
  /** 足のまわりのモーメント（下の足の中点のまわり）[m] */
  mf: number;
  /** 前板を直に打つときの型の値 */
  cF?: Float64Array;
}
const MCX = (GEO.soundPlate[0] + GEO.soundPlate[2]) / 2,
  MCY = (GEO.soundPlate[1] + GEO.soundPlate[3]) / 2;
/** ねじの所の前板の型の係数: 面外の反力の 1/4・x と y のせん断の 1/4・モーメントの分（いずれも型ごと） */
const FRONT_PRE = (() => {
  const B = FRONT,
    nm = B.modes.length,
    aR = new Float64Array(nm),
    bX = new Float64Array(nm),
    bY = new Float64Array(nm),
    bM = new Float64Array(nm);
  let r2 = 0;
  for (const q of PILLARS) r2 += ((q[0] - MCX) / 1000) ** 2 + ((q[1] - MCY) / 1000) ** 2;
  B.modes.forEach((md, j) => {
    for (const q of PILLARS) {
      const [x, y] = onFront(q),
        g = gradS(md, B, x, y),
        dx = (q[0] - MCX) / 1000,
        dy = (q[1] - MCY) / 1000;
      aR[j] += sinS(md, B, x, y) / 4;
      bX[j] += (SCREW_ARM * g[0]) / 4;
      bY[j] += (SCREW_ARM * g[1]) / 4;
      bM[j] += SCREW_ARM * ((-dy / r2) * g[0] + (dx / r2) * g[1]);
    }
  });
  return { aR, bX, bY, bM };
})();
const volOf = (p: Panel, md: PlateMode) =>
  md.m % 2 && md.n % 2 ? (4 * p.a * p.b) / (md.m * md.n * Math.PI * Math.PI) : 0;
/**
 * 地板の型が柱から前板へ逃げる分の減衰。柱の反力 R = ω²μ∫φ（単位の振れあたり）を 4 本のねじで受け、
 * 前板を無限の板の点の動きやすさ Y∞ = 1/(8√(Dμ)) とみて η = R² Y∞ /(4 m ω³)（0.2 で頭打ち）
 */
function plateLeak(md: PlateMode, vol: number): number {
  if (!vol) return 0;
  const B = FRONT,
    Yinf = 1 / (8 * Math.sqrt(B.D * B.mu)),
    w = 2 * Math.PI * md.f,
    m = (PLATE_P.mu * PLATE_P.a * PLATE_P.b) / 4,
    R = w * w * PLATE_P.mu * vol;
  return Math.min(0.2, (R * R * Yinf) / (4 * m * w ** 3));
}
function basisPre(d: BasisDef): BasisPre {
  const P = PLATE_P,
    [x, y] = onPlate(d.at),
    u = d.at[1] < GEO.P[1] - 1 ? TILT.uE : TILT.uP,
    fn = TILT.k * (d.n[0] * u[0] + d.n[1] * u[1]),
    pls = PILLARS.map(onPlate),
    cP = new Float64Array(P.modes.length);
  P.modes.forEach((md, i) => {
    /* 軸の傾き: 面外の力 fn。柱: 力の半分が裏の地板から柱を通り、柱 1 本に 1/8、端のモーメントは力 × 長さ/2 */
    let c = fn * sinS(md, P, x, y);
    for (const q of pls) {
      const g = gradS(md, P, q[0], q[1]);
      c += ((d.n[0] * g[0] + d.n[1] * g[1]) * PILLAR_L) / 16;
    }
    cP[i] = c;
  });
  const out: BasisPre = {
    cP,
    fn,
    fx: d.n[0],
    fy: d.n[1],
    mz: ((d.at[0] - MCX) * d.n[1] - (d.at[1] - MCY) * d.n[0]) / 1000,
    mf: (d.at[0] * d.n[1] - (d.at[1] - FEET[0][1]) * d.n[0]) / 1000,
  };
  if (d.frontAt) {
    const [fx, fy] = onFront(d.frontAt);
    out.cF = Float64Array.from(FRONT.modes, (md) => sinS(md, FRONT, fx, fy));
    out.cP.fill(0);
    out.fn = out.fx = out.fy = out.mz = out.mf = 0;
  }
  return out;
}
/** 遠くの音圧の係数を粗い格子（step ビンごと）で求めておき、間は直線で埋める */
function ffTable(p: Panel, fs: number, N: number, kmax: number, step: number): Float64Array[] {
  const nc = Math.ceil(kmax / step) + 2;
  return p.modes.map((md) => {
    const t = new Float64Array(nc * 2);
    for (let c = 0; c < nc; c++) {
      const f = Math.max(1, (c * step * fs) / N),
        v = farField(p, md, 2 * Math.PI * f);
      t[2 * c] = v[0];
      t[2 * c + 1] = v[1];
    }
    return t;
  });
}
const BASES: BasisDef[] = [
  { at: GEO.E, n: [1, 0] },
  { at: GEO.E, n: [0, 1] },
  { at: GEO.P, n: [1, 0] },
  { at: GEO.P, n: [0, 1] },
  { at: W.bar.c, n: [0, -1] },
  { at: W.sbar.c, n: [0, -1] },
  { at: GEO.lock, n: [0.6, -0.8] },
  { at: [0, 0], n: [0, 0], frontAt: [0, -40] },
  { at: W.w3.c, n: [1, 0] },
  { at: W.w3.c, n: [0, 1] },
];
/** 周波数の格子での基底の伝わり（ビン 0〜N/2、単位の力 1 N → 聞く位置の音圧 [Pa]） */
interface BasisGrid {
  fs: number;
  N: number;
  kmax: number;
  H: { re: Float64Array; im: Float64Array }[];
}
let BGRID: BasisGrid | null = null;
export function basisGrid(fs: number, N: number): BasisGrid {
  if (BGRID && BGRID.fs === fs && BGRID.N === N) return BGRID;
  const fmax = Math.min(fs / 2 - 500, 16500),
    kmax = Math.floor((fmax * N) / fs),
    step = 8,
    pre = BASES.map(basisPre),
    P = PLATE_P,
    B = FRONT,
    mP = (P.mu * P.a * P.b) / 4,
    mB = (B.mu * B.a * B.b) / 4,
    ffP = ffTable(P, fs, N, kmax, step),
    ffB = ffTable(B, fs, N, kmax, step),
    D = BOTTOM,
    mD = (D.mu * D.a * D.b) / 4,
    ffD = ffTable(D, fs, N, kmax, step),
    wD = D.modes.map((md) => 2 * Math.PI * md.f),
    /* 足の所の底板の型の値（左・右） */
    fD = FEET.map((q) => D.modes.map((md) => sinS(md, D, ...onBottom(q)))),
    dFeet = (FEET[1][0] - FEET[0][0]) / 1000,
    vP = P.modes.map((md) => volOf(P, md)),
    vB = B.modes.map((md) => volOf(B, md)),
    wP = P.modes.map((md) => 2 * Math.PI * md.f),
    etaP = P.modes.map((md, i) => P.eta + plateLeak(md, vP[i])),
    wB = B.modes.map((md) => 2 * Math.PI * md.f),
    nb = BASES.length,
    H = BASES.map(() => ({ re: new Float64Array(N / 2 + 1), im: new Float64Array(N / 2 + 1) })),
    { aR, bX, bY, bM } = FRONT_PRE;
  /* 基底ごとの和（使い回す） */
  const pr = new Float64Array(nb),
    pi = new Float64Array(nb),
    rr = new Float64Array(nb),
    ri = new Float64Array(nb),
    ur = new Float64Array(nb),
    ui = new Float64Array(nb),
    br = new Float64Array(nb),
    bi = new Float64Array(nb);
  for (let k = 1; k <= kmax; k++) {
    const f = (k * fs) / N,
      w = 2 * Math.PI * f,
      c = Math.floor(k / step),
      u = k / step - c,
      /* 上の端 2 kHz は滑らかに落とす */
      roll = f > fmax - 2000 ? 0.5 + 0.5 * Math.cos((Math.PI * (f - fmax + 2000)) / 2000) : 1;
    pr.fill(0);
    pi.fill(0);
    rr.fill(0);
    ri.fill(0);
    ur.fill(0);
    ui.fill(0);
    br.fill(0);
    bi.fill(0);
    /* --- 地板の面外の型 --- */
    for (let i = 0; i < wP.length; i++) {
      const r = res(w, wP[i], etaP[i]),
        t = ffP[i],
        fr = t[2 * c] * (1 - u) + t[2 * c + 2] * u,
        fi = t[2 * c + 1] * (1 - u) + t[2 * c + 3] * u,
        /* 単位の一般化力の速さ v = jω r / m、その音圧 v × ff */
        vr = (-w * r[1]) / mP,
        vi = (w * r[0]) / mP,
        sr = vr * fr - vi * fi,
        si = vr * fi + vi * fr,
        /* 柱の反力のうち板の慣性の分 ω² μ q vol（q = r / m） */
        mr = (w * w * P.mu * vP[i] * r[0]) / mP,
        mi = (w * w * P.mu * vP[i] * r[1]) / mP;
      for (let b = 0; b < nb; b++) {
        const cc = pre[b].cP[i];
        if (cc === 0) continue;
        pr[b] += cc * sr;
        pi[b] += cc * si;
        rr[b] += cc * mr;
        ri[b] += cc * mi;
        /* 地板の体積速度（箱の空気を押す分は 0.3） */
        ur[b] += 0.3 * cc * vr * vP[i];
        ui[b] += 0.3 * cc * vi * vP[i];
      }
    }
    const ub = unbaffled(w, 0.06) * T_CASE;
    /* --- 機械の全体の揺れ → ねじ → 前板 --- */
    const Gt = res(w, 2 * Math.PI * MOUNT.ft, MOUNT.eta),
      Gr = res(w, 2 * Math.PI * MOUNT.fr, MOUNT.eta),
      wt = (2 * Math.PI * MOUNT.ft) ** 2,
      wr = (2 * Math.PI * MOUNT.fr) ** 2;
    for (let j = 0; j < wB.length; j++) {
      const r = res(w, wB[j], B.eta),
        t = ffB[j],
        fr = t[2 * c] * (1 - u) + t[2 * c + 2] * u,
        fi = t[2 * c + 1] * (1 - u) + t[2 * c + 3] * u,
        vr = (-w * r[1]) / mB,
        vi = (w * r[0]) / mB,
        sr = vr * fr - vi * fi,
        si = vr * fi + vi * fr,
        vv = vB[j];
      for (let b = 0; b < nb; b++) {
        const p = pre[b];
        /* 一般化力 Q = R aR + (Fx bX + Fy bY) Gt + Mz bM Gr、R = fn + 反力 */
        let Qr: number, Qi: number;
        if (p.cF) {
          Qr = p.cF[j];
          Qi = 0;
        } else {
          const sh = (p.fx * bX[j] + p.fy * bY[j]) * wt * (1 - SEAT.share),
            mo = p.mz * bM[j] * wr * (1 - SEAT.share);
          Qr = (p.fn + rr[b]) * aR[j] + sh * Gt[0] + mo * Gr[0];
          Qi = ri[b] * aR[j] + sh * Gt[1] + mo * Gr[1];
        }
        br[b] += Qr * sr - Qi * si;
        bi[b] += Qr * si + Qi * sr;
        /* 前板の内側の体積速度は箱の空気を押す */
        if (vv) {
          ur[b] += (Qr * vr - Qi * vi) * vv;
          ui[b] += (Qr * vi + Qi * vr) * vv;
        }
      }
    }
    /* --- 底板: 足の力 N = −Fy/2 ∓ M/d（機械の揺れ G を通す） --- */
    const Gs = res(w, 2 * Math.PI * SEAT.f, SEAT.eta),
      ws = (2 * Math.PI * SEAT.f) ** 2 * SEAT.share;
    for (let j = 0; j < wD.length; j++) {
      const r = res(w, wD[j], D.eta),
        t = ffD[j],
        fr = t[2 * c] * (1 - u) + t[2 * c + 2] * u,
        fi = t[2 * c + 1] * (1 - u) + t[2 * c + 3] * u,
        vr = (-w * r[1]) / mD,
        vi = (w * r[0]) / mD,
        sr = 0.5 * (vr * fr - vi * fi),
        si = 0.5 * (vr * fi + vi * fr),
        a0 = fD[0][j],
        a1 = fD[1][j];
      for (let b = 0; b < nb; b++) {
        const p = pre[b];
        if (p.cF) continue;
        /* 足の力の型への和（実数）× Gs */
        const q = (-p.fy / 2) * (a0 + a1) + (p.mf / dFeet) * (a0 - a1);
        if (q === 0) continue;
        const Qr = q * ws * Gs[0],
          Qi = q * ws * Gs[1];
        br[b] += Qr * sr - Qi * si;
        bi[b] += Qr * si + Qi * sr;
      }
    }
    const cv = cavityGain(w);
    for (let b = 0; b < nb; b++) {
      H[b].re[k] = roll * (pr[b] * ub + br[b] + ur[b] * cv[0] - ui[b] * cv[1]);
      H[b].im[k] = roll * (pi[b] * ub + bi[b] + ur[b] * cv[1] + ui[b] * cv[0]);
    }
  }
  BGRID = { fs, N, kmax, H };
  return BGRID;
}
/** 箱の中の空気の型（剛な壁の箱、体積速度 U を前の壁の中ほどに置き、裏の角から出す）＋穴の共鳴 */
const CAV_MODES = (() => {
  const [a, b, c] = CAV.L,
    o: { f: number; g: number }[] = [];
  for (let l = 0; l < 6; l++)
    for (let m = 0; m < 5; m++)
      for (let n = 0; n < 3; n++) {
        if (l + m + n === 0) continue;
        const f = (C0 / 2) * Math.sqrt((l / a) ** 2 + (m / b) ** 2 + (n / c) ** 2);
        if (f > 3500) continue;
        /* 源（前の壁 z = 0 の (0.5a, 0.55b)）と出口（裏の壁 z = c の (0.8a, 0.8b)）での型の値。∫ψ² = V/ε */
        const ps = Math.cos(l * Math.PI * 0.5) * Math.cos(m * Math.PI * 0.55),
          po = Math.cos(l * Math.PI * 0.8) * Math.cos(m * Math.PI * 0.8) * Math.cos(n * Math.PI),
          eps = (l ? 2 : 1) * (m ? 2 : 1) * (n ? 2 : 1);
        o.push({ f, g: ps * po * eps });
      }
  return o;
})();
/** 箱の中の空気: 体積速度 1 m³/s あたりの、聞く位置の音圧 */
function cavityGain(w: number): Cx {
  const V = CAV.L[0] * CAV.L[1] * CAV.L[2],
    k = (RHO0 * C0 * C0) / V;
  /* p = jω ρc²/V Σ ψψ/(ω0²(1+jη) − ω²) U。0 次の型は穴の質量と組んで共鳴（fH） */
  let sr = 0,
    si = 0;
  const h = res(w, 2 * Math.PI * CAV.fH, CAV.etaH);
  sr += h[0];
  si += h[1];
  for (const md of CAV_MODES) {
    const r = res(w, 2 * Math.PI * md.f, 1 / CAV.Q);
    sr += md.g * r[0];
    si += md.g * r[1];
  }
  return [-w * si * k * CAV.out, w * sr * k * CAV.out];
}
/** 小さな部品の型（がんぎ車・アンクル）を直に鳴らす: 速さ × 面積 S の点源 × 表裏の打ち消し */
export function small(modes: [number, number][], eta: number, mass: number, S: number, a: number, w: number): Cx {
  let re = 0,
    im = 0;
  for (const [f, k] of modes) {
    const r = res(w, 2 * Math.PI * f, eta);
    re += (k / mass) * r[0];
    im += (k / mass) * r[1];
  }
  /* 変位 → 速さ jω、点源 jωρ0 S/(2πr) */
  const g = ((w * w * RHO0 * S) / (2 * Math.PI * LIS.r)) * unbaffled(w, a);
  return [-g * re, -g * im];
}
/** がんぎ車とアンクルの、直に鳴る型の伝わり（歯に単位の力） */
export function partsH(h: Hit, w: number): Cx {
  const A = ANCHOR[h.type],
    wh = small(
      WHEEL.map((m) => [m.f, m.w]),
      ETA_WHEEL,
      0.0003,
      4.5e-4,
      0.012,
      w,
    ),
    an = small(A.own[h.side], ETA_ANCHOR, 0.0004, A.S, 0.012, w);
  return [K_WHEEL * wh[0] + K_ANCHOR * an[0], K_WHEEL * wh[1] + K_ANCHOR * an[1]];
}
