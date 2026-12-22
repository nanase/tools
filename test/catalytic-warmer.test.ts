import { describe, expect, it } from 'vitest';
import { balanceSvg } from '../src/tools/catalytic-warmer/balance';
import { Session } from '../src/tools/catalytic-warmer/session';
import { AIR, balances, FULL, heatGen, heatLoss, Iron, type Place, Warmer } from '../src/tools/catalytic-warmer/sim';
import { markGroups, tempSvg, timeStep } from '../src/tools/catalytic-warmer/temp-plot';

const HOUR = 3600;
/** 4 秒あぶって sec 秒たったカイロ */
const lit = (sec: number, place: Place = 'pocket'): Warmer => new Warmer(place).step(4, true).step(sec);

const run = (s: Session, sec: number) => {
  for (let t = 0; t < sec; t += 0.05) s.tick(0.05);
};

describe('白金触媒カイロの計算', () => {
  it('あぶらなければ反応は始まらない', () => {
    const w = new Warmer('room').step(HOUR);
    expect(w.on).toBe(false);
    expect(w.T).toBeLessThan(25);
  });

  it('3 秒あぶると始まり、0.5 秒では始まらない', () => {
    expect(new Warmer('room').step(3, true).step(1200).on).toBe(true);
    expect(new Warmer('room').step(0.5, true).step(1200).on).toBe(false);
  });

  it('1 時間で触媒は公表値の 300〜400 ℃、本体は 60 ℃ 前後になる', () => {
    const w = lit(HOUR);
    expect(w.T).toBeGreaterThan(300);
    expect(w.T).toBeLessThan(400);
    expect(w.Tb).toBeGreaterThan(50);
    expect(w.Tb).toBeLessThan(65);
  });

  it('満量で 24 時間ほどもつ', () => {
    const w = lit(0);
    while (w.fuel > 0.01 && w.t < 60 * HOUR) w.step(60);
    expect(w.t / HOUR).toBeGreaterThan(20);
    expect(w.t / HOUR).toBeLessThan(30);
  });

  it('使ったベンジンと酸素の量は化学反応式の割合になる', () => {
    const w = lit(HOUR);
    w.putIn(1);
    const fuel = w.fuel,
      o2 = w.bag?.o2 ?? 0;
    w.step(120);
    /* ヘプタン 1 mL は 6.83 mmol で、酸素を 11 倍使う */
    expect((o2 - (w.bag?.o2 ?? 0)) / (fuel - w.fuel) / 0.00683).toBeCloseTo(11, 0);
  });
});

describe('止まり方', () => {
  it('袋に入れて 1 分以内なら、出したときに反応が続く', () => {
    for (const V of [0.1, 0.25, 1, 2]) {
      const w = lit(HOUR);
      w.putIn(V);
      expect(w.step(60).revives(), `${V} L`).toBe(true);
    }
  });

  it('酸素を使い切って冷えると、出してもあぶり直しが要る', () => {
    const w = lit(HOUR);
    w.putIn(0.25);
    w.step(20 * 60);
    expect(w.on).toBe(false);
    expect(w.x).toBeLessThan(0.01);
    expect(w.fuel).toBeGreaterThan(20);
    expect(w.revives()).toBe(false);
  });

  it('ベンジンが切れると止まり、出しても戻らない', () => {
    const w = lit(HOUR);
    w.fuel = 0.05;
    w.step(1200);
    expect(w.on).toBe(false);
    expect(w.revives()).toBe(false);
  });

  it('使い捨てカイロは、酸素を断って止めても袋から出せば戻る', () => {
    const w = new Iron('pocket').step(2 * HOUR);
    expect(w.on).toBe(true);
    w.putIn(0.5);
    w.step(2 * HOUR);
    expect(w.on).toBe(false);
    w.takeOut();
    expect(w.step(60).on).toBe(true);
  });
});

describe('発熱と放熱の釣り合い', () => {
  it('温まったカイロでは、冷めた点・境目・落ち着く点の 3 つがある', () => {
    const ts = Array.from({ length: 461 }, (_, i) => i - 10),
      eq = balances(
        ts,
        ts.map((T) => heatGen(T, 55, AIR, FULL)),
        ts.map((T) => heatLoss(T, 55, 'pocket')),
      );
    expect(eq.map((e) => e.stable)).toEqual([true, false, true]);
    expect(eq[0].T).toBeLessThan(65);
    expect(eq[2].T).toBeGreaterThan(300);
  });

  it('酸素がなければ、釣り合うのは本体と同じ温度だけ', () => {
    const ts = Array.from({ length: 461 }, (_, i) => i - 10.5),
      eq = balances(
        ts,
        ts.map((T) => heatGen(T, 55, 0, FULL)),
        ts.map((T) => heatLoss(T, 55, 'pocket')),
      );
    expect(eq).toHaveLength(1);
    expect(eq[0].T).toBeCloseTo(55);
  });
});

describe('操作の流れ', () => {
  it('着火前から始まり、初めの操作まで時間が進まない', () => {
    const s = new Session();
    run(s, 5);
    expect(s.w.t).toBe(0);
    expect(s.status).toEqual({ text: '着火前', on: false });
    expect(s.outlook.key).toBe('あぶる');
  });

  it('3 秒あぶると反応が続き、最初からで着火前に戻る', () => {
    const s = new Session();
    s.light(true);
    run(s, 3);
    expect(s.status.text).toBe('あぶっている');
    s.light(false);
    run(s, 60);
    expect(s.status.text).toBe('反応中');
    s.V = 1;
    s.speed = 60;
    s.reset();
    expect(s.status.text).toBe('着火前');
    expect(s.hist).toHaveLength(1);
    expect([s.V, s.speed]).toEqual([1, 60]);
  });

  it('ポケットであぶると室内へ移り、袋の中ではあぶれない', () => {
    const s = new Session();
    s.move('pocket');
    s.light(true);
    expect(s.w.place).toBe('room');
    expect(s.iron.place).toBe('room');
    s.light(false);
    s.toggleBag();
    s.light(true);
    expect(s.flame).toBe(false);
  });

  it('袋に入れたままにすると酸素切れになり、見込みがあぶり直しに変わる', () => {
    const s = new Session();
    s.light(true);
    run(s, 4);
    s.light(false);
    s.speed = 60;
    run(s, 60);
    s.toggleBag();
    expect(s.outlook).toMatchObject({ lead: '今、袋から出すと', tone: 'go' });
    run(s, 25);
    expect(s.status.text).toBe('酸素切れ');
    expect(s.outlook).toMatchObject({ lead: '今、袋から出しても', tone: 'ng' });
  });

  it('反応中は給油できない', () => {
    const s = new Session();
    expect(s.noRefuel).toBe('満タン');
    s.w.fuel = 10;
    expect(s.noRefuel).toBe('');
    s.light(true);
    run(s, 4);
    s.light(false);
    run(s, 10);
    expect(s.noRefuel).toBe('反応中は不可');
  });

  it('あぶり方が足りないと、発熱していても反応中とは出さない', () => {
    const s = new Session();
    s.speed = 1;
    s.light(true);
    run(s, 1.1);
    s.light(false);
    run(s, 1);
    expect(s.w.on).toBe(true);
    expect(s.status.text).toBe('冷めていく途中');
    expect(s.outlook).toMatchObject({ key: '反応が止まる見込み', tone: 'ng' });
  });

  it('あぶっている間に袋へ入れるか置く所を変えると、炎が消える', () => {
    for (const act of [(s: Session) => s.toggleBag(), (s: Session) => s.move('snow')]) {
      const s = new Session();
      s.light(true);
      run(s, 1);
      act(s);
      expect(s.flame).toBe(false);
    }
  });

  it('雪の上では、あぶる前に室内へ移すよう案内する', () => {
    const s = new Session();
    s.move('snow');
    expect(s.outlook.lead).toBe('室内に移して');
    s.light(true);
    run(s, 3);
    s.light(false);
    s.speed = 60;
    run(s, 10);
    expect(s.w.on).toBe(false);
  });

  it('使い捨てカイロは、袋から出した直後から発熱中で、鉄がさびきると袋の中でも発熱終了と出る', () => {
    const s = new Session();
    s.speed = 600;
    s.toggleBag();
    run(s, 60);
    expect(s.ironStatus.text).toBe('酸素切れ');
    s.toggleBag();
    expect(s.ironStatus.text).toBe('発熱中');
    s.iron.left = 0.001;
    expect(s.ironStatus.text).toBe('発熱終了');
    s.toggleBag();
    expect(s.ironStatus.text).toBe('発熱終了');
  });

  it('記録は長く動かしても増え続けない', () => {
    const s = new Session();
    s.run = true;
    s.speed = 1;
    run(s, 2 * HOUR);
    expect(s.hist.length).toBeLessThanOrEqual(9000);
    const t = s.hist.map((h) => h.t);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
  });
});

describe('グラフ', () => {
  it('近くで繰り返した同じ操作は 1 つにまとめ、離れたものと別の操作は分ける', () => {
    const m = [0, 2, 5, 400].map((t) => ({ t, name: 'あぶる', only: 'pt' as const }));
    expect(markGroups(m, 1, false).map((g) => [g.from, g.to, g.n])).toEqual([
      [0, 5, 3],
      [400, 400, 1],
    ]);
    /* 時間の軸が縮んで近づくと、まとまる */
    expect(markGroups(m, 0.1, false)).toHaveLength(1);
    expect(markGroups([m[0], { t: 1, name: '袋に入れる' }, m[1]], 1, false)).toHaveLength(3);
    expect(markGroups(m, 1, true)).toEqual([]);
  });

  it('何度操作しても、操作の名前は重ならない数に収まる', () => {
    const s = new Session();
    for (let i = 0; i < 30; i++) {
      s.toggleBag();
      s.light(true);
      run(s, 0.2);
      s.light(false);
      run(s, 0.3);
    }
    s.speed = 600;
    run(s, 20);
    const names = tempSvg(s, 'pt', 500, 236).match(/>(袋|あぶる)[^<]*</g) ?? [];
    expect(names.length).toBeGreaterThan(0);
    expect(names.length).toBeLessThanOrEqual(3);
  });

  it('どの状態でも数にならない座標を出さない', () => {
    const s = new Session();
    const check = () => {
      for (const kind of ['pt', 'fe'] as const)
        for (const W of [280, 700])
          for (const svg of [balanceSvg(s, kind, W, 330), tempSvg(s, kind, W, 236)])
            expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    };
    check();
    s.light(true);
    for (let i = 0; i < 80; i++) s.tick(0.05);
    s.light(false);
    check();
    s.toggleBag();
    s.move('snow');
    s.speed = 600;
    for (let i = 0; i < 200; i++) s.tick(0.1);
    check();
  });

  it('時間の目盛りは幅に収まる数になる', () => {
    for (const span of [300, 600, 4200, 7200, 93600])
      for (const W of [280, 700]) {
        const { step } = timeStep(span, W);
        expect(span / step, `${span} ${W}`).toBeLessThanOrEqual(Math.max(3, W / 95));
      }
  });
});
