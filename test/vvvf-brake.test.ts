import { describe, expect, it } from 'vitest';
import { Brake, elecGain, elecShare, squealFrom, squealLevel } from '../src/tools/vvvf/brake';
import { CARS, type Car, type Run } from '../src/tools/vvvf/cars';
import { Drive } from '../src/tools/vvvf/drive';
import { Inverter } from '../src/tools/vvvf/inverter';
import { rms } from './helpers/audio';
import { amp, FS, ids } from './vvvf-helpers';

const STEP = 32;
const braking = (v: number, notch = -3): Run => ({ v, a: -3, power: false, brake: true, notch });

/** 速度を保ってブレーキの音だけを作る。左の音の後半を返す */
function hold(c: Car, r: Run, sec = 1): Float32Array {
  const b = new Brake(FS),
    n = Math.floor((sec * FS) / STEP) * STEP,
    x = new Float32Array(n);
  for (let i = 0; i < n; i += STEP) if (b.render(c, r, STEP)) x.set(b.L.subarray(0, STEP), i);
  return x.subarray(n / 2);
}
/** v から手動で走らせ、止まるまでの左の音を返す。change は速度に応じて段を変える */
function run(c: Car, v: number, lever: number, change?: (d: Drive) => void): { x: Float32Array; v: number[] } {
  const d = new Drive(c),
    inv = new Inverter(c, FS),
    x = new Float32Array(FS * 20),
    speed: number[] = [];
  inv.road = false;
  inv.rail = 0;
  inv.equip = false;
  d.resume({ kind: 'hand', v, a: (c.b0 * lever) / 3, power: false, brake: lever < 0, slip: 0, lever, notch: lever }, 0);
  let i = 0;
  for (; i < x.length && d.kind !== 'stop'; i += STEP) {
    d.tick(STEP / FS);
    change?.(d);
    inv.render(d, x, i, STEP);
    speed.push(d.v);
  }
  return { x: x.subarray(0, i), v: speed };
}
/** 50 ms ごとの大きさ */
const levels = (x: Float32Array): number[] =>
  Array.from({ length: Math.floor(x.length / 2400) }, (_, i) => rms(x.subarray(i * 2400, (i + 1) * 2400)));

describe('ブレーキの音', () => {
  it('電気ブレーキは切れる速度の 3 km/h 上から弱まる', () => {
    for (const id of ids) {
      const c = CARS[id];
      if (c.vEnd === 0) expect(elecShare(c, 0.5)).toBe(1);
      else
        for (const [d, want] of [
          [-1, 0],
          [0, 0],
          [1.5, 0.5],
          [3, 1],
          [30, 1],
        ])
          expect(elecShare(c, c.vEnd + d)).toBeCloseTo(want);
    }
  });
  it('鳴きは小さく始まり、遅くなるほど大きくなる。弱いブレーキほど小さく、遅くから鳴る', () => {
    for (const id of ids) {
      const c = CARS[id],
        at = (v: number, f = 1) => squealLevel(c, v, f);
      expect(at(squealFrom(1))).toBe(0);
      expect(at(11.5)).toBeLessThan(at(3) / 5);
      for (let v = 3; v < 12; v += 0.5) expect(at(v)).toBeGreaterThan(at(v + 0.5));
      expect(at(5, 1 / 3)).toBeLessThan(at(5));
      expect(at(5, 1 / 3)).toBeGreaterThan(0);
      expect(at(0)).toBe(0);
      expect(at(5, 0)).toBe(0);
      /* スイッチングの音が切れるときには、もう鳴いている */
      if (c.vEnd) expect(at(c.vEnd, 1 / 3)).toBeGreaterThan(0.1);
    }
    expect(squealFrom(1 / 3)).toBeLessThan(squealFrom(1));
  });
  it('加速ではスイッチングの音を弱めない', () => {
    for (const id of ids) expect(elecGain(CARS[id], { v: 1, a: 1, power: true, brake: false })).toBe(1);
  });
  it.each(ids)('%s: どの段でも、ブレーキを掛けてから止まる直前まで音が途切れない', (id) => {
    const c = CARS[id];
    for (const lever of [-1, -2, -3]) {
      /* 電気ブレーキが弱まり始める少し前から */
      const { x, v } = run(c, (c.vEnd || 2) + 3.5, lever),
        l = levels(x),
        /* 0.4 km/h まで。その先は止まるのに合わせて消える */
        end = Math.floor((v.findIndex((q) => q < 0.4) * STEP) / 2400);
      expect(end).toBeGreaterThan(20);
      expect(Math.min(...l.slice(0, end)), `${lever}`).toBeGreaterThan(c.vEnd ? 0.008 : 0.004);
      for (const q of x) if (!(Math.abs(q) < 1)) expect.fail(`${lever}: 1 を超える値か、数でない値がある`);
    }
  });
  it('止まると消え、惰行と加速では鳴らない', () => {
    const c = CARS.hanshin5500,
      b = new Brake(FS);
    for (let i = 0; i < 1500; i++) b.render(c, braking(2), STEP);
    expect(rms(b.L.subarray(0, STEP))).toBeGreaterThan(1e-3);
    /* 0.1 秒以内に消し終える */
    for (let i = 0; i < 150; i++) b.render(c, braking(0, 0), STEP);
    expect(b.render(c, braking(0, 0), STEP)).toBe(false);
    for (const power of [true, false])
      expect(new Brake(FS).render(c, { v: 2, a: 0, power, brake: false, notch: power ? 3 : 0 }, STEP)).toBe(false);
  });
  it('鳴きは 5 kHz 付近で、12 km/h より速いと鳴らない', () => {
    const c = CARS.hanshin5500,
      band = (x: Float32Array, lo: number, hi: number) => {
        let e = 0;
        for (let f = lo; f <= hi; f += 4) e += amp(x, f) ** 2;
        return Math.sqrt(e);
      },
      slow = hold(c, braking(2)),
      fast = hold(c, braking(10));
    expect(rms(hold(c, braking(12.1), 0.2))).toBe(0);
    expect(band(slow, 4900, 5300)).toBeGreaterThan(band(slow, 3900, 4300) * 10);
    expect(band(fast, 4900, 5300)).toBeGreaterThan(band(fast, 3900, 4300) * 5);
    expect(rms(fast)).toBeLessThan(rms(slow) / 2);
    /* 2 倍音は 14〜24 dB 小さい */
    const h2 = 20 * Math.log10(band(slow, 9800, 10600) / band(slow, 4900, 5300));
    expect(h2).toBeGreaterThan(-24);
    expect(h2).toBeLessThan(-14);
    /* 低い音は足さない */
    expect(band(slow, 100, 1000)).toBeLessThan(band(slow, 4900, 5300) / 100);
  });
  it('加速から惰行へ移っても、前からあるスイッチングの音を変えない', () => {
    const drive = (c: Car) => {
      const inv = new Inverter(c, FS),
        x = new Float32Array(0.4 * FS);
      inv.road = false;
      inv.rail = 0;
      inv.equip = false;
      /* 電気ブレーキが切れる速度より下で、加速から惰行へ移る */
      for (let i = 0; i < x.length; i += STEP)
        inv.render({ v: 3, a: 0, power: i < 0.2 * FS, brake: false, notch: 0 }, x, i, STEP);
      return x;
    };
    /* 最後まで電気ブレーキが切れない車種として動かしても同じ */
    expect(drive(CARS.hankyu8300)).toEqual(drive({ ...CARS.hankyu8300, vEnd: 0 }));
  });
  it('ブレーキで消えたスイッチングの音は、次の加速の最初から元の大きさになる', () => {
    const inv = new Inverter(CARS.hankyu8300, FS),
      x = new Float32Array(STEP),
      play = (r: Run, sec: number) => {
        for (let t = 0; t < sec; t += STEP / FS) inv.render(r, x, 0, STEP);
      };
    play(braking(3), 0.2);
    expect(Reflect.get(inv, 'elecNow')).toBeLessThan(1e-6);
    play({ v: 3, a: 1, power: true, brake: false, notch: 1 }, STEP / FS);
    expect(Reflect.get(inv, 'elecNow')).toBe(1);
  });
  it('ブレーキ中に緊急停止しても、消し終えるまで計算を止めず、次の発車に音が残らない', () => {
    const d = new Drive(CARS.hanshin5500),
      inv = new Inverter(CARS.hanshin5500, FS),
      x = new Float32Array(STEP);
    inv.road = false;
    inv.rail = 0;
    inv.equip = false;
    d.resume({ kind: 'hand', v: 2, a: -3, power: false, brake: true, slip: 0, lever: -3, notch: -3 }, 0);
    for (let i = 0; i < 300; i++) {
      d.tick(STEP / FS);
      inv.render(d, x, 0, STEP);
    }
    expect(rms(x)).toBeGreaterThan(1e-3);
    d.halt();
    expect(inv.idle(d)).toBe(false);
    /* 数 ms かけて下げ、消し終えてから計算を止める */
    inv.render(d, x, 0, STEP);
    expect(rms(x)).toBeGreaterThan(1e-3);
    for (let i = 0; i < 150; i++) inv.render(d, x, 0, STEP);
    expect(rms(x)).toBeLessThan(1e-5);
    expect(inv.idle(d)).toBe(true);
  });
  it('音量の倍率で変わり、0 なら鳴らない', () => {
    const at = (g: number) => {
      const b = new Brake(FS),
        x = new Float32Array(STEP * 1500);
      b.gain = g;
      for (let i = 0; i < x.length; i += STEP)
        if (b.render(CARS.keikyu, braking(2), STEP)) x.set(b.L.subarray(0, STEP), i);
      return rms(x);
    };
    expect(at(0)).toBe(0);
    expect(at(1) / at(0.5)).toBeCloseTo(2, 6);
  });
  it('ブレーキの途中で段を変えても、音がとばない', () => {
    /* 段を変えた瞬間の隣どうしのサンプルの差が、変えないときの最大を大きく超えない */
    const c = CARS.nagoya6000,
      jump = (x: Float32Array) => x.reduce((m, q, i) => (i ? Math.max(m, Math.abs(q - x[i - 1])) : 0), 0),
      base = jump(run(c, 6, -3).x);
    for (const to of [-1, 0, 2]) {
      let done = false;
      const { x } = run(c, 6, -3, (d) => {
        if (!done && d.v < 3) {
          done = true;
          d.hand(to);
        } else if (done && to > 0 && d.v > 4) d.hand(-3);
      });
      expect(jump(x)).toBeLessThan(base * 1.5);
    }
  });
});
