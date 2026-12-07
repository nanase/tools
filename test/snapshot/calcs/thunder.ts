/**
 * thunder の計算の固定。shock（N 波の式・スペクトル・伸び・時間軸への足し込み）・channel（乱数で作る放電路）・
 * path（要素・鏡像・崖の回り込み・影の領域）・synth（低い標本化周波数での波形・スペクトル・包絡線）・
 * terrain（地形の反響の応答とたたみ込み）・surround（周りの響きの設定）。
 * audio・worker（Web Audio とスレッド）・client・fig・params は対象外
 */
import { AIR0 } from '../../../src/lib/audio/air';
import {
  type Branch,
  branchLength,
  CH0,
  type ChannelSet,
  LEGS_P,
  makeChannel,
  PLANE_DEV,
  STROKES_MAX,
  shape,
  strikeCount,
  strokeTimes,
  turnAngles,
} from '../../../src/tools/thunder/channel';
import {
  arrivalHistogram,
  audibleRange,
  barrierDb,
  bendRadius,
  type Elements,
  elements,
  firstArrival,
  SCENE0,
  type Scene,
  Via,
} from '../../../src/tools/thunder/path';
import {
  addBox,
  addNWave,
  addNWaveBox,
  airDensity,
  convolveNWave,
  ETA0,
  FEW_K,
  fewPeak,
  LINE_G,
  lineAmp,
  N_PEAK_X,
  nDuration,
  nDuration0,
  nIntegral,
  nPeak,
  nSpectrum,
  P0,
  POS_LEN,
  relaxRadius,
  STRETCH0,
} from '../../../src/tools/thunder/shock';
import { SURROUNDS, surroundSpec } from '../../../src/tools/thunder/surround';
import { envelope, render, spectrum, spl } from '../../../src/tools/thunder/synth';
import { BANDS, TERRAINS, terrainIR, terrainTail } from '../../../src/tools/thunder/terrain';
import { coarsened } from '../calc-util';
import type { Scenes } from '../support';

/** 小さい放電路の設定（雲を小さく・放電を 3 回にして軽くする） */
const small = (seed: number, over: Partial<ChannelSet> = {}): ChannelSet => ({
  ...CH0,
  seed,
  base: 500,
  cloud: 700,
  grow: 300,
  strokes: 3,
  ...over,
});

/** 折れ線 1 本の要約（点の数・長さ・端・エネルギー・種別・時刻・曲がり角の平均） */
const brief = (b: Branch) => {
  const a = turnAngles(b.p);
  return {
    n: b.p.length / 3,
    len: branchLength(b.p),
    first: Array.from(b.p.subarray(0, 3)),
    last: Array.from(b.p.subarray(b.p.length - 3)),
    e: b.e,
    k: b.k,
    t: b.t,
    turn: a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0,
  };
};

/** 放電路全体の要約: 枝ごとの要約と、地面に届く数・放電の時刻 */
const chan = (s: ChannelSet) => {
  const bs = makeChannel(s);
  return { branches: bs.length, strikes: strikeCount(bs), times: strokeTimes(bs), list: bs.map(brief) };
};

/** 共通の放電路（path と synth の入力）。読むだけの入力なので 1 度だけ作る */
let cacheA: Branch[] | undefined;
const chA = (): Branch[] => {
  cacheA ??= makeChannel(small(1, { strokes: 2 }));
  return cacheA;
};

/** 軽い放電路（放電 1 回・雲を小さく）。経路や気象の違いを比べる場面で使う */
let cacheB: Branch[] | undefined;
const chB = (): Branch[] => {
  cacheB ??= makeChannel(small(1, { strokes: 1, base: 300, cloud: 400, grow: 200 }));
  return cacheB;
};

/** 要素の要約 */
const elSum = (el: Elements) => ({
  n: el.n,
  nSeg: el.nSeg,
  t: el.t,
  r: el.r,
  p: el.p,
  dl: el.dl,
  via: Array.from(new Set(el.via)).sort(),
  viaCount: [0, 1, 2, 3].map((v) => el.via.filter((x) => x === v).length),
  brMax: el.br.length ? Math.max(...el.br) : -1,
  segT: el.segT,
  segR: el.segR,
  first: firstArrival(el),
});

/** 小さい配列を 1 行の文字にする（有効 6 桁・最大値の 1e-9 倍より小さい値は 0）。足し合わせの丸めの雑音を固定しない */
const line = (a: ArrayLike<number>): string => {
  const v = Array.from(a);
  const m = v.reduce((q, x) => Math.max(q, Math.abs(x)), 0);
  return v.map((x) => (Math.abs(x) < m * 1e-9 ? '0' : Number(x.toPrecision(6)).toString())).join(' ');
};
/** 合計の丸めの雑音を 0 にする */
const tot = (a: ArrayLike<number>): number => {
  const v = Array.from(a);
  const s = v.reduce((q, x) => q + x, 0);
  const m = v.reduce((q, x) => Math.max(q, Math.abs(x)), 0);
  return Math.abs(s) < m * 1e-9 ? 0 : s;
};

const scenes: Scenes = {};

/* shock */
scenes['shock/定数'] = () => ({ P0, FEW_K, POS_LEN, ETA0, STRETCH0, N_PEAK_X, LINE_G });
scenes['shock/空気と緩和半径'] = () => ({
  airDensity: [-20, 0, 20, 40].map((t) => airDensity(t)),
  airDensityLow: airDensity(20, 80000),
  relax: [1e4, 1e5, 1e6, 1e7].map((e) => relaxRadius(e)),
  relaxLow: relaxRadius(1e6, 80000),
  fewPeak: [1e5, 1e6, 1e7].map((e) => fewPeak(e, 343)),
  fewPeakLow: fewPeak(1e6, 343, 80000),
});
scenes['shock/nSpectrum'] = () => ({
  f: [0, 1e-9, 1, 10, 50, 100, 200, 500, 1000, 5000].map((f) => nSpectrum(f, 0.01, 1)),
  T: [0.001, 0.005, 0.02].map((T) => nSpectrum(100, T, 2)),
  peak: [0.001, 0.005, 0.01, 0.02].map(nPeak),
  at: nSpectrum(nPeak(0.01), 0.01, 1),
});
scenes['shock/nDuration'] = () => ({
  d0: [1e5, 1e6, 1e7].map((e) => nDuration0(e, 343)),
  d0Low: nDuration0(1e6, 343, 80000),
  r: [1, 20, 50, 100, 300, 1000, 1500, 1e5].map((r) => nDuration(0.01, r)),
  noStretch: [50, 500].map((r) => nDuration(0.01, r, { r1: 20, r2: 1000, k: 1 })),
  wide: [50, 500, 5000].map((r) => nDuration(0.01, r, { r1: 10, r2: 5000, k: 3 })),
});
scenes['shock/lineAmp'] = () => ({
  amp: [1e5, 1e6, 1e7].map((e) => lineAmp(e, ETA0, 1.2)),
  eta: [0.001, 0.0045, 0.01].map((eta) => lineAmp(1e6, eta, 1.2)),
  rho: [0.9, 1.2, 1.4].map((rho) => lineAmp(1e6, ETA0, rho)),
});
scenes['shock/nIntegral'] = () => ({
  tau: [-1, 0, 0.001, 0.0025, 0.005, 0.0075, 0.01, 0.02].map((t) => nIntegral(t, 0.01, 2)),
});
scenes['shock/addNWave'] = () => {
  const y = new Float64Array(40);
  addNWave(y, 5.3, 12.5, 2);
  const edge = new Float64Array(10);
  addNWave(edge, -3, 8, 1);
  addNWave(edge, 7, 8, 1);
  const none = new Float64Array(10);
  addNWave(none, 50, 5, 1);
  return { y: line(y), edge: line(edge), sum: tot(y), none: line(none) };
};
scenes['shock/addNWaveBox'] = () => {
  const y = new Float64Array(48);
  addNWaveBox(y, 10.4, 10, 2, 6.5);
  const thin = new Float64Array(48);
  addNWaveBox(thin, 10.4, 10, 2, 0);
  const plain = new Float64Array(48);
  addNWave(plain, 10.4, 10, 2);
  const edge = new Float64Array(16);
  addNWaveBox(edge, 1, 6, 1, 4);
  addNWaveBox(edge, 14, 6, 1, 4);
  return {
    y: line(y),
    thin: line(thin),
    same: thin.every((v, i) => v === plain[i]),
    areaBox: tot(y),
    areaPlain: tot(plain),
    edge: line(edge),
  };
};
scenes['shock/addBox'] = () => {
  const x = new Float64Array(24);
  addBox(x, 8.3, 2, 4);
  addBox(x, 15, 1, 0.2);
  addBox(x, 0, 3, 3);
  addBox(x, 23.5, 1, 4);
  addBox(x, 100, 1, 4);
  return { x: line(x), sum: tot(x) };
};
scenes['shock/convolveNWave'] = () => {
  const run = (T: number, spots: [number, number][], len = 64) => {
    const x = new Float64Array(len),
      y = new Float64Array(len);
    for (const [c, p] of spots) addBox(x, c, p, 1);
    convolveNWave(x, y, len, T);
    return line(y);
  };
  /* 短い N 波（1 標本より短い・2 標本より短い）・通常・長い */
  return {
    t05: run(0.5, [[5.5, 1]]),
    t15: run(1.5, [[5.5, 1]]),
    t8: run(8, [[10.5, 1]], 40),
    t8two: run(
      8,
      [
        [10.5, 1],
        [14.5, 2],
        [30.5, 1],
      ],
      48,
    ),
    t20: run(20, [[3.5, 1]]),
  };
};
scenes['shock/convolveNWaveと足し込みの比較'] = () => {
  /* 密度とたたみ込みは、点ごとに N 波を足した結果と同じ形になる（箱の分だけ山がなまる） */
  const len = 80,
    T = 9,
    spots = [10.5, 11.5, 12.5, 30.5, 31.5];
  const x = new Float64Array(len),
    y = new Float64Array(len),
    ref = new Float64Array(len);
  for (const c of spots) {
    addBox(x, c, 1, 1);
    addNWave(ref, c - 0.5, T, 1);
  }
  convolveNWave(x, y, len, T);
  return { y: line(y), ref: line(ref) };
};

/* channel */
scenes['channel/定数'] = () => ({ CH0, LEGS_P, PLANE_DEV, STROKES_MAX });
scenes['channel/shape'] = () => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((seed) => shape({ ...CH0, seed }));
scenes['channel/makeChannel 既定の設定'] = () => chan(small(1));
scenes['channel/makeChannel 種'] = () =>
  [2, 3, 4, 5].map((seed) => {
    const c = chan(small(seed, { strokes: 1 }));
    return { seed, branches: c.branches, strikes: c.strikes, main: c.list[0], lastBranch: c.list[c.list.length - 1] };
  });
scenes['channel/makeChannel 同じ設定は同じ形'] = () => {
  const a = makeChannel(small(7)),
    b = makeChannel(small(7)),
    c = makeChannel(small(8));
  return {
    same: a.length === b.length && a.every((q, i) => q.p.every((v, j) => v === b[i].p[j])),
    other: a.length === c.length && a.every((q, i) => q.p.length === c[i].p.length),
    n: [a.length, c.length],
  };
};
scenes['channel/makeChannel 多重雷'] = () => {
  const c = chan(small(3, { strokes: 4 }));
  const fewer = makeChannel(small(3, { strokes: 2 }));
  const more = makeChannel(small(3, { strokes: 4 }));
  return {
    times: c.times,
    strikes: c.strikes,
    /* 回数を変えても前の回の時刻と形は変わらない */
    prefix: fewer.every((q, i) => q.t === more[i]?.t && q.p.length === more[i].p.length),
    strokes: more.filter((q) => q.t > 0).map(brief),
  };
};
scenes['channel/makeChannel strokes の境目'] = () =>
  [1, 8, 9, 20].map((n) => {
    const bs = makeChannel(small(2, { strokes: n }));
    return { strokes: n, times: strokeTimes(bs).length, branches: bs.length };
  });
scenes['channel/makeChannel 設定の効き'] = () => ({
  straight: brief(makeChannel(small(2, { turn: 0 }))[0]),
  bent: brief(makeChannel(small(2, { turn: 40 }))[0]),
  short: brief(makeChannel(small(2, { lmin: 2, lmax: 3 }))[0]),
  long: brief(makeChannel(small(2, { lmin: 20, lmax: 30 }))[0]),
  weak: makeChannel(small(2, { e: 1e5, eSub: 0.1 })).map((b) => b.e),
  tall: brief(makeChannel(small(2, { base: 1500 }))[0]),
  gap: strokeTimes(makeChannel(small(2, { gap: 0.2 }))),
});
scenes['channel/branchLength と turnAngles'] = () => ({
  len: [
    branchLength(Float64Array.of(0, 0, 0, 3, 4, 0, 3, 4, 12)),
    branchLength(Float64Array.of(1, 1, 1)),
    branchLength(new Float64Array(0)),
    branchLength(Float64Array.of(0, 0, 0, 0, 0, 0)),
  ],
  turn: turnAngles(Float64Array.of(0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1)),
  straight: turnAngles(Float64Array.of(0, 0, 0, 1, 0, 0, 3, 0, 0)),
  back: turnAngles(Float64Array.of(0, 0, 0, 1, 0, 0, 0, 0, 0)),
  /* 長さ 0 の区間があると向きが NaN になり、その角は数えない */
  zero: turnAngles(Float64Array.of(0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0)),
  short: turnAngles(Float64Array.of(0, 0, 0, 1, 0, 0)),
});
scenes['channel/strikeCount と strokeTimes'] = () => {
  const mk = (t: number, k: 0 | 1, z: number): Branch => ({ p: Float64Array.of(0, 0, 10, 0, 0, z), e: 1, k, t });
  return {
    none: [strikeCount([]), strokeTimes([])],
    one: [strikeCount([mk(0, 0, 0)]), strokeTimes([mk(0, 0, 0)])],
    ignoreDead: strikeCount([mk(0, 0, 0), mk(0, 1, 0), mk(0, 0, 5)]),
    later: [strikeCount([mk(0, 0, 0), mk(0.1, 0, 0)]), strokeTimes([mk(0.1, 0, 0), mk(0, 0, 0), mk(0.1, 0, 0)])],
    deadOnly: strokeTimes([mk(0.3, 1, 0)]),
  };
};

/* path */
scenes['path/定数'] = () => ({ SCENE0, Via });
scenes['path/bendRadius と audibleRange'] = () => ({
  bend: [0, 6.5, 10, -5].map((l) => bendRadius(20, l)),
  bendCold: bendRadius(-20, 6.5),
  range: [0, 100, 1000, -5].map((z) => audibleRange(z, 1.5, bendRadius(20, 6.5))),
  rangeFlat: audibleRange(100, 1.5, Number.POSITIVE_INFINITY),
  rangeZero: audibleRange(0, 0, 1e6),
});
scenes['path/barrierDb'] = () => {
  const T = 0.01,
    c = 343;
  const f = (x: number, y: number, z: number, ox: number, oz: number, xm: number, H: number) =>
    barrierDb(x, y, z, ox, oz, xm, H, T, c);
  return {
    sameSide: f(1000, 0, 100, 3000, 1.5, 5000, 300),
    noHill: f(7000, 0, 100, 3000, 1.5, 5000, 0),
    behind: [7000, 6000, 5200].map((x) => f(x, 0, 100, 3000, 1.5, 5000, 300)),
    side: [0, 500, 3000].map((y) => f(7000, y, 100, 3000, 1.5, 5000, 300)),
    aboveTop: f(7000, 0, 5000, 3000, 1.5, 5000, 300),
    image: [-100, -400].map((z) => f(7000, 0, z, 3000, 1.5, 5000, 300)),
    high: [100, 1000, 5000].map((H) => f(7000, 0, 50, 3000, 1.5, 5000, H)),
    freq: [0.002, 0.01, 0.05].map((t) => barrierDb(7000, 0, 100, 3000, 1.5, 5000, 300, t, c)),
    onHill: f(5000, 0, 100, 3000, 1.5, 5000, 300),
  };
};
scenes['path/elements 既定'] = () => elSum(elements(chA(), SCENE0));
scenes['path/elements 経路'] = () => {
  const ch = chB();
  const c = (s: Partial<Scene>) => {
    const e = elSum(elements(ch, { ...SCENE0, ...s }));
    return { n: e.n, nSeg: e.nSeg, viaCount: e.viaCount, first: e.first };
  };
  return {
    base: c({}),
    ground0: c({ ground: 0 }),
    /* 山が聞き手の後ろ（既定の位置）にあるとき、山と地面と山の経路ができる */
    hill: c({ hillH: 400 }),
    hillNoGround: c({ hillH: 400, ground: 0 }),
    hillZero: c({ hillH: 400, hill: 0 }),
    bothOff: c({ ground: 0, hillH: 0 }),
    /* 山が放電路と聞き手の間にあるときは、山の経路は放電路の聞き手側の部分だけ */
    between: c({ hillX: 200, hillH: 400 }),
    left: c({ dist: -2000, hillX: -4000, hillH: 300 }),
  };
};
scenes['path/elements 山の高さ'] = () => {
  const ch = chB();
  return [0, 100, 600].map((hillH) => {
    const e = elSum(elements(ch, { ...SCENE0, hillX: 200, hillH }));
    return { hillH, n: e.n, viaCount: e.viaCount, p: e.p };
  });
};
scenes['path/elements 気象と距離'] = () => {
  const ch = chB();
  const run = (s: Partial<Scene>, withR = false) => {
    const e = elSum(elements(ch, { ...SCENE0, ...s }));
    return { n: e.n, first: e.first, p: e.p, r: withR ? e.r : undefined };
  };
  return {
    near: run({ dist: 300 }, true),
    far: run({ dist: 8000 }, true),
    flat: run({ lapse: 0 }),
    steep: run({ lapse: 20, shadowDb: 40 }),
    noShadow: run({ lapse: 20, shadowDb: 0 }),
    cold: run({ air: { t: -10, rh: 80 } }),
    pressure: run({ air: { t: 20, rh: 50, p: 85 } }),
    eta: run({ eta: 0.001 }),
    stretch: run({ stretch: { r1: 20, r2: 1000, k: 1 } }),
    ear: run({ ear: 100 }, true),
  };
};
scenes['path/elements 空の入力'] = () => {
  const el = elements([], SCENE0);
  const flat: Branch = { p: Float64Array.of(10, 0, 5, 10, 0, 5), e: 1e6, k: 0, t: 0 };
  const one: Branch = { p: Float64Array.of(0, 0, 0, 0, 0, 100), e: 1e6, k: 0, t: 0.2 };
  return {
    empty: [el.n, el.nSeg, firstArrival(el)],
    zeroLength: elements([flat], SCENE0).n,
    single: elSum(elements([one], { ...SCENE0, ground: 0 })),
  };
};
scenes['path/firstArrival'] = () => {
  const ch = chA();
  const near = elements(ch, { ...SCENE0, dist: 1000 }),
    far = elements(ch, { ...SCENE0, dist: 6000 });
  return { near: firstArrival(near), far: firstArrival(far), ratio: firstArrival(far) / firstArrival(near) };
};
scenes['path/arrivalHistogram'] = () => {
  const el = elements(chB(), { ...SCENE0, hillH: 400 });
  const t0 = firstArrival(el) - 0.05;
  const h = arrivalHistogram(el, t0, t0 + 16, 0.1);
  const sum = h.map((a) => a.reduce((s, v) => s + v, 0));
  const total = [0, 1, 2, 3].map((v) => {
    let s = 0;
    for (let i = 0; i < el.n; i++) if (el.via[i] === v) s += el.p[i];
    return s;
  });
  return {
    h,
    sum,
    total,
    outOfRange: arrivalHistogram(el, 1e6, 1e6 + 1, 0.5).map((a) => a.length),
    narrow: arrivalHistogram(el, t0, t0 + 0.001, 0.5)[0].length,
    inverted: arrivalHistogram(el, t0 + 1, t0, 0.5)[0].length,
  };
};

/* synth */
const FS = 3000;
/** 音の素材にする要素（距離 1 km・低い標本化周波数） */
const wave = (s: Partial<Scene> = {}, vias?: ReadonlySet<number>) => {
  const sc = { ...SCENE0, dist: 1000, ...s };
  return render(elements(chB(), sc), sc.air, FS, vias);
};
const waveOut = (w: ReturnType<typeof render>) => ({ n: w.y.length, fs: w.fs, t0: w.t0, peak: w.peak, y: w.y });
scenes['synth/spl'] = () => [0, 1e-12, 2e-5, 2e-4, 1, 20, 200, -1].map(spl);
scenes['synth/render 既定'] = () => waveOut(wave());
scenes['synth/render 経路の選択'] = () => {
  const only = (v: number) => wave({ hillH: 400 }, new Set([v]));
  return {
    direct: waveOut(only(Via.Direct)),
    ground: waveOut(only(Via.Ground)),
    hill: waveOut(only(Via.Hill)),
    both: waveOut(only(Via.Both)),
    none: waveOut(wave({}, new Set([9]))),
    all: waveOut(wave({ hillH: 400 })),
  };
};
scenes['synth/render 距離と空気'] = () => ({
  near: waveOut(wave({ dist: 400 })),
  far: waveOut(wave({ dist: 5000 })),
  dry: (() => {
    const sc = { ...SCENE0, dist: 1000, air: { t: 30, rh: 10 } };
    return waveOut(render(elements(chB(), sc), sc.air, FS));
  })(),
  empty: waveOut(render(elements([], SCENE0), AIR0, FS)),
});
scenes['synth/spectrum'] = () => {
  const w = wave();
  const s = spectrum(w.y, w.fs, 1024);
  const long = spectrum(w.y, w.fs, 256);
  const short = spectrum(new Float32Array(100), w.fs, 256);
  const tone = spectrum(
    Float32Array.from({ length: 512 }, (_, i) => Math.sin((2 * Math.PI * 300 * i) / FS)),
    FS,
    256,
  );
  let m = 0;
  for (let k = 1; k < tone.db.length; k++) if (tone.db[k] > tone.db[m]) m = k;
  return { f: s.f, db: s.db, long: long.db, silent: short.db, tonePeak: tone.f[m] };
};
scenes['synth/envelope'] = () => {
  const w = wave();
  return {
    e: envelope(w, 0.25),
    fine: envelope(w, 0.01),
    one: envelope({ ...w, y: Float32Array.of(3, 4) }, 10),
    min: envelope({ ...w, y: Float32Array.of(1, 1, 1, 1) }, 0),
    rms: envelope({ ...w, y: Float32Array.of(3, 4, 0, 0, 5) }, 2 / FS),
  };
};

/* terrain */
scenes['terrain/定数'] = () => ({ TERRAINS, BANDS });
scenes['terrain/terrainIR'] = () =>
  /* 最も高い帯の上端 400 Hz がナイキスト周波数より下になる標本化周波数で呼ぶ（本体は 3000 Hz 前後で呼ぶ） */
  ['plain', 'hills', 'valley'].map((v) => {
    const ir = terrainIR(v, 1000, 5) as Float64Array;
    let e = 0;
    for (const x of ir) e += x * x;
    return { v, n: ir.length, e, ir };
  });
scenes['terrain/terrainIR 種と不明な地形'] = () => {
  const a = terrainIR('hills', 800, 1) as Float64Array,
    b = terrainIR('hills', 800, 1) as Float64Array,
    c = terrainIR('hills', 800, 2) as Float64Array;
  return {
    same: a.every((v, i) => v === b[i]),
    other: c,
    differs: a.some((v, i) => v !== c[i]),
    none: [terrainIR('0', 800, 1), terrainIR('', 800, 1), terrainIR('bogus', 800, 1)],
  };
};
scenes['terrain/terrainTail'] = () => {
  const y = Float32Array.from({ length: 600 }, (_, i) => Math.exp(-i / 60) * Math.sin((2 * Math.PI * 80 * i) / 6000));
  const out = terrainTail(y, 6000, 'plain');
  return out ? { left: out[0], right: out[1], n: out[0].length, differ: out[0].some((v, i) => v !== out[1][i]) } : null;
};
scenes['terrain/terrainTail 地形と標本化周波数'] = () => {
  const mk = (fs: number) =>
    Float32Array.from({ length: 300 }, (_, i) => Math.exp(-i / 40) * Math.sin((2 * Math.PI * 70 * i) / fs));
  const hills = terrainTail(mk(3000), 3000, 'hills');
  const ratio = terrainTail(mk(9000), 9000, 'plain');
  return {
    none: [terrainTail(mk(3000), 3000, '0'), terrainTail(mk(3000), 3000, 'x')],
    hills: hills ? { n: hills[0].length, left: hills[0], right: hills[1] } : null,
    ratio: ratio ? { n: ratio[0].length, left: ratio[0] } : null,
    low: (() => {
      const o = terrainTail(mk(1000), 1000, 'plain');
      return o ? { n: o[0].length, left: o[0] } : null;
    })(),
    empty: (() => {
      const o = terrainTail(new Float32Array(0), 3000, 'plain');
      return o ? { n: o[0].length, maxAbs: o[0].reduce((m, v) => Math.max(m, Math.abs(v)), 0) } : null;
    })(),
  };
};

/* surround */
scenes['surround/SURROUNDS と surroundSpec'] = () => ({
  list: SURROUNDS,
  spec: SURROUNDS.map(([v]) => surroundSpec(v)),
  unknown: surroundSpec('bogus'),
});
coarsened(scenes, ['synth/render 経路の選択', 'terrain/terrainTail', 'terrain/terrainTail 地形と標本化周波数']);
export default scenes;
