import { describe, expect, it } from 'vitest';
import { firGain, lowFilters, lowpass, minimumPhase } from '../src/lib/acoustics/piano/board';
import { LEAD_S, parseBoard, splineWeights } from '../src/lib/acoustics/piano/board-data';
import { decimation } from '../src/lib/acoustics/piano/low';
import { bridgeAdmittance } from '../src/lib/acoustics/piano/model';
import { SendFilter, sendSpec } from '../src/lib/acoustics/piano/send';
import { KEYS, PIANO_TYPES } from '../src/lib/acoustics/piano/strings';
import { ifft, plan } from '../src/lib/dsp/fft';
import { FS } from './helpers/audio';
import { boardBuf, soundOf } from './piano-helpers';

const finite = (y: ArrayLike<number>) => Array.from(y).every(Number.isFinite);
const TYPES = PIANO_TYPES.map((t) => t.v);

describe('響板の表', () => {
  it('どのピアノの表も、88 鍵ぶんの有限の値を持ち、モードは低い順に並ぶ', () => {
    for (const type of TYPES) {
      const d = soundOf(type, FS).d;
      expect(d.n, type).toBeGreaterThan(100);
      expect(d.f.length).toBe(d.n);
      for (let m = 1; m < d.n; m++) expect(d.f[m]).toBeGreaterThanOrEqual(d.f[m - 1]);
      /* 最も低いモードは 1〜2 オクターブめ。損失係数は 0 と 1 の間 */
      expect(d.f[0]).toBeGreaterThan(30);
      expect(d.f[0]).toBeLessThan(120);
      expect(d.eta.every((x) => x > 0 && x < 1)).toBe(true);
      for (const rows of [d.pb, d.pe]) {
        expect(rows.length).toBe(KEYS);
        for (const r of rows) {
          expect(r.length).toBe(d.n);
          expect(finite(r)).toBe(true);
          expect(r.some((x) => x !== 0)).toBe(true);
        }
      }
      for (const r of [...d.rad, d.pu, d.rest.mix, d.rest.fir]) expect(finite(r)).toBe(true);
      expect(d.rest.mix.length).toBe(KEYS * d.rest.n);
      expect(d.rest.fir.length).toBe(2 * d.rest.n * d.rest.len);
      expect([d.h0, d.h1, d.h2].map((w) => w.rows.length)).toEqual([KEYS, KEYS, 1]);
      for (const w of [d.h0, d.h1, d.h2])
        for (const r of w.rows) {
          expect(r.length).toBe(2 * w.len);
          expect(finite(r)).toBe(true);
        }
      expect(d.send.f.length).toBe(d.send.db.length);
      expect(d.bal.t.length).toBe(d.bal.k.length);
      for (const r of d.bal.t) expect(r.length).toBe(d.bal.f.length);
      expect(d.tb).toBeGreaterThan(0);
      expect(d.t0).toBeGreaterThanOrEqual(0);
    }
  });
  it('応答の波形は、時刻 0 より前ではほとんど 0', () => {
    for (const type of TYPES) {
      const { h0 } = soundOf(type, FS).d,
        /* 時刻 0 の 1 ms 前まで */
        end = Math.floor((LEAD_S - 1e-3) * h0.fs);
      for (const r of h0.rows) {
        const top = r.reduce((a, x) => Math.max(a, Math.abs(x)), 0);
        for (let i = 0; i < 2 * end; i++) expect(Math.abs(r[i])).toBeLessThan(0.02 * top);
      }
    }
  });

  /** ヘッダの文字を、同じ長さの別の文字に替えた表 */
  const patched = (from: string, to: string): ArrayBuffer => {
    const b = new Uint8Array(boardBuf('concert')),
      n = new DataView(b.buffer).getUint32(0, true),
      h = new TextDecoder().decode(b.subarray(4, 4 + n)),
      s = h.replace(from, to);
    if (s === h || s.length !== h.length) throw new Error(`置き換えられない: ${from}`);
    b.set(new TextEncoder().encode(s), 4);
    return b.buffer;
  };
  it('壊れた表は断る: 空・途中で切れた・中身が違う・足りない値がある・鍵の数が違う', () => {
    const all = boardBuf('concert');
    expect(() => parseBoard(new ArrayBuffer(0))).toThrow();
    expect(() => parseBoard(all.slice(0, 100))).toThrow();
    expect(() => parseBoard(all.slice(0, all.byteLength - 1000))).toThrow();
    expect(() => parseBoard(new TextEncoder().encode('<!doctype html><title>404</title>').buffer)).toThrow();
    expect(() => parseBoard(patched('["pb"', '["qb"'))).toThrow('pb');
    expect(() => parseBoard(patched('["fir.s"', '["fir.t"'))).toThrow('fir.s');
    const last = /"pb":(\[\[.*?\]\])/.exec(new TextDecoder().decode(new Uint8Array(all, 4, 8000)))?.[1] ?? '';
    expect(() =>
      parseBoard(
        patched(
          last,
          last.replace(/\d(\]\])$/, (_, t) => `1${t}`),
        ),
      ),
    ).toThrow();
  });
  it('鍵の間を補うスプラインは、節点の値を通り、3 次式を正しく戻す', () => {
    const xs = [0, 3, 7, 12, 20],
      f = (x: number) => 2 - 0.3 * x + 0.05 * x * x - 0.002 * x ** 3,
      w = splineWeights(xs, 0, 20);
    expect(w.length).toBe(21);
    w.forEach((r, x) => {
      expect(r.reduce((a, g, j) => a + g * f(xs[j]), 0)).toBeCloseTo(f(x), 9);
    });
    xs.forEach((x, j) => {
      w[x].forEach((g, i) => {
        expect(g).toBeCloseTo(+(i === j), 9);
      });
    });
  });
});

describe('響板の計算', () => {
  it('駒の駆動点のアドミタンスの実部は正で、鍵を入れ替えても同じ', () => {
    for (const type of TYPES) {
      const d = soundOf(type, FS).d;
      for (const k of [0, 20, 39, 60, 87])
        for (const f of [30, 100, 440, 2000, 8000]) {
          const w = 2 * Math.PI * f;
          expect(bridgeAdmittance(d, k, k, w)[0]).toBeGreaterThan(0);
          expect(bridgeAdmittance(d, k, 39, w)).toEqual(bridgeAdmittance(d, 39, k, w));
        }
    }
  });
  it('目盛りの表から補った応答は、じかに計算した値とほぼ同じ（1〜2.5 kHz の 9 割で差が 5 % 以内）', () => {
    for (const type of ['concert', 'grand'] as const) {
      const B = soundOf(type, FS),
        a = new Float64Array(4),
        b = new Float64Array(4),
        err: number[] = [];
      for (const k of [5, 39, 70])
        for (let i = 0; i < 40; i++) {
          const w = 2 * Math.PI * 1050 * (2500 / 1050) ** (i / 39);
          B.exact(k, w, 3, a);
          B.at(k, w, 3, b, 0);
          err.push(Math.hypot(...a.map((x, c) => x - b[c])) / Math.hypot(...a));
        }
      err.sort((x, y) => x - y);
      expect(err[Math.floor(0.9 * err.length)]).toBeLessThan(0.05);
    }
  });
  it('1 度計算した応答は、覚えておいたものを返す', () => {
    const B = soundOf('concert', FS);
    expect(B.early(39)).toBe(B.early(39));
    expect(B.gain(39)).toBe(B.gain(39));
    expect(B.thump()).toBe(B.thump());
  });
});

describe('フィルタ', () => {
  it('窓を掛けた低域通過は、左右対称で、低い周波数を変えず、遮断周波数より上を落とす', () => {
    const h = lowpass(40, 0.1, 7.6),
      g = (f: number) => Math.abs(firGain(h, 2 * Math.PI * f));
    expect(h.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    for (let i = 0; i < h.length; i++) expect(h[i]).toBeCloseTo(h[h.length - 1 - i], 15);
    expect(g(0.05)).toBeCloseTo(1, 3);
    expect(g(0.1)).toBeCloseTo(0.5, 2);
    for (let f = 0.17; f <= 0.5; f += 0.01) expect(g(f)).toBeLessThan(1e-3);
  });
  it('低い側の計算は 1 秒に 2900 回以上で、間隔は 2 の累乗', () => {
    for (const fs of [8000, 32000, 44100, 48000, 96000, 192000]) {
      const d = decimation(fs);
      expect(Math.log2(d) % 1).toBe(0);
      expect(fs / d).toBeGreaterThanOrEqual(2900);
      expect(lowFilters(fs).dec).toBe(d);
    }
  });
  it('最小位相のフィルタは、決めた大きさになり、時刻 0 より前に応答しない', () => {
    const p = plan(4096),
      db = (i: number) => 6 * Math.cos((2 * Math.PI * i) / 1500) - (6 * i) / 2048;
    minimumPhase(p, db);
    for (const i of [0, 100, 777, 2048]) expect(20 * Math.log10(Math.hypot(p.re[i], p.im[i]))).toBeCloseTo(db(i), 6);
    ifft(p);
    const part = (a: number, b: number) => p.re.subarray(a, b).reduce((s, x) => s + x * x, 0);
    expect(part(2048, 4096)).toBeLessThan(1e-6 * part(0, 2048));
  });
  it('部屋の響きへ送る音のフィルタは、表の大きさになり、遅れは SendFilter.lag サンプル', () => {
    const { send } = soundOf('concert', FS).d;
    for (const fs of [48000, 32000]) {
      const F = new SendFilter(sendSpec(send, fs)),
        n = 128 * 200,
        y = new Float64Array(n);
      y[0] = 1;
      for (let i = 0; i < n; i += 128) F.run(y.subarray(i, i + 128));
      for (let i = 0; i < SendFilter.lag - 96; i++) expect(Math.abs(y[i])).toBeLessThan(1e-3);
      const at = y.reduce((a, x, i) => (Math.abs(x) > Math.abs(y[a]) ? i : a), 0);
      expect(at).toBe(SendFilter.lag);
      /* 目盛りの 1/3 オクターブの平均で比べる（表は細かい山と谷を持ち、フィルタの長さではならされる） */
      for (const c of [125, 250, 500, 1000, 4000]) {
        const fsIn = Array.from({ length: 12 }, (_, i) => c * 2 ** ((i - 5.5) / 36)),
          got = fsIn.reduce((a, f) => {
            let r = 0,
              q = 0;
            for (let t = 0; t < n; t++) {
              r += y[t] * Math.cos((2 * Math.PI * f * t) / fs);
              q -= y[t] * Math.sin((2 * Math.PI * f * t) / fs);
            }
            return a + r * r + q * q;
          }, 0),
          want = fsIn.reduce((a, f) => {
            const i = send.f.findIndex((x) => x > f),
              db = i < 0 ? send.db[send.db.length - 1] : send.db[i];
            return a + 10 ** (db / 10);
          }, 0);
        expect(Math.abs(10 * Math.log10(got / want)), `${c} Hz`).toBeLessThan(1.5);
      }
    }
  });
});

describe('表の波形の標本化し直し', () => {
  it('48 kHz と 32 kHz で、時刻も形もそろう（大きさは、力 1 サンプルの長さに比例する）', () => {
    /** 鍵 k の打った直後の応答（左）と、時刻 0 の位置 */
    const early = (k: number, fs: number) => {
      const B = soundOf('concert', fs),
        [high, low] = B.early(k),
        p = plan(high.re.length);
      p.re.set(high.re.map((x, i) => x + low.re[i]));
      p.im.set(high.im.map((x, i) => x + low.im[i]));
      ifft(p);
      return { y: p.re.slice(), at: B.filters.half };
    };
    for (const k of [9, 39, 75]) {
      const a = early(k, 48000),
        b = early(k, 32000);
      let ab = 0,
        aa = 0,
        bb = 0;
      for (let j = 0; j < 600; j++) {
        const x = a.y[a.at + 3 * j],
          y = b.y[b.at + 2 * j];
        ab += x * y;
        aa += x * x;
        bb += y * y;
      }
      expect(ab / Math.sqrt(aa * bb)).toBeGreaterThan(0.98);
      expect(Math.sqrt(aa / bb)).toBeCloseTo(32 / 48, 1);
    }
  });
});
