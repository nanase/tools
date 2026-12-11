/**
 * noise の計算の固定。analysis（Welch 法・傾きの当てはめ・統計・分布）・lib/dsp/noise-color（色のフィルタと周波数応答）・
 * gen（ノイズの生成条件と生成器・理論のスペクトル）・lfsr（シフトレジスタ・原始多項式・プリセット）・rng（乱数の再エクスポート）。
 * 生成器には種を渡す。audio.ts・worklet.ts は音を作るので別の担当、diagram・client・params は描画で対象外
 */

import {
  aWeight,
  Brown,
  brownA,
  COMP,
  energy,
  FA,
  FC_BROWN,
  FHP,
  type Filtered,
  graySecs,
  grayTarget,
  K0,
  K1,
  KP,
  KW,
  makeFilt,
  resp,
  settle,
} from '../../../src/lib/dsp/noise-color';
import {
  bands,
  dbfs,
  FIT_HI,
  FIT_LO,
  fitSlope,
  hist,
  psdOffset,
  rawPower,
  stats,
  tail,
  Welch,
} from '../../../src/tools/noise/analysis';
import {
  type Cfg,
  design,
  Gen,
  idealDb,
  KINDS,
  type Kind,
  LEVEL_DB,
  psdDb,
  RMS,
  rmsOf,
  slopeOf,
  VOSS_ROWS,
  vossResp,
} from '../../../src/tools/noise/gen';
import {
  BRUTE_N,
  CAP,
  cycle,
  expList,
  expOfBit,
  expsOf,
  full,
  GB_CLK,
  irreducible,
  type LfsrCfg,
  lockState,
  NES_CPU,
  NES_DIV,
  NMAX,
  NMIN,
  orderOfX,
  PRESETS,
  parity,
  periodOf,
  polyOf,
  primes,
  primitive,
  SN_CLK,
  stepper,
  TAPS,
  tableExps,
  tapBits,
} from '../../../src/tools/noise/lfsr';
import { Rng } from '../../../src/tools/noise/rng';
import type { Scenes } from '../support';

const FS = 48000;
const FILTERED: Filtered[] = ['pink', 'brown', 'blue', 'violet', 'gray'];
const lf = (o: Partial<LfsrCfg>): LfsrCfg => ({ n: 15, exps: expsOf([1]), form: 'fib', xnor: false, init: 1, ...o });
const cfg = (kind: Kind, o: Partial<Cfg> = {}): Cfg => ({
  kind,
  pm: 'kellett',
  den: 2000,
  lfsr: lf({}),
  clk: 12000,
  ...o,
});

/** 生成器で作った輪のバッファ（長さは 2 の累乗） */
function ring(kind: Kind, n = 2048, o: Partial<Cfg> = {}): Float32Array {
  const sp = design(cfg(kind, o), FS),
    x = new Float32Array(n);
  new Gen(sp, 5).fill(x);
  return x;
}

const scenes: Scenes = {};

/* rng */
scenes['rng/Rng'] = () => {
  const r = new Rng(3);
  return {
    uni: Array.from({ length: 6 }, () => r.uni()),
    gauss: Array.from({ length: 6 }, () => r.gauss()),
    u32: Array.from({ length: 3 }, () => r.u32()),
  };
};

/* lfsr */
scenes['lfsr/定数と表'] = () => ({
  NMIN,
  NMAX,
  BRUTE_N,
  CAP,
  NES_CPU,
  NES_DIV,
  GB_CLK,
  SN_CLK,
  TAPS,
  tableExps: Object.keys(TAPS).map((n) => tableExps(Number(n))),
});
scenes['lfsr/full・parity・primes'] = () => ({
  full: [1, 2, 8, 15, 31, 32, 33].map(full),
  parity: [0, 1, 3, 7, 0xffffffff, 0x80000000, 0x6996, -1].map(parity),
  primes: [1, 2, 12, 97, 255, 65535, 2 ** 31 - 1, 2 ** 20 - 1].map(primes),
  expsOf: [[], [1], [3, 1], [31, 1]].map(expsOf),
  expList: [0, 2, 0b1010, 0x80000002].map(expList),
});
scenes['lfsr/stepper'] = () => {
  const out: Record<string, number[]> = {};
  for (const form of ['fib', 'gal'] as const)
    for (const xnor of [false, true]) {
      const f = stepper(lf({ form, xnor, n: 8, exps: expsOf([6, 5, 4]), init: 1 }));
      let s = 1;
      const seq: number[] = [];
      for (let i = 0; i < 24; i++) {
        seq.push(s);
        s = f(s);
      }
      out[`${form} ${xnor ? 'xnor' : 'xor'}`] = seq;
    }
  const f32 = stepper(lf({ n: 32, exps: tableExps(32), init: 0xdeadbeef }));
  let s = 0xdeadbeef;
  out.n32 = Array.from({ length: 8 }, () => (s = f32(s)));
  return out;
};
scenes['lfsr/tapBits・expOfBit・lockState'] = () => ({
  tap: (['fib', 'gal'] as const).map((form) => tapBits(lf({ form, n: 8, exps: expsOf([6, 5, 4]) }))),
  bits: (['fib', 'gal'] as const).map((form) => Array.from({ length: 9 }, (_, i) => expOfBit(lf({ form, n: 8 }), i))),
  lock: [lf({}), lf({ xnor: true }), lf({ xnor: true, n: 32 })].map(lockState),
});
scenes['lfsr/cycle'] = () => ({
  nes: cycle(lf({}), 1 << 15),
  short: cycle(lf({ exps: expsOf([6]) }), 1 << 15),
  n8: cycle(lf({ n: 8, exps: tableExps(8) }), 300),
  gal: cycle(lf({ n: 8, exps: tableExps(8), form: 'gal' }), 300),
  capped: cycle(lf({ n: 16, exps: tableExps(16) }), 1000),
  locked: cycle(lf({ init: 0 }), 10),
  lockedXnor: cycle(lf({ init: 0, xnor: true }), 10),
});
scenes['lfsr/多項式の判定'] = () => ({
  poly: [lf({ n: 8, exps: tableExps(8) }), lf({ n: 4, exps: expsOf([3]) }), lf({ n: 32, exps: tableExps(32) })].map(
    polyOf,
  ),
  table: Object.fromEntries(
    [
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31,
      32,
    ].map((n) => {
      const p = polyOf({ n, exps: tableExps(n) });
      return [n, [irreducible(p), primitive(p)]];
    }),
  ),
  notIrreducible: [0b10101n, 0b1001n, 0b11111n, 0b1000001n].map((p) => [irreducible(p), orderOfX(p), primitive(p)]),
  order: [0b111n, 0b10011n, 0b11111n, 0b1000011n].map((p) => orderOfX(p)),
});
scenes['lfsr/periodOf'] = () => ({
  presets: PRESETS.map((p) => ({ v: p.v, l: p.l, clk: p.clk, c: p.c, period: periodOf(p.c) })),
  n8: periodOf(lf({ n: 8, exps: tableExps(8) })),
  notPrimitive: periodOf(lf({ n: 8, exps: expsOf([4]) })),
  n24: periodOf(lf({ n: 24, exps: tableExps(24), init: 3 })),
  n24Locked: periodOf(lf({ n: 24, exps: tableExps(24), init: 0 })),
  n24Reducible: periodOf(lf({ n: 24, exps: expsOf([12]), init: 1 })),
  xnor: periodOf(lf({ n: 8, exps: tableExps(8), xnor: true, init: 255 })),
});

/* color */
scenes['color/定数'] = () => ({ KP, KW, K0, K1, FC_BROWN, COMP, FA, FHP, brownA: [44100, 48000, 96000].map(brownA) });
scenes['color/graySecs'] = () => [44100, 48000, 96000, 20000].map((fs) => graySecs(fs));
scenes['color/makeFilt インパルス応答'] = () =>
  Object.fromEntries(
    FILTERED.map((k) => {
      const f = makeFilt(k, FS),
        h = new Float64Array(256);
      for (let i = 0; i < 256; i++) h[i] = f.step(i === 0 ? 1 : 0);
      return [k, h];
    }),
  );
scenes['color/Brown'] = () => {
  const b = new Brown(brownA(FS)),
    y = [1, 0, 0, -1, 0.5].map((x) => b.step(x));
  return { y, w: b.w, a: b.a };
};
scenes['color/resp'] = () => {
  const fr = [20, 50, 100, 500, 1000, 2000, 5000, 10000, 20000, 23000];
  return Object.fromEntries(FILTERED.map((k) => [k, fr.map((f) => resp(k, f, FS)).map((v) => 10 * Math.log10(v))]));
};
scenes['color/A 特性とグレーの目標'] = () => {
  const fr = [20, 100, 1000, 3000, 10000, 20000];
  return { a: fr.map(aWeight), target: fr.map(grayTarget) };
};
scenes['color/energy・settle'] = () => ({
  energy: Object.fromEntries(FILTERED.map((k) => [k, [44100, 48000].map((fs) => energy(k, fs))])),
  settle: Object.fromEntries(FILTERED.map((k) => [k, [44100, 48000].map((fs) => settle(k, fs))])),
});

/* gen */
scenes['gen/定数'] = () => ({ KINDS, LEVEL_DB, RMS, VOSS_ROWS, slope: KINDS.map(([k]) => slopeOf(k)) });
scenes['gen/design'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k] of KINDS) out[k] = design(cfg(k), FS);
  out['pink voss'] = design(cfg('pink', { pm: 'voss' }), FS);
  out['velvet 密'] = design(cfg('velvet', { den: 1e6 }), FS);
  out['lfsr gb'] = design(cfg('lfsr', { lfsr: lf({ n: 15, xnor: true, init: 0 }), clk: 8192 }), FS);
  out['lfsr 止まる'] = design(cfg('lfsr', { lfsr: lf({ n: 8, exps: tableExps(8), init: 0 }) }), FS);
  return out;
};
scenes['gen/rmsOf'] = () => ({
  all: KINDS.map(([k]) => rmsOf(design(cfg(k), FS))),
  velvetDense: rmsOf(design(cfg('velvet', { den: 1e6 }), FS)),
  lfsrLocked: rmsOf(design(cfg('lfsr', { lfsr: lf({ n: 8, exps: tableExps(8), init: 0 }) }), FS)),
});
scenes['gen/Gen 生成'] = () => Object.fromEntries(KINDS.map(([k]) => [k, ring(k, 1024)]));
scenes['gen/Gen 作り方の違い'] = () => ({
  voss: ring('pink', 1024, { pm: 'voss' }),
  velvetDense: ring('velvet', 512, { den: 20000 }),
  lfsrGal: ring('lfsr', 512, { lfsr: lf({ n: 9, exps: tableExps(9), form: 'gal', init: 5 }), clk: 30000 }),
  lfsrFast: ring('lfsr', 512, { clk: 200000 }),
  lfsrSlow: ring('lfsr', 512, { clk: 500 }),
  seedA: (() => {
    const x = new Float32Array(16);
    new Gen(design(cfg('wg'), FS), 1).fill(x);
    return x;
  })(),
  seedB: (() => {
    const x = new Float32Array(16);
    new Gen(design(cfg('wg'), FS), 2).fill(x);
    return x;
  })(),
  fillPart: (() => {
    const x = new Float32Array(16);
    new Gen(design(cfg('wu'), FS), 1).fill(x, 4, 8);
    return x;
  })(),
});
scenes['gen/psdDb・idealDb'] = () => {
  const fr = [20, 100, 500, 1000, 3000, 10000, 20000];
  const out: Record<string, unknown> = {};
  for (const [k] of KINDS) {
    const sp = design(cfg(k), FS);
    out[k] = { psd: fr.map((f) => psdDb(sp, f)), ideal: fr.map((f) => idealDb(sp, f)) };
  }
  const v = design(cfg('pink', { pm: 'voss' }), FS);
  out.voss = {
    psd: fr.map((f) => psdDb(v, f)),
    ideal: fr.map((f) => idealDb(v, f)),
    resp: fr.map((f) => vossResp(f, FS)),
  };
  return out;
};

/* analysis */
scenes['analysis/psdOffset・dbfs'] = () => ({
  offset: [
    [256, 48000],
    [1024, 48000],
    [4096, 44100],
  ].map(([N, fs]) => psdOffset(N, fs)),
  dbfs: [0, 1, 0.5, 0.1, 1e-6, -1].map(dbfs),
});
scenes['analysis/tail・rawPower'] = () => {
  const r = Float32Array.from({ length: 16 }, (_, i) => i),
    out = new Float32Array(6);
  tail(r, 20, 6, out);
  const x = ring('pink', 1024),
    p = new Float32Array(129),
    seg = new Float32Array(256),
    tmp = new Float32Array(129);
  rawPower(x, 1500, 256, p, seg, tmp);
  return { tail: out, power: p };
};
scenes['analysis/Welch'] = () => {
  const x = ring('pink', 2048),
    w = new Welch(256, 4),
    log: unknown[] = [];
  for (let k = 0; k < 7; k++) {
    w.add(x, 512 + k * 128);
    log.push({ k, count: w.count, P: Float64Array.from(w.P.subarray(0, 8)) });
  }
  const full = w.P.slice();
  w.reset();
  return { log, full, afterReset: [w.count, w.P.every((v) => v === 0)], len: w.len };
};
scenes['analysis/bands・fitSlope'] = () => {
  const out: Record<string, unknown> = {
    FIT: [FIT_LO, FIT_HI],
    bands: bands(FS, 1024).map((b) => `${b.fc.toFixed(1)}:${b.k0}-${b.k1}`),
    narrow: bands(8000, 256).map((b) => `${b.fc.toFixed(1)}:${b.k0}-${b.k1}`),
    custom: bands(FS, 4096, 100, 2000).map((b) => `${b.fc.toFixed(1)}:${b.k0}-${b.k1}`),
  };
  for (const k of ['wg', 'pink', 'brown', 'blue', 'violet'] as const) {
    const w = new Welch(1024, 16),
      x = ring(k, 8192);
    for (let j = 0; j < 14; j++) w.add(x, 1024 + j * 512);
    out[k] = fitSlope(w.P, bands(FS, 1024));
  }
  out.few = fitSlope(new Float64Array(513).fill(1), bands(FS, 1024).slice(0, 2));
  out.zero = fitSlope(new Float64Array(513), bands(FS, 1024));
  return out;
};
scenes['analysis/stats・hist'] = () => {
  const x = ring('wg', 4096),
    u = ring('wu', 4096);
  return {
    wg: stats(x, 4096, 2048),
    wu: stats(u, 4096, 2048),
    wrap: stats(x, 100, 300),
    zero: stats(new Float32Array(16), 16, 16),
    hist: hist(x, 4096, 2048, 0.2, 16),
    histUni: hist(u, 4096, 2048, 0.2, 16),
    histNarrow: hist(x, 4096, 2048, 0.01, 8),
  };
};

export default scenes;
