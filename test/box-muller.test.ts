/** ボックス＝ミュラー法のページの計算: 曲線と扇形の面積、半径の分布、x と y の分布、地図の場所と名前、半径の式 */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import { COS, N, onCurve, P_INF, Sculpt, SIN, superellipse, sweep } from '../src/tools/box-muller/curve';
import { BINS, binAt, density, FAR, farShare, RANGE } from '../src/tools/box-muller/density';
import { KNOWN, knownAt, nameOf, pOf, radiusFormula, vOf, xOf, yOf } from '../src/tools/box-muller/place';
import { radiusOf } from '../src/tools/box-muller/radius';
import { betaI, gammaP, logGamma } from '../src/tools/box-muller/special';

const { PI, SQRT2, abs, exp, sqrt } = Math;
const W = (2 * RANGE) / BINS;
const spot = (p: number, y: number, bent = false) => ({ p, y, bent });
const swept = (rho: Float64Array): Float64Array => {
  const s = new Float64Array(N + 1);
  sweep(rho, s);
  return s;
};

describe('不完全ガンマ関数と不完全ベータ関数', () => {
  it('階乗と半整数のガンマ関数に合う', () => {
    expect(logGamma(1)).toBeCloseTo(0, 9);
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 9);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(sqrt(PI)), 9);
  });
  it('初等関数で書ける場合に合う', () => {
    for (const x of [0.01, 0.5, 1, 3, 12]) expect(gammaP(1, x)).toBeCloseTo(1 - exp(-x), 10);
    for (const x of [0.001, 0.2, 0.5, 0.8, 0.999]) {
      expect(betaI(1, 3, x)).toBeCloseTo(1 - (1 - x) ** 3, 9);
      expect(betaI(0.5, 0.5, x)).toBeCloseTo((2 / PI) * Math.asin(sqrt(x)), 9);
    }
  });
  it('端では 0 と 1 になる', () => {
    expect([gammaP(2, 0), betaI(2, 3, 0), betaI(2, 3, 1)]).toEqual([0, 0, 1]);
  });
});

describe('曲線', () => {
  it('ひし形・円・正方形になる', () => {
    const [diamond, circle, square] = [1, 2, P_INF].map(superellipse);
    for (let i = 0; i < N; i += 7) {
      expect(abs(diamond[i] * COS[i]) + abs(diamond[i] * SIN[i])).toBeCloseTo(1, 9);
      expect(circle[i]).toBeCloseTo(1, 9);
      expect(Math.max(abs(square[i] * COS[i]), abs(square[i] * SIN[i]))).toBeCloseTo(1, 9);
    }
  });
  it('U₂ は角度ではなく扇形の面積の割合になる', () => {
    const square = superellipse(P_INF),
      s = swept(square);
    /* 正方形では、面積の割合が辺の長さに比例する */
    const [x, y] = onCurve(square, s, 1 / 16);
    expect(x).toBeCloseTo(1, 6);
    expect(y).toBeCloseTo(0.5, 6);
  });
  it('番号を渡して続きから探しても同じ点になる', () => {
    const rho = superellipse(1.4),
      s = swept(rho);
    let from = 0;
    for (let v = 0; v < 1; v += 0.013) {
      const p = onCurve(rho, s, v, from);
      expect(p).toEqual(onCurve(rho, s, v));
      from = p[2];
    }
  });
  it('引いた所だけが曲がり、中心と外へ行き過ぎない', () => {
    const rho = superellipse(2),
      pull = new Sculpt();
    for (let i = 0; i < 20; i++) pull.move(rho, 9, 0);
    expect(rho[0]).toBeCloseTo(2.4, 3);
    expect(rho[N / 2]).toBeCloseTo(1, 12);
    pull.end();
    for (let i = 0; i < 40; i++) pull.move(rho, 0, 0.001);
    expect(rho[N / 4]).toBeCloseTo(0.12, 3);
  });
});

describe('半径の分布', () => {
  const places: [number, number][] = [
    [2, 0],
    [2, 0.4],
    [2, -0.5],
    [1, 0],
    [0.7, 0.3],
    [5, -0.3],
    [P_INF, 0],
  ];
  it.each(places)('p = %d、y = %d で、U₁ から求めた半径が割合と合う', (p, y) => {
    const r = radiusOf(p, y);
    for (const u of [0.05, 0.3, 0.7, 0.95]) expect(r.within(r.from(u))).toBeCloseTo(1 - u, 4);
  });
  it('曲線の上だけにのる所では、半径が 1 つに決まる', () => {
    const r = radiusOf(2, -1);
    expect(r.edge).toBe(true);
    expect([r.from(0.1), r.from(0.9)]).toEqual([r.end, r.end]);
    expect(r.end).toBeCloseTo(SQRT2, 9);
  });
});

/** [名前, p, y, 密度, 差の上限] */
const LAWS: [string, number, number, (x: number) => number, number][] = [
  ['正規', 2, 0, (x) => exp(-(x * x) / 2) / sqrt(2 * PI), 2e-3],
  ['ラプラス', 1, 0, (x) => exp(-abs(x)) / 2, 0.01],
  ['一般化正規（p = 4）', 4, 0, (x) => (exp(-(x ** 4) / 4) * 4 ** 0.75) / (2 * 3.6256099082), 2e-3],
  ['正方形の一様', P_INF, 0, (x) => (abs(x) < 1 ? 0.5 : 0), 2e-3],
  ['コーシー', 2, 0.75, (x) => 1 / (PI * (1 + x * x)), 2e-3],
  ['半円', 2, -0.6, (x) => (abs(x) < 2 ? sqrt(4 - x * x) / (2 * PI) : 0), 0.02],
  ['三角', 1, -0.6, (x) => Math.max(0, 3 - abs(x)) / 9, 5e-3],
];
describe('x の分布', () => {
  it.each(LAWS)('%s分布の式に合う', (_, p, y, f, tol) => {
    const { d } = density(superellipse(p), radiusOf(p, y), 0);
    for (let i = 0; i < BINS; i++) expect(abs(d[i] - f(binAt(i)))).toBeLessThan(tol);
  });
  it('円の一様分布と逆正弦分布は、端の区間のほかで式に合う', () => {
    const uni = density(superellipse(2), radiusOf(2, -0.75), 0).d,
      asin = density(superellipse(2), radiusOf(2, -1), 0).d;
    for (let i = 0; i < BINS; i++) {
      const x = abs(binAt(i));
      if (abs(x - sqrt(3)) > 2 * W) expect(abs(uni[i] - (x < sqrt(3) ? 0.5 / sqrt(3) : 0))).toBeLessThan(0.02);
      if (abs(x - SQRT2) > 3 * W)
        expect(abs(asin[i] - (x < SQRT2 ? 1 / (PI * sqrt(2 - x * x)) : 0))).toBeLessThan(0.02);
    }
  });
  it('全体の割合が 1 になる', () => {
    for (const [p, y] of [
      [2, 0],
      [1, -0.3],
      [0.5, -1],
      [P_INF, -1],
      [6, -0.8],
    ])
      expect(density(superellipse(p), radiusOf(p, y), 0).d.reduce((s, v) => s + v * W, 0)).toBeCloseTo(1, 2);
  });
  it('手で曲げた曲線でも、乱数で作った点の割合と合う', () => {
    const rho = superellipse(2),
      pull = new Sculpt(),
      radius = radiusOf(2, 0),
      rnd = mulberry32(1),
      n = 60000;
    for (let i = 0; i < 8; i++) pull.move(rho, 2, 0.6 + i * 0.05);
    const s = swept(rho);
    for (const axis of [0, 1] as const) {
      const { d, far } = density(rho, radius, axis);
      let inner = 0,
        out = 0;
      for (let i = 0; i < n; i++) {
        const v = onCurve(rho, s, rnd())[axis] * radius.from(1 - rnd());
        if (v > 0 && v < 1) inner++;
        if (abs(v) > FAR) out++;
      }
      let sum = 0;
      for (let i = 0; i < BINS; i++) if (binAt(i) > 0 && binAt(i) < 1) sum += d[i] * W;
      expect(abs(inner / n - sum)).toBeLessThan(0.008);
      expect(abs(out / n - far)).toBeLessThan(0.006);
    }
  });
  it('遠い値の割合は、正規分布で 0.27 %、コーシー分布で 20.5 %', () => {
    expect(density(superellipse(2), radiusOf(2, 0), 0).far).toBeCloseTo(0.0027, 4);
    expect(density(superellipse(2), radiusOf(2, 0.75), 0).far).toBeCloseTo(0.2048, 3);
  });
  it('地図の色に使う粗い計算も、同じ割合になる', () => {
    for (const [p, y] of [
      [2, 0],
      [0.6, 0.2],
      [1, 0.8],
      [4, 0.5],
    ]) {
      const rho = superellipse(p),
        r = radiusOf(p, y);
      expect(farShare(rho, r) / density(rho, r, 0).far).toBeCloseTo(1, 1);
    }
  });
});

describe('x と y が独立になる所', () => {
  /** x と y の大きさの順位の相関。独立なら 0 に近い */
  const link = (p: number, y: number): number => {
    const rho = superellipse(p),
      s = swept(rho),
      r = radiusOf(p, y),
      rnd = mulberry32(7),
      n = 40000;
    let both = 0,
      a = 0,
      b = 0;
    const pts = Array.from({ length: n }, () => {
      const q = onCurve(rho, s, rnd()),
        k = r.from(1 - rnd());
      return [abs(q[0] * k), abs(q[1] * k)];
    });
    const mid = pts.map((q) => q[0]).sort((q, w) => q - w)[n / 2];
    for (const [x, z] of pts) {
      if (x > mid) a++;
      if (z > mid) b++;
      if (x > mid && z > mid) both++;
    }
    return both / n - (a / n) * (b / n);
  };
  it('名前の表示が、点から求めた関係と合う', () => {
    for (const [p, y] of [
      [2, 0],
      [1, 0],
      [5, 0],
      [P_INF, 0],
      [P_INF, 0.8],
      [2, 0.75],
      [2, -0.75],
      [1, -0.6],
      [P_INF, -1],
    ]) {
      const free = nameOf(spot(p, y)).independent;
      if (free) expect(abs(link(p, y))).toBeLessThan(0.008);
      else expect(abs(link(p, y))).toBeGreaterThan(0.015);
    }
  });
});

describe('地図の場所', () => {
  it('横と縦の位置が、指数と散らばり方に 1 対 1 で対応する', () => {
    for (const X of [0, 0.2, 0.5, 0.9]) expect(xOf(pOf(X))).toBeCloseTo(X, 9);
    for (const V of [0, 0.3, 1]) expect(vOf(yOf(V))).toBeCloseTo(V, 9);
    expect([pOf(1), pOf(5), pOf(-3)]).toEqual([P_INF, P_INF, 0.5]);
  });
  it('名前のある分布の場所では、一覧と同じ名前を出す', () => {
    for (const k of KNOWN) {
      expect(knownAt(spot(k.p, k.y))).toBe(k);
      expect(k.name.startsWith(nameOf(spot(k.p, k.y)).name)).toBe(true);
    }
  });
  it('曲線を曲げると名前がなくなり、独立でなくなる', () => {
    expect(nameOf(spot(2, 0, true))).toEqual({ name: '名前のない分布', independent: false });
    expect(knownAt(spot(2, 0, true))).toBeUndefined();
  });
  it('ほかの場所の名前', () => {
    expect(nameOf(spot(2, 0.3)).name).toBe('t 分布');
    expect(nameOf(spot(2, -0.3)).name).toBe('対称なベータ分布');
    expect(nameOf(spot(1, -1)).name).toBe('一様分布');
    expect(nameOf(spot(3, 0)).name).toBe('一般化正規分布');
    expect(nameOf(spot(3, 0.2)).name).toBe('名前のない分布');
  });
});

describe('半径の式', () => {
  const plain = (p: number, y: number): string =>
    radiusFormula(spot(p, y))
      .replace(/<msqrt>/g, '√[')
      .replace(/<\/msqrt>/g, ']')
      .replace(/<[^>]+>/g, '');
  it('名前のある分布の式', () => {
    expect(plain(2, 0)).toBe('R=√[−2ln\u2061U1]');
    expect(plain(P_INF, 0)).toBe('R=√[1−U1]');
    expect(plain(2, -0.6)).toBe('R=2√[1−U1]');
    expect(plain(1, -0.6)).toBe('R=3√[1−U1]');
    expect(plain(2, -1)).toBe('R=√[2]（一定）');
    expect(plain(1, 0)).toBe('Rがガンマ分布');
    expect(plain(4, 0)).toBe('R4 の定数倍がガンマ分布');
  });
  it('円の式で求めた半径が、計算に使う分布と合う', () => {
    /* 一様（円）: √(3(1 − U²))、コーシー: √(U⁻² − 1) */
    const uni = radiusOf(2, -0.75),
      cauchy = radiusOf(2, 0.75);
    for (const u of [0.1, 0.4, 0.8]) {
      expect(uni.from(u)).toBeCloseTo(sqrt(3 * (1 - u * u)), 3);
      expect(cauchy.from(u)).toBeCloseTo(sqrt(u ** -2 - 1), 2);
    }
    expect(plain(2, -0.75)).toContain('√[3(1−');
    expect(plain(2, 0.75)).toBe('R=√[U1−2−1]');
  });
});
