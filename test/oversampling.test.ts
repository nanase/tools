import { describe, expect, it } from 'vitest';
import {
  analyze,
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
  WAVES,
  type WaveId,
} from '../src/tools/oversampling/dsp';
import { PARAMS } from '../src/tools/oversampling/params';

const IDS = Object.keys(WAVES) as WaveId[];
const set = (o: Partial<Setting> = {}): Setting => ({ wave: 'square', f0: 1760, n: 1, lpf: true, ...o });

/** 1 周期を M 点で DFT した k 倍音の振幅 */
function dftAmp(gen: (p: number) => number, k: number, M = 8192): number {
  let re = 0,
    im = 0;
  for (let i = 0; i < M; i++) {
    const v = gen((i + 0.5) / M),
      a = (2 * Math.PI * k * (i + 0.5)) / M;
    re += v * Math.cos(a);
    im += v * Math.sin(a);
  }
  return (2 * Math.hypot(re, im)) / M;
}

describe('波形', () => {
  it.each(IDS)('%s の倍音の式は波形の DFT と合う', (id) => {
    const W = WAVES[id];
    for (let k = 1; k <= 9; k++) expect(W.amp(k)).toBeCloseTo(dftAmp(W.gen, k), 3);
  });
  it.each(IDS)('%s の値は ±1 に収まり、平均は 0', (id) => {
    let s = 0;
    for (let i = 0; i < 1000; i++) {
      const v = WAVES[id].gen(i / 1000);
      expect(Math.abs(v)).toBeLessThanOrEqual(1 + 1e-12);
      s += v;
    }
    expect(Math.abs(s / 1000)).toBeLessThan(0.01);
  });
});

describe('ローパスフィルタ', () => {
  it.each(RATES.filter((n) => n > 1))('%i 倍: 通過域は 1、出力で表せない周波数は −70 dB 以下', (n) => {
    expect(hmag(n, 1000)).toBeCloseTo(1, 3);
    expect(hmag(n, 15000)).toBeCloseTo(1, 2);
    for (const f of [26000, 40000, (n * FS) / 2 - 1000]) expect(hmag(n, f)).toBeLessThan(10 ** (-70 / 20));
  });
  it('タップ数は 64 × 倍率 + 1', () => {
    for (const n of RATES) expect(fir(n).L).toBe(64 * n + 1);
  });
});

describe('折り返し', () => {
  it('fold は 0〜R/2 へ折り返す', () => {
    expect(fold(1000, 48000)).toBe(1000);
    expect(fold(30000, 48000)).toBe(18000);
    expect(fold(50000, 48000)).toBe(2000);
  });
  it('正弦波は折り返さない', () => {
    expect(analyze(set({ wave: 'sine', f0: 15000 })).aliasDb).toBe(-Infinity);
  });
  it('矩形波 1760 Hz: 1 倍で約 −16 dB、16 倍で約 −41 dB', () => {
    expect(analyze(set({ n: 1 })).aliasDb).toBeCloseTo(-16, 0);
    expect(analyze(set({ n: 16 })).aliasDb).toBeCloseTo(-41.3, 0);
  });
  it('矩形波は倍率を 2 倍にするごとに約 6 dB 下がる（しくみの文）', () => {
    const d = RATES.map((n) => analyze(set({ n })).aliasDb);
    for (let i = 1; i < d.length; i++) {
      expect(d[i - 1] - d[i]).toBeGreaterThan(4.5);
      expect(d[i - 1] - d[i]).toBeLessThan(8);
    }
  });
  it('三角波の折り返しは矩形波よりずっと小さい', () => {
    expect(analyze(set({ wave: 'tri' })).aliasDb).toBeLessThan(analyze(set()).aliasDb - 15);
  });
  it('ローパスフィルタなしで 16 倍にしても、間引きで折り返す', () => {
    expect(analyze(set({ n: 16, lpf: false })).aliasDb).toBeGreaterThan(analyze(set({ n: 16 })).aliasDb + 15);
  });
});

describe('サンプル', () => {
  it('1 倍・ローパスフィルタなしの出力は波形の値そのもの', () => {
    const s = set({ n: 1, lpf: false }),
      y = renderOut(s, 0.1, 0, 50);
    for (let i = 0; i < 50; i++) expect(y[i]).toBeCloseTo(WAVES.square.gen((0.1 + (i * 1760) / FS) % 1), 6);
  });
  it('生成の段のサンプルは N 倍の速さの値', () => {
    const s = set({ n: 4, lpf: true }),
      y = renderHi(s, 0, 40, false);
    for (let i = 0; i < 40; i++) expect(y[i]).toBe(WAVES.square.gen(((i * 1760) / (4 * FS)) % 1));
  });
  /* 音は位相を足し算で進めるので、サンプルがちょうど角に乗ると図と値が分かれる。乗らない周波数で比べる */
  it.each([1, 4, 16])('音（Gen）は図（renderOut）と同じサンプルを作る（%i 倍）', (n) => {
    for (const wave of ['square', 'clip'] as const) {
      const s = set({ wave, n, f0: 1771.3 }),
        F = fir(n),
        inc = s.f0 / (n * FS),
        g = new Gen(FS),
        out = new Float32Array(400);
      for (let i = 0; i < out.length; i += 128) g.render(out.subarray(i, Math.min(out.length, i + 128)), s, () => s.f0);
      const ref = renderOut(s, (n - F.c) * inc, 0, out.length);
      for (let i = 80; i < out.length; i++) expect(out[i]).toBeCloseTo(ref[i], 4);
    }
  });
});

describe('スイープと入力', () => {
  it('スイープは 100 Hz から 20 kHz まで指数で上がり、くり返す', () => {
    expect(sweepF(0, 10)).toBeCloseTo(SWEEP_LO, 6);
    expect(sweepF(5, 10)).toBeCloseTo(Math.sqrt(SWEEP_LO * SWEEP_HI), 6);
    expect(sweepF(9.999, 10)).toBeGreaterThan(19900);
    expect(sweepF(12, 10)).toBeCloseTo(sweepF(2, 10), 6);
  });
  it('入力の既定値は並びの中にある', () => {
    for (const d of PARAMS) {
      const L = typeof d.list === 'function' ? d.list() : d.list;
      expect(L).toContain(d.v);
    }
  });
});
