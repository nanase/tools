import { describe, expect, it } from 'vitest';
import { CARS } from '../src/tools/vvvf/cars';
import { Drive, type DriveNow, V_TOP } from '../src/tools/vvvf/drive';
import { ASYNC, COAST, planFrom, planFromStop, REC_CAP, REC_DT, STOP, Track } from '../src/tools/vvvf/record';
import { ids } from './vvvf-helpers';

const car = CARS.tokyu5000,
  idle: DriveNow = { v: 0, a: 0, power: false, brake: false, slip: 0, kind: 'stop', lever: 0, notch: 0 };

/** 運転と記録を同じ刻みで進める。at の時刻 [s] に f を呼ぶ */
function ride(sec: number, start: (d: Drive) => void, at = Number.POSITIVE_INFINITY, f?: (d: Drive) => void) {
  const d = new Drive(car),
    t = new Track();
  t.step(d, d.car, 0);
  start(d);
  for (let i = 0; i < sec / REC_DT; i++) {
    if (i === Math.round(at / REC_DT)) f?.(d);
    for (let k = 0; k < 4; k++) d.tick(REC_DT / 4);
    t.step(d, d.car, REC_DT);
  }
  return { d, t };
}

describe('自動運転の予定', () => {
  it('どの車種も、発車から惰行をはさんで止まるまでが記録の長さに収まる', () => {
    for (const id of ids) {
      const p = planFromStop(CARS[id]);
      expect(p.length).toBeLessThan(REC_CAP);
      expect(p.some((q) => q.m === COAST)).toBe(true);
      expect(p.at(-1)?.v).toBe(0);
      expect(p.at(-1)?.m).toBe(STOP);
      expect(Math.max(...p.map((q) => q.v))).toBeGreaterThanOrEqual(V_TOP);
    }
  });
  it('途中の状態から続けた予定は、そのまま走った先と同じ', () => {
    const d = new Drive(car);
    d.auto();
    const all = planFromStop(car),
      /* 加速中とブレーキ中 */
      cuts = [400, all.length - 150];
    for (let i = 0; i < all.length; i++) {
      if (cuts.includes(i)) {
        const p = planFrom(car, d, 0, false);
        expect(Math.abs(p.length - (all.length - i))).toBeLessThan(5);
        for (const j of [0, 50, 100]) expect(p[j].v).toBeCloseTo(all[i + j].v, 1);
      }
      for (let k = 0; k < 4; k++) d.tick(REC_DT / 4);
    }
  });
  it('惰行から「自動」を押した直後は、惰行ではなく加速から始まる', () => {
    const s: DriveNow = { ...idle, v: 40, kind: 'auto' };
    expect(planFrom(car, s, 0, true)[100].v).toBeGreaterThan(45);
    expect(planFrom(car, s, 0, false)[100].v).toBeLessThan(40);
  });
});

describe('走行の記録', () => {
  it('走る前は発車からの予定だけを出す', () => {
    const t = new Track();
    t.step(idle, car, 0);
    expect(t.pts).toHaveLength(0);
    expect(t.plan.length).toBeGreaterThan(500);
  });
  it('自動の間は予定が続き、手動にすると消える', () => {
    const auto = ride(5, (d) => d.auto()).t;
    expect(auto.pts).toHaveLength(125);
    expect(auto.plan.length).toBeGreaterThan(auto.pts.length);
    expect(auto.pts.some((p) => p.m === ASYNC)).toBe(true);
    const hand = ride(
      5,
      (d) => d.auto(),
      3,
      (d) => d.hand(0),
    ).t;
    expect(hand.plan).toHaveLength(0);
  });
  it('止まるまで走ると、記録は残り、緊急停止の印は付かない', () => {
    const { t, d } = ride(100, (d) => d.auto());
    expect(d.kind).toBe('stop');
    expect(t.cut).toBe(false);
    expect(t.pts.length).toBeGreaterThan(500);
    /* 止まったまま車種を替えると、新しい車種の予定に替わる */
    t.step(idle, CARS.keikyu, 0);
    expect(t.pts).toHaveLength(0);
    expect(t.plan[0]?.car).toBe(CARS.keikyu);
  });
  it('緊急停止では速度の線を 0 まで下ろし、次の発車で消す', () => {
    const { t, d } = ride(8, (d) => d.auto());
    t.halt();
    d.halt();
    t.step(d, car, REC_DT);
    expect(t.cut).toBe(true);
    expect(t.pts.at(-1)?.v).toBe(0);
    const { runs } = t;
    d.auto();
    t.step(d, car, 0);
    expect(t.runs).toBe(runs + 1);
    expect(t.cut).toBe(false);
  });
  it('届く間隔が列より長いと、速度を直線でつなぐ', () => {
    const t = new Track(),
      s: DriveNow = { ...idle, kind: 'hand', lever: 1, notch: 1, power: true };
    t.step(s, car, 0);
    t.step({ ...s, v: 10 }, car, REC_DT * 1.5);
    expect(t.pts).toHaveLength(1);
    t.step({ ...s, v: 15 }, car, REC_DT * 5);
    expect(t.pts.map((p) => p.v)).toEqual([10, 11, 12, 13, 14, 15]);
  });
  it('手動で長く惰行してから「自動」を押した後に車種を替えても、予定の惰行は短くならない', () => {
    const { t, d } = ride(60, (d) => d.hand(3));
    d.hand(0);
    for (let i = 0; i < 250; i++) {
      for (let k = 0; k < 4; k++) d.tick(REC_DT / 4);
      t.step(d, car, REC_DT);
    }
    expect(d.v).toBeGreaterThan(V_TOP);
    d.auto();
    d.tick(REC_DT);
    t.step(d, car, REC_DT);
    t.step(d, CARS.keikyu, REC_DT);
    const next = t.plan.slice(t.pts.length);
    expect(next.findIndex((p) => p?.m !== COAST) * REC_DT).toBeGreaterThan(2);
  });
  it('120 秒を超えると古い列を捨てる', () => {
    const { t } = ride(130, (d) => d.hand(3));
    expect(t.pts).toHaveLength(REC_CAP);
    expect(t.lost).toBe(130 / REC_DT - REC_CAP);
  });
  it('長く走ってから「自動」を押しても、予定の終わりまで入る', () => {
    const { t } = ride(
      115,
      (d) => d.hand(1),
      110,
      (d) => d.auto(),
    );
    expect(t.lost).toBeGreaterThan(0);
    expect(t.plan.length).toBeLessThanOrEqual(REC_CAP);
    expect(t.plan.at(-1)?.v).toBe(0);
  });
});
