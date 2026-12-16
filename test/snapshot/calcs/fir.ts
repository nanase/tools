/**
 * fir の計算の固定。spec（帯域と範囲）・window（窓と理想の応答）・ls（最小二乗法）・remez（等リップル）・design（仕様から係数）・
 * analysis（周波数特性・実際の値・IIR の次数・零点）・export（係数の書き出し）・plot（周波数特性・インパルス応答・零点図の SVG）。
 * 設計は fs 8000 Hz で遷移帯域を広くして、タップ数を十数〜数十に抑える。
 * 対象外: params・theory・math（文言と数式）・worker
 */
import { ellipKc, fftLen, freqResp, iirMults, iirOrder, magAt, measure, roots } from '../../../src/tools/fir/analysis';
import {
  type Design,
  design,
  fitN,
  N_MAX,
  N_MIN,
  remezTaps,
  run,
  type Spec,
  specBands,
  windowTaps,
} from '../../../src/tools/fir/design';
import { coefStr, coefText, summary } from '../../../src/tools/fir/export';
import { cholSolve, leastSquares } from '../../../src/tools/fir/ls';
import { frPlot, irPlot, stepDiv, zPlot } from '../../../src/tools/fir/plot';
import { remez, solveCos, trimExt, type WBand } from '../../../src/tools/fir/remez';
import {
  apOf,
  bandsOf,
  dpOf,
  dsOf,
  fitHz,
  needsOdd,
  type Resp,
  rangesHz,
  twoEdges,
  validHz,
} from '../../../src/tools/fir/spec';
import {
  besselI0,
  dropsEnds,
  idealOf,
  kaiserBeta,
  kaiserOrder,
  WIN_K,
  type Win,
  windowDesign,
  windowOf,
} from '../../../src/tools/fir/window';
import { roundNums, type Scenes, str, strTol } from '../support';

const scenes: Scenes = {};
const RESPS: Resp[] = ['lowpass', 'highpass', 'bandpass', 'bandstop'];
const WINS: Win[] = ['rect', 'hann', 'hamming', 'blackman', 'kaiser'];

const spec = (t: Resp, p: Partial<Spec> = {}): Spec => ({
  t,
  fs: 8000,
  f1: t === 'lowpass' || t === 'highpass' ? 1500 : 1000,
  f2: 2500,
  df: 800,
  ap: 1,
  as: 40,
  method: 'window',
  win: 'kaiser',
  auto: true,
  n: 21,
  beta: 4,
  wp: 1,
  ws: 1,
  ...p,
});
/** 零点を丸めて並べ替える（反復で求めるので、順序に依らず値だけ固定する） */
const zs = (z: { re: Float64Array; im: Float64Array }): string[] =>
  Array.from(z.re, (re, i) => `${re.toFixed(4)} ${z.im[i].toFixed(4)}`.replace(/-0\.0000/g, '0.0000')).sort();
const dsum = (d: Design) => ({
  N: d.N,
  beta: d.beta,
  wp: d.wp,
  ws: d.ws,
  delta: d.delta,
  iter: d.iter,
  converged: d.converged,
  fallback: d.fallback,
  capped: d.capped,
  h: d.h,
});
const wb = (t: Resp, wp = 1, ws = 1): WBand[] =>
  specBands(spec(t)).map((b) => ({ lo: b.lo, hi: b.hi, d: b.pass ? 1 : 0, w: b.pass ? wp : ws }));

/* spec */
scenes['spec/変換と種類'] = () => ({
  dpOf: [0.1, 1, 3].map(dpOf),
  apOf: [0.001, 0.05, 0.3].map(apOf),
  dsOf: [20, 40, 80].map(dsOf),
  twoEdges: RESPS.map(twoEdges),
  needsOdd: RESPS.map(needsOdd),
});
scenes['spec/bandsOf'] = () => Object.fromEntries(RESPS.map((t) => [t, bandsOf(t, 0.2, 0.35, 0.05)]));
scenes['spec/rangesHz と validHz'] = () => ({
  lowpass: rangesHz('lowpass', 8000, { f1: 1500, f2: 0, df: 800 }),
  bandpass: rangesHz('bandpass', 8000, { f1: 1000, f2: 2500, df: 800 }),
  有効: [
    validHz('lowpass', 8000, { f1: 1500, f2: 0, df: 800 }),
    validHz('lowpass', 8000, { f1: 3900, f2: 0, df: 800 }),
    validHz('bandpass', 8000, { f1: 1000, f2: 1100, df: 800 }),
    validHz('lowpass', 8000, { f1: 1500, f2: 0, df: 0 }),
  ],
});
scenes['spec/fitHz'] = () => ({
  そのまま: fitHz('lowpass', 8000, { f1: 1500, f2: 0, df: 800 }),
  'df を縮める': fitHz('lowpass', 8000, { f1: 3000, f2: 0, df: 3000 }),
  'f1 も寄せる': fitHz('lowpass', 8000, { f1: 3999, f2: 0, df: 3000 }),
  帯域通過: fitHz('bandpass', 8000, { f1: 1000, f2: 1200, df: 900 }),
  低すぎる: fitHz('highpass', 8000, { f1: 5, f2: 0, df: 2000 }),
});

/* window */
scenes['window/定数と式'] = () => ({
  WIN_K,
  dropsEnds: WINS.map(dropsEnds),
  besselI0: [0, 1, 5, 20].map(besselI0),
  kaiserBeta: [10, 21, 40, 50, 60, 100].map(kaiserBeta),
  kaiserOrder: kaiserOrder(60, 0.3),
});
scenes['window/windowOf'] = () => ({
  ...Object.fromEntries(WINS.map((w) => [w, windowOf(w, 11, 5)])),
  偶数長: windowOf('hamming', 8),
  N1: windowOf('kaiser', 1, 3),
  長い: windowOf('blackman', 101),
});
scenes['window/idealOf'] = () => ({
  ...Object.fromEntries(RESPS.map((t) => [t, idealOf(t, 15, 0.2, 0.35)])),
  偶数長: idealOf('lowpass', 12, 0.25, 0),
});
scenes['window/windowDesign'] = () => windowDesign('bandpass', 21, 0.15, 0.3, 'kaiser', 4.5);

/* ls */
scenes['ls/cholSolve'] = () => {
  const A = Float64Array.from([4, 2, 0.6, 2, 5, 1, 0.6, 1, 3]);
  return {
    x: cholSolve(A, Float64Array.from([1, 2, 3]), 3),
    特異: cholSolve(new Float64Array(4), Float64Array.from([1, 1]), 2),
  };
};
scenes['ls/leastSquares'] = () => ({
  奇数: leastSquares(15, wb('lowpass')),
  偶数: leastSquares(16, wb('lowpass', 1, 10)),
  帯域通過: leastSquares(21, wb('bandpass', 2, 1)),
  帯域なし: leastSquares(9, []),
});

/* remez */
scenes['remez/trimExt と solveCos'] = () => ({
  trim: trimExt(
    [0.5, -0.9, 0.3, -0.8, 0.7, -0.1, 0.6].map((e) => ({ e })),
    5,
  ),
  'trim 変えない': trimExt([{ e: 1 }, { e: -2 }], 2),
  solve: solveCos(Float64Array.from([1, 0.5, 0, -0.5]), Float64Array.from([1, 0.8, 0.2, -0.3])),
});
scenes['remez/remez'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, N, t, wp, ws] of [
    ['LPF 奇数', 17, 'lowpass', 1, 1],
    ['LPF 偶数', 16, 'lowpass', 1, 5],
    ['HPF 奇数', 19, 'highpass', 1, 1],
    ['BPF', 25, 'bandpass', 1, 2],
    ['BSF', 25, 'bandstop', 1, 1],
  ] as const) {
    const r = remez(N, wb(t, wp, ws));
    out[name] = { h: r.h, delta: r.delta, iter: r.iter, converged: r.converged, fallback: r.fallback, ext: r.ext };
  }
  return out;
};
scenes['remez/remez 境目'] = () => {
  const out: Record<string, unknown> = {};
  try {
    remez(2, wb('lowpass'));
  } catch (e) {
    out.短い = String(e);
  }
  try {
    remez(15, [{ lo: 0.2, hi: 0.2000001, d: 1, w: 1 }]);
  } catch (e) {
    out.狭い = String(e);
  }
  const r = remez(13, wb('lowpass'), 4, 2);
  out.反復を打ち切る = { iter: r.iter, converged: r.converged, delta: r.delta };
  return out;
};

/* design */
scenes['design/fitN とタップ数の目安'] = () => ({
  fitN: [
    fitN('lowpass', 1),
    fitN('lowpass', 10.4),
    fitN('highpass', 10),
    fitN('bandstop', 5000),
    fitN('lowpass', 5000),
  ],
  N_MIN,
  N_MAX,
  windowTaps: [...WINS.map((w) => windowTaps(spec('lowpass', { win: w }))), windowTaps(spec('lowpass', { df: 100 }))],
  remezTaps: [remezTaps(spec('lowpass')), remezTaps(spec('bandpass', { as: 60 }))],
  specBands: specBands(spec('bandpass')),
});
scenes['design/design 自動'] = () => {
  const out: Record<string, unknown> = {};
  for (const t of RESPS) out[`window ${t}`] = dsum(design(spec(t, { method: 'window', as: 45 })));
  for (const method of ['remez', 'ls'] as const)
    for (const t of ['lowpass', 'bandstop'] as const)
      out[`${method} ${t}`] = dsum(design(spec(t, { method, as: 30, df: 1200 })));
  return out;
};
scenes['design/design 指定'] = () => {
  const out: Record<string, unknown> = {};
  for (const win of WINS) out[`window ${win}`] = dsum(design(spec('lowpass', { auto: false, win, n: 20, beta: 6 })));
  out.remez = dsum(design(spec('highpass', { auto: false, method: 'remez', n: 20, wp: 2, ws: 1 })));
  out.ls = dsum(design(spec('bandstop', { auto: false, method: 'ls', n: 24, wp: 1, ws: 3 })));
  out['n が範囲外'] = dsum(design(spec('lowpass', { auto: false, method: 'ls', n: 1 })));
  return out;
};
scenes['design/design 上限で打ち切る'] = () => {
  const d = design(spec('lowpass', { auto: true, win: 'rect', df: 5, as: 80 }));
  return { N: d.N, capped: d.capped, beta: d.beta, h: d.h };
};
scenes['design/run'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, s] of [
    ['remez LPF', spec('lowpass', { method: 'remez' })],
    ['window BPF', spec('bandpass', { win: 'hamming' })],
  ] as const) {
    const r = run(s);
    out[name] = {
      N: r.d.N,
      m: r.m,
      iir: r.iir,
      z: zs(r.z),
      mag: r.fr.mag,
      ph: r.fr.ph,
      gd: r.fr.gd,
      L: r.fr.L,
    };
  }
  return out;
};

/* analysis */
scenes['analysis/fftLen と ellipKc と iirMults'] = () => ({
  fftLen: [1, 100, 300, 1023, 5000].map(fftLen),
  ellipKc: [0.1, 0.5, 0.9, 1].map(ellipKc),
  iirMults: [1, 2, 3, 8, 9].map(iirMults),
});
scenes['analysis/freqResp と magAt'] = () => {
  const h = windowDesign('lowpass', 15, 0.2, 0, 'hamming', 0).h;
  const fr = freqResp(h, 1024);
  return { L: fr.L, mag: fr.mag, ph: fr.ph, gd: fr.gd, magAt: [0, 0.1, 0.2, 0.3, 0.5].map((f) => magAt(h, f)) };
};
scenes['analysis/freqResp 零点の近く'] = () => {
  const fr = freqResp(Float64Array.from([1, 0, 1]), 256);
  return { gdNaN: Array.from(fr.gd).filter(Number.isNaN).length, ph: fr.ph, gd: fr.gd };
};
scenes['analysis/measure'] = () => {
  const out: Record<string, unknown> = {};
  for (const t of RESPS) {
    const s = spec(t, { method: 'remez', auto: false, n: 25 }),
      d = design(s),
      fr = freqResp(d.h);
    out[t] = measure(d.h, fr, specBands(s), dpOf(s.ap), dsOf(s.as));
  }
  return out;
};
scenes['analysis/iirOrder'] = () => ({
  ...Object.fromEntries(RESPS.map((t) => [t, iirOrder(t, 0.2, 0.3, 0.05, 1, 50)])),
  狭い: iirOrder('lowpass', 0.2, 0, 0.002, 0.1, 90),
});
scenes['analysis/roots'] = () => ({
  二次: zs(roots([1, 0, 1])),
  三次: zs(roots([1, -6, 11, -6])),
  単位円の外: zs(roots([1, 0, 0, -1000])),
  FIR: zs(roots(design(spec('lowpass')).h)),
  定数: zs(roots([5])),
  先頭が0: zs(roots([0, 1, -2])),
});

/* export */
scenes['export/coefStr'] = () => ({
  f64: [0, 1, -0.1234567890123456, 1e-20].map((v) => coefStr(v, 'f64')),
  f32: [0, 1, -0.1234567890123456, 1e-20].map((v) => coefStr(v, 'f32')),
  c: [0.5, 0].map((v) => coefStr(v, 'f32', true)),
});
scenes['export/summary と coefText'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, s] of [
    ['kaiser LPF', spec('lowpass')],
    ['hann BPF', spec('bandpass', { win: 'hann' })],
    ['remez', spec('highpass', { method: 'remez' })],
    ['ls', spec('lowpass', { method: 'ls' })],
  ] as const) {
    const d = design(s);
    out[name] = {
      summary: summary(s, d),
      txt: strTol(coefText(s, d, 'txt', 'f64')),
      c32: coefText(s, d, 'c', 'f32'),
    };
  }
  return out;
};

/* plot */
scenes['plot/stepDiv'] = () => [0.5, 1, 1.5, 3, 7, 9, 20, 110, 1000].map(stepDiv);
scenes['plot/frPlot'] = () => {
  const out: Record<string, unknown> = {};
  const s = spec('lowpass', { method: 'remez', auto: false, n: 25 }),
    d = design(s),
    fr = freqResp(d.h),
    m = measure(d.h, fr, specBands(s), dpOf(s.ap), dsOf(s.as));
  for (const ymode of ['db', 'lin', 'pass'] as const)
    for (const ch2 of ['ph', 'gd'] as const) {
      const p = frPlot({
        fr,
        fs: s.fs,
        bands: specBands(s),
        dp: dpOf(s.ap),
        ds: dsOf(s.as),
        ymode,
        ch2,
        M: (d.N - 1) / 2,
        depth: Math.max(s.as, m.atten),
        pmax: m.passMax,
        pmin: m.passMin,
      });
      out[`${ymode} ${ch2}`] = {
        mag: str(p.mag),
        ch2: str(p.ch2),
        mask: str(p.mask),
        axes: str(roundNums(p.axes)),
        dv1: p.dv1,
        dv2: p.dv2,
        Ym: [0, 0.5, 1, 1.1].map(p.Ym),
        X: [0, 0.25, 0.5].map(p.X),
        F: [0, 100, 200].map(p.F),
      };
    }
  return out;
};
scenes['plot/irPlot'] = () => {
  const out: Record<string, unknown> = {};
  const wd = windowDesign('lowpass', 21, 0.2, 0, 'hamming', 0);
  const cases: [string, Float64Array, Float64Array | undefined, Float64Array | undefined][] = [
    ['窓関数法', wd.h, wd.hd, wd.w],
    ['hd なし 41 点', design(spec('lowpass', { method: 'ls', auto: false, n: 41 })).h, undefined, undefined],
    ['負が主', windowDesign('highpass', 31, 0.3, 0, 'rect', 0).h.map((v) => -Math.abs(v)), undefined, undefined],
    ['0 だけ', new Float64Array(9), undefined, undefined],
  ];
  for (const [name, h, hd, w] of cases) {
    const p = irPlot(h, hd, w);
    out[name] = {
      stem: str(p.stem),
      width: p.width,
      dots: str(roundNums(p.dots)),
      zero: p.zero,
      ideal: str(p.ideal),
      win: str(p.win),
      center: p.center,
      axes: str(roundNums(p.axes)),
      vd: p.vd,
      d: p.d,
      X: [0, 10].map(p.X),
      Y: [0, 0.1].map(p.Y),
    };
  }
  return out;
};
scenes['plot/zPlot'] = () => {
  const out: Record<string, unknown> = {};
  const cases: [string, { re: Float64Array; im: Float64Array }, number][] = [
    ['FIR の零点', roots(design(spec('bandpass')).h), 20],
    ['外へ出る', roots([1, 0, 0, -1000]), 0],
    ['なし', { re: new Float64Array(0), im: new Float64Array(0) }, 0],
  ];
  for (const [name, z, poles] of cases) {
    const p = zPlot(z, poles);
    out[name] = {
      dots: str(roundNums(p.dots)),
      ring: p.ring,
      pole: str(p.pole),
      axes: str(roundNums(p.axes)),
      R: p.R,
      out: p.out,
      on: p.on,
      P: p.P(0.5, -0.5),
      Z: p.Z(100, 100),
    };
  }
  return out;
};
export default scenes;
