import { describe, expect, it } from 'vitest';
import { CARS, gateOn, hzPerKmh, modeOf, pick, V_MAX } from '../src/tools/vvvf/cars';
import { coastDecel, Drive, NOTCH_STEP, V_TOP } from '../src/tools/vvvf/drive';
import { ids, power, timeUntil } from './vvvf-helpers';

describe('モードの表', () => {
  it('どの車種も基本波の小さい順に並び、0 Hz から始まって 1 パルスで終わる', () => {
    for (const id of ids)
      for (const tab of [CARS[id].acc, CARS[id].brk]) {
        expect(tab[0].f).toBe(0);
        for (let i = 1; i < tab.length; i++) expect(tab[i].f).toBeGreaterThan(tab[i - 1].f);
        const last = tab[tab.length - 1];
        expect(last.sync && last.n).toBe(1);
      }
  });
  it('同期のキャリアは基本波のちょうど整数倍、非同期は基本波によらない', () => {
    const c = CARS.tokyu9000;
    for (const f of [8, 20, 30, 40]) {
      const p = pick(c.acc, f);
      expect(p.s.sync).toBe(true);
      expect(p.fc / f).toBe(p.s.sync ? p.s.n : 0);
    }
    expect(pick(CARS.tokyu5000.acc, 5).fc).toBe(740);
    expect(pick(CARS.tokyu5000.acc, 15).fc).toBe(740);
  });
  it('5000 系は 3 パルスを挟んで 1 パルスへ移る', () => {
    const t = CARS.tokyu5000.acc;
    expect(pick(t, 50).s.sync).toBe(false);
    const p3 = pick(t, 57).s,
      p1 = pick(t, 70).s;
    expect(p3.sync && p3.n).toBe(3);
    expect(p1.sync && p1.n).toBe(1);
  });
  it('歯車比は公表の値', () => {
    expect(CARS.tokyu5000.gear).toBeCloseTo(6.21, 2);
    expect(CARS.tokyu9000.gear).toBeCloseTo(6.07, 2);
    expect(CARS.keikyu.gear).toBeCloseTo(5.93, 2);
    expect(CARS.e233.gear).toBeCloseTo(6.06, 2);
    expect(CARS.jrw207.gear).toBeCloseTo(7.07, 2);
    expect(CARS.hankyu8300.gear).toBeCloseTo(5.25, 2);
    expect(CARS.hanshin5500.gear).toBeCloseTo(7.07, 2);
    expect(CARS.nagoya6000.gear).toBeCloseTo(6.19, 2);
  });
  it('車種ごとの違い: E233 系は発車から一定のキャリア、名古屋の 6000 形は発車から同期', () => {
    expect(pick(CARS.e233.acc, 5).fc).toBe(750);
    expect(pick(CARS.e233.acc, 40).fc).toBe(750);
    expect(pick(CARS.nagoya6000.acc, 2).s.sync).toBe(true);
    expect(pick(CARS.hankyu8300.acc, 5).fc).toBe(180);
    expect(pick(CARS.hanshin5500.acc, 20).fc).toBe(400);
  });
  it('電気ブレーキの切れる速度はブレーキの表の最初のモードに合う', () => {
    /* 推定値の表で電気ブレーキが始まる基本波 [Hz]。速度に直すと vEnd の近く */
    const from = { jrw207: 8, hankyu8300: 7, hanshin5500: 6, nagoya6000: 9.4 } as const;
    for (const [id, f] of Object.entries(from) as [keyof typeof from, number][])
      expect(Math.abs(f / hzPerKmh(CARS[id]) - CARS[id].vEnd)).toBeLessThan(1);
  });
  it('京急のキャリアはファソラシドレミファソに近い', () => {
    const notes = [175, 196, 223, 233, 262, 294, 311, 350, 400];
    const scale = [174.6, 196, 220, 233.1, 261.6, 293.7, 311.1, 349.2, 392];
    notes.forEach((f, i) => {
      expect(Math.abs(1200 * Math.log2(f / scale[i]))).toBeLessThan(40);
    });
    expect(pick(CARS.keikyu.acc, 1.3).fc).toBe(262);
  });
});

describe('モードの判定', () => {
  it('惰行とブレーキの終わりではスイッチが止まる', () => {
    const c = CARS.keikyu;
    expect(gateOn(c, { v: 50, a: 0, power: false, brake: false })).toBe(false);
    expect(gateOn(c, { v: 50, a: -3, power: false, brake: true })).toBe(true);
    expect(gateOn(c, { v: 5, a: -3, power: false, brake: true })).toBe(false);
    /* 5000 系は止まるまで電気ブレーキが効く */
    expect(gateOn(CARS.tokyu5000, { v: 0.5, a: -1, power: false, brake: true })).toBe(true);
  });
  it('基本波の周波数は速度に比例する', () => {
    const c = CARS.tokyu5000,
      a = modeOf(c, power(40)),
      b = modeOf(c, power(80));
    expect(b.f1 / a.f1).toBeCloseTo(2, 6);
    expect(hzPerKmh(c)).toBeGreaterThan(1.2);
    expect(hzPerKmh(c)).toBeLessThan(1.35);
  });
});

describe('運転', () => {
  it('自動: 発車して上の速度まで加速し、惰行してブレーキで止まる', () => {
    for (const id of ids) {
      const d = new Drive(CARS[id]);
      d.auto();
      expect(timeUntil(d, (x) => x.v >= V_TOP)).toBeLessThan(60);
      const coast = timeUntil(d, (x) => !x.power && x.a <= 0.001);
      expect(coast).toBeLessThan(10);
      expect(timeUntil(d, (x) => x.brake)).toBeLessThan(4);
      expect(timeUntil(d, (x) => x.kind === 'stop')).toBeLessThan(60);
      expect(d.v).toBe(0);
      expect(d.power || d.brake).toBe(false);
    }
  });
  it('自動: 走行中に入れると今の速度から続ける', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.v >= 30);
    const v0 = d.v;
    d.auto();
    d.tick(0.01);
    expect(Math.abs(d.v - v0)).toBeLessThan(0.1);
    expect(d.power).toBe(true);
  });
  it('京急の音階は加速を入れてすぐ上がり始め、約 1.1 秒で上がり切り、最後の音が 3 秒以上続く', () => {
    const c = CARS.keikyu,
      d = new Drive(c);
    d.auto();
    expect(timeUntil(d, (x) => modeOf(c, x).fc > 175)).toBeLessThan(0.25);
    expect(d.v).toBeLessThan(0.2);
    const d2 = new Drive(c);
    d2.auto();
    const t = timeUntil(d2, (x) => modeOf(c, x).fc >= 400);
    expect(t).toBeGreaterThan(0.9);
    expect(t).toBeLessThan(1.35);
    /* 上がり切った時点でも、ほとんど走っていない */
    expect(d2.v).toBeLessThan(1.5);
    expect(timeUntil(d2, (x) => modeOf(c, x).sync)).toBeGreaterThan(3);
  });
  it('京急の音階は自動運転で等間隔に上がる', () => {
    const c = CARS.keikyu,
      d = new Drive(c),
      dt = 1 / 750,
      at: number[] = [];
    let last = modeOf(c, { ...d, power: true }).fc;
    d.auto();
    for (let t = 0; t < 1.5; t += dt) {
      d.tick(dt);
      const f = modeOf(c, d).fc;
      if (f !== last) at.push(t);
      last = f;
    }
    expect(at.length).toBe(8);
    for (let i = 0; i < at.length; i++) expect(Math.abs(at[i] - 0.14 * (i + 1))).toBeLessThan(0.012);
  });
  it('加速のすべりは段に比例し、やめるとすぐ消える', () => {
    const c = CARS.keikyu,
      d = new Drive(c);
    d.hand(1);
    for (let i = 0; i < 300; i++) d.tick(0.01);
    expect(d.slip).toBeCloseTo(2.6 / 3, 3);
    d.hand(3);
    for (let i = 0; i < 300; i++) d.tick(0.01);
    expect(d.slip).toBeCloseTo(2.6, 3);
    d.hand(0);
    for (let i = 0; i < 60; i++) d.tick(0.01);
    expect(d.slip).toBe(0);
    d.halt();
    expect(d.slip).toBe(0);
  });
  /** 今の段が変わる時刻と段を記録する */
  function notchLog(d: Drive, sec: number): [number, number][] {
    const dt = 1 / 750,
      log: [number, number][] = [];
    let last = d.notch;
    for (let t = 0; t < sec; t += dt) {
      d.tick(dt);
      if (d.notch !== last) log.push([t, d.notch]);
      last = d.notch;
    }
    return log;
  }
  it('マスコン: 加速 3 を押すと 1→2→3 と一定の間隔で入る', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    const log = notchLog(d, 1);
    expect(log.map(([, n]) => n)).toEqual([1, 2, 3]);
    expect(log[0][0]).toBeLessThan(0.01);
    expect(log[1][0] - log[0][0]).toBeCloseTo(NOTCH_STEP, 2);
    expect(log[2][0] - log[1][0]).toBeCloseTo(NOTCH_STEP, 2);
  });
  it('マスコン: ブレーキから加速へは惰行を通る', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.v >= 30);
    d.hand(-2);
    expect(notchLog(d, 1).map(([, n]) => n)).toEqual([2, 1, 0, -1, -2]);
    d.hand(1);
    expect(notchLog(d, 1).map(([, n]) => n)).toEqual([-1, 0, 1]);
  });
  it('マスコン: 途中の段では力も途中で、惰行の段ではスイッチが止まる', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.v >= 30);
    d.hand(-3);
    d.tick(1 / 750);
    expect(d.notch).toBe(2);
    expect(d.power).toBe(true);
    expect(d.brake).toBe(false);
    timeUntil(d, (x) => x.notch === 0, 1);
    expect(d.power || d.brake).toBe(false);
    timeUntil(d, (x) => x.notch === -1, 1);
    expect(d.brake).toBe(true);
  });
  it('マスコン: 動いている途中に別の段を押すと、そこから向きを変える', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.notch === 2, 1);
    d.hand(1);
    expect(notchLog(d, 1).map(([, n]) => n)).toEqual([1]);
  });
  it('マスコン: 自動でも段を踏み、加速・惰行・ブレーキの順に進む', () => {
    const d = new Drive(CARS.tokyu5000);
    d.auto();
    timeUntil(d, (x) => x.notch === 3, 1);
    timeUntil(d, (x) => x.v >= V_TOP);
    const seen = notchLog(d, 8).map(([, n]) => n);
    expect(seen.slice(0, 6)).toEqual([2, 1, 0, -1, -2, -3]);
  });
  it('マスコン: 緊急停止で段が 0 に戻る', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.notch === 3, 1);
    d.halt();
    expect(d.notch).toBe(0);
    expect(d.lever).toBe(0);
  });
  it('惰行: 少しずつ減速し、速いほど減速が大きい', () => {
    expect(coastDecel(80)).toBeGreaterThan(coastDecel(40));
    expect(coastDecel(0)).toBeGreaterThan(0);
    expect(coastDecel(110)).toBeLessThan(0.5);
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.v >= 80);
    d.hand(0);
    /* 加速度が抜けるまで待つ */
    timeUntil(d, (x) => x.a < 0, 3);
    const v0 = d.v;
    for (let i = 0; i < 1000; i++) d.tick(0.01);
    expect(d.a).toBeCloseTo(-coastDecel(d.v), 2);
    /* 10 秒で 1〜3 km/h ほど落ちる */
    expect(v0 - d.v).toBeGreaterThan(1);
    expect(v0 - d.v).toBeLessThan(3);
  });
  it('惰行: いずれ止まり、止まると停止になる', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.v >= 5);
    d.hand(0);
    expect(timeUntil(d, (x) => x.kind === 'stop', 120)).toBeLessThan(120);
    expect(d.v).toBe(0);
  });
  it('緊急停止: どの状態からでもすぐ 0 km/h になる', () => {
    const d = new Drive(CARS.tokyu5000);
    d.auto();
    timeUntil(d, (x) => x.v >= 50);
    d.halt();
    expect(d.v).toBe(0);
    expect(d.a).toBe(0);
    expect(d.kind).toBe('stop');
    d.tick(1);
    expect(d.v).toBe(0);
  });
  it('手動: 加速は上限の速度で止まり、ブレーキで止まりきると停止になる', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(3);
    timeUntil(d, (x) => x.v >= V_MAX);
    for (let i = 0; i < 1000; i++) d.tick(0.01);
    expect(d.v).toBeLessThanOrEqual(V_MAX);
    d.hand(-3);
    expect(timeUntil(d, (x) => x.kind === 'stop')).toBeLessThan(80);
    expect(d.v).toBe(0);
  });
  it('手動: 止まっている間に惰行かブレーキを押しても動かない', () => {
    const d = new Drive(CARS.tokyu5000);
    d.hand(0);
    expect(d.kind).toBe('stop');
    d.hand(-2);
    expect(d.kind).toBe('stop');
    expect(d.v).toBe(0);
  });
  it('手動: ブレーキで速度が下がる。加速から切り替えても 1 秒あまりで下がり始める', () => {
    const d = new Drive(CARS.tokyu9000);
    d.hand(3);
    timeUntil(d, (x) => x.v >= 40);
    d.hand(-3);
    expect(timeUntil(d, (x) => x.a < 0, 2)).toBeLessThan(1.5);
    const v = d.v;
    for (let i = 0; i < 100; i++) d.tick(0.01);
    expect(d.v).toBeLessThan(v);
  });
});
