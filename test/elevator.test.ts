/** エレベーターの待ち時間のページ: 箱の動きと式との照合、割り当て方の性質、人の流れの例、グラフの計算、しくみ */
import { describe, expect, it } from 'vitest';
import { building, NARROW, WIDE } from '../src/tools/elevator/building';
import { floorHue } from '../src/tools/elevator/colors';
import { type Arrival, Crowd, type Flow } from '../src/tools/elevator/crowd';
import { EXAMPLES, exampleOf, type FlowId } from '../src/tools/elevator/flows';
import { STEPS } from '../src/tools/elevator/how';
import { DT, Lift, METHODS, type Method } from '../src/tools/elevator/lift';
import { type Building, capacity, flight, flightFrom, roundTrip, splitAt } from '../src/tools/elevator/motion';
import { noteOf } from '../src/tools/elevator/names';
import { DEFS, PEOPLE, setupOf } from '../src/tools/elevator/params';
import { People, spot } from '../src/tools/elevator/people';
import { nextFloor, pickFor } from '../src/tools/elevator/route';
import { measure, Sweep, shortest, XS } from '../src/tools/elevator/sweep';
import { flowOf, makeLift, type Setup, stats, WARM, World } from '../src/tools/elevator/world';

const B: Building = { floors: 11, cars: 4, room: 12, speed: 2.5 };
const setup = (flow: FlowId, more: Partial<Setup> = {}): Setup => ({
  ...B,
  flow,
  people: exampleOf(flow).people,
  ...more,
});
/** 決めた人だけが来る流れ */
const only = (...list: Omit<Arrival, 'id'>[]): Crowd => {
  const c = new Crowd(B.floors, { mix: [1, 0, 0], perHour: 0 }, 1);
  for (const p of list) c.add(p);
  return c;
};
const lift = (crowd: Crowd, m: Method = 'eta', b: Partial<Building> = {}): Lift =>
  new Lift({ ...B, ...b }, m, crowd, false);
const until = (l: Lift, done: () => boolean, max = 600): void => {
  while (!done() && l.t < max) l.step();
};
const mean = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0) / a.length;

describe('箱の動きと式', () => {
  it.each([1, 2, 5, 11])('%i 階分を動く時間が式と合う', (d) => {
    const l = lift(only({ t: 1, from: 0, to: d }), 'eta', { cars: 1 });
    until(l, () => l.people[0]?.on >= 0);
    until(l, () => l.cars[0].mode === 'start');
    const t0 = l.t;
    until(l, () => l.cars[0].mode === 'open');
    expect(l.cars[0].pos).toBe(d);
    expect(Math.abs(l.t - t0 - flight(d, B.speed))).toBeLessThan(0.3 + 1e-6);
  });

  it('走っている箱の残り時間は、速さが 0 のとき式と同じで、速いほど短い', () => {
    expect(flightFrom(3, 2.5, 0)).toBe(flight(3, 2.5));
    expect(flightFrom(3, 2.5, 2.5)).toBeLessThan(flightFrom(3, 2.5, 1));
  });

  it('往復時間の式が、解説に書いた値になる', () => {
    const { rtt, s, h } = roundTrip(B, 12);
    expect(s).toBeCloseTo(7.5, 1);
    expect(h).toBeCloseTo(10.6, 1);
    expect(Math.round(rtt)).toBe(146);
    expect(Math.round((s + 1) * 10.4)).toBe(88);
    expect(Math.round(capacity(B, 12))).toBe(99);
  });

  it.each([B, { ...B, floors: 7, cars: 3 }, { ...B, room: 8, cars: 2 }])(
    '列が途切れない朝に運べる人数が、往復時間の式と 6 % 以内で合う（$floors・$cars・$room）',
    (b) => {
      const flow: Flow = { mix: [1, 0, 0], perHour: 6000 },
        l = new Lift(b, 'eta', new Crowd(b.floors, flow, 3), true);
      l.skip(600);
      const before = l.people.filter((p) => p.off >= 0).length;
      l.skip(1800);
      const per5 = (l.people.filter((p) => p.off >= 0).length - before) / 6;
      expect(Math.abs(per5 / capacity(b, b.room) - 1)).toBeLessThan(0.06);
    },
  );

  it('階の境は、両方の組に 1 つ以上の階を残す', () => {
    for (let floors = 5; floors <= 15; floors++)
      for (let cars = 2; cars <= 6; cars++) {
        const k = splitAt({ ...B, floors, cars });
        expect(k).toBeGreaterThanOrEqual(1);
        expect(k).toBeLessThan(floors);
      }
  });
});

describe('次に止まる階', () => {
  const none = new Set<number>();
  it('同じ向きの呼び出しと降りる階のうち、いちばん手前に止まる', () => {
    expect(nextFloor(2, 1, [7], new Set([5]), none, false)).toEqual({ floor: 5, dir: 1 });
  });
  it('逆向きの呼び出しだけなら、いちばん遠い階まで行って折り返す', () => {
    expect(nextFloor(2, 1, [], none, new Set([5, 9]), false)).toEqual({ floor: 9, dir: -1 });
  });
  it('約束がなければ null', () => {
    expect(nextFloor(2, 0, [], none, none, false)).toBeNull();
  });
  it('列からは、乗っている人と同じ階へ行く人を先に選び、いなければ先頭を選ぶ', () => {
    expect(pickFor([{ to: 3 }, { to: 7 }], [{ to: 7 }])).toBe(1);
    expect(pickFor([{ to: 3 }, { to: 4 }], [{ to: 7 }])).toBe(0);
  });
});

describe('割り当て方', () => {
  it.each(METHODS)('%s: 定員を超えず、来た人を全員運ぶ', (m) => {
    for (const cars of [2, 6]) {
      const crowd = new Crowd(8, { mix: [0.4, 0.4, 0.2], perHour: 900 }, 5),
        l = new Lift({ ...B, floors: 8, cars, room: 8 }, m, crowd, false);
      for (let i = 0; i < 600 / DT; i++) {
        l.step();
        for (const c of l.cars) expect(c.riders.length).toBeLessThanOrEqual(8);
      }
      const last = l.people.length;
      until(l, () => l.people.slice(0, last).every((p) => p.off >= 0), 3000);
      for (const p of l.people.slice(0, last)) {
        expect(p.on).toBeGreaterThanOrEqual(p.t);
        expect(p.off).toBeGreaterThan(p.on);
      }
    }
  });

  /** 4 階で上へ呼ぶ人が 1 人。箱 0 は 2 階分手前で人を乗せて次の階に止まり、箱 1 は 3 階分手前で空いている */
  const choice = (m: Method): number => {
    const l = lift(only(), m, { cars: 2 }),
      [a, b] = l.cars;
    Object.assign(a, { pos: 2, dir: 1, mode: 'close', door: 1 });
    a.riders.push({ id: 1, t: 0, from: 0, to: 3, on: 0, off: -1, car: 0, call: null });
    b.pos = 1;
    const crowd = only({ t: 0.05, from: 4, to: 8 });
    Object.assign(l, { crowd });
    l.step();
    return l.calls[0].car;
  };
  it('近い箱は階の近さで選び、早く着く箱は途中で止まる時間も数える', () => {
    expect(choice('near')).toBe(0);
    expect(choice('eta')).toBe(1);
  });

  it('いちばん近い箱でも、満員になって離れていく箱は別の箱に替える', () => {
    const l = lift(only({ t: 0.05, from: 5, to: 9 }), 'near', { cars: 2, room: 1 }),
      [a, b] = l.cars;
    a.pos = 4;
    b.pos = 0;
    l.step();
    expect(l.calls[0].car).toBe(0);
    a.riders.push({ id: 1, t: 0, from: 4, to: 11, on: 0, off: -1, car: 0, call: null });
    until(l, () => l.people[0].on >= 0, 60);
    expect(l.people[0].car).toBe(1);
  });

  it('同じ向きに扉を開けている途中の箱があれば、別の箱を呼ばない', () => {
    for (const m of ['near', 'eta'] as const) {
      const l = lift(only({ t: 0.05, from: 5, to: 9 }), m, { cars: 2 }),
        [a, b] = l.cars;
      Object.assign(a, { pos: 5, dir: 1, mode: 'open', door: 0.2 });
      a.riders.push({ id: 1, t: 0, from: 0, to: 5, on: 0, off: -1, car: 0, call: null });
      b.pos = 4;
      until(l, () => l.people[0]?.on >= 0, 60);
      expect(l.people[0].car).toBe(0);
      expect(b.pos).toBe(4);
    }
  });

  it('着いた人を、着いた順に並べる', () => {
    const l = makeLift(setup('am'), 'near', new Crowd(B.floors, flowOf(setup('am')), 2));
    l.skip(600);
    expect(l.gone.length).toBe(l.people.filter((p) => p.off >= 0).length);
    expect(l.gone.map((p) => p.off)).toEqual(l.gone.map((p) => p.off).sort((x, y) => x - y));
  });

  it('階ごとに分担すると、1 階から乗った人は担当の箱に乗る', () => {
    const l = makeLift(setup('am'), 'zone', new Crowd(B.floors, flowOf(setup('am')), 2));
    l.skip(900);
    const rode = l.people.filter((p) => p.on >= 0 && p.from === 0);
    expect(rode.length).toBeGreaterThan(100);
    for (const p of rode) expect(p.to <= l.split).toBe(p.car < 2);
  });

  it('行き先でまとめると、早く着く箱より朝の止まる回数が減る', () => {
    /** 1 階で 6 人以上を乗せた回の、行き先の階の数を人数で割った値 */
    const spread = (m: Method): number => {
      const l = makeLift(setup('am'), m, new Crowd(B.floors, flowOf(setup('am')), 2));
      l.skip(900);
      const trips = l.cars.flatMap((c) => {
        const out: { to: number; on: number }[][] = [];
        for (const p of l.people.filter((q) => q.car === c.id && q.from === 0).sort((x, y) => x.on - y.on)) {
          const last = out.at(-1);
          /* 20 秒あいたら、次の回とみなす */
          if (last && p.on - last[last.length - 1].on < 20) last.push(p);
          else out.push([p]);
        }
        return out;
      });
      return mean(trips.filter((t) => t.length >= 6).map((t) => new Set(t.map((p) => p.to)).size / t.length));
    };
    expect(spread('dest')).toBeLessThan(spread('eta') * 0.85);
  });
});

describe('人の流れ', () => {
  it('同じ種なら、用意する刻みによらず同じ人が来る', () => {
    const make = (step: number): Arrival[] => {
      const c = new Crowd(11, flowOf(setup('train')), 9);
      for (let t = 0; t <= 1200; t += step) c.upto(t);
      return c.list.filter((p) => p.t < 1200);
    };
    expect(make(0.1)).toEqual(make(300));
  });

  it('4 つのビルに、同じ人が同じ時刻に来る', () => {
    const w = new World(setup('noon'));
    w.warm();
    const key = (m: Method): string => w.lifts[m].people.map((p) => `${p.id}:${p.t}:${p.from}:${p.to}`).join();
    for (const m of METHODS) expect(key(m)).toBe(key('near'));
  });

  it.each(EXAMPLES.map((e) => [e.name, e] as const))('%s: 割合と人数が決めた値になる', (_, e) => {
    expect(e.mix[0] + e.mix[1] + e.mix[2]).toBeCloseTo(1, 9);
    const c = new Crowd(11, flowOf(setup(e.v)), 4),
      hours = 60;
    c.upto(hours * 3600);
    expect(Math.abs(c.list.length / hours / e.people - 1)).toBeLessThan(0.05);
    for (const p of c.list) {
      expect(p.from).not.toBe(p.to);
      expect(Math.min(p.from, p.to)).toBeGreaterThanOrEqual(0);
      expect(Math.max(p.from, p.to)).toBeLessThanOrEqual(11);
    }
    const share = (f: (p: Arrival) => boolean): number => c.list.filter(f).length / c.list.length,
      says: Record<FlowId, [number, number]> = {
        am: [share((p) => p.from === 0), 0.85],
        train: [share((p) => p.from === 0 && p.t % 300 < 60), 0.8 + 0.2 * 0.4 * 0.2],
        noon: [share((p) => p.to === 0), 0.45],
        top: [share((p) => p.from === 11 || p.to === 11), 0.8 + 0.2 / 11],
        meeting: [share((p) => p.from === 6 && (p.t + 300) % 600 < 60), 0.6 + 0.4 * 0.1 * (0.6 / 11)],
        pm: [share((p) => p.to === 0), 0.6],
        inter: [share((p) => p.from > 0 && p.to > 0), 0.8],
        quiet: [share((p) => p.to === 0), 0.3],
      },
      [got, want] = says[e.v];
    expect(Math.abs(got - want)).toBeLessThan(0.02);
  });

  it('まとまって来る例は、ページを開いて 1 分以内に来はじめる', () => {
    for (const e of EXAMPLES.filter((x) => x.wave)) {
      const c = new Crowd(11, flowOf(setup(e.v)), 4);
      c.upto(WARM + 60);
      const from = e.wave?.from === null ? 0 : 6;
      expect(c.list.filter((p) => p.t > WARM && p.from === from).length).toBeGreaterThan(20);
    }
  });

  it('作り直している間は前のビルのままで、分けて進めても一度に進めたときと同じになる', () => {
    const w = new World(setup('quiet')),
      once = new World(setup('noon'));
    w.warm();
    once.warm();
    const before = w.lifts;
    w.build(setup('noon'));
    let k = 0;
    while (!w.warm(() => ++k % 500 === 0)) expect(w.lifts).toBe(before);
    expect(w.busy).toBe(false);
    expect(w.t).toBeCloseTo(WARM, 0);
    for (const m of METHODS) expect(w.stats(m)).toEqual(once.stats(m));
  });

  it('自分で足した人は、4 つのビルのどれでも運ばれる', () => {
    const w = new World(setup('quiet'));
    w.warm();
    expect(w.me('near')).toBeNull();
    w.call(3, 9);
    expect(w.you).toMatchObject({ from: 3, to: 9 });
    for (let i = 0; i < 300 / DT; i++) w.step();
    for (const m of METHODS) {
      const me = w.me(m);
      expect(me).toMatchObject({ from: 3, to: 9, you: true });
      expect(me?.off).toBeGreaterThan(0);
    }
  });
});

describe('待ち時間の比べ方', () => {
  /** 種を変えた回の平均の待ち時間 */
  const wait = (flow: FlowId, more: Partial<Setup> = {}): Record<Method, number> => {
    const s = setup(flow, more);
    return Object.fromEntries(
      METHODS.map((m) => [
        m,
        mean(
          [1, 2, 3, 4, 5, 6].map((k) => {
            const l = makeLift(s, m, new Crowd(s.floors, flowOf(s), k * 77));
            l.skip(900);
            return stats(l, 300).wait;
          }),
        ),
      ]),
    ) as Record<Method, number>;
  };

  it('混んだ朝は、分担と行き先でまとめる方式がほかの 2 つより短い', () => {
    const w = wait('am', { people: 1440 });
    expect(Math.max(w.zone, w.dest)).toBeLessThan(Math.min(w.near, w.eta) * 0.8);
    expect(w.dest).toBeLessThan(w.zone);
  });
  it('空いていると、早く着く箱が最短', () => {
    for (const flow of ['am', 'quiet'] as const) {
      const w = wait(flow, { people: 360 });
      expect(w.eta).toBe(Math.min(...Object.values(w)));
    }
  });
  it('会議のあとは、分担がいちばん長い', () => {
    const w = wait('meeting');
    expect(w.zone).toBe(Math.max(...Object.values(w)));
  });

  it('まだ乗っていない人も、今までの待ち時間で数える', () => {
    const l = lift(only({ t: 0.05, from: 5, to: 0 }), 'eta', { cars: 1 });
    Object.assign(l.cars[0], { mode: 'start', timer: 1e6 });
    l.skip(70);
    const s = stats(l);
    expect(s.n).toBe(1);
    expect(s.wait).toBeGreaterThan(69);
    expect(s.long).toBe(1);
    expect(s.ride).toBe(0);
  });
});

describe('混み具合のグラフ', () => {
  it('端の値が、来る人の範囲と合う', () => {
    expect(XS[0]).toBe(PEOPLE.min);
    expect(XS[XS.length - 1]).toBe(PEOPLE.max);
  });
  it('1 通り済むごとに、それまでの平均を返す', () => {
    const s = new Sweep(setup('am'));
    expect(s.lines).toBeNull();
    let drawn = 0,
      n = 0;
    for (let j = s.job; j; j = s.job) {
      n++;
      if (s.add(METHODS.map((_, i) => i + (j?.run ?? 0)))) drawn++;
    }
    expect(drawn).toBe(8);
    expect(n).toBe(8 * XS.length);
    expect(s.done).toBe(true);
    expect(s.lines?.map((a) => a[3])).toEqual([3.5, 4.5, 5.5, 6.5]);
  });
  it('計算は、混み具合と回の番号だけで決まる', () => {
    const job = { setup: setup('quiet'), x: 2, run: 1 };
    expect(measure(job)).toEqual(measure({ ...job, setup: { ...job.setup, people: 999 } }));
  });
  it('差が小さければ、同じくらいの割り当て方をすべて挙げる', () => {
    const flat = (a: number, b: number): number[] => XS.map((_, i) => (i < 6 ? a : b));
    const lines = [flat(10, 30), flat(5, 31), flat(10, 60), flat(10, 60)];
    expect(shortest(lines, 'low')).toEqual(['eta']);
    expect(shortest(lines, 'high')).toEqual(['near', 'eta']);
  });
});

describe('図', () => {
  it('列に並ぶ場所は、待つ場所からはみ出さず重ならない', () => {
    for (const { wait } of [WIDE, NARROW])
      for (const lanes of [1, 2, 6]) {
        const at = Array.from({ length: 40 }, (_, i) => spot(i, 40, lanes - 1, lanes, wait)),
          first = Array.from({ length: 40 }, (_, i) => spot(i, 40, 0, lanes, wait));
        expect(Math.min(...first.map((p) => p[0]))).toBeGreaterThan(-wait);
        expect(Math.max(...at.map((p) => p[0]))).toBeLessThan(0);
        expect(new Set(at.map((p) => p.join())).size).toBe(40);
      }
  });
  it('箱の中の立つ場所は、人ごとに違う', () => {
    const l = makeLift(setup('am'), 'dest', new Crowd(B.floors, flowOf(setup('am')), 2)),
      people = new People();
    l.skip(300);
    for (let i = 0; i < 600; i++) {
      l.step();
      const inside = people.walk(l, DT, 0, WIDE).filter((b) => b.car >= 0),
        slots = inside.map((b) => `${b.car}:${b.slot}`);
      expect(new Set(slots).size).toBe(slots.length);
      expect(inside.length).toBe(l.cars.reduce((n, c) => n + c.riders.length, 0));
    }
  });
  it('面の座標と色に、数でない値がない', () => {
    const grey = [0.5, 0.5, 0.5] as const,
      c = Object.fromEntries(
        ['slab', 'wall', 'window', 'shaft', 'car', 'frame', 'glass', 'skin', 'lamp', 'ground'].map((k) => [k, grey]),
      ),
      m = building(5, 2, NARROW, { c, floor: [], lit: [0, 0] } as never);
    expect(m.data.every(Number.isFinite)).toBe(true);
  });
  it('階の色は、低い階から順に黄・赤・紫・青になる', () => {
    const at = (f: number) => floorHue(f, 11, 0.62, 0.15);
    const [yellow, blue] = [at(1), at(11)];
    expect(yellow[0]).toBeGreaterThan(yellow[2]);
    expect(blue[2]).toBeGreaterThan(blue[0]);
  });
});

describe('画面の文', () => {
  it('条件の初めの値は、朝の混雑の例と同じ', () => {
    const v = Object.fromEntries(DEFS.map((d) => [d.k, d.v])) as Record<(typeof DEFS)[number]['k'], number>;
    expect(setupOf(v, 'am')).toEqual(setup('am'));
  });
  it('例の人数は、来る人の範囲と刻みに合う', () => {
    for (const e of EXAMPLES) {
      expect(e.people).toBeGreaterThanOrEqual(PEOPLE.min);
      expect(e.people).toBeLessThanOrEqual(PEOPLE.max);
      expect(e.people % PEOPLE.step).toBe(0);
    }
  });
  it('分担の説明に、境の階を入れる', () => {
    expect(noteOf('zone', 6)).toContain('7 階まで行くかごと 8 階から上へ');
  });
  it('しくみの図は、どれも同じ大きさで読み上げの文を持つ', () => {
    for (const s of STEPS) {
      expect(s.fig).toContain('viewBox="0 0 160 86"');
      expect(s.fig).toMatch(/aria-label="[^"]{10,}"/);
      expect(s.fig).not.toMatch(/NaN|undefined/);
      expect(s.p).toMatch(/。$/);
    }
  });
});
