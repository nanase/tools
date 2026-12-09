/** 振り子時計の音: ゴング（渦巻きの鋼線の型と、台から裏板へ伝わる音） */

import { cmul } from '@lib/num/complex-pair';
import type { Pt } from './model';
import { halfSine } from './sfx-grid';
import { BACK, type Cx, farField, gradS, RHO0, res, sinS } from './sfx-plate';

/* ===== ゴング ===== */
/** 渦巻きのゴング: 直径 2.3 mm・長さ 1.4 m の鋼線を根元で台に固定。ハンマーは根元から 30 mm を打つ */
const GG = { d: 0.0023, L: 1.4, E: 2.05e11, rho: 7850, nu: 0.29, xh: 0.03, Rc: 0.045 };
interface GongMode {
  f: number;
  /** 0: 巻きの面内、1: 面外 */
  fam: 0 | 1;
  bl: number;
  eta: number;
  /** ハンマーの点での型の値・根元の力（単位の変位あたり）[N/m] */
  phi: number;
  root: number;
}
const sigOf = (bl: number) => (bl > 12 ? 1 : (Math.cosh(bl) + Math.cos(bl)) / (Math.sinh(bl) + Math.sin(bl)));
const phiAt = (bl: number, x: number) => {
  const s = sigOf(bl),
    b = (bl / GG.L) * x;
  /* 大きな βx では cosh − σ sinh を指数で */
  const hyp = bl > 12 ? Math.exp(-b) : Math.cosh(b) - s * Math.sinh(b);
  return hyp - Math.cos(b) + s * Math.sin(b);
};
/** ゴングの型（60 Hz〜6 kHz と、接触を解くための 20 kHz まで） */
function gongAll(fmax: number): GongMode[] {
  const { d, L, E, rho, nu } = GG,
    A = (Math.PI * d * d) / 4,
    I = (Math.PI * d ** 4) / 64,
    c = Math.sqrt((E * I) / (rho * A)),
    out: GongMode[] = [];
  for (let n = 1; n <= 200; n++) {
    const bl = n === 1 ? 1.8751 : n === 2 ? 4.6941 : n === 3 ? 7.8548 : ((2 * n - 1) * Math.PI) / 2,
      beta = bl / L,
      f0 = ((beta * beta) / (2 * Math.PI)) * c;
    if (f0 > fmax) break;
    if (f0 < 60) continue;
    /* 巻き（半径 Rc）による分かれ: 輪の面内と面外の式の比 √((n²+1+ν)/(n²+1))、n は βRc（2 未満は 2） */
    const nr = Math.max(2, beta * GG.Rc),
      split = Math.sqrt((nr * nr + 1 + nu) / (nr * nr + 1)) - 1;
    for (const fam of [0, 1] as const) {
      const f = fam === 0 ? f0 * (1 + split / 2) : f0 * (1 - split / 2),
        w = 2 * Math.PI * f,
        /* 鋼の内部摩擦 2e-4、台のねじ止めの摩擦 2e-4、熱弾性（Zener: Δ 2.4e-3、緩和 d²/(π²κ)、κ 1.4e-5）、空気の粘性 */
        tz = (d * d) / (Math.PI * Math.PI * 1.4e-5),
        ted = (2.4e-3 * w * tz) / (1 + (w * tz) ** 2),
        air = (RHO0 / rho) * 2 * Math.SQRT2 * (Math.sqrt((2 * 1.5e-5) / w) / (d / 2)),
        root = E * I * 2 * sigOf(bl) * beta ** 3;
      out.push({ f, fam, bl, eta: 2e-4 + 2e-4 + ted + air, phi: phiAt(bl, GG.xh), root });
    }
  }
  return out;
}
/** 裏板のゴングの台の点（裏板の座標 [m]）と、台の高さ（面内の力を曲げモーメントに変える腕） */
const GBLOCK = { at: [0.06, 0.05] as Pt, h: 0.015 };
/** 裏板の、台の点での速さの伝わり Y(ω)（面外の力 1 N あたり）と、聞く位置の音圧（板の向こうへ回る分 0.7） */
function backBoard(w: number, Fn: number, M: Pt): { Y: Cx; p: Cx } {
  const B = BACK,
    mB = (B.mu * B.a * B.b) / 4;
  let yr = 0,
    yi = 0,
    pr = 0,
    pi = 0;
  for (const md of B.modes) {
    const ph = sinS(md, B, GBLOCK.at[0], GBLOCK.at[1]),
      g = gradS(md, B, GBLOCK.at[0], GBLOCK.at[1]),
      Q = Fn * ph + M[0] * g[0] + M[1] * g[1],
      r = res(w, 2 * Math.PI * md.f, B.eta),
      v: Cx = [(-w * r[1] * Q) / mB, (w * r[0] * Q) / mB];
    yr += (-w * r[1] * ph * ph) / mB;
    yi += (w * r[0] * ph * ph) / mB;
    const o = cmul(v, farField(B, md, w));
    pr += o[0];
    pi += o[1];
  }
  return { Y: [yr, yi], p: [0.7 * pr, 0.7 * pi] };
}
/**
 * 打った音を作る。ハンマー（質量 6 g、速さ v0）と線の型を、革の接触 F = K δ^p (1 + λ δ̇) で一緒に解き、
 * 離れたあとの型の振れから、台 → 裏板 → 聞く位置への音を型ごとに足す
 */
export function gongSound(fs: number, len: number): Float32Array {
  const ms = gongAll(20000),
    { d, L, rho } = GG,
    mModal = rho * ((Math.PI * d * d) / 4) * L,
    /* ハンマーは面内（巻きの半径の向き）を打つ。面外の族へは打つ面の傾きとねじれで 0.35 */
    proj = ms.map((g) => g.phi * (g.fam ? 0.35 : 1)),
    q = new Float64Array(ms.length),
    qd = new Float64Array(ms.length),
    w0 = ms.map((g) => 2 * Math.PI * g.f);
  /* 革: K は 50 N で 0.25 mm 縮む硬さ、p 2、λ 0.6 s/m */
  const K = 50 / 2.5e-4 ** 2,
    pw = 2,
    lam = 0.6,
    mh = 0.006,
    dt = 1 / 400000;
  let xh = 0,
    vh = 0.7,
    t = 0,
    started = false;
  const force: number[] = [];
  for (let it = 0; it < 4000; it++) {
    let y = 0,
      yd = 0;
    for (let i = 0; i < ms.length; i++) {
      y += proj[i] * q[i];
      yd += proj[i] * qd[i];
    }
    const del = xh - y,
      F = del > 0 ? Math.max(0, K * del ** pw * (1 + lam * (vh - yd))) : 0;
    if (F > 0) started = true;
    force.push(F);
    vh -= (F / mh) * dt;
    xh += vh * dt;
    for (let i = 0; i < ms.length; i++) {
      const a = (F * proj[i]) / mModal - w0[i] * w0[i] * q[i] - ms[i].eta * w0[i] * qd[i];
      qd[i] += a * dt;
      q[i] += qd[i] * dt;
    }
    t += dt;
    if (started && F === 0 && vh < 0) break;
  }
  const tc = t;
  /* 台の力: 面外の族は根元のせん断の力、面内の族は台の高さで曲げモーメントに変わる分（0.2） */
  const n = Math.round(len * fs),
    out = new Float64Array(n);
  for (let i = 0; i < ms.length; i++) {
    const g = ms[i];
    if (g.f > Math.min(12000, fs / 2 - 500)) continue;
    const w = w0[i],
      Fb = g.fam ? g.root : 0.2 * g.root,
      Mb: Pt = g.fam ? [0, (g.root * GBLOCK.h) / 2] : [(g.root * GBLOCK.h) / 2, 0],
      bb = backBoard(w, Fb, Mb),
      /* 裏板へ逃げる分の減衰 η = |c|² Re(Y)/(m ω³)（大きすぎる値は 0.004 で頭打ち） */
      eta = g.eta + Math.min(0.004, (Fb * Fb * Math.max(0, bb.Y[0])) / (mModal * w ** 3)),
      /* 離れた時刻の振れ（q, q̇）から、e^{−ηω t/2}(A cos + B sin) の形で鳴らす */
      sg = (eta * w) / 2,
      wd = w * Math.sqrt(1 - (eta * eta) / 4),
      A0 = q[i],
      B0 = (qd[i] + sg * q[i]) / wd,
      /* 音圧 = 裏板の伝わり（根元の力は変位 q に比例）: p = bb.p × q */
      pr = bb.p[0],
      pim = bb.p[1];
    /* p(t) = Re{(pr + j pim) · q̃(t)}、q̃ は解析信号: q = A cos + B sin → q̃ = (A − jB) e^{jωt} */
    const cr = pr * A0 + pim * B0,
      ci = pim * A0 - pr * B0;
    const amp = Math.hypot(cr, ci);
    if (amp === 0) continue;
    const decay = 1 / sg,
      i0 = Math.round(tc * fs),
      m = Math.min(n - i0, Math.round(decay * fs * 9)),
      rot = [Math.cos(wd / fs), Math.sin(wd / fs)],
      ed = Math.exp(-sg / fs);
    let zr = cr,
      zi = ci;
    for (let k = 0; k < m; k++) {
      out[i0 + k] += zr;
      const nr = (zr * rot[0] - zi * rot[1]) * ed;
      zi = (zr * rot[1] + zi * rot[0]) * ed;
      zr = nr;
    }
  }
  /*
   * ハンマーの当たりの力は、30 mm の所では線が硬いので、ほぼ静的に根元へ行く。面内の力なので台の高さで曲げに変わる分（0.2）が
   * 裏板そのものを鳴らす（どん、という音）
   */
  const fsr = 400000,
    Jt = force.reduce((s, v) => s + v, 0) / fsr;
  const tauH = force.filter((v) => v > 0).length / fsr;
  const thump = new Float64Array(n);
  for (const md of BACK.modes) {
    if (md.f > 8000) continue;
    const w = 2 * Math.PI * md.f,
      mB = (BACK.mu * BACK.a * BACK.b) / 4,
      ph = sinS(md, BACK, GBLOCK.at[0], GBLOCK.at[1]),
      pulse = halfSine(md.f, tauH),
      ff = farField(BACK, md, w),
      /* 単位の力積の応答: 速さ v(t) = (J φ/m) e^{−σt} cos(ωt)。音圧 = v × ff */
      amp = ((0.2 * Jt * ph) / mB) * Math.hypot(pulse[0], pulse[1]) * 0.7,
      z: Cx = cmul([amp, 0], ff),
      sg = (BACK.eta * w) / 2,
      mm = Math.min(n, Math.round((9 / sg) * fs)),
      rot = [Math.cos(w / fs), Math.sin(w / fs)],
      ed = Math.exp(-sg / fs);
    let zr = z[0],
      zi = z[1];
    for (let k = 0; k < mm; k++) {
      thump[k] += zr;
      const nr = (zr * rot[0] - zi * rot[1]) * ed;
      zi = (zr * rot[1] + zi * rot[0]) * ed;
      zr = nr;
    }
  }
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = out[i] + thump[i];
  return o;
}
