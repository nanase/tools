/**
 * 地上波の電界強度（ITU-R P.368-10 の LFMF と同じ式。送受信とも地表、短い垂直のアンテナ）と、送信アンテナ（垂直の塔）の指向性。
 * 複素数は [実部, 虚部] の組で扱う。DOM に依存しない
 */
import { cdiv, cexp, cmul, cscl, type Pair } from '@lib/num/complex-pair';
import { TAU } from '@lib/radio/dsp';

type C = [number, number];

const D2R = Math.PI / 180;

/** 複素数の平方根（主値。虚部の符号は a に合わせる） */
const csqrt = (a: Pair): C => {
  const r = Math.hypot(a[0], a[1]),
    x = Math.sqrt((r + a[0]) / 2),
    y = Math.sqrt(Math.max(0, (r - a[0]) / 2));
  return [x, a[1] < 0 ? -y : y];
};
/** 複素数の n 乗（n 回掛ける） */
const cpow = (a: Pair, n: number): C => {
  let r: C = [1, 0];
  for (let i = 0; i < n; i++) r = cmul(r, a);
  return r;
};
/** 複素数の和（左から順に足す） */
const csum = (...v: Pair[]): C => v.reduce<C>((s, x) => [s[0] + x[0], s[1] + x[1]], [0, 0]);

/* Faddeeva 関数の有理近似の係数（Weideman 1994、N = 32） */
const WN = 32,
  WL = Math.sqrt(WN / Math.SQRT2),
  WA = (() => {
    const M = 2 * WN,
      M2 = 2 * M,
      f = new Float64Array(M2),
      a = new Float64Array(WN);
    for (let i = 1; i < M2; i++) {
      const t = WL * Math.tan(((i - M) * Math.PI) / M / 2);
      f[i] = Math.exp(-t * t) * (WL * WL + t * t);
    }
    for (let m = 1; m <= WN; m++) {
      let s = 0;
      for (let n = 0; n < M2; n++) s += f[(n + M) % M2] * Math.cos((TAU * m * n) / M2);
      a[WN - m] = s / M2;
    }
    return a;
  })();

/**
 * Faddeeva 関数 w(z) = exp(−z²)·erfc(−iz)（Im z ≥ 0）を返す。Weideman（1994）の有理近似、N = 32。
 * 確かめた値: w(1) = 0.367879 + 0.607158i、w(i) = 0.427584、w(1+i) = 0.304744 + 0.208219i
 */
export function faddeeva(z: Pair): C {
  const iz: C = [-z[1], z[0]],
    den: C = [WL - iz[0], -iz[1]],
    Z = cdiv([WL + iz[0], iz[1]], den);
  let p: C = [0, 0];
  for (let i = 0; i < WN; i++) p = csum(cmul(p, Z), [WA[i], 0]);
  return csum(cdiv(cscl(p, 2), cmul(den, den)), cdiv([1 / Math.sqrt(Math.PI), 0], den));
}

/** 大地の電気定数。sigma は導電率 [S/m]、eps は比誘電率。name は画面に出す名前 */
export interface Ground {
  name: string;
  sigma: number;
  eps: number;
}

/** 大地の鍵 */
export type GroundKey = 'sea' | 'wet' | 'land' | 'dry' | 'city';

/** 大地の電気定数。海・湿った陸・陸・乾いた陸は ITU-R P.368 の曲線と同じ値 */
export const GROUND: Readonly<Record<GroundKey, Ground>> = {
  sea: { name: '海', sigma: 5, eps: 70 },
  wet: { name: '湿った陸', sigma: 0.01, eps: 30 },
  land: { name: '陸', sigma: 0.003, eps: 22 },
  dry: { name: '乾いた陸', sigma: 0.0003, eps: 7 },
  /* 都市: ITU-R P.368 に曲線はない。P.832 の「都市では見かけの導電率が 1 mS/m 前後まで下がる」の目安。確かでない */
  city: { name: '都市', sigma: 0.001, eps: 5 },
};

/** 大地の鍵か、電気定数 */
export type GroundSpec = GroundKey | { sigma: number; eps: number };

/** 経路の区間（送信側から順に並べる） */
export interface Section {
  km: number;
  ground: GroundSpec;
}

/** 地上波の式の付け足し。pkW は放射電力 [kW]、tower はアンテナの高さ [波長]（0 は短い）、Ns は地表の屈折率 */
export interface GroundWaveOpts {
  pkW?: number;
  tower?: number;
  Ns?: number;
}

const groundOf = (g: GroundSpec): { sigma: number; eps: number } => (typeof g === 'string' ? GROUND[g] : g);

/** Ai′ の零点の大きさ（零点は負。DLMF 表 9.9.1） */
const AIP = [
  1.0187929716, 3.2481975822, 4.8200992112, 6.1633073556, 7.372177255, 8.488486734, 9.5354490524, 10.527660397,
  11.4750666335, 12.3847883718,
];
/** s 番目の Ai′ の零点の大きさ。表の先は漸近式 */
const aiPrimeZero = (s: number): number => {
  if (s <= AIP.length) return AIP[s - 1];
  const t = (3 / 8) * Math.PI * (4 * s - 3);
  return t ** (2 / 3) * (1 - (7 / 48) * t ** -2);
};

/** 周波数と大地ごとの定数と、剰余級数の根 */
interface Setup {
  /** 実効の地球の半径 [km] */
  ae: number;
  /** 波数 [1/km] */
  k: number;
  nu: number;
  delta: C;
  q: C;
  q2: C;
  roots: C[];
}

/** 覚えておく定数の組の数の上限。超えたら忘れる */
const SETUP_CACHE_MAX = 500;
const setupCache = new Map<string, Setup>();

/** 周波数 fMHz と大地 g ごとの定数を返す。剰余級数の根 t_s（w′(t) − q·w(t) = 0）は使うときに求めて足す */
function setupOf(fMHz: number, g: { sigma: number; eps: number }, Ns: number): Setup {
  const key = `${fMHz}/${g.sigma}/${g.eps}/${Ns}`,
    hit = setupCache.get(key);
  if (hit) return hit;
  const ae = 6370 / (1 - 0.04665 * Math.exp(0.005577 * Ns)),
    k = TAU / (299.792458 / fMHz / 1000),
    nu = Math.cbrt((ae * k) / 2);
  const eta: C = [g.eps, -g.sigma / (8.854187817e-12 * TAU * fMHz * 1e6)],
    delta = cdiv(csqrt([eta[0] - 1, eta[1]]), eta),
    q = cmul([0, -nu], delta);
  const s: Setup = { ae, k, nu, delta, q, q2: cmul(q, q), roots: [] };
  if (setupCache.size > SETUP_CACHE_MAX) setupCache.clear();
  setupCache.set(key, s);
  return s;
}

/** RK4 の刻みの数 */
const ROOT_STEPS = 400;

/** i 番目の剰余級数の根を返す。根は dt/dq = 1/(t − q²) を q = 0 から積分して求める */
function rootOf(s: Setup, i: number): C {
  while (s.roots.length < i) {
    const a = aiPrimeZero(s.roots.length + 1),
      N = ROOT_STEPS,
      q = s.q,
      q2 = s.q2;
    let t: C = [a * 0.5, (-a * Math.sqrt(3)) / 2];
    /* λ を 0 → 1（q′ = λ·q）。dt/dλ = q / (t − λ²q²)。λ = u² で、変化の速い始めを細かく刻む */
    const f = (u: number, t: Pair): C => cdiv(cscl(q, 2 * u), [t[0] - u ** 4 * q2[0], t[1] - u ** 4 * q2[1]]);
    for (let j = 0; j < N; j++) {
      const u = j / N,
        h = 1 / N,
        k1 = f(u, t),
        k2 = f(u + h / 2, csum(t, cscl(k1, h / 2))),
        k3 = f(u + h / 2, csum(t, cscl(k2, h / 2))),
        k4 = f(u + h, csum(t, cscl(k3, h)));
      t = csum(t, cscl(csum(k1, cscl(k2, 2), cscl(k3, 2), k4), h / 6));
    }
    s.roots.push(t);
  }
  return s.roots[i - 1];
}

/** 平面大地に地球の丸みの補正を足した式（DeMinco, NTIA Report 99-368 の (28)〜(32)）。|f| を返す */
function flatEarth(s: Setup, d: number): number {
  const { delta, q, k, ae } = s,
    qi = cmul([-0.5, 0.5], cscl(delta, Math.sqrt(k * d))),
    p = cmul(qi, qi),
    p2 = cmul(p, p),
    q3 = cpow(q, 3),
    q6 = cpow(q, 6),
    q9 = cpow(q, 9),
    j: C = [0, 1],
    one: C = [1, 0];
  let f: C;
  if (Math.hypot(q[0], q[1]) > 0.1) {
    const F = csum(one, cmul(cscl(j, Math.sqrt(Math.PI)), cmul(qi, faddeeva(qi)))),
      spp = csqrt(cscl(p, Math.PI));
    f = csum(F, cdiv(csum(one, cscl(cmul(j, spp), -1), cscl(cmul(csum(one, cscl(p, 2)), F), -1)), cscl(q3, 4)));
    f = csum(
      f,
      cdiv(
        csum(
          one,
          cscl(cmul(cmul(j, spp), csum(one, cscl(p, -1))), -1),
          cscl(p, -2),
          cscl(p2, 5 / 6),
          cmul(csum(cscl(p2, 0.5), [-1, 0]), F),
        ),
        cscl(q6, 4),
      ),
    );
  } else {
    /* |q| が小さいときのべき級数 */
    const sp = Math.sqrt(Math.PI),
      A: C[] = [
        [1, 0],
        [0, -sp],
        [-2, 0],
        cmul([0, sp], csum(one, cdiv(one, cscl(q3, 4)))),
        cscl(csum(one, cdiv(one, cscl(q3, 2))), 4 / 3),
        cmul([0, -sp / 4], csum(one, cdiv([3, 0], cscl(q3, 4)))),
        cscl(csum(one, cdiv(one, q3), cdiv([7, 0], cscl(q6, 32))), -8 / 15),
        cmul([0, sp / 6], csum(one, cdiv([5, 0], cscl(q3, 4)), cdiv([27, 0], cscl(q6, 32)))),
        cscl(csum(one, cdiv([3, 0], cscl(q3, 2)), cdiv([27, 0], cscl(q6, 32))), 16 / 105),
        cmul(
          [0, -sp / 24],
          csum(one, cdiv([7, 0], cscl(q3, 4)), cdiv([5, 0], cscl(q6, 4)), cdiv([21, 0], cscl(q9, 64))),
        ),
      ];
    const x = (d / ae) * Math.cbrt((k * ae) / 2),
      z = cmul(cexp([0, Math.PI / 4]), cscl(q, Math.sqrt(x)));
    f = [0, 0];
    let zn: C = [1, 0];
    for (let i = 0; i < 10; i++) {
      f = csum(f, cmul(A[i], zn));
      zn = cmul(zn, z);
    }
  }
  return Math.hypot(f[0], f[1]);
}

/** 剰余級数の項の数の上限 */
const RESIDUE_TERMS = 200;

/** 剰余級数（NTIA Report 99-368 の (26)）。|W| を返す */
function residue(s: Setup, d: number): number {
  const x = s.nu * (d / s.ae),
    q2 = s.q2;
  let sr = 0,
    si = 0;
  for (let i = 1; i <= RESIDUE_TERMS; i++) {
    const t = rootOf(s, i),
      e = cexp([x * t[1], -x * t[0]]),
      g = cdiv(e, [t[0] - q2[0], t[1] - q2[1]]);
    sr += g[0];
    si += g[1];
    if (i > 1 && Math.abs(g[0]) + Math.abs(g[1]) < 5e-4 * (Math.abs(sr) + Math.abs(si))) break;
  }
  return Math.sqrt(Math.PI * x) * Math.hypot(sr, si);
}

/**
 * 地上波の電界強度 [dBµV/m] を返す（ITU-R P.368-10。短い垂直のアンテナから 1 kW で 1 km 先が 300 mV/m の基準）。
 * fkHz [kHz]、dKm [km]、ground は GROUND の鍵か {sigma, eps}。o.Ns の既定は P.368 の曲線と同じ 315。
 * 距離 80·f^(−1/3) km（f は MHz）より近くは平面大地の式、遠くは剰余級数
 */
export function groundWave(fkHz: number, dKm: number, ground: GroundSpec, o: GroundWaveOpts = {}): number {
  const f = fkHz / 1000,
    s = setupOf(f, groundOf(ground), o.Ns ?? 315),
    d = Math.max(dKm, 0.1),
    W = d < 80 * f ** (-1 / 3) ? flatEarth(s, d) : residue(s, d);
  return 60 + 20 * Math.log10((299.9 * W) / d) + 10 * Math.log10(o.pkW ?? 1) + towerGain(o.tower || 0);
}

/** 海と陸のまざる経路の地上波 [dBµV/m] を返す（Millington の方法、P.368-10 の付録 2）。sections は送信側から並べる */
export function groundWaveMixed(fkHz: number, sections: readonly Section[], o: GroundWaveOpts = {}): number {
  if (sections.length === 1) return groundWave(fkHz, sections[0].km, sections[0].ground, o);
  const E = (k: number, d: number) => groundWave(fkHz, d, sections[k].ground, { ...o, pkW: 1, tower: 0 }),
    run = (order: readonly { km: number; i: number }[]) => {
      let s = 0,
        at = 0;
      for (let k = 0; k < order.length; k++) {
        if (k) s -= E(order[k].i, at);
        at += order[k].km;
        s += E(order[k].i, at);
      }
      return s;
    };
  const forward = sections.map((x, i) => ({ km: x.km, i })),
    back = forward.slice().reverse();
  return (run(forward) + run(back)) / 2 + 10 * Math.log10(o.pkW ?? 1) + towerGain(o.tower || 0);
}

/** 高さ H [波長] の垂直のアンテナ（完全な大地の上）の、仰角 el [度] の向きの、水平方向を 1 とした電界の比を返す */
export function towerPattern(H: number, el: number): number {
  const c = Math.cos(el * D2R);
  if (!(H > 0.02)) return c;
  const G = TAU * H,
    s = Math.sin(el * D2R);
  return Math.abs((Math.cos(G * s) - Math.cos(G)) / ((1 - Math.cos(G)) * Math.max(c, 1e-9))) * (c > 1e-9 ? 1 : 0);
}

const towerCache = new Map<number, number>();

/** 高さ H [波長] の塔の、水平方向の利得の、短いアンテナとの差 [dB] を返す。λ/4 で +0.39 dB、0.5 λ で +2.06 dB（指向性を積分して求める） */
export function towerGain(H: number): number {
  if (!(H > 0.02)) return 0;
  const hit = towerCache.get(H);
  if (hit !== undefined) return hit;
  let s = 0;
  const n = 2000;
  for (let i = 0; i < n; i++) {
    const e = ((i + 0.5) / n) * 90;
    s += towerPattern(H, e) ** 2 * Math.cos(e * D2R) * (Math.PI / 2 / n);
  }
  const v = 10 * Math.log10(2 / s / 3);
  towerCache.set(H, v);
  return v;
}
