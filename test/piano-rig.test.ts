import { afterEach, describe, expect, it, vi } from 'vitest';
import { Engine } from '../src/lib/acoustics/piano/engine';
import { LowCoupling, type LowSpec } from '../src/lib/acoustics/piano/low';
import { KEY_HI, KEY_LO, PIANO_TYPES } from '../src/lib/acoustics/piano/strings';
import { fftArrays } from '../src/lib/dsp/fft';
import { FS, rmsSec as rms } from './helpers/audio';
import { blow, boardOf, engineOf, gap, hitOf, piano, play, render, rigOf, specOf } from './piano-helpers';

afterEach(() => vi.unstubAllGlobals());

describe('低い側の弦と響板の連成', () => {
  /** 中の値（弦 xr・xi、響板 zr・zi） */
  type Inner = { xr: Float64Array; xi: Float64Array; zr: Float64Array; zi: Float64Array; awake: boolean };
  /** すべての弦を上げて、ばらばらな値から揺らし始める */
  function start(q: LowSpec): { c: LowCoupling; s: Inner } {
    const c = new LowCoupling(q),
      s = c as unknown as Inner;
    for (let k = KEY_LO; k <= KEY_HI; k++) c.damp(k, false);
    s.awake = true;
    let r = 1;
    const rnd = () => {
      r = (r * 16807) % 2147483647;
      return r / 2147483647 - 0.5;
    };
    for (let i = 0; i < q.n; i++) {
      s.xr[i] = rnd();
      s.xi[i] = rnd();
    }
    for (let m = 0; m < q.M; m++) {
      s.zr[m] = 0.01 * rnd();
      s.zi[m] = 0.01 * rnd();
    }
    return { c, s };
  }
  /** 弦と響板のエネルギー [J]: 弦の部分音は (力 − g u)² / 2g と、その速さの分 */
  function energy(q: LowSpec, type: 'concert' | 'grand' | 'upright', s: Inner): number {
    let e = 0;
    for (let m = 0; m < q.M; m++) e += (s.zr[m] ** 2 + s.zi[m] ** 2) / 2;
    piano(type).keys.forEach(({ s: { T, L } }, k) => {
      const g = (2 * T) / L;
      let u = 0;
      for (let m = 0; m < q.M; m++) u += (q.pb[k][m] * s.zi[m]) / q.li[m];
      for (let i = q.base[k]; i < q.base[k + 1]; i++) e += ((s.xr[i] - g * u) ** 2 + s.xi[i] ** 2) / (2 * g);
    });
    return e;
  }
  /** n 回ずつ b 組進めたときの、組ごとのエネルギーの最大 */
  function track(q: LowSpec, type: 'concert' | 'grand' | 'upright', b: number): number[] {
    const { c, s } = start(q),
      L = new Float64Array(50);
    return Array.from({ length: b }, () => {
      let top = 0;
      for (let i = 0; i < 20; i++) {
        top = Math.max(top, energy(q, type, s));
        c.run(L, L, 0, 50);
      }
      return top;
    });
  }
  it('減衰があると、揺れのエネルギーは減り続ける', () => {
    for (const { v: type } of PIANO_TYPES) {
      const e = track(rigOf(type).engine.low, type, 10);
      for (let i = 1; i < e.length; i++) expect(e[i], type).toBeLessThan(e[i - 1]);
      expect(e[9]).toBeLessThan(0.3 * e[0]);
    }
  });
  it('減衰をなくすと、エネルギーは増えも減りもしない', () => {
    for (const [type, fs] of [
      ['concert', FS],
      ['concert', 32000],
      ['grand', FS],
      ['upright', FS],
    ] as const) {
      const q = rigOf(type, fs).engine.low,
        h = q.dec / q.fs,
        e = track(
          {
            ...q,
            cr: q.w.map((w) => Math.cos(w * h)),
            ci: q.w.map((w) => Math.sin(w * h)),
            lr: q.lr.map(() => 0),
            load0: q.load0.map(() => 0),
          },
          type,
          10,
        );
      for (const x of e) expect(Math.abs(x / e[0] - 1), type).toBeLessThan(0.02);
    }
  });
  it('ダンパーの下りた弦は響板を揺れにくくする側にだけ働く', () => {
    for (const { v: type } of PIANO_TYPES) {
      const { load, load0, M } = rigOf(type).engine.low;
      for (const l of [...load, load0]) for (let m = 0; m < M; m++) expect(l[2 * m]).toBeLessThanOrEqual(0);
    }
  });
});

describe('標本化周波数', () => {
  /** オクターブごとの大きさ [dB]（中心 63 Hz〜4 kHz） */
  const bands = (y: Float32Array, fs: number): number[] => {
    const N = 2 ** 16,
      re = new Float64Array(N),
      im = new Float64Array(N);
    re.set(y);
    fftArrays(re, im);
    return [63, 125, 250, 500, 1000, 2000, 4000].map((c) => {
      let e = 0;
      for (let k = Math.ceil(((c / Math.SQRT2) * N) / fs); k < (c * Math.SQRT2 * N) / fs; k++)
        e += re[k] ** 2 + im[k] ** 2;
      return 10 * Math.log10(e / fs);
    });
  };
  it('スマートフォンの 32 kHz と、44.1 kHz でも、48 kHz とほぼ同じ音になる', () => {
    for (const key of [30, 48, 60, 76, 96]) {
      const [a, ...rest] = [48000, 32000, 44100].map((fs) => {
          const r = rigOf('concert', fs),
            e = engineOf(r);
          e.strike(r.strike(blow(key, 3)).hit, 1);
          return bands(render(e, fs), fs);
        }),
        top = Math.max(...a);
      for (const b of rest)
        a.forEach((x, i) => {
          /* 最も大きい音域より 40 dB 以上小さい所は比べない */
          if (x > top - 40) expect(Math.abs(x - b[i]), `鍵 ${key} の ${63 * 2 ** i} Hz`).toBeLessThan(1);
        });
    }
  });
});

describe('ピアノの切り替え', () => {
  const second = () => rigOf('grand', FS, 1, 2);
  it('前の音はしばらくそのまま鳴り、そのあと消える', () => {
    const run = (swap: boolean) => {
        const e = engineOf();
        e.strike(hitOf(36, 4), 1);
        return render(e, 5.5 * FS, (i) => {
          if (swap && i === 128 * 50) e.setSpec(second().engine);
        });
      },
      kept = run(false),
      y = run(true);
    expect(gap(y.subarray(0, FS), kept.subarray(0, FS))).toBe(0);
    expect(rms(y, 2.5, 3)).toBeLessThan(rms(kept, 2.5, 3) / 5);
    expect(rms(kept, 5, 5.5)).toBeGreaterThan(1e-4);
    expect(rms(y, 5.2, 5.5)).toBe(0);
  });
  it('切り替えたあとに鍵を離すと、前の音もダンパーで止まる', () => {
    const e = engineOf();
    e.strike(hitOf(50, 3), 1);
    const y = render(e, 2 * FS, (i) => {
      if (i === 128 * 50) e.setSpec(second().engine);
      if (i === 128 * 100) e.release(50);
    });
    expect(rms(y, 1.2, 1.4)).toBeLessThan(rms(y, 0, 0.1) / 300);
  });
  it('新しいピアノで打った鍵は、新しいピアノの音になる', () => {
    const r = second(),
      h = r.strike(blow(60, 3)).hit,
      a = engineOf(r),
      b = engineOf();
    b.setSpec(r.engine);
    for (const e of [a, b]) e.strike(h, 2);
    expect(gap(render(b, FS), render(a, FS))).toBe(0);
  });
  it('前のピアノで計算した打鍵は、前の音が残っている間だけ前のピアノで鳴らし、そのあとは鳴らさない', () => {
    const h = hitOf(60, 3),
      run = (at: number) => {
        const e = engineOf();
        e.strike(hitOf(36, 4), 1);
        return render(e, 4 * FS, (i) => {
          if (i === 128 * 50) e.setSpec(second().engine);
          if (i === 128 * at) e.strike(h, 1);
        });
      },
      none = run(-1),
      diff = (at: number) => run(at).map((x, i) => x - none[i]);
    expect(rms(diff(100), 0.27, 0.5)).toBeGreaterThan(1e-3);
    expect(diff(750).every((x) => x === 0)).toBe(true);
  });
  it('知らない番号の打鍵は鳴らさず、そのあとの打鍵は鳴る', () => {
    const e = engineOf(second());
    e.strike(hitOf(60, 3), 1);
    expect(render(e, 4096).every((x) => x === 0)).toBe(true);
    e.strike(second().strike(blow(60, 3)).hit, 2);
    expect(rms(render(e, FS), 0, 0.1)).toBeGreaterThan(1e-3);
  });
  it('続けて替えると、さらに前の音はすぐに消える', () => {
    const e = engineOf();
    e.strike(hitOf(36, 4), 1);
    const y = render(e, 1.5 * FS, (i) => {
      if (i === 128 * 50) e.setSpec(second().engine);
      if (i === 128 * 100) e.setSpec(rigOf('concert', FS, 1, 3).engine);
    });
    expect(rms(y, 1, 1.5)).toBeLessThan(1e-6);
  });
  it('ピアノを渡す前は無音で、打っても止めても何も起きない', () => {
    const e = new Engine();
    e.setPedal(true);
    e.strike(hitOf(60, 3), 1);
    e.stopAll();
    expect(render(e, 1024).every((x) => x === 0)).toBe(true);
  });
});

describe('表示用の波形', () => {
  it('鍵を押したままの、音と同じ計算の左の音。続けて頼んでも変わらない', async () => {
    /* worker.ts は読み込むと Worker の受け口（self）を作る */
    vi.stubGlobal('self', {});
    const { renderStrike } = await import('../src/tools/piano/worker'),
      { free: _, ...b } = blow(60, 3),
      job = { ...b, id: 1, fs: FS, spec: specOf(), board: boardOf('concert'), dur: 0.5 },
      y = renderStrike(job);
    expect(gap(y, play(60, 3, 0.5))).toBeLessThan(1e-4);
    expect(gap(y, renderStrike({ ...job, v: 5 }))).toBeGreaterThan(0.1);
    expect(gap(y, renderStrike({ ...job, spec: specOf('grand'), board: boardOf('grand') }))).toBeGreaterThan(0.1);
    expect(gap(y, renderStrike(job))).toBe(0);
  });
});

describe('弦の振動の表示', () => {
  it('打った弦と、ダンパーの上がっている弦の揺れを、音と一緒に返す', () => {
    const { view } = rigOf().strike(blow(48, 3, [60])).strike;
    expect(view.parts.length).toBeGreaterThan(20);
    expect(view.sym?.map((v) => v.key)).toEqual([60]);
  });
});
