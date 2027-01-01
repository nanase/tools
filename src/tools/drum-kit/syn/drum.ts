/** 太鼓: 2 枚の膜・胴の中の空気・ばち・響き線を、膜の振動の形（モード）ごとに時間の順に計算する */
import { lcgNr } from '@lib/num/rng';
import { besselJ, dJ, zerosDJ, zerosJ } from './bessel';
import { RATE } from './fourier';

const AIR = { rho: 1.2, c: 343 },
  DT = 1 / RATE;

export interface Head {
  /** 面密度 [kg/m²] */
  sigma: number;
  /** 張力で決まる波の速さ [m/s] */
  c: number;
  /** 減り方: 一定の分と、1 kHz あたりの分 [1/s] */
  a0: number;
  a1: number;
}
/** 響き線 */
export interface Wires {
  /** 1 点の質量 [kg] */
  mass: number;
  /** 膜へ押し付ける力 [N] */
  hold: number;
  /** 触れたときのばねの強さ [N/m] */
  k: number;
  /** 隣の点とのつながりの強さ [N/m] */
  tension: number;
  loss: number;
  /** ぶつかる音の大きさと、通す高さの範囲 [Hz] */
  out: number;
  lo: number;
  hi: number;
  /** 膜の直径に対する長さの割合 */
  len: number;
}
export interface Drum {
  /** 半径と胴の深さ [m] */
  a: number;
  depth: number;
  /** 叩く側の膜と裏側の膜 */
  bat: Head;
  res: Head;
  /** 音として出ていく分の減り方 */
  rad: number;
  /** 揺れが大きいときに張力が増える割合 */
  glide: number;
  /** 計算するモードの上限 [Hz] */
  fmax: number;
  wires?: Wires;
  /** 聴く角度の正弦 */
  sin: number;
  /** 裏側の膜の聞こえ方 */
  back: number;
  /** 胴の空気の損失 */
  cav: number;
  /** 節の直径が 1 本増えるごとの、音の出にくさ */
  mw: number;
  /** ばちの先が当たる音: 大きさ・長さ [s]・中心の高さ [Hz] */
  click: { g: number; tau: number; f: number };
}
/** 触れたときの力は k × へこみ^p。r は触れる広さの半径 [m] */
export interface Mallet {
  mass: number;
  k: number;
  p: number;
  r: number;
}
export interface Hit {
  /** 中心からの距離（半径に対する割合） */
  at: number;
  /** ばちの速さ [m/s] */
  v: number;
  /** 波形の長さ [s] */
  len: number;
  seed: number;
}
/** 1 枚の膜のモード。q・q1 は今と 1 つ前の時刻の揺れ */
export interface Modes {
  n: number;
  /** 節の直径の数・波数 [1/m]・振動数 [Hz]・減り方 [1/s] */
  m: Int32Array;
  k: Float64Array;
  f: Float64Array;
  al: Float64Array;
  q: Float64Array;
  q1: Float64Array;
  /** 時間を 1 つ進める式の係数。b は力に掛ける */
  c1: Float64Array;
  c2: Float64Array;
  b: Float64Array;
  /** 叩いた場所での形・聴く場所への出方・張力が増えたときの効き方・張力の増え方への寄与 */
  phi: Float64Array;
  g: Float64Array;
  ge: Float64Array;
  en: Float64Array;
  force: Float64Array;
}

/** 聴く向きへ出る割合: ∫ J_m(kr) J_m(βr) r dr の形 */
function beam(m: number, k: number, a: number, beta: number): number {
  const d = k * k - beta * beta;
  return Math.abs(d) < 1e-6 * k * k ? 0 : (-k * a * dJ(m, k * a) * besselJ(m, beta * a)) / d;
}

/** J_m の零点。前に求めた範囲で足りるときは使い回す */
const found = new Map<number, { max: number; z: number[] }>();
function rootsJ(m: number, max: number): number[] {
  let had = found.get(m);
  if (!had || had.max < max) {
    had = { max, z: zerosJ(m, max) };
    found.set(m, had);
  }
  return had.z.filter((z) => z < max);
}

/** 半径 rs・触れる広さ tip で叩く膜のモード。叩いた場所でほとんど動かないもの（prune 未満）は省く */
function modes(d: Drum, h: Head, fmax: number, rs: number, tip: number, prune: number): Modes {
  const rows: { m: number; k: number; w: number; al: number; phi: number; g: number; mass: number; norm: number }[] =
      [],
    { a } = d,
    kmax = (2 * Math.PI * fmax) / h.c;
  for (let m = 0; m < 200; m++) {
    const zs = rootsJ(m, kmax * a);
    if (!zs.length) break;
    let any = false;
    for (const z of zs) {
      const k = z / a,
        j1 = besselJ(m + 1, z),
        norm = (Math.PI * a * a * j1 * j1) / (m ? 2 : 1),
        phi = besselJ(m, k * rs) * Math.exp(-((k * tip) ** 2) / 8);
      if (Math.abs(phi) / Math.abs(j1) < prune && m > 2) continue;
      any = true;
      /* 膜と一緒に動く空気の分だけ重くなる */
      const sigma = h.sigma + AIR.rho / k,
        f = (h.c * k * Math.sqrt(h.sigma / sigma)) / (2 * Math.PI),
        w = 2 * Math.PI * f;
      /* 節の直径が少ないほど空気を押しやすく、早く減る */
      const x = (w * a) / AIR.c / (m + 1),
        push = x ** (2 * m + 2) / (1 + x ** (2 * m + 2)),
        rad = d.rad * push * (m === 0 ? 1 / (1 + 0.15 * (z - 2.4)) : 0.8 / (1 + 0.15 * (z - m)));
      rows.push({
        m,
        k,
        w,
        al: h.a0 + (h.a1 * f) / 1000 + rad,
        phi,
        g: beam(m, k, a, (w / AIR.c) * d.sin) * 2 * Math.PI * (m % 4 > 1 ? -1 : 1) * d.mw ** Math.min(m, 3),
        mass: sigma * norm,
        norm,
      });
    }
    if (!any && m > 6) break;
  }
  rows.sort((x, y) => x.al - y.al);
  const n = rows.length,
    col = (f: (r: (typeof rows)[number]) => number) => Float64Array.from(rows, f);
  return {
    n,
    m: Int32Array.from(rows, (r) => r.m),
    k: col((r) => r.k),
    f: col((r) => r.w / (2 * Math.PI)),
    al: col((r) => r.al),
    q: new Float64Array(n),
    q1: new Float64Array(n),
    c1: col((r) => 2 * Math.exp(-r.al * DT) * Math.cos(Math.sqrt(Math.max(0, r.w * r.w - r.al ** 2)) * DT)),
    c2: col((r) => Math.exp(-2 * r.al * DT)),
    b: col((r) => (DT * DT) / r.mass),
    phi: col((r) => r.phi),
    g: col((r) => r.g),
    ge: col((r) => (r.w * DT) ** 2),
    en: col((r) => r.k * r.k * r.norm),
    force: new Float64Array(n),
  };
}

/** 胴の空気の振動の形 1 つと、それぞれの膜とのつながり（モードの番号 i と強さ c） */
interface Air {
  kap: number;
  w2: number;
  bat: { i: Int32Array; c: Float64Array };
  res: { i: Int32Array; c: Float64Array };
  x: number;
  x1: number;
}
function cavity(d: Drum, B: Modes, R: Modes): Air[] {
  const out: Air[] = [],
    { a, depth } = d;
  for (let m = 0; m <= 5; m++)
    for (const z of zerosDJ(m, 14)) {
      const k = z / a,
        norm =
          z === 0 ? Math.PI * a * a : (Math.PI * a * a * (1 - (m * m) / (z * z)) * besselJ(m, z) ** 2) / (m ? 2 : 1);
      const link = (S: Modes) => {
        const i: number[] = [],
          c: number[] = [];
        for (let j = 0; j < S.n; j++) {
          if (S.m[j] !== m || S.f[j] >= 2500) continue;
          const al = S.k[j];
          i.push(j);
          c.push(((m ? 1 : 2) * Math.PI * (-al * a * dJ(m, al * a) * besselJ(m, k * a))) / (al * al - k * k));
        }
        return { i: Int32Array.from(i), c: Float64Array.from(c) };
      };
      out.push({
        kap: (AIR.rho * AIR.c ** 2) / (depth * norm),
        w2: (AIR.c * k) ** 2,
        bat: link(B),
        res: link(R),
        x: 0,
        x1: 0,
      });
    }
  return out;
}

/** 膜を時刻 1 つ分進め、聴く場所へ出る加速度を返す。bend は張力が増えた割合 */
function step(S: Modes, n: number, bend: number): number {
  const { q, q1, c1, c2, b, g, ge, force } = S;
  let acc = 0;
  for (let j = 0; j < n; j++) {
    const x = q[j],
      nx = c1[j] * x - c2[j] * q1[j] + b[j] * force[j] - bend * ge[j] * x;
    acc += g[j] * (nx - 2 * x + q1[j]);
    q1[j] = x;
    q[j] = nx;
  }
  return acc;
}

/** 響き線を並べる本数と、1 本の点の数 */
const LINES = 5,
  DOTS = 11;
class WireBed {
  readonly n = LINES * DOTS;
  readonly z = new Float64Array(this.n);
  private readonly z1 = new Float64Array(this.n);
  private readonly f = new Float64Array(this.n);
  private readonly hold = new Float64Array(this.n);
  private readonly shape: Float64Array;
  private lp = 0;
  private lo = 0;
  private readonly kHi: number;
  private readonly kLo: number;
  constructor(
    private readonly w: Wires,
    private readonly R: Modes,
    a: number,
    rand: () => number,
  ) {
    const { n } = R;
    this.shape = new Float64Array(this.n * n);
    this.kHi = 1 - Math.exp((-2 * Math.PI * w.hi) / RATE);
    this.kLo = 1 - Math.exp((-2 * Math.PI * w.lo) / RATE);
    for (let l = 0; l < LINES; l++)
      for (let p = 0; p < DOTS; p++) {
        const i = l * DOTS + p,
          x = ((p - (DOTS - 1) / 2) / ((DOTS - 1) / 2)) * w.len * a,
          y = (l - (LINES - 1) / 2) * 0.0095,
          r = Math.hypot(x, y),
          th = Math.atan2(y, x) + 1.1;
        for (let j = 0; j < n; j++) this.shape[i * n + j] = besselJ(R.m[j], R.k[j] * r) * Math.cos(R.m[j] * th);
        this.hold[i] = w.hold * (0.6 + 0.8 * rand());
        this.z[i] = this.z1[i] = -this.hold[i] / w.k;
      }
  }
  /** 裏側の膜に力を返し、ぶつかる音の大きさを返す */
  step(): number {
    const { w, R, z, z1, f, hold, shape } = this,
      { n, q, force } = R;
    let snd = 0;
    for (let k = 0; k < this.n; k++) {
      const o = k * n;
      let y = 0;
      for (let j = 0; j < n; j++) y += shape[o + j] * q[j];
      const del = y - z[k],
        net = (del > 0 ? w.k * del : 0) - hold[k];
      if (net !== 0) for (let j = 0; j < n; j++) force[j] -= net * shape[o + j];
      const p = k % DOTS,
        left = p ? z[k - 1] : z[k],
        right = p < DOTS - 1 ? z[k + 1] : z[k];
      f[k] = net + w.tension * (left + right - 2 * z[k]);
      snd += net * (k % 2 ? 1 : 0.8);
    }
    for (let k = 0; k < this.n; k++) {
      const nz = 2 * z[k] - z1[k] + (DT * DT * f[k]) / w.mass - w.loss * DT * (z[k] - z1[k]);
      z1[k] = z[k];
      z[k] = nz;
    }
    this.lp += this.kHi * (snd - this.lp);
    this.lo += this.kLo * (this.lp - this.lo);
    return w.out * (this.lp - this.lo);
  }
}

/**
 * 1 打の波形。値は実物の圧力に比例する（大きさは kit.ts がそろえる）。
 * look は 1 標本ごとに、叩く側の膜のモードを受け取る
 */
export function drumWave(d: Drum, mal: Mallet, hit: Hit, look?: (i: number, B: Modes) => void): Float32Array {
  const len = Math.round(hit.len * RATE),
    out = new Float32Array(len),
    rand = lcgNr(hit.seed),
    B = modes(d, d.bat, d.fmax, hit.at * d.a, mal.r, 0.02),
    R = d.wires
      ? modes(d, d.res, Math.min(d.fmax, 2600), 0.35 * d.a, 0, 0.05)
      : modes(d, d.res, Math.min(d.fmax, 1800), 0.001, 0, 0.02),
    C = cavity(d, B, R),
    wires = d.wires && new WireBed(d.wires, R, d.a, rand),
    { q, phi, en, force: fb } = B,
    { q: r, force: fr } = R,
    glide = d.glide / (d.bat.sigma * d.bat.c ** 2 * Math.PI * d.a * d.a),
    { click } = d,
    kc = 2 * Math.sin((Math.PI * Math.min(click.f, 11000)) / RATE);
  /* ばちの位置と速さ・離れてからの標本数・張力が増えた割合 */
  let z = 0,
    zv = hit.v,
    touch = true,
    off = 0,
    bend = 0;
  let nb = B.n,
    nr = R.n,
    bp = 0,
    lp = 0;
  for (let i = 0; i < len; i++) {
    /* 十分に小さくなったモードは計算から外す（減り方の順に並んでいる） */
    if (i % 256 === 0 && !touch) {
      const t = i * DT;
      while (nb > 4 && B.al[nb - 1] * t > 13) nb--;
      while (nr > 4 && !wires && R.al[nr - 1] * t > 13) nr--;
    }
    let F = 0;
    if (touch) {
      let w = 0;
      for (let j = 0; j < B.n; j++) w += phi[j] * q[j];
      if (z > w) {
        F = mal.k * (z - w) ** mal.p;
        off = 0;
      } else if (++off > 0.012 * RATE) touch = false;
      zv -= (F / mal.mass) * DT;
      z += zv * DT;
    }
    for (let j = 0; j < nb; j++) fb[j] = F * phi[j];
    fr.fill(0);
    for (const c of C) {
      const { bat, res } = c;
      let s = 0;
      for (let j = 0; j < bat.i.length; j++) s += bat.c[j] * q[bat.i[j]];
      for (let j = 0; j < res.i.length; j++) s -= res.c[j] * r[res.i[j]];
      s *= c.kap;
      const P = s + c.x,
        xn = 2 * c.x - c.x1 - DT * DT * c.w2 * (c.x + s) - d.cav * DT * (c.x - c.x1);
      c.x1 = c.x;
      c.x = xn;
      for (let j = 0; j < bat.i.length; j++) fb[bat.i[j]] -= P * bat.c[j];
      for (let j = 0; j < res.i.length; j++) fr[res.i[j]] += P * res.c[j];
    }
    const buzz = wires?.step() ?? 0;
    let e = 0;
    for (let j = 0; j < nb; j++) e += en[j] * q[j] * q[j];
    const acc = step(B, nb, bend);
    bend = glide * e;
    let y = (acc + d.back * step(R, nr, 0)) * RATE * RATE;
    if (wires) y += buzz;
    if (i < click.tau * RATE * 12) {
      const n = (rand() * 2 - 1) * Math.exp(-i / (click.tau * RATE)) * Math.min(1, i / 6);
      lp += kc * bp;
      bp += kc * (n - lp - 0.9 * bp);
      y += click.g * hit.v ** 1.4 * bp;
    }
    out[i] = y;
    look?.(i, B);
  }
  return out;
}
