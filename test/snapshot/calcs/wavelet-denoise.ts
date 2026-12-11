/**
 * wavelet-denoise の計算の固定。clips（試しの音と雑音・SN 比・最も静かな区間）、code（残す境・量子化・ビット数の見積もり）、
 * fourier（DCT・DFT・MDCT と窓）、live（音のスカログラムの核と列）、thresh（SURE・Bayes・σ の推定・閾値の計画・縮め）、run（雑音除去と 4 つの基底での圧縮）。
 * 標本化周波数は 4 kHz の短い音。音は種つきの乱数で作る。
 * 対象外は fig・params・deck・set・worker・client（描画・再生・画面・ワーカー）
 */

import { maxLevel, snr as snrOf, wavedec } from '../../../src/lib/dsp/dwt';
import { mulberry32 } from '../../../src/lib/num/rng';
import {
  addNoise,
  CLIPS,
  type Clip,
  clip,
  NOISES,
  type Noise,
  noise,
  quietest,
  rms,
} from '../../../src/tools/wavelet-denoise/clips';
import { bits, dequantize, keepAbove, kth, quantize } from '../../../src/tools/wavelet-denoise/code';
import {
  dct,
  dct4,
  idct,
  imdct,
  irdft,
  mdct,
  mdctFrames,
  rdft,
  sineWin,
} from '../../../src/tools/wavelet-denoise/fourier';
import { CUT, freqs, ScaloBank } from '../../../src/tools/wavelet-denoise/live';
import {
  BASES,
  type Basis,
  compressAudio,
  dec,
  denoiseAudio,
  diff,
  forward,
  MDCT_M,
  unflat,
} from '../../../src/tools/wavelet-denoise/run';
import {
  apply,
  bayesLam,
  levelSigma,
  plan,
  quietSigma,
  type Rule,
  type SigmaMode,
  sureHybrid,
  sureMin,
} from '../../../src/tools/wavelet-denoise/thresh';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const FS = 4000;
const scenes: Scenes = {};
const g = (n: number) => Number(n.toPrecision(7));
const gauss = (n: number, seed: number, s = 1): Float64Array => {
  const r = mulberry32(seed);
  return Float64Array.from({ length: n }, () => {
    let a = 0;
    for (let i = 0; i < 12; i++) a += r();
    return (a - 6) * s;
  });
};
const maxErr = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
};
const CLIP_KINDS: Clip[] = CLIPS.map(([k]) => k);

/* clips */
scenes['clips/試しの音'] = () => {
  const out: Record<string, Float32Array> = {};
  for (const k of CLIP_KINDS) out[k] = clip(k, FS, 0.5);
  out['先に無音 mix'] = clip('mix', FS, 0.25, 0.1);
  out['別の種 pluck'] = clip('pluck', FS, 0.5, 0, 99);
  out['別の種 drums'] = clip('drums', FS, 0.5, 0, 3);
  return {
    names: CLIPS.map(([k, n]) => `${k} ${n}`),
    out,
    peak: CLIP_KINDS.map((k) => g(Math.max(...Array.from(clip(k, FS, 0.5), Math.abs)))),
    short: clip('organ', FS, 0.001),
  };
};
scenes['clips/雑音'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k] of NOISES) {
    const x = noise(k as Noise, 1000);
    let m = 0;
    for (const v of x) m += v;
    out[k] = { x, mean: g(m / x.length), rms: g(rms(x)) };
  }
  return {
    names: NOISES.map(([k, n]) => `${k} ${n}`),
    out,
    seed: [noise('white', 8, 5), noise('white', 8, 6)],
    one: noise('pink', 1),
    rms: [rms([]), rms([3, 4]), rms(Float32Array.of(1, -1, 1, -1))],
  };
};
scenes['clips/雑音を足す'] = () => {
  const x = clip('mix', FS, 0.5);
  const out: Record<string, unknown> = {};
  for (const kind of ['white', 'pink'] as const)
    for (const db of [-6, 3, 10, 30]) {
      const [y, w] = addNoise(x, kind, db);
      out[`${kind} ${db}dB`] = {
        ...(db === 10 ? { y, w } : {}),
        snr: g(snrOf(x, y)),
        ratio: g(20 * Math.log10(rms(x) / rms(w))),
      };
    }
  return out;
};
scenes['clips/最も静かな区間'] = () => {
  const x = clip('drums', FS, 1);
  const lead = clip('pluck', FS, 0.5, 0.3);
  return {
    drums: quietest(x, FS),
    lead: quietest(lead, FS, 0.2),
    short: quietest(x.subarray(0, 100), FS),
    all: quietest(x, FS, 5),
    empty: quietest([], FS),
    flat: quietest(new Float32Array(2000), FS, 0.1),
    steps: quietest(
      Float32Array.from({ length: 2000 }, (_, i) => (i < 1000 ? 1 : 0.1)),
      FS,
      0.2,
    ),
  };
};

/* code */
scenes['code/残す境'] = () => {
  const c = Float64Array.of(3, -9, 0, 0, 5, -5, 2, 0, 7, -1);
  return {
    k: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 100].map((K) => kth(c, K)),
    ties: [1, 2, 3].map((K) => kth(Float64Array.of(5, 5, 5, 1), K)),
    zeros: [1, 3].map((K) => kth(new Float64Array(5), K)),
    few: kth(Float64Array.of(0, 0, 0, 0, 0, 2), 4),
    empty: kth([], 3),
    neg: kth([-4, 1, -2], 1),
  };
};
scenes['code/残す'] = () => {
  const out: Record<string, unknown> = {};
  for (const th of [0, 2, 5, 5.5, 9, 10]) {
    const c = Float64Array.of(3, -9, 0, 0, 5, -5, 2, 0, 7, -1);
    const k = keepAbove(c, th);
    out[`th ${th}`] = { k, c: Array.from(c) };
  }
  return out;
};
scenes['code/量子化'] = () => {
  const c = Float64Array.of(0, 0.4, -0.4, 1, -1, 1.49, -1.5, 2.5, -7.9, 100.2);
  const out: Record<string, unknown> = {};
  for (const step of [0.5, 1, 3, 200]) {
    const q = quantize(c, step);
    out[`step ${step}`] = {
      q: Array.from(q),
      back: Array.from(dequantize(q, step)),
      back0: Array.from(dequantize(q, step, 0)),
    };
  }
  return {
    out,
    zero: Array.from(quantize(Float64Array.of(-0.2, 0.2), 1), (v) => Object.is(v, -0)),
    empty: quantize([], 1),
  };
};
scenes['code/ビット数'] = () => {
  const r = mulberry32(8);
  const sparse = Float64Array.from({ length: 512 }, () => (r() < 0.05 ? Math.round((r() - 0.5) * 10) : 0));
  const sum = (b: ReturnType<typeof bits>) => g(b.pos + b.val);
  return {
    sparse: bits(sparse),
    dense: bits(Float64Array.from({ length: 64 }, (_, i) => (i % 5) - 2)),
    zero: bits(new Float64Array(30)),
    all: bits(Float64Array.from({ length: 16 }, () => 3)),
    one: bits([0, 0, 0, 0, 0, 0, 0, -4]),
    chain: sum(bits(sparse)),
  };
};

/* fourier */
scenes['fourier/DCT'] = () => {
  const x = gauss(32, 1);
  const X = dct(x);
  const ramp = dct(Float64Array.from({ length: 8 }, (_, i) => i));
  const cos = dct(Float64Array.from({ length: 16 }, (_, i) => Math.cos((Math.PI * 3 * (i + 0.5)) / 16)));
  const e = (a: ArrayLike<number>) => a.length && Array.from(a).reduce((s, v) => s + v * v, 0);
  return {
    X,
    ramp,
    cos,
    back: maxErr(idct(X), x) < 1e-9,
    parseval: Math.abs(e(X) - e(x)) < 1e-9,
    one: idct([5]),
    two: dct([1, 3]),
    sizes: [2, 4, 64].map((n) => maxErr(idct(dct(gauss(n, n))), gauss(n, n)) < 1e-9),
  };
};
scenes['fourier/DFT'] = () => {
  const x = gauss(32, 2);
  const c = rdft(x);
  const tone = rdft(Float64Array.from({ length: 16 }, (_, i) => Math.cos((2 * Math.PI * 3 * i) / 16)));
  const e = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v * v, 0);
  return {
    c,
    tone,
    dc: rdft(new Float64Array(8).fill(1)),
    back: maxErr(irdft(c), x) < 1e-9,
    parseval: Math.abs(e(c) - e(x)) < 1e-9,
    sizes: [2, 4, 64].map((n) => maxErr(irdft(rdft(gauss(n, n))), gauss(n, n)) < 1e-9),
    four: rdft([1, 2, 3, 4]),
  };
};
scenes['fourier/dct4と窓'] = () => {
  const u = gauss(16, 3);
  const X = dct4(u);
  const into = new Float64Array(16);
  const same = dct4(u, into) === into;
  return {
    X,
    inv:
      maxErr(
        dct4(X).map((v) => (v * 2) / 16),
        u,
      ) < 1e-9,
    into: same && maxErr(into, X) === 0,
    win: [4, 8].map((M) => sineWin(M)),
    pr: [8].map((M) => {
      const w = sineWin(M);
      return Array.from({ length: M }, (_, n) => g(w[n] ** 2 + w[n + M] ** 2));
    }),
    cached: Object.is(sineWin(8), sineWin(8)),
    frames: [
      [0, 8],
      [1, 8],
      [8, 8],
      [9, 8],
      [100, 16],
      [2048, 1024],
    ].map(([n, M]) => mdctFrames(n, M)),
  };
};
scenes['fourier/MDCT'] = () => {
  const out: Record<string, unknown> = {};
  for (const [len, M] of [
    [100, 16],
    [64, 16],
    [17, 8],
    [1, 8],
    [300, 64],
  ]) {
    const x = gauss(len, len);
    const c = mdct(x, M);
    const y = imdct(c, M, len);
    const e = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v * v, 0);
    out[`長さ ${len} M ${M}`] = {
      n: c.length,
      back: maxErr(x, y) < 1e-9,
      parseval: Math.abs(e(c) - e(x)) < 1e-9,
      head: Array.from(c.subarray(0, 4)),
    };
  }
  const cut = mdct(gauss(100, 5), 16);
  cut.fill(0, 32, 48);
  return {
    out,
    tone: mdct(
      Float64Array.from({ length: 64 }, (_, i) => Math.sin((2 * Math.PI * 5 * i) / 64)),
      16,
    ),
    cut: imdct(cut, 16, 100),
    empty: mdct([], 8),
  };
};

/* thresh */
scenes['thresh/SURE'] = () => {
  const sparse = gauss(256, 10);
  for (let i = 0; i < 12; i++) sparse[i * 20] += 8 * (i % 2 ? 1 : -1);
  const dense = gauss(256, 11).map((v, i) => v + 3 * Math.sin(i / 5));
  return {
    min: [gauss(256, 12), sparse, dense, gauss(16, 13), Float64Array.of(0.1, 0.2, 0.1), new Float64Array(8), []].map(
      sureMin,
    ),
    hybrid: [gauss(256, 12), sparse, dense, gauss(16, 13), Float64Array.of(0.1, 0.2, 0.1), new Float64Array(8), []].map(
      sureHybrid,
    ),
    huge: sureMin(Float64Array.of(50, 60, 0.5, 0.3)),
  };
};
scenes['thresh/Bayes'] = () => ({
  lam: [
    [gauss(256, 20, 3), 1],
    [gauss(256, 21, 1), 1],
    [gauss(256, 22, 0.5), 1],
    [gauss(256, 23, 5), 0.5],
    [gauss(256, 24, 5), 2],
    [[], 1],
    [[3, -4, 0.2], 0],
  ].map(([d, s]) => bayesLam(d as ArrayLike<number>, s as number)),
});
const COEFFS = () => {
  const [y] = addNoise(clip('mix', FS, 0.25), 'white', 10);
  return dec(y, 'db4', 4);
};
scenes['thresh/段ごとの σ'] = () => {
  const c = COEFFS();
  const w = dec(noise('white', 1000), 'db4', 4);
  return {
    level: levelSigma(c),
    levelNoise: levelSigma(w),
    quiet: [
      [0, 1000],
      [100, 700],
      [400, 460],
      [0, 8],
      [-50, 3000],
    ].map(([a, b]) => quietSigma(c, a, b)),
    haar: levelSigma(dec(noise('pink', 256), 'haar', 3)),
    empty: quietSigma({ w: 'haar', a: new Float64Array(4), d: [] }, 0, 10),
  };
};
scenes['thresh/計画'] = () => {
  const c = COEFFS();
  const out: Record<string, unknown> = {};
  const rules: Rule[] = ['universal', 'sure', 'bayes'];
  const modes: SigmaMode[] = ['global', 'level', 'quiet'];
  for (const r of rules)
    for (const m of modes) {
      const p = plan(c, r, m, 1, [0, 100]);
      out[`${r} ${m}`] = { sig: p.sig, lam: p.lam };
    }
  out['倍率 0.5 universal'] = plan(c, 'universal', 'level', 0.5).lam;
  out['倍率 2 sure'] = plan(c, 'sure', 'level', 2).lam;
  out['quiet で区間なし'] = plan(c, 'universal', 'quiet');
  out['測っておいた σ'] = plan(c, 'bayes', 'quiet', 1, Float64Array.of(0.01, 0.02, 0.03, 0.04));
  out['σ が 0'] = plan(c, 'universal', 'quiet', 1, new Float64Array(4));
  return out;
};
scenes['thresh/縮め'] = () => {
  const c = COEFFS();
  const lam = Float64Array.of(0.01, 0.02, 0.04, 0.08);
  const out: Record<string, unknown> = {};
  for (const m of ['hard', 'soft'] as const) {
    const r = apply(c, lam, m);
    out[m] = { kept: r.kept, w: r.c.w, a: r.c.a, d: r.c.d, same: r.c.a !== c.a };
  }
  out['λ 0'] = apply(c, [0, 0, 0, 0], 'soft').kept;
  out['λ 巨大'] = apply(c, [9, 9, 9, 9], 'hard').kept;
  out.元は変わらない = Array.from(c.d[0].subarray(0, 4));
  return out;
};

/* run */
scenes['run/係数を 1 列に'] = () => {
  const x = clip('organ', FS, 0.125);
  const out: Record<string, unknown> = {};
  for (const [w, J] of [
    ['haar', 3],
    ['db2', 4],
    ['db4', 5],
    ['db3', 12],
  ] as const) {
    const c = dec(x, w, J);
    out[`${w} J${J}`] = { J: c.d.length, a: c.a.length, d: c.d.map((d) => d.length), max: maxLevel(512, w) };
  }
  const c = dec(
    Float64Array.from({ length: 100 }, (_, i) => i % 7),
    'db2',
    3,
  );
  const N = c.a.length << c.d.length;
  const flat = new Float64Array(N);
  flat.set(c.a);
  let o = c.a.length;
  for (let j = c.d.length - 1; j >= 0; j--) {
    flat.set(c.d[j], o);
    o += c.d[j].length;
  }
  const back = unflat(flat, 'db2', N, 3);
  return {
    out,
    padded: N,
    unflat: back.d.map((d, j) => maxErr(d, c.d[j])),
    a: maxErr(back.a, c.a),
    ref: wavedec(new Float64Array(128).fill(1), 'haar', 3).a,
  };
};
scenes['run/雑音除去'] = () => {
  const clean = clip('mix', FS, 0.5);
  const [x, w] = addNoise(clean, 'white', 8);
  const out: Record<string, unknown> = {};
  const rules: Rule[] = ['universal', 'sure', 'bayes'];
  const modes: SigmaMode[] = ['global', 'level', 'quiet'];
  for (const rule of rules)
    for (const sm of modes)
      for (const m of ['hard', 'soft'] as const) {
        if (sm === 'quiet' && m === 'hard') continue;
        const r = denoiseAudio(x, { w: 'db4', J: 5, rule, sm, m, k: 1, spin: 1, quiet: [1500, 1900] });
        out[`${rule} ${sm} ${m}`] = {
          snr: g(snrOf(clean, r.y)),
          kept: r.kept,
          total: r.total,
          lam: r.lam,
          sig: r.sig,
          ...(sm === 'level' && m === 'soft' ? { y: r.y } : {}),
        };
      }
  out['入力の SN 比'] = g(snrOf(clean, x));
  out.雑音の音から = (() => {
    const r = denoiseAudio(x, { w: 'db4', J: 5, rule: 'universal', sm: 'quiet', m: 'soft', k: 1, spin: 1, noise: w });
    return { snr: g(snrOf(clean, r.y)), sig: r.sig, lam: r.lam, kept: r.kept };
  })();
  return out;
};
scenes['run/雑音除去 ずらして平均'] = () => {
  const clean = clip('pluck', FS, 0.5);
  const [x] = addNoise(clean, 'pink', 6, 9);
  const out: Record<string, unknown> = {};
  for (const [spin, w, J, k] of [
    [1, 'db2', 4, 1],
    [4, 'db2', 4, 1],
    [8, 'haar', 5, 1],
    [3, 'db3', 6, 0.7],
    [0, 'db4', 4, 1.5],
    [2.6, 'db4', 4, 1],
  ] as const) {
    const r = denoiseAudio(x, { w, J, rule: 'bayes', sm: 'level', m: 'soft', k, spin, quiet: [0, 100] });
    out[`spin ${spin} ${w} J${J} k${k}`] = {
      snr: g(snrOf(clean, r.y)),
      kept: r.kept,
      total: r.total,
      y: r.y,
      c0: r.c.a.length,
    };
  }
  const odd = clip('organ', FS, 0.1).subarray(0, 333);
  const o = denoiseAudio(odd, { w: 'db2', J: 4, rule: 'universal', sm: 'global', m: 'hard', k: 1, spin: 3 });
  out['長さが 2^J の倍数でない'] = { n: o.y.length, total: o.total, kept: o.kept };
  return out;
};
scenes['run/圧縮'] = () => {
  const x = clip('mix', FS, 0.5);
  const out: Record<string, unknown> = {};
  const bases: Basis[] = BASES.map(([b]) => b);
  for (const b of bases)
    for (const keep of [0.02, 0.1, 0.5]) {
      const r = compressAudio(x, b, keep);
      out[`${b} ${keep}`] = {
        step: g(r.step),
        kept: r.kept,
        total: r.total,
        nz: r.q.reduce((s, v) => s + (v ? 1 : 0), 0),
        pos: g(r.pos),
        val: g(r.val),
        snr: g(snrOf(x, r.y)),
        snrK: g(snrOf(x, r.yk)),
        ...(keep === 0.1 ? { y: r.y } : {}),
      };
    }
  return { names: BASES.map(([b, n]) => `${b} ${n}`), MDCT_M, out };
};
scenes['run/圧縮 境の入力'] = () => {
  const out: Record<string, unknown> = {};
  const x = clip('drums', FS, 0.25);
  for (const [name, b, keep, w, J] of [
    ['全部残す wav', 'wav', 1, 'db4', 8],
    ['全部残す mdct', 'mdct', 1, 'db4', 8],
    ['1 個だけ dct', 'dct', 0.0001, 'db4', 8],
    ['haar J3', 'wav', 0.1, 'haar', 3],
    ['db2 J10', 'wav', 0.1, 'db2', 10],
  ] as const) {
    const r = compressAudio(x, b, keep, w, J);
    out[name] = {
      step: g(r.step),
      kept: r.kept,
      total: r.total,
      snr: g(snrOf(x, r.y)),
      snrK: g(snrOf(x, r.yk)),
      pos: g(r.pos),
      val: g(r.val),
    };
  }
  const z = compressAudio(new Float32Array(300), 'dft', 0.1);
  out.無音 = { step: z.step, kept: z.kept, total: z.total, pos: z.pos, val: z.val, y: z.y.every((v) => v === 0) };
  const short = compressAudio(Float32Array.of(0.5, -0.25, 0.1), 'dct', 0.5);
  out['3 標本'] = { step: g(short.step), kept: short.kept, total: short.total, y: Array.from(short.y, g) };
  return out;
};
scenes['run/基底の往復'] = () => {
  const x = clip('organ', FS, 0.25);
  const out: Record<string, unknown> = {};
  for (const b of BASES.map(([k]) => k)) {
    const [c, inv] = forward(x, b, 'db3', 5);
    const y = inv(c);
    out[b] = { n: c.length, back: maxErr(x, y.subarray(0, x.length)) < 1e-5, c };
  }
  const d = diff(Float32Array.of(3, 2, 1), Float32Array.of(1, 2, 3));
  return { out, diff: Array.from(d), snr: [snrOf([1, 2, 3], [1, 2, 3]), g(snrOf([1, 2, 3], [1, 2, 4]))] };
};

/* live */
/** 配列の列を 1 本につなぐ（要約とハッシュにするため） */
const cat = (rs: ArrayLike<number>[]): Float64Array => Float64Array.from(rs.flatMap((r) => Array.from(r)));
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

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['live/ScaloBank 行']);

export default scenes;
