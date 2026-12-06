import { describe, expect, it } from 'vitest';
import { axleOffsets, CARS, type Run, seatAt } from '../src/tools/vvvf/cars';
import { ECHO, MOTOR_MIX, makeIr, makeMotorIr } from '../src/tools/vvvf/echo';
import { Inverter, railLevel } from '../src/tools/vvvf/inverter';
import { amp, FS, power, sound } from './vvvf-helpers';

describe('臨場感', () => {
  const rms = (x: ArrayLike<number>) => {
    let e = 0;
    for (let i = 0; i < x.length; i++) e += x[i] * x[i];
    return Math.sqrt(e / x.length);
  };
  it('編成の全車軸が前から順に、台車ごとに 2 本ずつ並ぶ', () => {
    for (const id of ['tokyu5000', 'tokyu9000', 'keikyu'] as const) {
      const c = CARS[id],
        a = axleOffsets(c);
      expect(a.length).toBe(c.cars * 4);
      for (let i = 1; i < a.length; i++) expect(a[i]).toBeLessThan(a[i - 1]);
      /* 聞く車両の台車は中央をはさんで前後に並ぶ */
      expect(a).toContainEqual(c.bogie / 2 + 1.05);
      expect(a).toContainEqual(-c.bogie / 2 - 1.05);
    }
  });
  it('連結部寄りの席に近い 4 本は、連結部をはさむ 2 つの台車で 2.1・4.1・2.1 m 間隔', () => {
    const c = CARS.tokyu5000,
      seat = seatAt(c, true),
      near = axleOffsets(c)
        .filter((x) => Math.abs(x - seat) < 6)
        .sort((p, q) => q - p);
    expect(near.length).toBe(4);
    const gap = near.slice(1).map((x, i) => near[i] - x);
    expect(gap[0]).toBeCloseTo(2.1, 6);
    expect(gap[1]).toBeCloseTo(4.1, 6);
    expect(gap[2]).toBeCloseTo(2.1, 6);
    /* 京急は車体が短いので、連結部をはさむ台車が近い */
    const k = axleOffsets(CARS.keikyu);
    expect(k[1] - k[2]).toBeCloseTo(CARS.keikyu.bogie - 2.1, 6);
    expect(CARS.keikyu.len - CARS.keikyu.bogie - 2.1).toBeLessThan(gap[1]);
  });
  it('打音の減りは録音の測定に沿う: 20 m 先は近い音より 10〜20 dB 低く、100 m 先でも消え切らない', () => {
    const near = railLevel(1.55),
      db = (d: number) => 20 * Math.log10(railLevel(d) / near);
    expect(db(20)).toBeLessThan(-10);
    expect(db(20)).toBeGreaterThan(-20);
    expect(db(100)).toBeLessThan(db(20));
    expect(db(100)).toBeGreaterThan(-60);
  });
  it('連結部寄りの席は車両の中央よりレールの音が大きい', () => {
    const c: Run = { v: 70, a: 0, power: false, brake: false },
      run = (end: boolean) => {
        const inv = new Inverter(CARS.tokyu5000, FS);
        inv.road = false;
        inv.seatEnd = end;
        const x = new Float32Array(FS * 5);
        for (let i = 0; i < x.length; i += 256) inv.render(c, x, i, Math.min(256, x.length - i));
        return rms(x);
      };
    expect(run(true)).toBeGreaterThan(run(false) * 1.2);
  });
  it('編成が長いほど遠い車両の音が加わる', () => {
    const c: Run = { v: 70, a: 0, power: false, brake: false },
      run = (cars: number) => {
        const inv = new Inverter({ ...CARS.tokyu5000, cars }, FS);
        inv.road = false;
        inv.seatEnd = false;
        const x = new Float32Array(FS * 5);
        for (let i = 0; i < x.length; i += 256) inv.render(c, x, i, Math.min(256, x.length - i));
        return rms(x);
      };
    expect(run(10)).toBeGreaterThan(run(1));
  });
  it('打音は毎回違う雑音で、速いほど大きい', () => {
    const c: Run = { v: 90, a: 0, power: false, brake: false },
      x = sound('tokyu5000', c, 4.2, { rail: 25 }),
      /* 25 m / 25 m/s = 1 秒。同じ打音の繰り返しなら 1 秒ずらした波形がよく似る */
      a = x.subarray(FS, FS * 2),
      b = x.subarray(FS * 2, FS * 3);
    let ab = 0;
    for (let i = 0; i < a.length; i++) ab += a[i] * b[i];
    expect(Math.abs(ab / (a.length * rms(a) * rms(b)))).toBeLessThan(0.2);
    expect(rms(x)).toBeGreaterThan(rms(sound('tokyu5000', { ...c, v: 45 }, 4.2, { rail: 25 })) * 1.5);
  });
  it('打音の中心は 100〜500 Hz で、30 Hz より強い', () => {
    const c: Run = { v: 70, a: 0, power: false, brake: false },
      x = sound('tokyu5000', c, 5, { rail: 25 }),
      band = (from: number, to: number, st: number) => {
        let e = 0,
          n = 0;
        for (let f = from; f <= to; f += st, n++) e += amp(x, f) ** 2;
        return e / n;
      };
    expect(band(120, 500, 20)).toBeGreaterThan(band(20, 40, 5) * 2);
    expect(band(120, 500, 20)).toBeGreaterThan(band(2000, 6000, 200) * 10);
  });
  it('高速では走行音がスイッチの音より大きく、低速では小さい', () => {
    const at = (v: number) => {
      const on = rms(sound('tokyu5000', power(v), 0.6)),
        all = rms(sound('tokyu5000', power(v), 0.6, { road: true })),
        road = Math.sqrt(Math.max(0, all * all - on * on));
      return { on, road };
    };
    const hi = at(75),
      lo = at(10);
    expect(hi.road).toBeGreaterThan(hi.on);
    expect(lo.road).toBeLessThan(lo.on / 3);
  });
  it('継ぎ目の音は速度と間隔で決まる周期で鳴る', () => {
    /* 惰行で走行音なし: 継ぎ目の音だけになる。大きさの自己相関の山が周期になる */
    const c: Run = { v: 90, a: 0, power: false, brake: false },
      x = sound('tokyu5000', c, 6.2, { rail: 25 }),
      env = Array.from({ length: Math.floor(x.length / 480) }, (_, i) => rms(x.subarray(i * 480, (i + 1) * 480)));
    let best = 0,
      lag = 0;
    for (let k = 70; k <= 130; k++) {
      let e = 0;
      for (let i = 0; i + k < env.length; i++) e += env[i] * env[i + k];
      e /= env.length - k;
      if (e > best) {
        best = e;
        lag = k;
      }
    }
    /* 25 m / 25 m/s = 1 秒 */
    expect(Math.abs(lag * 0.01 - 1)).toBeLessThan(0.03);
  });
  it('継ぎ目の音は走行音より大きく聞こえ、低い音が強い', () => {
    const c: Run = { v: 60, a: 0, power: false, brake: false },
      j = sound('tokyu5000', c, 3.2, { rail: 25 }),
      roadOnly = sound('tokyu5000', c, 1.2, { road: true });
    let p = 0;
    for (const v of j) p = Math.max(p, Math.abs(v));
    /* 山の高さが走行音の実効値の 2 倍以上 */
    expect(p).toBeGreaterThan(rms(roadOnly) * 2);
    /* 低い帯（40〜300 Hz）のほうが高い帯（1〜4 kHz）より強い */
    const band = (a: number, b: number, st: number) => {
      let e = 0;
      for (let f = a; f <= b; f += st) e += amp(j, f) ** 2;
      return e / ((b - a) / st);
    };
    expect(band(40, 300, 20)).toBeGreaterThan(band(1000, 4000, 200));
  });
  it('継ぎ目の音はなしにでき、止まっていれば鳴らない', () => {
    const c: Run = { v: 60, a: 0, power: false, brake: false };
    expect(rms(sound('tokyu5000', c, 2, { rail: 0 }))).toBeLessThan(1e-3);
    expect(rms(sound('tokyu5000', c, 2, { rail: 25 }))).toBeGreaterThan(1e-3);
    expect(rms(sound('tokyu5000', { ...c, v: 0 }, 1, { rail: 25 }))).toBeLessThan(1e-3);
  });
  it('ロングレールは定尺レールより継ぎ目が少ない', () => {
    const c: Run = { v: 90, a: 0, power: false, brake: false },
      e = (L: number) => rms(sound('tokyu5000', c, 4, { rail: L }));
    expect(e(200)).toBeLessThan(e(25));
  });
  it('ステレオでは左右が違い、なしでは同じになる', () => {
    const run = (stereo: boolean) => {
      const inv = new Inverter(CARS.tokyu5000, FS);
      inv.stereo = stereo;
      const n = FS,
        L = new Float32Array(n),
        R = new Float32Array(n);
      for (let i = 0; i < n; i += 256) inv.render(power(70), L, i, Math.min(256, n - i), R);
      return { L, R };
    };
    const a = run(true),
      b = run(false);
    let dA = 0,
      dB = 0;
    for (let i = 0; i < FS; i++) {
      dA += Math.abs(a.L[i] - a.R[i]);
      dB += Math.abs(b.L[i] - b.R[i]);
    }
    expect(dA).toBeGreaterThan(100);
    expect(dB).toBe(0);
  });
  it('反響: トンネルは 2 kHz の音も響く', () => {
    const [t] = makeIr('tunnel', FS, false),
      head = t.subarray(Math.floor(0.2 * FS), Math.floor(0.8 * FS));
    expect(amp(head, 2000)).toBeGreaterThan(amp(head, 300) * 0.15);
  });
  it('反響: トンネルは地上より長く、エネルギーは 1 にそろう', () => {
    const [gL] = makeIr('ground', FS, true),
      [tL, tR] = makeIr('tunnel', FS, true),
      [mL, mR] = makeIr('tunnel', FS, false);
    expect(tL.length).toBeGreaterThan(gL.length * 4);
    expect(ECHO.tunnel.wet).toBeGreaterThan(ECHO.ground.wet);
    for (const x of [gL, tL]) expect(rms(x) * Math.sqrt(x.length)).toBeCloseTo(1, 3);
    expect(tL).not.toEqual(tR);
    expect(mL).toBe(mR);
    /* 後ろへ行くほど小さい */
    const part = (x: Float32Array, a: number, b: number) => rms(x.subarray(a * FS, b * FS));
    expect(part(tL, 0.5, 0.6)).toBeLessThan(part(tL, 0.1, 0.2));
    expect(part(tL, 2, 2.1)).toBeLessThan(part(tL, 0.5, 0.6));
    expect(tL.every(Number.isFinite)).toBe(true);
  });
  it('VVVF の反響: エネルギーは 1 で、地上より長くトンネルより短く、左右で違う', () => {
    const [L, R] = makeMotorIr(FS, true),
      [mL, mR] = makeMotorIr(FS, false);
    expect(rms(L) * Math.sqrt(L.length)).toBeCloseTo(1, 3);
    expect(L).not.toEqual(R);
    expect(mL).toBe(mR);
    expect(L.length).toBeLessThan(makeIr('tunnel', FS, false)[0].length);
    expect(L.every(Number.isFinite)).toBe(true);
  });
  it('VVVF の反響: 音の出だしと消え際がなめらかになる', () => {
    /* 低い標本化周波数で直接畳み込む */
    const fs = 8000,
      [ir] = makeMotorIr(fs, false),
      { dry, wet } = MOTOR_MIX.strong,
      N = fs * 2,
      on = fs / 2,
      off = fs,
      x = new Float32Array(N);
    /* 音 1 つだと反響との干渉で大きさが偏るので、いくつか重ねる */
    for (let i = on; i < off; i++)
      for (const f of [470, 790, 1130, 1490, 1870, 2310]) x[i] += Math.sin((2 * Math.PI * f * i) / fs) / 2;
    const y = new Float32Array(N);
    for (let i = on; i < off; i++) {
      for (let k = 0; k < ir.length && i + k < N; k++) y[i + k] += x[i] * ir[k] * wet;
      y[i] += x[i] * dry;
    }
    const part = (ms: number, len: number) => rms(y.subarray(((ms / 1000) * fs) | 0, (((ms + len) / 1000) * fs) | 0)),
      steady = part(800, 150);
    /* 鳴り始めの 5 ms は定常より小さい */
    expect(part(500, 5)).toBeLessThan(steady * 0.8);
    /* 消えて 30〜50 ms 後もはっきり残り、500 ms 後にはほぼ消える */
    expect(part(1030, 20)).toBeGreaterThan(steady * 0.2);
    expect(part(1500, 50)).toBeLessThan(steady * 0.02);
  });
  it('VVVF の音だけの出力は走行音とレールの音を含まず、直接音の倍率で本体だけが変わる', () => {
    const run = (dry: number, r: Run) => {
      const inv = new Inverter(CARS.tokyu5000, FS);
      inv.motorDry = dry;
      const n = FS,
        L = new Float32Array(n),
        R = new Float32Array(n),
        mL = new Float32Array(n),
        mR = new Float32Array(n);
      for (let i = 0; i < n; i += 256) {
        const m = Math.min(256, n - i);
        inv.render(r, L, i, m, R, mL, mR);
      }
      const tail = (x: Float32Array) => rms(x.subarray(0.5 * FS));
      return { main: tail(L), motor: tail(mL), motorR: tail(mR) };
    };
    const coast = run(1, { v: 60, a: 0, power: false, brake: false });
    expect(coast.main).toBeGreaterThan(0.01);
    expect(coast.motor).toBeLessThan(1e-3);
    const hi = run(1, power(30)),
      lo = run(0.5, power(30));
    expect(hi.motor).toBeGreaterThan(0.05);
    expect(lo.motor).toBeCloseTo(hi.motor, 6);
    expect(lo.motorR).toBeCloseTo(hi.motorR, 6);
    expect(lo.main).toBeLessThan(hi.main);
  });
  it('走行音の音量の倍率で走行音だけが変わる', () => {
    const c: Run = { v: 60, a: 0, power: false, brake: false },
      run = (lv: number) => {
        const inv = new Inverter(CARS.tokyu5000, FS);
        inv.roadLevel = lv;
        inv.rail = 0;
        const n = FS,
          x = new Float32Array(n);
        for (let i = 0; i < n; i += 256) inv.render(c, x, i, Math.min(256, n - i));
        return rms(x.subarray(4800));
      };
    expect(run(1) / run(0.5)).toBeGreaterThan(1.7);
    expect(run(1) / run(0.5)).toBeLessThan(2.1);
  });
  it('トンネルでは走行音が大きくなる', () => {
    const run = (tunnel: boolean) => {
      const inv = new Inverter(CARS.tokyu5000, FS);
      inv.tunnel = tunnel;
      inv.rail = 0;
      const n = FS,
        x = new Float32Array(n),
        c: Run = { v: 60, a: 0, power: false, brake: false };
      for (let i = 0; i < n; i += 256) inv.render(c, x, i, Math.min(256, n - i));
      return rms(x);
    };
    expect(run(true) / run(false)).toBeGreaterThan(1.2);
  });
  it('hush で鳴っている継ぎ目の音が消える', () => {
    const inv = new Inverter(CARS.tokyu5000, FS),
      c: Run = { v: 90, a: 0, power: false, brake: false },
      s0: Run = { v: 0, a: 0, power: false, brake: false },
      x = new Float32Array(1024);
    inv.road = false;
    inv.rail = 25;
    /* 踏むまで走らせる */
    let hit = false;
    for (let i = 0; i < 200 && !hit; i++) {
      inv.render(c, x, 0, 1024);
      hit = rms(x) > 1e-3;
    }
    expect(hit).toBe(true);
    inv.hush();
    /* 遅れて届くはずの遠い音も残らない */
    for (let i = 0; i < 40; i++) {
      inv.render(s0, x, 0, 1024);
      expect(rms(x)).toBeLessThan(1e-4);
    }
  });
});
