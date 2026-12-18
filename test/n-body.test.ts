import { describe, expect, it } from 'vitest';
import { chooseMode, Engine, type Payload } from '../src/tools/n-body/engine';
import { directAcc, energy, massIdx, mergePass, mkSys, treeAcc } from '../src/tools/n-body/phys';
import {
  BFLY_T,
  build,
  FIG8_T,
  GROUPS,
  KEYS,
  MANY,
  type ManyKey,
  NB,
  NLIST,
  PRESETS,
  type PSys,
  pInit,
  prepMany,
  pStep,
  TAU,
  UNITS,
} from '../src/tools/n-body/scenes';

const FEW = [
  'star-planet',
  'binary',
  'lagrange',
  'figure8',
  'butterfly',
  'pythagorean',
  'solar',
  'galilean',
  'trojan',
  'horseshoe',
  'circumbinary',
  'swingby',
] as const;
/** 重心の位置と速度（質量のある天体） */
function com(S: PSys) {
  let M = 0;
  const c = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < S.n; i++) {
    M += S.m[i];
    for (let k = 0; k < 3; k++) {
      c[k] += S.m[i] * S.x[3 * i + k];
      c[3 + k] += S.m[i] * S.v[3 * i + k];
    }
  }
  return c.map((v) => v / M);
}
const finite = (a: Float64Array) => a.every(Number.isFinite);

/** 少数の場面を T まで進め、全エネルギーの相対誤差のいちばん大きい値を返す */
function runFew(S: PSys, T: number) {
  pInit(S);
  let E0 = energy(S).E,
    maxErr = 0;
  while (S.t < T * (1 - 1e-12)) {
    if (pStep(S, Math.max(T - S.t, T * 1e-9))) E0 = energy(S).E;
    if ((S.steps & 63) === 0) maxErr = Math.max(maxErr, Math.abs((energy(S).E - E0) / E0));
  }
  massIdx(S);
  return Math.max(maxErr, Math.abs((energy(S).E - E0) / E0));
}

const payload = (S: PSys): Payload => ({
  n: S.n,
  x: S.x,
  v: S.v,
  m: S.m,
  fx: S.fx,
  sf: S.sf,
  id: S.id,
  G: S.G,
  eps2: S.eps2,
  theta: S.theta,
  rcol: S.rcol,
  dtMax: S.dtMax,
  dtBase: S.dtBase,
  adapt: S.adapt,
  etaT: S.etaT,
  t: 0,
  steps: 0,
});

/** 多数の場面を T まで進め、質量のある天体の全エネルギーの相対誤差を返す */
async function runMany(key: ManyKey, N: number, T: number, etaT?: number) {
  const sp = PRESETS[key](N),
    S = build(sp),
    md = chooseMode(S);
  prepMany(S);
  if (etaT) S.etaT = etaT;
  const E = new Engine();
  await E.load(md, payload(S));
  const en = () => (md === 'T' ? E.energyT() : E.energyNow()),
    E0 = en();
  let maxErr = 0;
  for (let c = 1; c <= 8; c++) {
    await E.to((T * c) / 8, 1e9);
    maxErr = Math.max(maxErr, Math.abs((en() - E0) / E0));
  }
  const s = E.S;
  if (!s) throw new Error('no state');
  return { md, s, maxErr };
}

describe('場面', () => {
  it('16 の場面が 3 つのまとまりに並び、どれかに星の数を選べる', () => {
    expect(KEYS.length).toBe(16);
    expect(new Set(KEYS).size).toBe(16);
    expect(GROUPS.map(([, ks]) => ks.length)).toEqual([6, 7, 3]);
    expect([...FEW, ...MANY].sort()).toEqual([...KEYS].sort());
    for (const k of FEW) expect(build(PRESETS[k]()).n).toBe(NB[k]);
    for (const k of MANY)
      for (const N of NLIST[k].slice(0, 1)) expect(build(PRESETS[k](N)).n).toBeGreaterThanOrEqual(N);
  });
  it('方式: 少数は p、星団と冷たい崩壊は L、恒星の接近と銀河の衝突は T', () => {
    for (const k of FEW) expect(chooseMode(build(PRESETS[k]()))).toBe('p');
    expect(chooseMode(build(PRESETS.cluster(2000)))).toBe('L');
    expect(chooseMode(build(PRESETS.collapse(1000)))).toBe('L');
    expect(chooseMode(build(PRESETS.flyby(2000)))).toBe('T');
    expect(chooseMode(build(PRESETS.galaxies(5000)))).toBe('T');
  });
  it('どの場面も重心が原点に止まっている（視点を固定にしても図から出ていかない）', () => {
    for (const k of KEYS) {
      const S = build(k === 'galaxies' || k === 'flyby' ? PRESETS[k](500) : PRESETS[k](NLIST.cluster[0]));
      const c = com(S),
        L = S.L0;
      for (let q = 0; q < 3; q++) expect(Math.abs(c[q]) / L, `${k} 位置`).toBeLessThan(1e-9);
      /* 重心の速さ × 場面の長さの時間が、図の大きさの 1e-9 未満 */
      for (let q = 3; q < 6; q++) expect((Math.abs(c[q]) * PRESETS[k]().T) / L, `${k} 速度`).toBeLessThan(1e-9);
    }
  });
  it('星団の総質量は星の数によらず 2,000 太陽質量で、重心は原点に止まる', () => {
    for (const N of [500, 2000]) {
      const S = build(PRESETS.cluster(N));
      let M = 0,
        px = 0,
        vx = 0;
      for (let i = 0; i < S.n; i++) {
        M += S.m[i];
        px += S.m[i] * S.x[3 * i];
        vx += S.m[i] * S.v[3 * i];
      }
      expect(M).toBeCloseTo(2000, 6);
      expect(Math.abs(px / M)).toBeLessThan(1e-9);
      expect(Math.abs(vx / M)).toBeLessThan(1e-9);
    }
  });
  it('乱数の種が同じなら同じ星の並びになる', () => {
    const a = build(PRESETS.galaxies(1000)),
      b = build(PRESETS.galaxies(1000));
    expect(Array.from(a.x)).toEqual(Array.from(b.x));
  });
});

describe('少数の場面（Bulirsch–Stoer）', () => {
  for (const k of FEW)
    it(`${k}: 全エネルギーの誤差が小さく、値が有限`, () => {
      const sp = PRESETS[k](),
        S = build(sp),
        err = runFew(S, sp.T);
      expect(finite(S.x) && finite(S.v)).toBe(true);
      expect(err).toBeLessThan(k === 'pythagorean' ? 1e-6 : 1e-9);
    });
  it('8 の字解は 1 周期で元の位置に戻る', () => {
    const S = build(PRESETS.figure8()),
      x0 = S.x.slice();
    runFew(S, FIG8_T / TAU);
    for (let k = 0; k < 9; k++) expect(Math.abs(S.x[k] - x0[k])).toBeLessThan(1e-3);
  });
  it('蝶の三体は論文の 5 桁の初期値で、3 周期のあいだ形を保つ', () => {
    const S = build(PRESETS.butterfly()),
      x0 = S.x.slice();
    for (let n = 1; n <= 3; n++) {
      runFew(S, (n * BFLY_T) / TAU);
      for (let k = 0; k < 9; k++) expect(Math.abs(S.x[k] - x0[k])).toBeLessThan(1e-2);
    }
  });
  it('ラグランジュの三角形は 20 年のあいだ正三角形を保つ', () => {
    const sp = PRESETS.lagrange(),
      S = build(sp);
    runFew(S, sp.T);
    const d = (i: number, j: number) => Math.hypot(S.x[3 * i] - S.x[3 * j], S.x[3 * i + 1] - S.x[3 * j + 1]);
    for (const [i, j] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ])
      expect(Math.abs(d(i, j) - 1)).toBeLessThan(0.01);
  });
  it('馬蹄形軌道の 2 つの惑星は、およそ 14 年ごとに内と外が入れ替わる', () => {
    const S = build(PRESETS.horseshoe());
    pInit(S);
    const r = (i: number) => Math.hypot(S.x[3 * i] - S.x[0], S.x[3 * i + 1] - S.x[1]);
    let last = Math.sign(r(1) - r(2));
    const at: number[] = [];
    while (S.t < 60) {
      pStep(S, 0.05);
      const o = Math.sign(r(1) - r(2));
      if (o !== last) at.push(S.t);
      last = o;
    }
    expect(at.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(10);
  });
  it('スイングバイの探査機は、木星の近くを通ったあと太陽から離れていく（太陽に対する全エネルギーが正）', () => {
    const S = build(PRESETS.swingby()),
      G = S.G;
    runFew(S, 6);
    const rx = S.x[6] - S.x[0],
      ry = S.x[7] - S.x[1],
      vx = S.v[6] - S.v[0],
      vy = S.v[7] - S.v[1];
    expect((vx * vx + vy * vy) / 2 - G / Math.hypot(rx, ry)).toBeGreaterThan(0);
  });
  it('ガリレオ衛星の周期はほぼ 1:2:4', () => {
    const S = build(PRESETS.galilean()),
      P = [1, 2, 3].map((i) => {
        const r = Math.hypot(S.x[3 * i] - S.x[0], S.x[3 * i + 1] - S.x[1]);
        return TAU * Math.sqrt(r ** 3 / (S.G * (S.m[0] + S.m[i])));
      });
    expect(P[1] / P[0]).toBeCloseTo(2, 1);
    expect(P[2] / P[1]).toBeCloseTo(2, 1);
  });
  it('周連星惑星は 5 年のあいだ 2 つの恒星のまわりを回り続ける', () => {
    const sp = PRESETS.circumbinary(),
      S = build(sp);
    runFew(S, sp.T);
    const c = com(S),
      r = Math.hypot(S.x[6] - c[0], S.x[7] - c[1]);
    expect(r).toBeGreaterThan(0.6);
    expect(r).toBeLessThan(0.8);
  });
  it('地球は 1 年で太陽を 1 周する', () => {
    const S = build(PRESETS['star-planet']()),
      x0 = S.x.slice();
    runFew(S, 1);
    expect(Math.hypot(S.x[3] - x0[3], S.x[4] - x0[4])).toBeLessThan(1e-4);
  });
});

describe('多数の場面', () => {
  it('星団（1,200 個、Barnes–Hut と Leapfrog）: 全エネルギーの誤差が小さく、値が有限', async () => {
    const { md, s, maxErr } = await runMany('cluster', 1200, 10);
    expect(md).toBe('L');
    expect(finite(s.x)).toBe(true);
    expect(maxErr).toBeLessThan(2e-3);
  });
  it('銀河の衝突（400 個、試験粒子）: 中心どうしの全エネルギーの誤差が小さく、値が有限', async () => {
    const { md, s, maxErr } = await runMany('galaxies', 400, 12);
    expect(md).toBe('T');
    expect(finite(s.x) && finite(s.v)).toBe(true);
    expect(maxErr).toBeLessThan(1e-8);
    expect(s.t).toBeGreaterThanOrEqual(12 - 1e-9);
  });
  it('冷たい崩壊（400 個）: 縮んで跳ね返ったあとも全エネルギーの誤差が小さく、値が有限', async () => {
    const { md, s, maxErr } = await runMany('collapse', 400, 60);
    expect(md).toBe('L');
    expect(finite(s.x) && finite(s.v)).toBe(true);
    expect(maxErr).toBeLessThan(2e-2);
  });
  it('恒星の接近（600 個、試験粒子）: 恒星どうしの全エネルギーの誤差が小さく、値が有限', async () => {
    const { md, s, maxErr } = await runMany('flyby', 600, 1500);
    expect(md).toBe('T');
    expect(finite(s.x) && finite(s.v)).toBe(true);
    expect(maxErr).toBeLessThan(1e-8);
  });
  it('銀河の衝突の星は、刻みを半分にしても位置がほとんど変わらない', async () => {
    const a = (await runMany('galaxies', 200, 12, 0.0125)).s,
      b = (await runMany('galaxies', 200, 12, 0.00625)).s;
    const d: number[] = [];
    for (let i = 0; i < a.n; i++)
      if (!(a.m[i] > 0)) d.push(Math.hypot(a.x[3 * i] - b.x[3 * i], a.x[3 * i + 1] - b.x[3 * i + 1]));
    d.sort((p, q) => p - q);
    expect(d[d.length >> 1]).toBeLessThan(0.05);
  });
});

describe('力と合体', () => {
  it('八分木の加速度は直接の和と 1% 以内で合う', () => {
    const S = build(PRESETS.cluster(3000));
    massIdx(S);
    const A = new Float64Array(3 * S.n),
      B = new Float64Array(3 * S.n);
    directAcc(S, S.x, A);
    treeAcc(S, S.x, B);
    const e: number[] = [];
    for (let i = 0; i < S.n; i++) {
      const a = Math.hypot(A[3 * i], A[3 * i + 1], A[3 * i + 2]);
      e.push(Math.hypot(A[3 * i] - B[3 * i], A[3 * i + 1] - B[3 * i + 1], A[3 * i + 2] - B[3 * i + 2]) / a);
    }
    e.sort((p, q) => p - q);
    expect(e[e.length >> 1]).toBeLessThan(0.01);
  });
  it('合体は質量と運動量を保ち、軽いほうが消える', () => {
    const S = mkSys(2, UNITS.au.G, 1e-6);
    S.m.set([1, 0.5]);
    S.x.set([0, 0, 0, 1e-7, 0, 0]);
    S.v.set([1, 0, 0, -1, 2, 0]);
    S.id.set([1, 2]);
    S.rm = [];
    expect(mergePass(S)).toBe(1);
    expect(S.n).toBe(1);
    expect(S.m[0]).toBe(1.5);
    expect(S.v[0] * 1.5).toBeCloseTo(0.5, 12);
    expect(S.v[1] * 1.5).toBeCloseTo(1, 12);
    expect(S.rm).toEqual([2]);
  });
  it('合体するのは軟化のない質量のある天体どうしだけ', () => {
    const mk = () => {
      const S = mkSys(3, UNITS.au.G, 1e-6);
      S.m.set([1, 0.5, 0]);
      S.x.set([0, 0, 0, 1e-7, 0, 0, -1e-7, 0, 0]);
      S.id.set([1, 2, 3]);
      S.rm = [];
      return S;
    };
    /* 質量 0 の星は吸い込まれない */
    const A = mk();
    expect(mergePass(A)).toBe(1);
    expect(A.n).toBe(2);
    /* 軟化のある星（星の雲・円盤）はすり抜ける */
    const B = mk();
    B.sf[1] = 0.01;
    expect(mergePass(B)).toBe(0);
    /* 全体に軟化をかけた場面（星団など）では合体しない */
    const C = mk();
    C.eps2 = 1e-4;
    expect(mergePass(C)).toBe(0);
  });
  it('ピタゴラスの三体は合体せずに 1 つが飛び去る', () => {
    const sp = PRESETS.pythagorean(),
      S = build(sp);
    runFew(S, sp.T);
    expect(S.n).toBe(3);
    expect(S.merges).toBe(0);
  });
});
