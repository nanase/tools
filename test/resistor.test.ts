import { describe, expect, it } from 'vitest';
import { Demos, ledI, ntc } from '../src/tools/resistor/demos';
import { Inside } from '../src/tools/resistor/inside';
import { Micro } from '../src/tools/resistor/micro';
import { CTH, heat, RATED, RTH, rthOf, settled, spread, squares, TA, TMAX } from '../src/tools/resistor/model';

describe('中を見る', () => {
  it('熱抵抗は資料の 3 製品の値を通る', () => {
    expect(rthOf(6.5, 2.5)).toBeCloseTo(150, 6);
    expect(rthOf(10, 3.9)).toBeCloseTo(75, 6);
    expect(rthOf(16.7, 5.2)).toBeCloseTo(60, 6);
  });
  it('1/4 W は約 159 K/W、時定数は約 14 秒', () => {
    expect(RTH).toBeCloseTo(158.8, 1);
    expect(RTH * CTH).toBeCloseTo(14, 1);
  });
  it.each([
    [5, 150, 51.5],
    [5, 220, 43],
    [5, 1000, 29],
    [10, 150, 130.9],
    [10, 220, 97.2],
    [10, 330, 73.1],
  ])('%d V・%d Ω では %d ℃で落ち着く', (e, r, t) => {
    expect(settled((e * e) / r)).toBeCloseTo(t, 1);
  });
  it('定格 0.25 W で 64.7 ℃になり、最大の設定でも皮膜の上限を超えない', () => {
    expect(settled(RATED)).toBeCloseTo(64.7, 1);
    expect(settled(10 ** 2 / 150)).toBeLessThan(TMAX);
  });
  it('温度の変化は刻みの幅によらない', () => {
    let t = TA;
    for (let i = 0; i < 600; i++) t = heat(t, 0.1136, 1 / 60);
    expect(t).toBeCloseTo(heat(TA, 0.1136, 10), 9);
    expect(t).toBeCloseTo(34.2, 1);
  });
  it.each([150, 220, 330, 470, 1000])('溝の巻き数は %d Ω になるように決まる', (r) => {
    for (const [h, rad] of [
      [88 * 0.86, 24.4],
      [62 * 0.86, 18.4],
    ]) {
      const f = spread(h, rad, 15, r);
      expect(15 * squares(f).all).toBeCloseTo(r, 3);
      expect(f.g).toBeGreaterThan(2.9);
      expect(f.g).toBeLessThan(7.5);
    }
  });
  it('電子は電流と逆の左へ進み、電界が強いほど速い', () => {
    const drift = (d: number): number => {
      const m = new Micro(1146, 232);
      let v = 0;
      for (let i = 0; i < 6000; i++) {
        m.step(1 / 60, d);
        if (i >= 300) v += m.drift;
      }
      return v / 5700;
    };
    const [a, b, c] = [0.25, 0.5, 1].map(drift);
    expect(a).toBeLessThan(-3);
    expect(b).toBeLessThan(a);
    expect(c).toBeLessThan(b);
  });
  it('電流・電力は設定から決まり、settle で落ち着いた温度になる', () => {
    const s = new Inside();
    s.e = 10;
    s.r = 150;
    s.settle();
    expect(s.i).toBeCloseTo(0.0667, 4);
    expect(s.p).toBeCloseTo(0.667, 3);
    expect(s.T).toBeCloseTo(130.9, 1);
    expect(s.hot).toBe(true);
  });
});

describe('回路例', () => {
  const demo = (id: Demos['id'], ops: Partial<Demos['ops']>): Demos => {
    const d = new Demos();
    Object.assign(d.ops, ops);
    d.use(id);
    return d;
  };
  it('LED の電流', () => {
    expect(ledI(150) * 1e3).toBeCloseTo(19.77, 2);
    expect(ledI(330) * 1e3).toBeCloseTo(9.35, 2);
    expect(ledI(1000) * 1e3).toBeCloseTo(3.19, 2);
  });
  it('1.8 kΩ と 3.3 kΩ の分圧は 3.3 V を超えない', () => {
    expect(demo('divide', {}).v).toBeCloseTo(3.235, 3);
    expect(demo('divide', { r1: 1000, r2: 1000 }).v).toBeCloseTo(2.5, 9);
  });
  it.each([
    [1, 0.299],
    [2, 0.595],
    [3, 0.888],
  ])('電球 %d 個の電流を 0.1 Ω で測る', (n, i) => {
    expect(demo('shunt', { n }).i).toBeCloseTo(i, 3);
  });
  it.each([
    [-10, 4.112],
    [0, 3.708],
    [25, 2.5],
    [60, 1.148],
  ])('サーミスタは %d ℃で %d V', (temp, v) => {
    expect((5 * ntc(temp)) / (10e3 + ntc(temp))).toBeCloseTo(v, 3);
    expect(demo('ntc', { temp }).v).toBeCloseTo(v, 3);
  });
  it('プルアップ抵抗があれば、ボタンを離すと 5 V、押すと 0 V', () => {
    const d = demo('pull', {});
    expect(d.v).toBeCloseTo(5, 9);
    d.ops.down = true;
    expect(d.v).toBeCloseTo(0, 9);
  });
});
