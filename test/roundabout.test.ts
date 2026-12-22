/** ラウンドアバウトの計算: 道の寸法、車と歩行者の流れ、「もしも」の違い、暖機、図の上の表示の位置 */
import { describe, expect, it } from 'vitest';
import { type Car, corners, type Rule, SPEC, tail } from '../src/tools/roundabout/driving';
import { dodge } from '../src/tools/roundabout/labels';
import { ARMS, Road, SIZE, SIZE_MAX, SIZE_MIN } from '../src/tools/roundabout/road';
import { QUICK, Scenario, WARM } from '../src/tools/roundabout/scenario';
import { type Flow, Traffic } from '../src/tools/roundabout/traffic';
import { EXAMPLES, exampleOf, raised, WHAT_IFS, whatIf } from '../src/tools/roundabout/whatif';

const flow = (cars: number, o: Partial<Flow> = {}): Flow => ({
  cars: [cars, cars, cars, cars],
  left: 0.25,
  right: 0.25,
  bus: 0.05,
  bike: 0.08,
  walkers: 30,
  ...o,
});
const run = (t: Traffic, seconds: number): Traffic => {
  for (let k = 0; k < seconds * 10; k++) t.step();
  return t;
};
/** 暖機を最後まで進める */
const settle = (s: Scenario): Scenario => {
  while (s.busy) s.work(50);
  return s;
};

type Points = ReturnType<typeof corners>;
/** 2 つの長方形が重なるか（分離軸） */
function overlap(a: Points, b: Points): boolean {
  for (const p of [a, b])
    for (let i = 0; i < 4; i++) {
      const q = p[(i + 1) % 4],
        nx = p[i].y - q.y,
        ny = q.x - p[i].x,
        span = (s: Points): [number, number] => {
          const d = s.map((c) => c.x * nx + c.y * ny);
          return [Math.min(...d), Math.max(...d)];
        },
        [a0, a1] = span(a),
        [b0, b1] = span(b);
      if (a1 < b0 || b1 < a0) return false;
    }
  return true;
}
function collisions({ cars, walkers, road }: Traffic): number {
  let n = 0;
  const shapes = cars.map((c) => corners(c, 0.08));
  for (let a = 0; a < cars.length; a++)
    for (let b = a + 1; b < cars.length; b++)
      if (Math.hypot(cars[a].x - cars[b].x, cars[a].y - cars[b].y) < 14 && overlap(shapes[a], shapes[b])) n++;
  const hit = (c: Car, x: number, y: number): boolean => {
    const ahead = (x - c.x) * c.hx + (y - c.y) * c.hy,
      side = (y - c.y) * c.hx - (x - c.x) * c.hy;
    return ahead < SPEC[c.kind].nose && ahead > -tail(c) && Math.abs(side) < SPEC[c.kind].wid / 2;
  };
  for (const p of walkers) {
    const w = road.walk(p, p.y);
    n += cars.filter((c) => hit(c, w.x, w.y)).length;
  }
  return n;
}

describe('道の寸法', () => {
  it('外径 27 m は通知の例と同じ（中央島 12 m・エプロン 1.5 m・環道 5 m）', () => {
    const r = new Road(SIZE);
    expect(r.island * 2).toBeCloseTo(12);
    expect(r.apron - r.island).toBeCloseTo(0.5);
    expect(r.laneIn - r.apron).toBeCloseTo(1.5);
    expect(r.laneOut - r.laneIn).toBeCloseTo(5);
  });
  it('どの大きさでも、入口・横断歩道・ゆずれの線の順が保たれ、道すじが途切れない', () => {
    for (let d = SIZE_MIN; d <= SIZE_MAX; d++) {
      const r = new Road(d);
      expect(r.inCross[0], `${d} m`).toBeLessThan(r.inCross[1]);
      expect(r.inCross[1], `${d} m`).toBeLessThan(r.giveWay);
      expect(r.giveWay, `${d} m`).toBeLessThan(r.entry);
      const route = { from: 0, to: 3, s: 0, lap: r.lap(0, 3) };
      let p = r.at(route, 0);
      for (let s = 0.5; s < r.entry * 2 + route.lap; s += 0.5) {
        const q = r.at(route, s);
        expect(Math.hypot(q.x - p.x, q.y - p.y), `${d} m の ${s} m`).toBeLessThan(0.6);
        p = q;
      }
    }
  });
  it('大きいほど環道を速く走れる', () => {
    expect(new Road(SIZE_MAX).vRing).toBeGreaterThan(new Road(SIZE).vRing);
    expect(new Road(SIZE).vRing).toBeGreaterThan(new Road(SIZE_MIN).vRing);
  });
});

describe('車と歩行者の流れ', () => {
  it('入ってくる車と同じだけ通り抜ける', () => {
    const t = run(new Traffic(new Road(), flow(400), 1), 900);
    const perHour = (t.done.filter((d) => d.t > t.t - 300).length / 300) * 3600;
    expect(perHour).toBeGreaterThan(1600 * 0.8);
    expect(perHour).toBeLessThan(1600 * 1.2);
  });
  it('環道の車が多いほど、入れる台数が減る', () => {
    const entered = (ring: number): number => {
      const t = new Traffic(new Road(), { ...flow(ring), cars: [2400, ring, ring, ring], walkers: 0 }, 1);
      run(t, 150);
      const seen = new Set<number>();
      for (let k = 0; k < 3000; k++) {
        t.step();
        for (const c of t.cars) if (c.from === 0 && c.s >= t.road.entry) seen.add(c.id);
      }
      return (seen.size / 300) * 3600;
    };
    const alone = entered(0);
    expect(alone).toBeGreaterThan(1050);
    expect(alone).toBeLessThan(1350);
    expect(entered(450)).toBeLessThan(alone * 0.75);
  });
  it('混んでいても、バスとバイクの割合を保つ', () => {
    const t = new Traffic(new Road(), flow(900, { walkers: 0, bus: 0.2, bike: 0.2 }), 1),
      kinds = new Map<number, Car['kind']>();
    for (let k = 0; k < 9000; k++) {
      t.step();
      for (const c of t.cars) kinds.set(c.id, c.kind);
    }
    const share = (kind: Car['kind']): number => [...kinds.values()].filter((x) => x === kind).length / kinds.size;
    expect(Math.abs(share('bus') - 0.2)).toBeLessThan(0.06);
    expect(Math.abs(share('bike') - 0.2)).toBeLessThan(0.06);
  });
  it('渡れないまま流し続けても、歩行者が増え続けない', () => {
    /* 短い時間で上限に届くよう、ページで選べるよりずっと多くする */
    const t = new Traffic(new Road(), flow(300, { walkers: 6000 }), 1);
    expect(run(t, 90).walkers.length).toBeLessThanOrEqual(ARMS * 2 * 20);
  });
  it('写しは同じように進む', () => {
    const a = run(new Traffic(new Road(), flow(500), 3), 60),
      b = a.clone();
    run(a, 60);
    run(b, 60);
    expect(b.cars.map((c) => [c.id, c.s, c.v])).toEqual(a.cars.map((c) => [c.id, c.s, c.v]));
  });
  it('交通量を 0 にすると、道が空になる', () => {
    const t = run(new Traffic(new Road(), flow(450), 1), 120);
    t.setFlow(flow(0, { walkers: 0 }));
    run(t, 240);
    expect([t.cars.length, t.walkers.length]).toEqual([0, 0]);
  });
  it.each<[Rule, number, number, number]>([
    ['none', 620, 200, 25],
    ['none', 900, 30, 50],
    ['enter', 450, 100, 27],
    ['kind', 620, 30, 40],
    ['stop', 620, 200, 27],
    ['timid', 620, 30, 25],
    ['rude', 450, 200, 32],
    ['broken', 450, 100, 27],
  ])('%s（%i 台/時・%i 人/時・外径 %i m）で車も人も重ならない', (rule, cars, walkers, size) => {
    const t = run(new Traffic(new Road(size), flow(cars, { walkers, bus: 0.1, bike: 0.15 }), 5), 90);
    t.rule = rule;
    if (rule === 'broken') while (!t.breakDown()) t.step();
    let n = 0;
    for (let k = 0; k < 1800; k++) {
      t.step();
      n += collisions(t);
    }
    expect(n).toBe(0);
  });
});

describe('「もしも」の違い', () => {
  const start = (rule: Rule, seconds: number): Scenario => {
    const base = EXAMPLES.even,
      d = raised({ cars: [...base.cars], walkers: base.walkers }, whatIf(rule)) ?? base,
      f = flow(0, { cars: [...d.cars], walkers: d.walkers }),
      s = new Scenario(f);
    s.build({ size: SIZE, flow: f, rule });
    settle(s);
    for (let k = 0; k < 600 && !s.twin; k++) s.step();
    for (let k = 0; k < seconds * 10; k++) s.step();
    return s;
  };
  const pair = (s: Scenario) => {
    if (!s.twin) throw new Error('比べる写しがありません');
    return [s.stats(s.traffic), s.stats(s.twin)] as const;
  };
  it('なしでは写しを作らない', () => {
    const s = start('none', 0);
    expect([s.twin, s.since, s.stuck]).toEqual([null, null, false]);
  });
  it.each<Rule>(['enter', 'broken'])('%s は、環道が詰まって通り抜ける車が大きく減る', (rule) => {
    const [now, was] = pair(start(rule, 180));
    expect(now.passed).toBeLessThan(was.passed * 0.5);
    expect(now.queue).toBeGreaterThan(was.queue);
  });
  it.each<Rule>(['stop', 'timid'])('%s は、待つ車が増える', (rule) => {
    const [now, was] = pair(start(rule, 150));
    expect(now.queue).toBeGreaterThan(was.queue);
  });
  it('rude は、歩行者が渡れなくなる', () => {
    const [now, was] = pair(start('rude', 120));
    expect(now.walkers).toBeGreaterThan(was.walkers);
  });
  it('流れが止まると知らせる', () => {
    const s = start('broken', 0);
    expect(s.stuck).toBe(false);
    for (let k = 0; k < 3000 && !s.stuck; k++) s.step();
    expect(s.stuck).toBe(true);
  });
  it('やめると、故障した車が動き出す', () => {
    const s = start('broken', 30);
    s.setRule('none');
    expect(s.traffic.cars.some((c) => c.dead)).toBe(false);
    expect(s.twin).toBeNull();
  });
});

describe('暖機', () => {
  const scene = { size: SIZE, flow: flow(450), rule: 'none' as Rule };
  it('少しずつ進めても、続けて進めたのと同じ場面になる', () => {
    const s = new Scenario(scene.flow);
    s.build(scene);
    expect([s.ready, s.busy]).toEqual([false, true]);
    while (s.busy) s.work(0.5);
    const whole = run(new Traffic(new Road(SIZE), scene.flow, 2), WARM / 10);
    expect(s.traffic.t).toBeCloseTo(whole.t);
    expect(s.traffic.cars.map((c) => c.s)).toEqual(whole.cars.map((c) => c.s));
  });
  it('途中で「もしも」を選んでも、終わった後に残る', () => {
    const s = new Scenario(scene.flow);
    s.build(scene);
    s.work(0.5);
    s.setRule('enter');
    settle(s);
    expect([s.traffic.rule, s.twin?.rule]).toEqual(['enter', 'none']);
  });
  it('短い暖機の途中で頼まれた場面は、終わってから作る', () => {
    const s = new Scenario(scene.flow);
    s.build({ ...scene, size: 30 }, QUICK);
    s.build({ ...scene, size: 31 }, QUICK);
    s.build({ ...scene, size: 32 });
    while (!s.work(50)) {
      /* 1 つ目ができるまで進める */
    }
    expect([s.traffic.road.size, s.quick, s.busy]).toEqual([30, true, true]);
    settle(s);
    expect([s.traffic.road.size, s.quick]).toEqual([32, false]);
  });
});

describe('条件と表示', () => {
  it('「もしも」に要る分だけ交通量を増やす', () => {
    const even = { cars: [...EXAMPLES.even.cars], walkers: 30 },
      busy = { cars: [900, 620, 620, 620], walkers: 30 };
    expect(raised(even, whatIf('enter'))).toBeNull();
    expect(raised(even, whatIf('kind'))).toEqual({ cars: [620, 620, 620, 620], walkers: 30 });
    expect(raised(busy, whatIf('kind'))).toBeNull();
    expect(raised({ ...busy, cars: [900, 100, 700, 620] }, whatIf('timid'))?.cars).toEqual([900, 620, 700, 620]);
    expect(raised(even, whatIf('rude'))).toEqual({ cars: even.cars, walkers: 200 });
  });
  it('交通量から例を見つける', () => {
    expect(exampleOf({ cars: [900, 250, 250, 250], walkers: 30 })).toBe('bias');
    expect(exampleOf({ cars: [900, 250, 250, 250], walkers: 40 })).toBeUndefined();
    expect(EXAMPLES.even.cars).toHaveLength(ARMS);
    expect(new Set(WHAT_IFS.map((w) => w.rule)).size).toBe(WHAT_IFS.length);
  });
  it('図の上の表示は、ボタンをよけて図の中に収める', () => {
    const button = { x: 100, y: 100, w: 80, h: 40 },
      box = { x: 150, y: 110, w: 60, h: 20 };
    expect(dodge({ ...box, x: 300 }, [button], 600, 400)).toEqual({ ...box, x: 300 });
    const moved = dodge(box, [button], 600, 400);
    expect(moved.x >= 188 || moved.x + 60 <= 92 || moved.y >= 148 || moved.y + 20 <= 92).toBe(true);
    /* 隠れているボタンはよけない */
    expect(dodge(box, [{ ...button, w: 0, h: 0 }], 600, 400)).toEqual(box);
    /* 図の外へは逃がさない */
    const corner = dodge({ x: 6, y: 6, w: 60, h: 20 }, [{ x: 0, y: 0, w: 50, h: 50 }], 300, 200);
    expect(corner.x).toBeGreaterThanOrEqual(6);
    expect(corner.y).toBeGreaterThanOrEqual(6);
  });
});
