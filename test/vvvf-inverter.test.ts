import { describe, expect, it } from 'vitest';
import { CARS, hzPerKmh, modeOf, type Run } from '../src/tools/vvvf/cars';
import { Inverter, tri } from '../src/tools/vvvf/inverter';
import { amp, FS, ids, peak, power, sound } from './vvvf-helpers';

describe('インバータの音', () => {
  it('三角波は振幅 1 で周期 1', () => {
    expect(tri(0)).toBe(0);
    expect(tri(0.25)).toBeCloseTo(1, 12);
    expect(tri(0.75)).toBeCloseTo(-1, 12);
    expect(tri(1.25)).toBeCloseTo(1, 12);
  });
  it('非同期の低速はキャリアの 2 倍付近が主になる', () => {
    /* 5000 系の 3 km/h: 基本波が小さく、キャリア 740 Hz の 2 倍の両脇が強い */
    const x = sound('tokyu5000', { v: 3, a: 3.3, power: true, brake: false }, 0.8),
      p = peak(x, 300, 3200, 4);
    expect(Math.abs(p - 1480)).toBeLessThan(40);
  });
  it('速度が上がっても非同期なら音の中心はキャリアで決まる', () => {
    const a = peak(sound('tokyu5000', power(5), 0.7), 1300, 1660, 4),
      b = peak(sound('tokyu5000', power(12), 0.7), 1300, 1660, 4);
    expect(Math.abs(a - 1480)).toBeLessThan(40);
    expect(Math.abs(b - 1480)).toBeLessThan(40);
  });
  it('同期の成分は基本波の整数倍に並び、速度に比例して高くなる', () => {
    const c = CARS.tokyu9000,
      f1 = hzPerKmh(c) * 18,
      x = sound('tokyu9000', power(18), 0.8);
    /* 同期 15 倍: 主な成分は基本波の 13・17 倍あたり。2 台を重ねているので 1 台目の周波数で測る */
    const onGrid = Math.max(amp(x, f1 * 13), amp(x, f1 * 17)),
      off = Math.max(amp(x, f1 * 13.5), amp(x, f1 * 16.5));
    expect(onGrid).toBeGreaterThan(off * 5);
  });
  it('1 パルスは基本波の 5・7 倍が強く、スイッチの高い音がない', () => {
    const c = CARS.tokyu5000,
      f1 = hzPerKmh(c) * 70,
      x = sound('tokyu5000', power(70), 0.8),
      h5 = amp(x, f1 * 5),
      h7 = amp(x, f1 * 7),
      none = amp(x, f1 * 6.5);
    expect(h5).toBeGreaterThan(none * 5);
    expect(h7).toBeGreaterThan(none * 5);
  });
  it('京急の音階の高さはキャリアの 2 倍で鳴る', () => {
    const c = CARS.keikyu,
      v = 1 / hzPerKmh(c),
      x = sound('keikyu', { v, a: 0, power: true, brake: false }, 0.8),
      /* キャリア 233 Hz: 2・4・6 倍…に並ぶので、いちばん低い音の高さは 466 Hz */
      p = peak(x, 150, 700, 2);
    expect(Math.abs(p - 2 * 233)).toBeLessThan(25);
  });
  it('5000 系の停止直前はキャリア 200 Hz になる', () => {
    expect(modeOf(CARS.tokyu5000, { v: 1, a: -2, power: false, brake: true }).fc).toBe(200);
  });
  it('惰行ではスイッチの音が消え、走行音だけが残る', () => {
    const coast: Run = { v: 60, a: 0, power: false, brake: false },
      rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
    expect(rms(sound('tokyu5000', coast, 0.6))).toBeLessThan(1e-3);
    expect(rms(sound('tokyu5000', coast, 0.6, { road: true }))).toBeGreaterThan(0.01);
  });
  describe('2 つの音源を同時に鳴らす', () => {
    const rmsOf = (x: ArrayLike<number>) => {
      let e = 0;
      for (let i = 0; i < x.length; i++) e += x[i] * x[i];
      return Math.sqrt(e / x.length);
    };
    const motorOnly = (q: number, r: Run): Float32Array => {
      const inv = new Inverter(CARS.tokyu5000, FS);
      inv.road = false;
      inv.rail = 0;
      inv.forceMix = q;
      const n = FS,
        x = new Float32Array(n);
      for (let i = 0; i < n; i += 128) inv.render(r, x, i, Math.min(128, n - i));
      return x;
    };
    it('割合の音は、それぞれの音を重ねたものになる', () => {
      for (const q of [0.25, 0.5, 0.75]) {
        const r = power(50),
          a = motorOnly(0, r),
          b = motorOnly(1, r),
          m = motorOnly(q, r),
          gV = Math.cos((q * Math.PI) / 2),
          gF = Math.sin((q * Math.PI) / 2),
          diff = new Float32Array(m.length);
        for (let i = 0; i < m.length; i++) diff[i] = m[i] - (a[i] * gV + b[i] * gF);
        /* 出力の飽和の分だけ差が残る */
        expect(rmsOf(diff)).toBeLessThan(rmsOf(m) * 0.02);
      }
    });
    it('割合を増やすと、磁力の音が増えて線間電圧の音が減る', () => {
      const r = power(50),
        a = motorOnly(0, r),
        b = motorOnly(1, r),
        share = (x: Float32Array, y: Float32Array) => {
          let d = 0;
          for (let i = 0; i < x.length; i++) d += x[i] * y[i];
          return d / (y.length * rmsOf(y) ** 2);
        },
        lo = motorOnly(0.25, r),
        hi = motorOnly(0.75, r);
      expect(share(hi, b)).toBeGreaterThan(share(lo, b));
      expect(share(hi, a)).toBeLessThan(share(lo, a));
    });
    it('走行中に割合を動かしても破裂音は出ず、指定の割合で止まる', () => {
      const inv = new Inverter(CARS.tokyu5000, FS);
      inv.road = false;
      inv.rail = 0;
      const n = FS * 3,
        L = new Float32Array(n),
        steps = new Map([
          [FS, 0.3],
          [FS + 1280, 0.6],
          [FS + 3840, 0],
          [FS + 6400, 1],
          [FS * 2, 0.5],
        ]);
      for (let i = 0; i < n; i += 128) {
        const q = steps.get(i);
        if (q !== undefined) inv.forceMix = q;
        inv.render(power(40), L, i, Math.min(128, n - i));
      }
      let base = 0,
        p = 0;
      for (let i = FS / 2; i < FS; i++) base = Math.max(base, Math.abs(L[i]));
      for (let i = FS; i < n; i++) p = Math.max(p, Math.abs(L[i]));
      expect(p).toBeLessThan(base * 1.6);
      const tail = L.subarray(n - FS / 2),
        want = motorOnly(0.5, power(40)).subarray(FS / 2);
      expect(rmsOf(tail)).toBeGreaterThan(rmsOf(want) * 0.8);
      expect(rmsOf(tail)).toBeLessThan(rmsOf(want) * 1.2);
    });
  });
  it('どの車種・音源でも発散せず、音の大きさが 2 を超えない', () => {
    for (const id of ids)
      for (const force of [false, true])
        for (const v of [0, 3, 20, 45, 60, 100]) {
          const x = sound(id, power(v), 0.3, { road: true, force, rail: 25 });
          for (const s of x) expect(Math.abs(s)).toBeLessThanOrEqual(2);
          expect(x.every(Number.isFinite)).toBe(true);
        }
  });
  it('44.1 kHz でも同じ周波数で鳴る', () => {
    const inv = new Inverter(CARS.tokyu5000, 44100);
    inv.road = false;
    inv.rail = 0;
    const n = 44100,
      x = new Float32Array(n);
    for (let i = 0; i < n; i += 256) inv.render(power(5), x, i, Math.min(256, n - i));
    let best = 0,
      v = -1;
    for (let f = 1300; f <= 1660; f += 4) {
      let re = 0,
        im = 0;
      for (let i = 8820; i < n; i++) {
        const a = (2 * Math.PI * f * i) / 44100;
        re += x[i] * Math.cos(a);
        im -= x[i] * Math.sin(a);
      }
      const q = Math.hypot(re, im);
      if (q > v) {
        v = q;
        best = f;
      }
    }
    expect(Math.abs(best - 1480)).toBeLessThan(40);
  });
  it('idle は止まって音が消え切ってから真になる', () => {
    const inv = new Inverter(CARS.tokyu5000, FS),
      r: Run = { v: 0, a: 0, power: false, brake: false },
      on: Run = { v: 10, a: 1, power: true, brake: false },
      x = new Float32Array(1024);
    for (let i = 0; i < 20; i++) inv.render(on, x, 0, 1024);
    expect(inv.idle(r)).toBe(false);
    for (let i = 0; i < 20; i++) inv.render(r, x, 0, 1024);
    expect(inv.idle(r)).toBe(true);
  });
  describe('車内の機器の音', () => {
    const rms = (x: Float32Array) => Math.sqrt(x.reduce((e, v) => e + v * v, 0) / x.length);
    const stopped: Run = { v: 0, a: 0, power: false, brake: false };
    /** 止まったまま t 秒鳴らし、最後の 1024 標本の RMS を返す */
    const hold = (inv: Inverter, t: number) => {
      const x = new Float32Array(1024);
      for (let i = 0; i < (t * FS) / 1024; i++) inv.render(stopped, x, 0, 1024);
      return rms(x);
    };
    it('運転を始めたあとは止まっていても鳴り、idle にならない', () => {
      const inv = new Inverter(CARS.tokyu9000, FS);
      inv.awake = true;
      const q = hold(inv, 2);
      /* 電気ブレーキ中の VVVF の音（反響なしで −22〜−27 dB）より 8〜10 dB ほど小さい。反響を含めると 11〜13 dB */
      expect(20 * Math.log10(q)).toBeGreaterThan(-37);
      expect(20 * Math.log10(q)).toBeLessThan(-31);
      expect(inv.idle(stopped)).toBe(false);
    });
    it('緊急停止で 0.2 秒のうちに消え、idle に戻る', () => {
      const inv = new Inverter(CARS.tokyu9000, FS);
      inv.awake = true;
      const q = hold(inv, 2);
      inv.awake = false;
      expect(hold(inv, 0.2)).toBeLessThan(q * 1e-3);
      expect(inv.idle(stopped)).toBe(true);
    });
    it('なしにすると鳴らない', () => {
      const inv = new Inverter(CARS.tokyu9000, FS);
      inv.equip = false;
      inv.awake = true;
      expect(hold(inv, 1)).toBe(0);
      expect(inv.idle(stopped)).toBe(true);
    });
  });
});
