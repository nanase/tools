/**
 * oversampling の計算の固定。dsp（波形の倍音・ローパスフィルタ・折り返しの成分の一覧・標本の生成・スイープ・音の生成器 Gen）。
 * 標本は数百点まで。audio・worklet は音を作るので別の担当、fig・how・client・params は描画で対象外
 */
import {
  analyze,
  CLIP_GAIN,
  CUT,
  DUTY,
  db,
  FS,
  fir,
  fold,
  Gen,
  hmag,
  RATES,
  renderHi,
  renderOut,
  type Setting,
  SWEEP_HI,
  SWEEP_LO,
  sweepF,
  TAPS,
  WAVES,
  type WaveId,
  wrap,
} from '../../../src/tools/oversampling/dsp';
import type { Scenes } from '../support';

const IDS = Object.keys(WAVES) as WaveId[];
const st = (o: Partial<Setting>): Setting => ({ wave: 'saw', f0: 1000, n: 4, lpf: true, ...o });

const scenes: Scenes = {};

scenes['dsp/定数'] = () => ({
  FS,
  RATES,
  TAPS,
  CUT,
  CLIP_GAIN,
  DUTY,
  SWEEP_LO,
  SWEEP_HI,
  edge: IDS.map((k) => WAVES[k].edge),
});
scenes['dsp/波形 gen'] = () =>
  Object.fromEntries(IDS.map((k) => [k, [0, 0.1, 0.25, 0.3, 0.5, 0.75, 0.9, 0.999].map((p) => WAVES[k].gen(p))]));
scenes['dsp/波形 amp'] = () =>
  Object.fromEntries(
    IDS.map((k) => [k, [1, 2, 3, 4, 5, 7, 9, 15, 51, 201, 1001, 1023, 1024, 5000].map((n) => WAVES[k].amp(n))]),
  );
scenes['dsp/fir'] = () =>
  Object.fromEntries(
    RATES.map((n) => {
      const F = fir(n);
      return [n, { n: F.n, L: F.L, c: F.c, G: F.G, same: fir(n) === F, h: F.h, mag: F.mag }];
    }),
  );
scenes['dsp/hmag'] = () =>
  Object.fromEntries(
    RATES.map((n) => [
      n,
      [0, 1000, 10000, 20000, 21600, 24000, 30000, (n * FS) / 2, n * FS, -5].map((f) => hmag(n, f)).map((v) => db(v)),
    ]),
  );
scenes['dsp/fold・wrap・db・sweepF'] = () => ({
  fold: [
    [1000, 48000],
    [30000, 48000],
    [24000, 48000],
    [48000, 48000],
    [50000, 48000],
    [96000, 48000],
    [0, 48000],
  ].map(([f, r]) => fold(f, r)),
  wrap: [0, 0.25, 1, 1.5, -0.25, -1, -1.75, 12.125].map(wrap),
  db: [0, 1e-13, 1e-6, 0.5, 1, 10].map(db),
  sweep: [0, 0.25, 0.5, 1, 1.5, -0.5, 2].map((t) => sweepF(t, 2)),
});
scenes['dsp/analyze 波形ごと'] = () =>
  Object.fromEntries(
    IDS.map((w) => {
      const c = analyze(st({ wave: w, f0: 3000, n: 2 }));
      return [w, { k: c.k, f1: c.f1, a0: c.a0, a1: c.a1, f2: c.f2, gen: c.gen, gen1: c.gen1, aliasDb: c.aliasDb }];
    }),
  );
scenes['dsp/analyze 倍率とフィルタ'] = () => {
  const out: Record<string, unknown> = {};
  for (const n of RATES)
    for (const lpf of [true, false]) {
      const c = analyze(st({ wave: 'square', f0: 5000, n, lpf }));
      out[`n${n} ${lpf ? 'LPF' : 'なし'}`] = {
        len: c.k.length,
        aliasDb: c.aliasDb,
        a1: c.a1.slice(0, 12),
        f2: c.f2.slice(0, 12),
        gen: c.gen.slice(0, 12),
      };
    }
  return out;
};
scenes['dsp/analyze 周波数'] = () =>
  Object.fromEntries(
    [30, 440, 5000, 11999, 12000, 24000, 30000].map((f0) => {
      const c = analyze(st({ wave: 'saw', f0, n: 1, lpf: false }));
      return [f0, { len: c.k.length, aliasDb: c.aliasDb, f2: c.f2.slice(0, 10), a1: c.a1.slice(0, 10) }];
    }),
  );
scenes['dsp/analyze 別の標本化周波数'] = () => {
  const c = analyze(st({ wave: 'tri', f0: 2000, n: 2 }), 44100);
  return { len: c.k.length, aliasDb: c.aliasDb, f2: c.f2.slice(0, 20) };
};
scenes['dsp/renderOut'] = () => {
  const out: Record<string, unknown> = {};
  for (const w of IDS) out[`${w} LPF`] = renderOut(st({ wave: w, n: 4 }), 0.1, 0, 200);
  out['saw なし'] = renderOut(st({ n: 4, lpf: false }), 0.1, 0, 200);
  out['n=1'] = renderOut(st({ n: 1 }), 0, 7, 100);
  out['n=16'] = renderOut(st({ n: 16, wave: 'square' }), 0.3, 50, 80);
  out.途中から = renderOut(st({}), 0.1, 100, 100);
  out['長さ 0'] = renderOut(st({}), 0, 0, 0);
  return out;
};
scenes['dsp/renderHi'] = () => ({
  raw: renderHi(st({ wave: 'sine', f0: 2000 }), 0.25, 160, false),
  filtered: renderHi(st({ wave: 'square', f0: 2000 }), 0.25, 160, true),
  noLpf: renderHi(st({ wave: 'square', f0: 2000, lpf: false }), 0.25, 160, true),
  step: renderHi(st({ wave: 'saw', n: 8 }), 0, 100, true, 3),
  clip: renderHi(st({ wave: 'clip', n: 2 }), 0, 100, false, 5),
  other: renderHi(st({ wave: 'pulse' }), 0.5, 100, false, 1, 44100),
});
scenes['dsp/Gen'] = () => {
  const g = new Gen(FS),
    parts: Float32Array[] = [];
  for (const s of [
    { wave: 'saw', n: 4, lpf: true },
    { wave: 'saw', n: 4, lpf: true },
    { wave: 'square', n: 2, lpf: true },
    { wave: 'square', n: 1, lpf: false },
    { wave: 'tri', n: 16, lpf: true },
  ] as const) {
    const o = new Float32Array(120);
    g.render(o, s, (i) => 1000 + i * 10);
    parts.push(o);
  }
  return parts;
};
scenes['dsp/Gen 一続きと分割'] = () => {
  const s = { wave: 'saw', n: 4, lpf: true } as const,
    a = new Gen(FS),
    b = new Gen(FS),
    whole = new Float32Array(200),
    x = new Float32Array(100),
    y = new Float32Array(100);
  a.render(whole, s, () => 1500);
  b.render(x, s, () => 1500);
  b.render(y, s, () => 1500);
  return { whole, split: [...x, ...y].every((v, i) => v === whole[i]), fs: a.fs };
};

export default scenes;
