/**
 * wavelet の計算の固定。cwt（Morlet の連続変換・再構成・Cδ・影響の円錐）・dwt（フィルタ・分解と合成・閾値と圧縮）・
 * live（音のスカログラムの核と列）・plane（時間周波数の箱と原子）・principle（原理の図の計算）・signals（試しの信号と雑音）・
 * sound（試しの音と係数を捨てた音の再構成）・tf（時間と周波数の広がりと STFT）を通す。長い配列は要約とハッシュで固定する。
 * 対象外: sound の play（AudioContext で鳴らす）・fig・params・client・views・plane-view・principle-view
 */

import {
  analyze,
  bank,
  type Coeffs,
  compress,
  denoise,
  flat,
  maxLevel,
  mra,
  shrink,
  sigmaMad,
  snr,
  synthesize,
  universal,
  WAVS,
  type Wav,
  wavedec,
  waverec,
  wavOf,
} from '../../../src/lib/dsp/dwt';
import {
  CDELTA,
  COI,
  type Cwt,
  cdelta,
  coiPeriod,
  cwt,
  fourierFactor,
  icwt,
  jMax,
  morletHat,
  PSI0,
  padLen,
  power,
  scales,
  W0,
} from '../../../src/tools/wavelet/cwt';
import { atom, dwtTiles, planeDwt, stftTiles, type Tile, tileName } from '../../../src/tools/wavelet/plane';
import {
  centered,
  cutSmall,
  dftMag,
  freqOfJ,
  haarRebuild,
  haarRows,
  jOfFreq,
  outCoi,
  PCOI,
  PDJ,
  PDT,
  PJ,
  PN,
  PS,
  PS0,
  probe,
  scaloOf,
  twoTones,
} from '../../../src/tools/wavelet/principle';
import { gauss, noisy, rng, SIGS, type Sig, sample, sigAt } from '../../../src/tools/wavelet/signals';
import { AUDIO_TESTS, type AudioTest, type Proc, processAudio, testClip } from '../../../src/tools/wavelet/sound';
import { gaborSpread, HEISENBERG, morletSpread, stft, stftColumn, stftWindow } from '../../../src/tools/wavelet/tf';
import { CUT, freqs, ScaloBank } from '../../../src/tools/wavelet-denoise/live';
import { cleaned } from '../calc-util';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};
const WAV_IDS = WAVS.map((w) => w[0]);
/** 微小な値（浮動小数点の誤差）を 0 にする */
const calm = (v: number, eps = 1e-9): number => (Math.abs(v) < eps ? 0 : v);
/** 配列の列を 1 本につなぐ（要約とハッシュにするため） */
const cat = (rs: ArrayLike<number>[]): Float64Array => Float64Array.from(rs.flatMap((r) => Array.from(r)));
const maxAbs = (a: ArrayLike<number>): number => Array.from(a).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const maxDiff = (a: ArrayLike<number>, b: ArrayLike<number>): number =>
  Array.from(a).reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
const sine = (n: number, cycles: number, phase = 0): Float64Array =>
  Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * cycles * i) / n + phase));
/** 値の違いをはっきりさせるための、乱数を使わない信号 */
const mix = (n: number): Float64Array =>
  Float64Array.from({ length: n }, (_, i) => Math.sin(0.37 * i) + 0.5 * Math.cos(1.9 * i) + (i === n >> 1 ? 3 : 0));

/* cwt */
scenes['cwt/定数'] = () => ({
  W0,
  PSI0,
  CDELTA,
  COI,
  フーリエ係数: [4, 5, 6, 8].map((w) => fourierFactor(w)),
  既定: fourierFactor(),
});
scenes['cwt/scales と jMax'] = () => ({
  scales: scales(0.05, 0.5, 6),
  一本: scales(1, 0.25, 0),
  jMax: [
    jMax(64, 1, 2, 0.25),
    jMax(256, 1 / 256, 1 / 128, 1 / 12),
    jMax(64, 1, 64, 0.25),
    jMax(64, 1, 128, 0.25),
    jMax(1000, 0.01, 0.1, 1),
  ],
});
scenes['cwt/morletHat'] = () => ({
  山: [0, 2, 4, 5, 6, 7, 8, 12].map((w) => morletHat(1, w, 0.1)),
  尺度: [0.25, 0.5, 1, 2].map((s) => morletHat(s, 6 / s, 0.1)),
  負と零: [-3, 0].map((w) => morletHat(1, w, 0.1)),
  刻み: [0.01, 0.1, 1].map((dt) => morletHat(1, 6, dt)),
  ω0: [4, 8].map((w0) => morletHat(1, w0, 0.1, w0)),
});
scenes['cwt/padLen'] = () => [0, 1, 2, 3, 4, 5, 63, 64, 65, 100, 256, 1000].map((n) => [n, padLen(n)]);
/** 変換の結果を縮める */
const cwtSum = (c: Cwt) => ({
  N: c.N,
  dt: c.dt,
  w0: c.w0,
  尺度: c.s.length,
  re: cat(c.re),
  im: cat(c.im),
  尺度ごとの最大: Array.from(power(c), (r) => Math.max(...r)),
});
scenes['cwt/cwt 正弦波'] = () => {
  const N = 64,
    dt = 1 / 64,
    s = scales(dt * 2, 0.5, 6);
  return { 正弦8: cwtSum(cwt(sine(N, 8), dt, s)), 正弦16: cwtSum(cwt(sine(N, 16), dt, s)) };
};
scenes['cwt/cwt 打音と混ざった信号'] = () => {
  const dt = 1 / 128,
    s = scales(dt * 2, 0.5, 8),
    click = new Float64Array(128).fill(0);
  click[60] = 1;
  return {
    打音: cwtSum(cwt(click, dt, s)),
    混ぜた: cwtSum(cwt(mix(100), dt, s)),
  };
};
scenes['cwt/cwt ω0 を変える'] = () => {
  const dt = 1 / 64,
    s = scales(dt * 2, 0.5, 5);
  return cwtSum(cwt(sine(64, 6), dt, s, 8));
};
scenes['cwt/cwt 平均は引かれる'] = () => {
  const x = Float64Array.from(sine(64, 4), (v) => v + 5),
    c = cwt(x, 1 / 64, scales(0.03, 0.5, 5)),
    d = cwt(sine(64, 4), 1 / 64, scales(0.03, 0.5, 5));
  return { 差の最大: calm(maxDiff(cat(c.re), cat(d.re)), 1e-5), 虚部: calm(maxDiff(cat(c.im), cat(d.im)), 1e-5) };
};
scenes['cwt/icwt'] = () => {
  const dt = 1 / 128,
    dj = 0.25,
    s = scales(dt * 2, dj, 28),
    x = mix(128),
    m = x.reduce((a, v) => a + v, 0) / x.length,
    c = cwt(x, dt, s),
    y = icwt(c, dj),
    y2 = icwt(c, dj, 1);
  return {
    再構成: y,
    元の平均を引いた: Float64Array.from(x, (v) => v - m),
    相関: ((a, b) => a / Math.sqrt(b))(
      Array.from(y).reduce((p, v, i) => p + v * (x[i] - m), 0),
      Array.from(y).reduce((p, v) => p + v * v, 0) * x.reduce((p, v) => p + (v - m) ** 2, 0),
    ),
    Cδを変える: y2,
  };
};
scenes['cwt/cdelta'] = () => {
  const dj = 0.25,
    s = scales(2 / 128, dj, 24);
  return {
    128: cdelta(128, 1 / 128, s, dj),
    256: cdelta(256, 1 / 128, s, dj),
    刻み: cdelta(128, 1 / 64, scales(2 / 64, dj, 24), dj),
    一尺度: cdelta(64, 1, scales(2, 1, 0), 1),
    ω0: cdelta(128, 1 / 128, s, dj, 8),
  };
};
scenes['cwt/coiPeriod'] = () => ({
  短い: coiPeriod(8, 1),
  一点: coiPeriod(1, 1),
  長い: coiPeriod(256, 1 / 256),
  ω0: coiPeriod(8, 1, 8),
});

/* dwt */
scenes['dwt/WAVS と wavOf'] = () => ({
  表: WAVS.map(([id, name, vm, h]) => ({
    id,
    name,
    vm,
    長さ: h.length,
    和: h.reduce((a, v) => a + v, 0),
    二乗和: h.reduce((a, v) => a + v * v, 0),
    h,
  })),
  引く: [...WAV_IDS, 'ない'].map((w) => wavOf(w as Wav)[0]),
});
scenes['dwt/bank'] = () =>
  Object.fromEntries(
    WAV_IDS.map((w) => {
      const { h, g } = bank(w),
        again = bank(w);
      return [
        w,
        {
          g,
          同じ物: bank(w) === again,
          直交: calm(h.reduce((a, v, i) => a + v * g[i], 0)),
          二つずらした内積: calm(
            h.length > 2 ? h.reduce((a, v, i) => a + (i + 2 < h.length ? v * h[i + 2] : 0), 0) : 0,
          ),
        },
      ];
    }),
  );
scenes['dwt/analyze と synthesize'] = () => {
  const x = mix(16);
  return Object.fromEntries(
    WAV_IDS.map((w) => {
      const { a, d } = analyze(x, w),
        y = synthesize(a, d, w);
      return [
        w,
        {
          a,
          d,
          戻した誤差: calm(maxDiff(y, x), 1e-12),
          エネルギー: [
            Array.from(x).reduce((p, v) => p + v * v, 0),
            Array.from(a).reduce((p, v) => p + v * v, 0) + Array.from(d).reduce((p, v) => p + v * v, 0),
          ],
        },
      ];
    }),
  );
};
scenes['dwt/analyze 境目'] = () => ({
  奇数の長さ: analyze([1, 2, 3, 4, 5, 6, 7], 'db2'),
  長さ二: analyze([3, 1], 'haar'),
  フィルタより短い: analyze([1, 2], 'db4'),
  空: analyze([], 'haar'),
  合成の空: synthesize([], [], 'haar'),
});
scenes['dwt/maxLevel'] = () =>
  Object.fromEntries(
    WAV_IDS.map((w) => [w, [0, 1, 2, 3, 4, 6, 8, 12, 64, 100, 128, 1000, 1024].map((n) => [n, maxLevel(n, w)])]),
  );
/** 係数を縮める */
const coefSum = (c: Coeffs) => ({
  ...(c.a.length <= 24 ? { a: c.a } : {}),
  長さ: c.d.map((v) => v.length).join(','),
  全体: flat(c),
});
scenes['dwt/wavedec と waverec'] = () => {
  const x = mix(64);
  return Object.fromEntries(
    WAV_IDS.map((w) => {
      const out: Record<string, unknown> = {};
      for (const J of [3, 20]) {
        const c = wavedec(x, w, J);
        out[`J${J}`] = { 段: c.d.length, ...coefSum(c), 戻した誤差: calm(maxDiff(waverec(c), x), 1e-12) };
      }
      return [w, out];
    }),
  );
};
scenes['dwt/mra'] = () => {
  const x = mix(32),
    c = wavedec(x, 'db3', 3),
    m = mra(c);
  return {
    数: m.length,
    成分: cat(m),
    和との差: calm(
      maxDiff(
        m.reduce((s, v) => Float64Array.from(s, (q, i) => q + v[i])),
        x,
      ),
      1e-12,
    ),
    各成分のエネルギー: m.map((v) => Array.from(v).reduce((p, q) => p + q * q, 0)),
  };
};
scenes['dwt/flat'] = () => {
  const c = wavedec(
    Float64Array.from({ length: 8 }, (_, i) => i * i),
    'haar',
    3,
  );
  return { 並び: flat(c), 段: c.d, a: c.a };
};
scenes['dwt/shrink'] = () => {
  const vs = [-3, -1, -0.5, 0, 0.5, 1, 3];
  return {
    硬い: vs.map((v) => shrink(v, 1, 'hard')),
    柔らかい: vs.map((v) => shrink(v, 1, 'soft')),
    閾値零: vs.map((v) => shrink(v, 0, 'soft')),
    大きな閾値: vs.map((v) => shrink(v, 10, 'hard')),
  };
};
scenes['dwt/sigmaMad と universal'] = () => ({
  奇数: sigmaMad([1, -2, 3, -4, 5]),
  偶数: sigmaMad([1, -2, 3, -4]),
  一つ: sigmaMad([2]),
  空: sigmaMad([]),
  全部零: sigmaMad([0, 0, 0]),
  普遍閾値: [1, 4, 64, 1024].map((n) => universal(0.5, n)),
  一つの閾値: universal(1, 1),
});
scenes['dwt/denoise'] = () => {
  const c = wavedec(mix(64), 'db2', 4),
    out: Record<string, unknown> = {};
  for (const m of ['hard', 'soft'] as const)
    for (const lam of [0, 0.3, 1, 100]) {
      const r = denoise(c, lam, m);
      out[`${m} ${lam}`] = { kept: r.kept, a: r.c.a.length, ...(lam === 0.3 || lam === 1 ? { 全体: flat(r.c) } : {}) };
    }
  out.元は変わらない = flat(c);
  return out;
};
scenes['dwt/compress'] = () => {
  const c = wavedec(mix(64), 'db3', 3),
    out: Record<string, unknown> = {};
  for (const keep of [-5, 0, 1, 16.4, 16.6, 64, 1e9]) {
    const r = compress(c, keep);
    out[`keep ${keep}`] = {
      残り: Array.from(flat(r.c)).filter((v) => v !== 0).length,
      err2: r.err2,
      energy: r.energy,
      誤差: calm(snr(waverec(c), waverec(r.c)), 1e-9),
    };
  }
  const tie = compress({ w: 'haar', a: Float64Array.of(1, 1), d: [Float64Array.of(1, -1, 1, -1)] }, 3);
  out.同じ値 = { 残り: Array.from(flat(tie.c)).filter((v) => v !== 0).length, 全体: flat(tie.c) };
  return out;
};
scenes['dwt/snr'] = () => ({
  同じ: snr([1, 2, 3], [1, 2, 3]),
  少し違う: snr([1, 2, 3], [1, 2, 3.1]),
  半分: snr([1, 2, 3], [0.5, 1, 1.5]),
  逆向き: snr([1, 2, 3], [-1, -2, -3]),
  ゼロ: snr([0, 0], [1, 1]),
});

/* live */
scenes['live/freqs'] = () => ({
  オクターブ四: freqs(100, 1600, 4),
  端: [freqs(100, 100, 4), freqs(100, 150, 1), freqs(100, 50, 4), freqs(100, 199.9, 1), freqs(100, 200, 1)],
  CUT,
});
scenes['live/ScaloBank 行'] = () => {
  const b = new ScaloBank(2000, freqs(100, 800, 2), 20);
  return {
    行の数: b.rows.length,
    delay: b.delay,
    cost: b.cost,
    hop: b.hop,
    w0: b.w0,
    行: b.rows.map((r) => ({
      f: r.f,
      sig: r.sig,
      K: r.K,
      every: r.every,
      核の和: [Array.from(r.kr).reduce((a, v) => a + v, 0), Array.from(r.ki).reduce((a, v) => a + v, 0)],
    })),
    核全体: cat(b.rows.flatMap((r) => [r.kr, r.ki])),
  };
};
scenes['live/ScaloBank column'] = () => {
  const fs = 2000,
    b = new ScaloBank(fs, freqs(100, 800, 2), 20),
    x = Float32Array.from({ length: 800 }, (_, i) => Math.sin((2 * Math.PI * 200 * i) / fs) + (i === 400 ? 4 : 0)),
    out: Record<string, unknown> = {};
  for (const c of [0, 100, 400, 700, 799, 900, -50]) {
    const o = new Float32Array(b.rows.length);
    b.column(x, c, o);
    out[`c ${c}`] = o;
  }
  return out;
};
scenes['live/ScaloBank 正弦波の大きさ'] = () => {
  const fs = 4000,
    f = freqs(100, 1600, 4),
    b = new ScaloBank(fs, f, 40),
    x = Float32Array.from({ length: 4000 }, (_, i) => Math.sin((2 * Math.PI * 400 * i) / fs)),
    o = new Float32Array(f.length);
  b.column(x, 2000, o);
  return { 行の周波数: f, 大きさ: o, 最大の行: [...o].indexOf(Math.max(...o)) };
};
scenes['live/ScaloBank skip'] = () => {
  const fs = 2000,
    b = new ScaloBank(fs, freqs(40, 800, 2), 4),
    x = Float32Array.from({ length: 1200 }, (_, i) => Math.sin(0.4 * i)),
    o = new Float32Array(b.rows.length).fill(-1),
    log: unknown[] = [];
  for (let t = 0; t < 5; t++) {
    o.fill(-1);
    b.column(x, 300 + 100 * t, o, true);
    log.push(Array.from(o, (v) => (v === -1 ? 'x' : 'o')).join(''));
  }
  return { every: b.rows.map((r) => r.every), 計算した行: log, 最後: o };
};

/* plane */
const tileLine = (t: Tile): string =>
  [t.t0, t.t1, t.f0, t.f1, t.v, t.j, t.k].map((v) => String(Number(v.toPrecision(6)))).join(' ');
const tilesSum = (ts: Tile[]) => ({
  数: ts.length,
  先頭: ts.slice(0, 3).map(tileLine),
  最大の箱: tileLine(ts.reduce((m, t) => (t.v > m.v ? t : m))),
  全体: str(ts.map(tileLine).join('|')),
});
scenes['plane/stftTiles'] = () => {
  const x = mix(64);
  return { L8: tilesSum(stftTiles(x, 8)), L16: tilesSum(stftTiles(x, 16)), 短い入力: tilesSum(stftTiles(mix(20), 8)) };
};
scenes['plane/dwtTiles と tileName'] = () => {
  const out: Record<string, unknown> = {};
  for (const w of ['haar', 'db2'] as const) {
    const c = planeDwt(mix(64), w, 4),
      ts = dwtTiles(c);
    out[w] = {
      ...tilesSum(ts),
      名前: [...new Set(ts.map((t) => tileName(t, c.d.length)))],
      段ごとの数: [1, 2, 3, 4, 5].map((j) => ts.filter((t) => t.j === j).length),
    };
  }
  return {
    ...out,
    段が深い: planeDwt(mix(16), 'db4', 8).d.length,
    段ゼロ: dwtTiles(planeDwt(mix(8), 'haar', 0)).length,
  };
};
scenes['plane/atom'] = () => {
  const x = mix(64),
    L = 16,
    st = stftTiles(x, L),
    c = planeDwt(x, 'db2', 3),
    dt = dwtTiles(c);
  const pick = (ts: Tile[], idx: number[]) => idx.map((i) => ts[i]);
  return {
    STFT: pick(st, [0, 5, 20, st.length - 1]).map((t) => atom(t, 64, { L })),
    DWT: pick(dt, [0, 10, 40, dt.length - 1]).map((t) => atom(t, 64, { c })),
    原子のエネルギー: pick(dt, [0, 10, 40, dt.length - 1]).map((t) =>
      Array.from(atom(t, 64, { c })).reduce((a, v) => a + v * v, 0),
    ),
  };
};

/* principle */
scenes['principle/定数'] = () => ({
  PN,
  PDT,
  PDJ,
  PS0,
  PJ,
  PS,
  PCOI,
  周波数: [0, 12, 36, PJ].map(freqOfJ),
  尺度の番号: [2, 6, 32, 128].map(jOfFreq),
  往復: [0, 5, 40, 72].map((j) => jOfFreq(freqOfJ(j))),
});
scenes['principle/outCoi'] = () => ({
  端: [0, 36, 72].map((j) => [0, 1, 10, 128, 255].map((n) => outCoi(j, n))),
});
scenes['principle/twoTones'] = () => {
  const a = twoTones(),
    b = twoTones(true),
    m = dftMag(a, 40),
    n = dftMag(b, 40);
  return {
    入れ替えない: a,
    入れ替える: b,
    小さなN: twoTones(false, 32),
    周波数の大きさの差: calm(maxDiff(m, n), 1e-6),
    大きさ: m,
  };
};
scenes['principle/centered と dftMag'] = () => ({
  平均を引く: centered([1, 2, 3, 6]),
  定数: calm(maxAbs(centered([5, 5, 5]))),
  dft: dftMag(sine(32, 3), 8),
  直流: dftMag([1, 1, 1, 1], 2),
  一つ: dftMag([2], 0),
});
scenes['principle/scaloOf'] = () => {
  const s = scaloOf(twoTones());
  return {
    行: s.re.length,
    列: s.re[0].length,
    mx: s.mx,
    re: cat(s.re),
    im: cat(s.im),
    明るい所: [6, 32].map((f) => {
      const j = Math.round(jOfFreq(f));
      return Math.max(...Array.from(s.re[j], (v, n) => Math.hypot(v, s.im[j][n])));
    }),
  };
};
scenes['principle/probe'] = () => {
  const x = twoTones(),
    out: Record<string, unknown> = {};
  for (const [u, f] of [
    [64, 6],
    [192, 32],
    [64, 32],
    [255, 128],
  ] as const) {
    const s = 1 / (1.033 * f),
      p = probe(x, u, s);
    out[`u${u} f${f}`] = {
      re: p.re,
      im: p.im,
      mag: p.mag,
      ph: p.ph,
      psi: p.psi,
      prod: p.prod,
      積の和: p.prod.reduce((a, v) => a + v, 0),
    };
  }
  return out;
};
scenes['principle/haarRows と haarRebuild'] = () => {
  const x = [4, 6, 10, 12, 8, 6, 5, 5];
  const rows = haarRows(x),
    last = rows[rows.length - 1].v;
  return {
    段: rows,
    戻す: haarRebuild(last),
    奇数の長さ: haarRows([1, 2, 3]),
    一つ: [haarRows([7]), haarRebuild([7])],
    切る: [0, 0.5, 1, 2, 10].map((th) => cutSmall(last, th)),
    切って戻す: haarRebuild(cutSmall(last, 1)),
  };
};

/* signals */
scenes['signals/SIGS'] = () => SIGS;
scenes['signals/sigAt'] = () =>
  Object.fromEntries(
    SIGS.map(([s]) => [s, [0, 0.01, 0.1, 0.13, 0.2, 0.3, 0.5, 0.65, 0.72, 0.78, 0.99, 1].map((t) => sigAt(s, t))]),
  );
scenes['signals/sample'] = () => Object.fromEntries(SIGS.map(([s]) => [s, sample(s, 128)]));
scenes['signals/sample 長さ'] = () => ({
  0: sample('blocks', 0),
  1: sample('doppler', 1),
  4: sample('heavisine', 4),
  小さな点: sample('bumps', 3),
});
scenes['signals/gauss と rng'] = () => {
  const r = rng(5),
    g = rng(5);
  return {
    一様: Array.from({ length: 6 }, () => r()),
    正規: Array.from({ length: 10 }, () => gauss(g)),
    種違い: rng(6)(),
    零を引き直す: gauss(
      (
        (v) => () =>
          v.shift() ?? 0.5
      )([0, 0, 0.25, 0.5]),
    ),
  };
};
scenes['signals/noisy'] = () => {
  const out: Record<string, unknown> = {};
  for (const s of ['doppler'] as Sig[]) {
    const [c, n, sg] = noisy(sample(s, 128), 7);
    out[s] = {
      きれい: c,
      雑音入り: n,
      sg,
      雑音の標準偏差: Math.sqrt(Array.from(n, (v, i) => (v - c[i]) ** 2).reduce((a, v) => a + v, 0) / n.length),
    };
  }
  const [, n1, sg1] = noisy(sample('bumps', 64), 2, 9),
    [, n2] = noisy(sample('bumps', 64), 2, 9),
    [c3, n3] = noisy(new Float64Array(16).fill(3), 5);
  return { ...out, 種違い: n1, 同じ種: n1.every((v, i) => v === n2[i]), sg1, 定数: [c3, n3] };
};

/* sound */
scenes['sound/AUDIO_TESTS'] = () => AUDIO_TESTS;
scenes['sound/testClip'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of AUDIO_TESTS.map((t) => t[0]) as AudioTest[]) {
    out[k] = testClip(k, 4000, 0.5);
    out[`${k} 雑音`] = testClip(k, 4000, 0.5, 0.02);
  }
  out.短い = [testClip('sweep', 100, 0.1), testClip('mix', 100, 0)];
  return out;
};
scenes['sound/processAudio'] = () => {
  const fs = 4000,
    clip = testClip('mix', fs, 0.25, 0.05),
    sw = testClip('sweep', fs, 0.25),
    odd = testClip('mix', fs, 0.2503),
    out: Record<string, unknown> = {};
  const procs: [Wav, string, Proc][] = [
    ['haar', 'off', { kind: 'off' }],
    ['haar', 'denoise 柔らかい', { kind: 'denoise', m: 'soft', k: 1 }],
    ['haar', 'compress 1 割', { kind: 'compress', keep: 0.1 }],
    ['db4', 'denoise 硬い', { kind: 'denoise', m: 'hard', k: 0.5 }],
    ['db4', 'denoise 倍率 0', { kind: 'denoise', m: 'soft', k: 0 }],
    ['db4', 'compress 全部', { kind: 'compress', keep: 1 }],
    ['db4', 'compress なし', { kind: 'compress', keep: 0 }],
  ];
  for (const [w, name, p] of procs) {
    const r = processAudio(clip, w, 5, p);
    out[`${w} ${name}`] = {
      y: r.y,
      kept: r.kept,
      total: r.total,
      lam: r.lam ?? null,
      元との比: Math.min(100, snr(clip, r.y)),
    };
  }
  for (const [name, x, J] of [
    ['掃引 4 段', sw, 4],
    ['長さが合わない', odd, 6],
    ['段が多い', odd, 12],
  ] as const) {
    const r = processAudio(x, 'db2', J, { kind: 'denoise', m: 'soft', k: 1 });
    out[name] = { 長さ: r.y.length, y: r.y, kept: r.kept, total: r.total, lam: r.lam ?? null };
  }
  return out;
};

/* tf */
scenes['tf/広がり'] = () => ({
  HEISENBERG,
  gabor: [0.01, 0.1, 1].map((s) => {
    const [t, f] = gaborSpread(s);
    return { t, f, 積: t * f };
  }),
  morlet: [0.05, 0.5, 2].map((s) => ({ ...morletSpread(s), 積: morletSpread(s).dt * morletSpread(s).df })),
  morletのω0: [4, 6, 8].map((w) => morletSpread(1, w).f),
});
scenes['tf/stftWindow'] = () => ({
  ハン: stftWindow(16, 'hann'),
  ガウス: stftWindow(16, 'gauss'),
  ハンの和: stftWindow(64, 'hann').reduce((a, v) => a + v, 0),
  ガウスの和: stftWindow(64, 'gauss').reduce((a, v) => a + v, 0),
  一点: [stftWindow(1, 'hann'), stftWindow(1, 'gauss')],
});
scenes['tf/stftColumn'] = () => {
  const fs = 64,
    x = sine(256, 16),
    out: Record<string, unknown> = {};
  for (const w of ['hann', 'gauss'] as const) {
    const win = stftWindow(fs, w);
    for (const c of w === 'hann' ? [0, 100] : [100, -30]) {
      const o = new Float32Array(fs / 2 + 1);
      stftColumn(x, c, win, o);
      out[`${w} c${c}`] = o;
    }
  }
  return out;
};
scenes['tf/stft'] = () => {
  const x = mix(96),
    a = stft(x, 16, 8),
    b = stft(x, 32, 32, 'gauss'),
    c = stft(sine(200, 25), 32, 16);
  return {
    列: [a.length, b.length, c.length],
    幅: [a[0].length, b[0].length],
    hann: cat(a),
    gauss: cat(b),
    正弦波の山: c.map((col) => [...col].indexOf(Math.max(...col))),
    空: stft([], 16, 8).length,
  };
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['live/ScaloBank 行']);

export default scenes;
