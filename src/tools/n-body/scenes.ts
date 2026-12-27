/**
 * 単位・天体の種類・16 の場面の初期値と、場面から計算の状態を作るところ（DOM に触れない）。
 * 場面はどれも重心が止まった座標で作る（どの視点でも場面が図の中に留まる）
 */
import { mulberry32 } from '@lib/num/rng';
import { bsInit, bsStep, hInit, hStep, massIdx, mergePass, mkSys, type Sys } from './phys';

export const TAU = 2 * Math.PI,
  DEG = Math.PI / 180;

/** 天体の色（番号で持つ）。0 黄 1 白 2 赤 3 橙 4 水色 5 青 6 紫 7 緑 8 灰 */
export const PAL = ['#f2c230', '#e6e8e4', '#ff5a4f', '#d9a66a', '#52c4dd', '#4f9bff', '#a77bff', '#5fd06a', '#aab3b8'];

export type UnitKey = 'au' | 'pc' | 'kpc';
export interface UnitDef {
  L: string;
  T: string;
  M: string;
  /** その単位での万有引力定数 */
  G: number;
  /** 合体の半径の係数（質量の 1/3 乗に掛ける） */
  rcol: number;
  dtMax: number;
  /** 質量の目安（天体の描く大きさと「重い天体」の既定） */
  mref: number;
}
/** 単位: 長さ・時間・質量。G はその単位での値 */
export const UNITS: Record<UnitKey, UnitDef> = {
  au: { L: 'au', T: '年', M: '太陽質量', G: 4 * Math.PI * Math.PI, rcol: 1e-6, dtMax: 0.02, mref: 1 },
  pc: { L: 'pc', T: '万年', M: '太陽質量', G: 4.4985e-7, rcol: 1e-9, dtMax: 0.5, mref: 100 },
  kpc: { L: 'kpc', T: '億年', M: '太陽質量', G: 4.4985e-8, rcol: 1e-9, dtMax: 0.05, mref: 1e12 },
};

/** 場面のまとまり（場面のバーの並び）: 少数の天体 → 惑星系 → 星の集団 */
export const GROUPS = [
  ['少数の天体', ['star-planet', 'binary', 'lagrange', 'figure8', 'butterfly', 'pythagorean']],
  ['惑星系', ['solar', 'galilean', 'trojan', 'horseshoe', 'circumbinary', 'swingby', 'flyby']],
  ['星の集団', ['cluster', 'collapse', 'galaxies']],
] as const;
export type SceneKey = (typeof GROUPS)[number][1][number];
export const KEYS: readonly SceneKey[] = GROUPS.flatMap(([, ks]) => ks);
export const isScene = (k: unknown): k is SceneKey => KEYS.includes(k as SceneKey);

/** 場面の名前 */
export const NAMES: Record<SceneKey, string> = {
  'star-planet': '恒星と惑星',
  binary: '連星',
  lagrange: 'ラグランジュの解',
  figure8: '8 の字',
  butterfly: '蝶の三体',
  pythagorean: 'ピタゴラスの三体',
  solar: '太陽系',
  galilean: 'ガリレオ衛星',
  trojan: 'トロヤ群',
  horseshoe: '馬蹄形軌道',
  circumbinary: '周連星惑星',
  swingby: 'スイングバイ',
  flyby: '恒星の接近',
  cluster: '星団',
  collapse: '冷たい崩壊',
  galaxies: '銀河の衝突',
};

/** 星の数を選べる場面 */
export const MANY = ['flyby', 'cluster', 'collapse', 'galaxies'] as const;
export type ManyKey = (typeof MANY)[number];
export const isMany = (k: unknown): k is ManyKey => MANY.includes(k as ManyKey);
/**
 * 選べる星の数。星団と冷たい崩壊は星が互いに引き合うので、1 秒に 50 段以上で動く数まで（実測で決めた）。
 * 恒星の接近と銀河の衝突の星は試験粒子なので多くまで
 */
export const NLIST: Record<ManyKey, readonly number[]> = {
  flyby: [2000, 5000, 10000, 20000],
  cluster: [2000, 5000, 10000],
  collapse: [1000, 2000, 5000],
  galaxies: [5000, 10000, 20000, 50000, 100000],
};
/** 星の数の既定。指で触る端末（hand）は少なめ */
export const NDEF = (hand: boolean): Record<ManyKey, number> =>
  hand
    ? { flyby: 2000, cluster: 5000, collapse: 1000, galaxies: 10000 }
    : { flyby: 5000, cluster: 10000, collapse: 2000, galaxies: 20000 };

export type KindKey = 'star' | 'dwarf' | 'giant' | 'planet' | 'rock';
export const KINDS: Record<KindKey, { nm: string; m: number; c: number }> = {
  star: { nm: '恒星', m: 1, c: 0 },
  dwarf: { nm: '赤色矮星', m: 0.2, c: 2 },
  giant: { nm: '巨大惑星', m: 1e-3, c: 3 },
  planet: { nm: '惑星', m: 3e-6, c: 4 },
  rock: { nm: '小天体', m: 0, c: 8 },
};

/** 星の色の付け方 */
export type StarCol = 'body' | 'speed' | 'dens' | 'mass';
export type ViewMode = 'fixed' | 'com' | 'rot';
export type Trail = 'long' | 'short' | 'none';

/** 銀河の円盤の星の半径（kpc）。中心ほど少し濃く、外側 13 kpc まで */
const GAL_R = (() => {
  const Rd = 3.2,
    F = (r: number) => 1 - (1 + r / Rd) * Math.exp(-r / Rd),
    f0 = F(1),
    f1 = F(13);
  return (u: number): number => {
    const t = f0 + u * (f1 - f0);
    let lo = 1,
      hi = 13;
    for (let k = 0; k < 26; k++) {
      const m = (lo + hi) / 2;
      if (F(m) < t) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
})();

type V3 = [number, number, number];
/** 場面の天体 1 つ */
export interface BodyDef {
  nm: string;
  c: number;
  m: number;
  p: V3;
  v: V3;
  /** 固定 */
  f: boolean;
  /** 星（名前を出さない小さな点） */
  ps: boolean;
}
/** 場面 */
export interface Scene {
  u: UnitKey;
  b: BodyDef[];
  /** 時間の速さの既定（単位の時間 / 秒） */
  speed: number;
  /** 小さな絵を重いほうから 2 つの天体とともに回る座標で描く */
  rot?: boolean;
  fitR: number;
  /** 予測の軌道の長さ（場面の時間の単位） */
  predT?: number;
  /** テストで場面を進める長さ（場面の時間の単位） */
  T: number;
  eps?: number;
  dt?: number;
  theta?: number;
}

function B(nm: string, c: number, m: number, p: number[], v: number[], f = false, ps = false): BodyDef {
  return { nm, c, m, p: [p[0], p[1], p[2] ?? 0], v: [v[0], v[1], v[2] ?? 0], f, ps };
}
function centre(bs: BodyDef[]): BodyDef[] {
  let M = 0;
  const X = [0, 0, 0],
    V = [0, 0, 0];
  for (const b of bs) {
    if (b.m <= 0) continue;
    M += b.m;
    for (let k = 0; k < 3; k++) {
      X[k] += b.m * b.p[k];
      V[k] += b.m * b.v[k];
    }
  }
  if (M > 0)
    for (const b of bs)
      for (let k = 0; k < 3; k++) {
        b.p[k] -= X[k] / M;
        b.v[k] -= V[k] / M;
      }
  return bs;
}
function sph(r: () => number, R: number): number[] {
  const z = 2 * r() - 1,
    t = TAU * r(),
    s = Math.sqrt(1 - z * z);
  return [R * s * Math.cos(t), R * s * Math.sin(t), R * z];
}
function rotX(p: number[], a: number): number[] {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]];
}

/** 8 の字解の周期（G = 1、質量 1 のとき） */
export const FIG8_T = 6.32591398;

/** 星団（Plummer 球）。総質量は星の数によらず 2,000 太陽質量。星の数を変えても形と時間の進み方は同じ */
function cluster(N: number): Scene {
  const r = mulberry32(7),
    Mt = 2000,
    a = 0.5,
    G = UNITS.pc.G,
    vs = Math.sqrt((G * Mt) / a),
    b: BodyDef[] = [],
    cols = [0, 0, 1, 1, 1, 2, 3, 5];
  const ms: number[] = [];
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const m = 0.15 + 2.4 * r() ** 4;
    ms.push(m);
    sum += m;
  }
  for (let i = 0; i < N; i++) {
    let rr: number;
    do rr = a / Math.sqrt(r() ** (-2 / 3) - 1);
    while (rr > 8 * a);
    let q: number, g: number;
    do {
      q = r();
      g = r() * 0.1;
    } while (g > q * q * (1 - q * q) ** 3.5);
    const ve = Math.SQRT2 * vs * (1 + (rr * rr) / (a * a)) ** -0.25;
    b.push(B(`星 ${i + 1}`, cols[i % cols.length], (ms[i] * Mt) / sum, sph(r, rr), sph(r, q * ve), false, true));
  }
  return {
    u: 'pc',
    b: centre(b),
    speed: 4,
    fitR: 1.5,
    eps: 0.02,
    dt: 0.1,
    theta: 0.7,
    T: 40,
  };
}

/**
 * 銀河の衝突。束縛された楕円軌道（離心率 0.7、近点 9 kpc）で、いったん離れてから戻ってくる。
 * 円盤の星は質量のない試験粒子なので、星の数を変えても形は同じ
 */
function galaxies(N: number): Scene {
  const r = mulberry32(11),
    G = UNITS.kpc.G,
    M = 1e11,
    eps = 1.2,
    Na = Math.floor(N / 2),
    Mt = 2 * M,
    R0 = 36,
    q = 9,
    ec = 0.7,
    b: BodyDef[] = [];
  const aa = q / (1 - ec),
    h = Math.sqrt(G * Mt * aa * (1 - ec * ec)),
    vv = Math.sqrt(G * Mt * (2 / R0 - 1 / aa)),
    vt = h / R0,
    vr = -Math.sqrt(vv * vv - vt * vt);
  const gal = [
    { nm: '銀河 A', c: [-R0 / 2, 0, 0], v: [-vr / 2, -vt / 2, 0], tilt: 15 * DEG, col: 4, n: Na },
    { nm: '銀河 B', c: [R0 / 2, 0, 0], v: [vr / 2, vt / 2, 0], tilt: 60 * DEG, col: 3, n: N - Na },
  ];
  for (const g of gal) {
    b.push(B(g.nm, 1, M, g.c, g.v));
    for (let i = 0; i < g.n; i++) {
      const rr = GAL_R(r()),
        ph = TAU * r(),
        vc = Math.sqrt((G * M * rr * rr) / (rr * rr + eps * eps) ** 1.5);
      const p = rotX([rr * Math.cos(ph), rr * Math.sin(ph), 0], g.tilt),
        v = rotX([-vc * Math.sin(ph), vc * Math.cos(ph), 0], g.tilt);
      b.push(
        B('星', g.col, 0, [p[0] + g.c[0], p[1] + g.c[1], p[2]], [v[0] + g.v[0], v[1] + g.v[1], v[2]], false, true),
      );
    }
  }
  return { u: 'kpc', b, speed: 0.5, fitR: 40, eps, dt: 0.005, T: 12 };
}

/**
 * 恒星の接近。巨大惑星と星くずの円盤（試験粒子、10〜60 au）を持つ恒星の近くを、別の恒星が放物線の軌道で通る。
 * 近点は 100 au で、円盤と同じ向きに回る。近点のおよそ 1/3 より外の円盤が乱される
 */
function flyby(N: number): Scene {
  const r = mulberry32(5),
    G = UNITS.au.G,
    M1 = 1,
    M2 = 0.5,
    mp = 1e-3,
    q = 100,
    r0 = 500,
    b: BodyDef[] = [];
  /* 放物線: r = 2q / (1 + cos ν)。近づいてくる側（ν < 0）から始める */
  const nu = -Math.acos((2 * q) / r0 - 1),
    mu = G * (M1 + M2),
    hq = Math.sqrt(2 * mu * q),
    px = r0 * Math.cos(nu),
    py = r0 * Math.sin(nu),
    vr = (mu / hq) * Math.sin(nu),
    vt = (mu / hq) * (1 + Math.cos(nu)),
    vx = vr * Math.cos(nu) - vt * Math.sin(nu),
    vy = vr * Math.sin(nu) + vt * Math.cos(nu),
    /* 近点を左上へ向け、恒星を図の中ほどに置く */
    rot = 150 * DEG,
    cr = Math.cos(rot),
    sr = Math.sin(rot);
  b.push(B('恒星', 0, M1, [0, 0], [0, 0]));
  const vp = Math.sqrt((G * (M1 + mp)) / 5);
  b.push(B('巨大惑星', 3, mp, [5, 0], [0, vp]));
  b.push(B('ほかの恒星', 2, M2, [px * cr - py * sr, px * sr + py * cr], [vx * cr - vy * sr, vx * sr + vy * cr]));
  for (let i = 0; i < N; i++) {
    const rr = Math.sqrt(100 + r() * (3600 - 100)),
      ph = TAU * r(),
      vc = Math.sqrt((G * M1) / rr);
    b.push(
      B(
        '星くず',
        i % 3 ? 4 : 1,
        0,
        [rr * Math.cos(ph), rr * Math.sin(ph)],
        [-vc * Math.sin(ph), vc * Math.cos(ph)],
        false,
        true,
      ),
    );
  }
  return { u: 'au', b: centre(b), speed: 100, fitR: 190, T: 1500 };
}

/** 冷たい崩壊。止まった星を半径 1 pc の一様な球に置く（総質量 2,000 太陽質量）。自由落下の時間はおよそ 37 万年 */
function collapse(N: number): Scene {
  const r = mulberry32(13),
    Mt = 2000,
    R = 1,
    b: BodyDef[] = [],
    cols = [0, 0, 1, 1, 1, 2, 3, 5];
  for (let i = 0; i < N; i++) {
    let p: number[];
    do p = [2 * r() - 1, 2 * r() - 1, 2 * r() - 1];
    while (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] > 1);
    b.push(B(`星 ${i + 1}`, cols[i % cols.length], Mt / N, [p[0] * R, p[1] * R, p[2] * R], [0, 0, 0], false, true));
  }
  return { u: 'pc', b: centre(b), speed: 4, fitR: 1.6, eps: 0.03, dt: 0.05, theta: 0.7, T: 60 };
}

/** 木星の質量（太陽質量。IAU 2009 の質量比 1047.3486 の逆数）と軌道長半径（au。Standish の J2000 の値） */
const MJ = 1 / 1047.3486,
  AJ = 5.202887;

/** 蝶の三体の周期（G = 1、質量 1 のとき） */
export const BFLY_T = 6.2356;

/** 16 の場面。星の数を選べる場面は星の数 N を取る */
export const PRESETS: Record<SceneKey, (N?: number) => Scene> = {
  /* 惑星は地球の質量（トレイの「惑星」と同じ値） */
  'star-planet'() {
    const G = UNITS.au.G,
      M = 1,
      m = 3e-6,
      v = Math.sqrt(G * (M + m));
    return {
      u: 'au',
      b: centre([B('恒星', 0, M, [0, 0], [0, 0]), B('惑星', 4, m, [1, 0], [0, v])]),
      speed: 0.25,
      fitR: 1.4,
      T: 10,
    };
  },
  binary() {
    const G = UNITS.au.G,
      m1 = 1,
      m2 = 0.8,
      M = m1 + m2,
      a = 2,
      e = 0.3,
      r = a * (1 + e),
      v = Math.sqrt((G * M * (1 - e)) / (a * (1 + e)));
    return {
      u: 'au',
      b: [
        B('恒星 A', 0, m1, [(-m2 / M) * r, 0], [0, (-m2 / M) * v]),
        B('恒星 B', 1, m2, [(m1 / M) * r, 0], [0, (m1 / M) * v]),
      ],
      speed: 0.5,
      fitR: 1.75,
      T: 21,
    };
  },
  /* Chenciner & Montgomery の 8 の字解。G = 4π² の単位に合わせ、速度を 2π 倍する */
  figure8() {
    const k = TAU,
      x1 = 0.97000436,
      y1 = -0.24308753,
      vx = -0.93240737,
      vy = -0.86473146;
    return {
      u: 'au',
      b: [
        B('A', 0, 1, [x1, y1], [(-vx / 2) * k, (-vy / 2) * k]),
        B('B', 4, 1, [-x1, -y1], [(-vx / 2) * k, (-vy / 2) * k]),
        B('C', 6, 1, [0, 0], [vx * k, vy * k]),
      ],
      speed: 0.2,
      fitR: 1.2,
      predT: 1.01,
      T: (5 * FIG8_T) / TAU,
    };
  },
  /* 質量 0.003（木星の 3 倍）なので、トレイの呼び名に合わせて「巨大惑星」 */
  trojan() {
    const G = UNITS.au.G,
      M = 1,
      mp = 0.003,
      Mt = M + mp,
      w = Math.sqrt(G * Mt),
      xs = -mp / Mt,
      xp = M / Mt;
    const b = [B('恒星', 0, M, [xs, 0], [0, w * xs]), B('巨大惑星', 3, mp, [xp, 0], [0, w * xp])];
    const dph = [-16, -9, -3, 3, 9, 16],
      dr = [0.004, -0.005, 0.002, -0.002, 0.005, -0.004];
    let k = 1;
    for (const s of [1, -1])
      for (let q = 0; q < 6; q++) {
        const an = (s * 60 + dph[q]) * DEG,
          r = 1 + dr[q],
          x = xs + r * Math.cos(an),
          y = r * Math.sin(an);
        b.push(B(`小天体 ${k++}`, s > 0 ? 7 : 6, 0, [x, y], [-w * y, w * x]));
      }
    return { u: 'au', b, speed: 1, rot: true, fitR: 1.3, predT: 7, T: 30 };
  },
  pythagorean() {
    return {
      u: 'au',
      b: [B('A', 4, 3, [1, 3], [0, 0]), B('B', 0, 4, [-2, -1], [0, 0]), B('C', 2, 5, [1, -1], [0, 0])],
      speed: 0.5,
      fitR: 3.4,
      predT: 2,
      T: 70 / TAU,
    };
  },
  /* 8 惑星。質量は IAU の値（太陽質量に対する比）、軌道は J2000 の平均軌道要素を黄道面に置いたもの */
  solar() {
    const G = UNITS.au.G;
    /* 質量は IAU 2009 の太陽との質量比の逆数（地球は月を除く）。軌道は Standish の表 1 の J2000 の値 */
    const L: [string, number, number, number, number, number, number][] = [
      ['水星', 8, 1 / 6023600, 0.38709927, 0.20563593, 77.45779628, 252.2503235],
      ['金星', 3, 1 / 408523.71, 0.72333566, 0.00677672, 131.60246718, 181.9790995],
      ['地球', 5, 1 / 332946.0487, 1.00000261, 0.01671123, 102.93768193, 100.46457166],
      ['火星', 2, 1 / 3098703.59, 1.52371034, 0.0933941, 336.05637041, 355.44656795],
      ['木星', 3, MJ, AJ, 0.04838624, 14.72847983, 34.39644051],
      ['土星', 1, 1 / 3497.898, 9.53667594, 0.05386179, 92.59887831, 49.95424423],
      ['天王星', 4, 1 / 22902.98, 19.18916464, 0.04725744, 170.9542763, 313.23810451],
      ['海王星', 5, 1 / 19412.24, 30.06992276, 0.00859048, 44.96476227, 304.87997031],
    ];
    const b = [B('太陽', 0, 1, [0, 0], [0, 0])];
    for (const [nm, c, m, a, e, wp, Ld] of L) {
      const mu = G * (1 + m),
        n = Math.sqrt(mu / a ** 3),
        Mn = (Ld - wp) * DEG;
      let E = Mn;
      for (let i = 0; i < 30; i++) E -= (E - e * Math.sin(E) - Mn) / (1 - e * Math.cos(E));
      const ce = Math.cos(E),
        se = Math.sin(E),
        q = Math.sqrt(1 - e * e),
        d = 1 - e * ce,
        px = a * (ce - e),
        py = a * q * se,
        vx = (-a * n * se) / d,
        vy = (a * n * q * ce) / d,
        cw = Math.cos(wp * DEG),
        sw = Math.sin(wp * DEG);
      b.push(B(nm, c, m, [px * cw - py * sw, px * sw + py * cw], [vx * cw - vy * sw, vx * sw + vy * cw]));
    }
    return { u: 'au', b: centre(b), speed: 0.5, fitR: 10.2, T: 165 };
  },
  /* ラグランジュの正三角形解。どの質量でも、正三角形のまま重心のまわりを回る。
     1 つが十分に重い（27 (m1 m2 + m2 m3 + m3 m1) < (m1 + m2 + m3)²）ので崩れない。質量を近づけると崩れる */
  lagrange() {
    const G = UNITS.au.G,
      ms = [1, 0.02, 0.01],
      M = ms[0] + ms[1] + ms[2],
      w = Math.sqrt(G * M),
      P = [0, 1, 2].map((i) => [
        Math.cos((i * TAU) / 3 + TAU / 4) / Math.sqrt(3),
        Math.sin((i * TAU) / 3 + TAU / 4) / Math.sqrt(3),
      ]),
      cx = (ms[0] * P[0][0] + ms[1] * P[1][0] + ms[2] * P[2][0]) / M,
      cy = (ms[0] * P[0][1] + ms[1] * P[1][1] + ms[2] * P[2][1]) / M;
    const b = ['A', 'B', 'C'].map((nm, i) => {
      const x = P[i][0] - cx,
        y = P[i][1] - cy;
      return B(nm, [0, 4, 6][i], ms[i], [x, y], [-w * y, w * x]);
    });
    return { u: 'au', b, speed: 0.25, fitR: 1, predT: 1.01, T: 20 };
  },
  /* Šuvakov と Dmitrašinović の「蝶 I」。G = 4π² の単位に合わせ、速度を 2π 倍する */
  butterfly() {
    const k = TAU,
      p1 = 0.30689,
      p2 = 0.12551;
    return {
      u: 'au',
      b: [
        B('A', 0, 1, [-1, 0], [p1 * k, p2 * k]),
        B('B', 4, 1, [1, 0], [p1 * k, p2 * k]),
        B('C', 6, 1, [0, 0], [-2 * p1 * k, -2 * p2 * k]),
      ],
      speed: 0.15,
      fitR: 1.2,
      predT: BFLY_T / TAU,
      T: (3 * BFLY_T) / TAU,
    };
  },
  /* 木星の 4 つの衛星。GM は JPL の値、軌道は円にして平均の軌道長半径に置く。イオ・エウロパ・ガニメデはほぼ 1:2:4 の周期 */
  galilean() {
    const G = UNITS.au.G,
      AU = 149597870.7,
      GMs = 132712440018,
      Mj = 126686534 / GMs,
      L: [string, number, number, number, number][] = [
        ['イオ', 0, 5959.9, 421800, 0],
        ['エウロパ', 1, 3202.7, 671100, 180],
        ['ガニメデ', 8, 9887.8, 1070400, 0],
        ['カリスト', 5, 7179.3, 1882700, 120],
      ];
    const b = [B('木星', 3, Mj, [0, 0], [0, 0])];
    for (const [nm, c, gm, akm, ld] of L) {
      const m = gm / GMs,
        a = akm / AU,
        v = Math.sqrt((G * (Mj + m)) / a),
        th = ld * DEG;
      b.push(B(nm, c, m, [a * Math.cos(th), a * Math.sin(th)], [-v * Math.sin(th), v * Math.cos(th)]));
    }
    return { u: 'au', b: centre(b), speed: 0.01, fitR: 0.0135, T: 0.3 };
  },
  /* 馬蹄形軌道。ほぼ同じ軌道の 2 つの惑星（質量の比はヤヌスとエピメテウスに合わせた 3.6:1。形が見えるよう質量と軌道の差を大きくした）。
     軌道長半径の差 0.04 au で、近づくたびに内と外が入れ替わる（およそ 14 年ごと） */
  horseshoe() {
    const G = UNITS.au.G,
      mA = 3e-4,
      mB = 8.3e-5,
      d = 0.04,
      aA = 1 - (d * mB) / (mA + mB),
      aB = 1 + (d * mA) / (mA + mB),
      vA = Math.sqrt((G * (1 + mA)) / aA),
      vB = Math.sqrt((G * (1 + mB)) / aB);
    return {
      u: 'au',
      b: centre([
        B('恒星', 0, 1, [0, 0], [0, 0]),
        B('惑星 A', 3, mA, [aA, 0], [0, vA]),
        B('惑星 B', 4, mB, [-aB, 0], [0, -vB]),
      ]),
      speed: 2,
      rot: true,
      fitR: 1.3,
      T: 60,
    };
  },
  /* ケプラー 16。2 つの恒星（41 日の連星）のまわりを、土星ほどの惑星が 229 日で回る。軌道の傾きは 0 にした */
  circumbinary() {
    const G = UNITS.au.G,
      m1 = 0.6897,
      m2 = 0.20255,
      M = m1 + m2,
      a = 0.22431,
      e = 0.15944,
      r = a * (1 - e),
      v = Math.sqrt((G * M * (1 + e)) / (a * (1 - e))),
      mp = 0.333 * MJ,
      ap = 0.7048,
      vp = Math.sqrt((G * (M + mp)) / ap);
    return {
      u: 'au',
      b: centre([
        B('ケプラー 16 A', 3, m1, [(-m2 / M) * r, 0], [0, (-m2 / M) * v]),
        B('ケプラー 16 B', 2, m2, [(m1 / M) * r, 0], [0, (m1 / M) * v]),
        B('ケプラー 16 b', 4, mp, [0, ap], [-vp, 0]),
      ]),
      speed: 0.1,
      fitR: 0.85,
      T: 5,
    };
  },
  /* スイングバイ。地球の軌道（1 au）から、遠日点 5.6 au の楕円で探査機を送る。木星の後ろ側を 0.003 au で通り、
     太陽から見た速さが増して太陽系の外へ飛び去る */
  swingby() {
    const G = UNITS.au.G,
      mJ = MJ,
      aJ = AJ,
      th = 103.1 * DEG,
      vJ = Math.sqrt((G * (1 + mJ)) / aJ),
      vp = Math.sqrt(G * (2 - 2 / (1 + 5.6)));
    return {
      u: 'au',
      b: centre([
        B('太陽', 0, 1, [0, 0], [0, 0]),
        B('木星', 3, mJ, [aJ * Math.cos(th), aJ * Math.sin(th)], [-vJ * Math.sin(th), vJ * Math.cos(th)]),
        B('探査機', 8, 0, [1, 0], [0, vp]),
      ]),
      speed: 0.5,
      fitR: 6.2,
      predT: 3,
      T: 6,
    };
  },
  flyby: (N = 5000) => flyby(N),
  cluster: (N = 10000) => cluster(N),
  collapse: (N = 2000) => collapse(N),
  galaxies: (N = 20000) => galaxies(N),
};

/** 場面の天体の数（星の数を選べる場面は除く） */
export const NB: Partial<Record<SceneKey, number>> = {
  'star-planet': 2,
  binary: 2,
  lagrange: 3,
  figure8: 3,
  butterfly: 3,
  pythagorean: 3,
  solar: 9,
  galilean: 5,
  trojan: 14,
  horseshoe: 3,
  circumbinary: 3,
  swingby: 3,
};

/** ページで持つ状態（計算の状態に、単位・表示の値・エネルギーの基準などを足したもの） */
export interface PSys extends Sys {
  u: UnitKey;
  U: UnitDef;
  dtPreset: number;
  predT: number;
  fitR: number;
  /** 図の大きさの目安（場面の fitR） */
  L0: number;
  E: number;
  E0: number;
  E0t: number;
  /** 少数の計算: 段の始めの時刻・位置・速度（描画の時刻に合わせる補間に使う） */
  pt: number;
  px: Float64Array;
  pv: Float64Array;
  /** 重いほうから 2 つの天体（基準の 2 体） */
  top2: [number, number] | null;
  /** 計算役の状態を写した時刻 */
  syncT: number;
  /** 星の番号（作り直すまで持つ） */
  si: Int32Array | null;
}

let UID = 0;
/** 天体の通し番号 */
export const nextId = (): number => ++UID;

/** 空の状態 */
export function mkState(u: UnitKey, n: number): PSys {
  const U = UNITS[u];
  const S = mkSys(n, U.G, U.rcol, U.dtMax) as PSys;
  Object.assign(S, {
    u,
    U,
    dtPreset: 0,
    predT: 0,
    fitR: 3,
    L0: 3,
    E: Number.NaN,
    E0: Number.NaN,
    E0t: 0,
    pt: 0,
    px: new Float64Array(0),
    pv: new Float64Array(0),
    top2: null,
    syncT: Number.NaN,
    si: null,
  });
  return S;
}

/** 場面から状態を作る */
export function build(sp: Scene): PSys {
  const b = sp.b,
    n = b.length,
    S = mkState(sp.u, n);
  b.forEach((o, i) => {
    S.x.set(o.p, 3 * i);
    S.v.set(o.v, 3 * i);
    S.m[i] = o.m;
    S.fx[i] = o.f ? 1 : 0;
    S.ps[i] = o.ps ? 1 : 0;
    S.col[i] = o.c;
    S.name[i] = o.nm;
    S.id[i] = nextId();
  });
  S.eps2 = (sp.eps ?? 0) ** 2;
  S.dtPreset = sp.dt ?? 0;
  S.theta = sp.theta ?? 0.7;
  S.predT = sp.predT ?? 0;
  S.fitR = sp.fitR;
  S.L0 = sp.fitR;
  massIdx(S);
  return S;
}

/* ===== 少数の天体の計算の入口（質量のある天体が 2 つ以上なら Bulirsch–Stoer、それ未満は Hermite） ===== */
export const TOL = 1e-12;

/** 少数の計算を始める */
export function pInit(S: PSys): void {
  massIdx(S);
  if (S.nm >= 2) {
    S.alg = 'bs';
    bsInit(S);
  } else {
    S.alg = 'h';
    hInit(S);
  }
  S.pt = S.t;
  S.px = S.x.slice();
  S.pv = S.v.slice();
}

/** 1 段進める。dtCap は 1 段で進む時間の上限の目安。合体したら true */
export function pStep(S: PSys, dtCap: number): boolean {
  S.pt = S.t;
  S.px.set(S.x);
  S.pv.set(S.v);
  let hit: boolean;
  if (S.alg === 'bs') hit = bsStep(S, Math.max(1e-300, dtCap * (S.lastU || 1)), TOL);
  else {
    if (S.dt > dtCap) S.dt = dtCap;
    hit = hStep(S);
  }
  if (hit) {
    S.rm = [];
    if (mergePass(S)) {
      pInit(S);
      return true;
    }
  }
  return false;
}

/** 段の両端の位置と速度から 3 次の補間（描画の時刻に合わせる） */
export function pInterp(S: PSys, t: number, out: Float64Array): void {
  const t0 = S.pt,
    t1 = S.t,
    h = t1 - t0,
    { x, v, px, pv } = S,
    n3 = 3 * S.n;
  if (!(h > 0) || t >= t1 || px.length !== n3) {
    out.set(x);
    return;
  }
  if (t <= t0) {
    out.set(px);
    return;
  }
  const s = (t - t0) / h,
    s2 = s * s,
    s3 = s2 * s,
    a = 2 * s3 - 3 * s2 + 1,
    b = (s3 - 2 * s2 + s) * h,
    c = -2 * s3 + 3 * s2,
    d = (s3 - s2) * h;
  for (let k = 0; k < n3; k++) out[k] = a * px[k] + b * pv[k] + c * x[k] + d * v[k];
}

/** 多数の計算の刻み: 場面の刻み（星団）と、名前のある天体どうしのいちばん短い公転周期の 1/250 の小さいほう */
function autoDtNamed(S: PSys): number {
  const nb: number[] = [];
  for (let q = 0; q < S.nm && nb.length < 200; q++) {
    const i = S.mi[q];
    if (!S.ps[i]) nb.push(i);
  }
  const { x, v, m } = S;
  let Pm = Infinity;
  for (const i of nb) {
    let k = -1,
      bf = 0;
    for (const j of nb) {
      if (j === i) continue;
      const r2 = (x[3 * j] - x[3 * i]) ** 2 + (x[3 * j + 1] - x[3 * i + 1]) ** 2 + (x[3 * j + 2] - x[3 * i + 2]) ** 2;
      if (r2 > 0 && m[j] / r2 > bf) {
        bf = m[j] / r2;
        k = j;
      }
    }
    if (k < 0) continue;
    const r = Math.hypot(x[3 * i] - x[3 * k], x[3 * i + 1] - x[3 * k + 1], x[3 * i + 2] - x[3 * k + 2]),
      dv = Math.hypot(v[3 * i] - v[3 * k], v[3 * i + 1] - v[3 * k + 1], v[3 * i + 2] - v[3 * k + 2]),
      mu = S.G * (m[k] + m[i]),
      en = (dv * dv) / 2 - mu / r;
    if (en < 0) {
      const a = -mu / (2 * en);
      Pm = Math.min(Pm, TAU * Math.sqrt((a * a * a) / mu));
    }
  }
  return Pm / 250;
}

/** 多数の計算の前に、刻みと「刻みを縮めるか」を決める */
export function prepMany(S: PSys): void {
  S.adapt = false;
  for (let i = 0; i < S.n; i++)
    if (S.sf[i] > 0 && S.m[i] > 0) {
      S.adapt = true;
      break;
    }
  let dt = Math.min(S.dtPreset || Infinity, autoDtNamed(S));
  if (!Number.isFinite(dt)) {
    /* 束縛された組がない: 図を横切る時間の 1/250 */
    let v2 = 0,
      k = 0;
    for (let q = 0; q < S.nm; q++) {
      const i = S.mi[q];
      v2 += S.v[3 * i] ** 2 + S.v[3 * i + 1] ** 2;
      k++;
    }
    const vr = k && v2 > 0 ? Math.sqrt(v2 / k) : Math.sqrt((S.G * S.U.mref) / (S.L0 || 3));
    dt = (TAU * (S.L0 || 3)) / vr / 250;
  }
  S.dtBase = Math.max(1e-9, Math.min(S.U.dtMax * 5, dt));
}
