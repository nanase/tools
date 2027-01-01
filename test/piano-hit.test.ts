import { describe, expect, it } from 'vitest';
import { type Hit, hitBuffers } from '../src/lib/acoustics/piano/attack';
import { Rig } from '../src/lib/acoustics/piano/rig';
import { KEY_LO, PIANO_TYPES } from '../src/lib/acoustics/piano/strings';
import { FS, rmsSec as rms } from './helpers/audio';
import { blow, engineOf, gap, hitOf, play, render, rigOf, soundOf, specOf, toneAt } from './piano-helpers';

const finite = (y: ArrayLike<number>) => Array.from(y).every(Number.isFinite);

describe('打鍵の値', () => {
  const same = (a: Hit, b: Hit) => {
    const [x, y] = [a, b].map((h) => hitBuffers(h).map((q) => new Uint8Array(q)));
    return x.length === y.length && x.every((q, i) => q.length === y[i].length && q.every((v, j) => v === y[i][j]));
  };
  const fresh = () => new Rig(specOf(), soundOf('concert', FS), 1),
    c4 = blow(60, 3, [48]);
  it('鍵・速さ・上がっているダンパーが同じなら、同じ値になる', () => {
    const r = fresh(),
      a = r.strike(c4).hit;
    r.strike(blow(61, 5));
    expect(same(r.strike(c4).hit, a)).toBe(true);
    expect(same(r.strike(blow(60, 3.1, [48])).hit, a)).toBe(false);
    /* 先に計算を済ませておいた、別に作ったピアノ */
    const q = fresh();
    q.warm(60 - KEY_LO);
    expect(same(q.strike(c4).hit, a)).toBe(true);
  });
  it('前に打った鍵の強さや鍵盤の音の大きさによらず、同じ値になる', () => {
    const a = fresh().strike(c4).hit;
    for (const first of [blow(72, 1, 'all'), blow(60, 7), blow(60, 3, [], { thump: 0 })]) {
      const r = fresh();
      r.strike(first);
      expect(same(r.strike(c4).hit, a)).toBe(true);
    }
  });
  it('どのピアノでも、どの鍵をどの強さで打っても、値も音も有限で、初めの音より後の音が小さい', () => {
    for (const { v: type } of PIANO_TYPES)
      for (const [key, v, soft] of [
        [21, 0.05, true],
        [21, 7, false],
        [45, 2, false],
        [64, 0.3, true],
        [89, 7, false],
        [108, 3, false],
      ] as const) {
        const r = rigOf(type),
          { hit } = r.strike(blow(key, v, 'all', { soft })),
          e = engineOf(r);
        for (const b of [hit.wl, hit.wr, hit.ar, hit.ai, hit.ur, hit.ui, hit.qr, hit.qi, hit.ring.a, hit.low.x])
          expect(finite(b), `${type} 鍵 ${key}`).toBe(true);
        expect(hit.s.every((x) => x > 0)).toBe(true);
        e.strike(hit, 1);
        const y = render(e, FS);
        expect(finite(y), `${type} 鍵 ${key}`).toBe(true);
        expect(rms(y, 0, 0.1)).toBeGreaterThan(0);
        expect(rms(y, 0.9, 1)).toBeLessThan(rms(y, 0, 0.1));
      }
  });
  it('強く打つほど大きく、明るい音になる', () => {
    const [p, mf, ff] = [1, 2.5, 6].map((v) => play(60, v, 0.5)),
      high = (y: Float32Array) => {
        /* 1 階差分の大きさ ÷ 大きさ */
        const d = y.map((x, i) => x - (y[i - 1] ?? 0));
        return rms(d, 0.05, 0.5) / rms(y, 0.05, 0.5);
      };
    expect(rms(mf, 0, 0.5)).toBeGreaterThan(1.5 * rms(p, 0, 0.5));
    expect(rms(ff, 0, 0.5)).toBeGreaterThan(1.5 * rms(mf, 0, 0.5));
    expect(high(mf)).toBeGreaterThan(high(p));
    expect(high(ff)).toBeGreaterThan(high(mf));
  });
  it('鍵盤の音の大きさ（thump）は、打った直後の音だけを変える', () => {
    const run = (thump: number) => {
        const e = engineOf();
        e.strike(hitOf(84, 2.5, [], { thump }), 1);
        return render(e, FS);
      },
      [a, b] = [run(0), run(2)],
      d = a.map((x, i) => b[i] - x);
    expect(rms(d, 0, 0.05)).toBeGreaterThan(1e-3 * rms(a, 0, 0.05));
    expect(rms(d, 0.5, 1)).toBeLessThan(1e-3 * rms(d, 0, 0.05));
  });

  it('標本化周波数が高くても、48 kHz と同じ音になる', () => {
    const run = (fs: number, key: number) => {
      const r = rigOf('concert', fs),
        e = engineOf(r),
        n = Math.round(fs / FS);
      e.strike(r.strike(blow(key, 2.5, 'all', { thump: 0 })).hit, 1);
      const y = render(e, 0.1 * fs);
      /* 20 kHz より上はほとんどないので、そのまま間引いて比べる */
      return (shift: number) => Float32Array.from({ length: 0.09 * FS }, (_, i) => y[n * i + shift] ?? 0);
    };
    for (const key of [57, 92]) {
      const a = run(FS, key)(0);
      for (const fs of [96000, 192000]) {
        const at = run(fs, key),
          /* 補うフィルタの遅れ（どちらも 128 サンプル）の差の分をずらす。1 サンプルより細かい差は残る */
          late = 128 - (128 * fs) / FS,
          diff = [-2, -1, 0, 1, 2, 3, 4].map((i) => gap(a, at(late + i)));
        expect(Math.min(...diff), `鍵 ${key} ${fs} Hz`).toBeLessThan(0.15);
      }
    }
  });
  /* 打った直後の波形・高い部分音・低い側（low.ts）の音のつなぎ目 */
  describe('約 1 kHz より上の部分音のつなぎ目', () => {
    /** 鍵 key を打って 0.1 秒ぶん鳴らした音の、時刻 t [s] のまわり 2w 秒の、高さ f [Hz] の成分の大きさを返す関数 */
    const tones = (type: 'concert' | 'grand' | 'upright', key: number, fs: number, pedal = false) => {
      const r = rigOf(type, fs),
        e = engineOf(r);
      e.setPedal(pedal);
      e.strike(r.strike(blow(key, 2.5, pedal ? 'all' : [], { thump: 0 })).hit, 1);
      const y = render(e, Math.ceil(fs / 1280) * 128);
      return (f: number, t: number, w: number) => toneAt(y, f, Math.round((t - w) * fs), Math.round((t + w) * fs), fs);
    };
    const pitch = (key: number) => 440 * 2 ** ((key - 69) / 12);
    it('打ってから約 42 ms で波形がモードの和に替わっても、部分音が強くならない', () => {
      /* A3 の第 5 部分音と C#6 の基音。どちらも低い側の境目のすぐ上にある */
      for (const { v: type } of PIANO_TYPES)
        for (const pedal of [false, true])
          for (const [key, n] of [
            [57, 5],
            [85, 1],
          ]) {
            const at = tones(type, key, FS, pedal),
              top = (t: number[]) => Math.max(...t.map((x) => at(n * pitch(key), x, 0.004)));
            expect(
              top([0.04, 0.042, 0.044, 0.046, 0.048]) / top([0.026, 0.03, 0.034, 0.056, 0.06, 0.064]),
              `${type} 鍵 ${key} ペダル ${pedal}`,
            ).toBeLessThan(1.2);
          }
    });
    it('低い側の計算の間引きで折り返した音が残らない', () => {
      /* 48 kHz では毎秒 3000 回、44.1 kHz では約 5500 回計算するので、折り返しがあれば 3000 − f [Hz] の大きさが違う */
      for (const { v: type } of PIANO_TYPES)
        for (const key of [88, 90, 92, 94, 96]) {
          const f = pitch(key),
            [a, b] = [FS, 44100].map((fs) => {
              const at = tones(type, key, fs);
              return at(3000 - f, 0.03, 0.025) / at(f, 0.03, 0.025);
            });
          expect(Math.abs(a - b), `${type} 鍵 ${key}`).toBeLessThan(0.04);
        }
    });
  });
});
