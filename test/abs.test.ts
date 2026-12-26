import { describe, expect, it } from 'vitest';
import { drive, FRAME, gateOf } from '../src/tools/abs/car';
import { EXAMPLES } from '../src/tools/abs/params';
import { DRUMS, POSE } from '../src/tools/abs/pile';
import { at, record, streamOf, type Track, VALVES } from '../src/tools/abs/record';
import { grip, pressureTop, ROAD_IDS, ROADS, type RoadId } from '../src/tools/abs/road';
import { QUIT } from '../src/tools/abs/wheel';

const G = 9.81;
const go = (id: RoadId, kmh: number, abs: boolean): Track => record(ROADS[id], kmh / 3.6, abs, null);
const dodge = (id: RoadId, kmh: number, abs: boolean): Track =>
  record(ROADS[id], kmh / 3.6, abs, gateOf(ROADS[id], kmh / 3.6));

describe('滑りと摩擦', () => {
  it('頂上の位置と大きさが、曲線の最大と合う', () => {
    for (const r of Object.values(ROADS)) {
      let top = 0;
      for (let i = 0; i <= 1000; i++) top = Math.max(top, grip(r, i / 1000));
      expect(r.peak, r.name).toBeCloseTo(top, 3);
      expect(grip(r, r.best), r.name).toBeCloseTo(r.peak, 9);
      expect(grip(r, 1), r.name).toBeCloseTo(r.lock, 9);
    }
  });
  it('砂利だけは、車輪が止まったときに摩擦が最も大きい', () => {
    for (const r of Object.values(ROADS)) expect(r.best === 1, r.name).toBe(r.id === 'gravel');
  });
  it('圧力の物差しに、滑り出す圧力が入る', () => {
    for (const r of Object.values(ROADS)) expect(pressureTop(r)).toBeGreaterThan(r.peak * 1.2);
  });
});

describe('まっすぐ止まる', () => {
  it('ABS なしの距離は、車輪が止まったまま滑る距離 v²/(2μg) に近い', () => {
    for (const id of ROAD_IDS) {
      const v = 80 / 3.6,
        want = v ** 2 / (2 * ROADS[id].lock * G);
      expect(go(id, 80, false).dist / want, id).toBeGreaterThan(0.85);
      expect(go(id, 80, false).dist / want, id).toBeLessThan(1.05);
    }
  });
  it('ABS ありの距離は、摩擦の頂上で止まる距離より短くならず、大きくは延びない', () => {
    for (const id of ['dry', 'wet', 'snow', 'ice'] as const) {
      const v = 80 / 3.6,
        best = v ** 2 / (2 * ROADS[id].peak * G),
        { dist } = go(id, 80, true);
      expect(dist, id).toBeGreaterThan(best);
      expect(dist / best, id).toBeLessThan(1.2);
    }
  });
  it('舗装と雪では ABS ありが、砂利では ABS なしが短い', () => {
    for (const kmh of [40, 60, 80, 100]) {
      for (const id of ['dry', 'wet', 'snow'] as const)
        expect(go(id, kmh, true).dist, `${id} ${kmh}`).toBeLessThan(go(id, kmh, false).dist);
      const ratio = go('gravel', kmh, true).dist / go('gravel', kmh, false).dist;
      /* 試験の平均は 1.272 倍 */
      expect(ratio, `${kmh}`).toBeGreaterThan(1.2);
      expect(ratio, `${kmh}`).toBeLessThan(1.36);
    }
  });
  it('氷の上を時速 100 km から止まるまで、打ち切らずに記録する', () => {
    for (const abs of [false, true]) {
      const { shots, halt } = go('ice', 100, abs);
      expect(shots.at(-2)?.v).toBeLessThan(0.2);
      expect(halt).toBeLessThan(100);
    }
  });
  it('ABS なしの車輪は止まり続け、ABS ありの車輪は回り続ける', () => {
    const late = (r: Track) => r.shots.filter((s) => s.t > 0.4 && s.v > QUIT + 0.5);
    for (const s of late(go('wet', 60, false))) expect(s.w).toBe(0);
    const on = late(go('wet', 60, true));
    expect(Math.min(...on.map((s) => s.w / s.v))).toBeGreaterThan(0.4);
    /* 滑りの平均が、頂上の近くにある */
    const mean = on.reduce((a, s) => a + s.s, 0) / on.length;
    expect(mean).toBeGreaterThan(0.05);
    expect(mean).toBeLessThan(0.25);
  });
});

describe('よけながら止まる', () => {
  it('例の条件では、ABS ありがよけ、ABS なしが当たる', () => {
    for (const e of EXAMPLES.filter((x) => x.way === 'dodge')) {
      expect(dodge(e.road, e.v, true).hit, e.name).toBeNull();
      expect(dodge(e.road, e.v, false).hit?.v, e.name).toBeGreaterThan(1);
    }
  });
  it('どの速さでも、ABS ありは障害物をよける', () => {
    for (const id of ROAD_IDS)
      for (let kmh = 30; kmh <= 100; kmh += 5) {
        const road = ROADS[id],
          gate = gateOf(road, kmh / 3.6),
          hits = (abs: boolean): boolean => !!drive(road, kmh / 3.6, abs, gate, true).hit;
        expect(hits(true), `${id} ${kmh}`).toBe(false);
        /* 止まりきれない所に置く。砂利だけは、遅い ABS なしの車が手前で止まる */
        if (id !== 'gravel') expect(hits(false), `${id} ${kmh}`).toBe(true);
      }
  });
  it('樽の記録は毎回同じで、当たった時刻から同じ間隔で並ぶ', () => {
    const a = dodge('wet', 60, false),
      b = dodge('wet', 60, false);
    expect(a.drums).toEqual(b.drums);
    expect(a.drums[0]).toHaveLength(DRUMS * POSE);
    expect(Math.abs((a.time - (a.hit?.t ?? 0)) / FRAME - a.drums.length)).toBeLessThan(3);
  });
  it('どの条件でも、樽が車の上に残らず、道に埋もれない', () => {
    for (const id of ROAD_IDS)
      for (const kmh of [30, 60, 100])
        for (const abs of [false, true]) {
          const r = dodge(id, kmh, abs),
            end = r.drums.at(-1);
          if (!end || !r.hit) continue;
          const car = r.shots[r.shots.length - 1];
          for (let i = 0; i < DRUMS; i++) {
            const [x, y, z] = end.subarray(i * POSE, i * POSE + 3),
              c = Math.cos(car.yaw),
              s = Math.sin(car.yaw),
              along = (x - car.x) * c + (y - car.y) * s,
              side = (y - car.y) * c - (x - car.x) * s,
              name = `${id} ${kmh} ${abs} ${i}`;
            expect(Number.isFinite(x + y + z), name).toBe(true);
            expect(z, name).toBeGreaterThan(0.2);
            /* 車の真上では、屋根や窓の高さにいない */
            if (Math.abs(along) < 1.9 && Math.abs(side) < 0.7) expect(z, name).toBeLessThan(0.5);
          }
        }
  });
});

describe('ブレーキの中', () => {
  const s = (o: Partial<Parameters<typeof streamOf>[0]>) =>
    streamOf({ abs: true, p: 0.4, pedal: 1, phase: 'up', v: 10, inlet: 1, outlet: 0, tank: 0, ...o });

  it('保持弁と減圧弁を同時に開けない', () => {
    expect(VALVES).toEqual({
      up: { inlet: 1, outlet: 0 },
      hold: { inlet: 0, outlet: 0 },
      down: { inlet: 0, outlet: 1 },
    });
  });
  it('段階ごとの液の流れ', () => {
    expect(s({ phase: 'up' })).toEqual({ filling: true, dumping: false, pumping: false, back: false });
    expect(s({ phase: 'hold', inlet: 0 })).toEqual({ filling: false, dumping: false, pumping: false, back: false });
    expect(s({ phase: 'down', inlet: 0, outlet: 1, tank: 0.5 })).toEqual({
      filling: false,
      dumping: true,
      pumping: true,
      back: true,
    });
  });
  it('ABS なしの車では、保持弁が開いたままで、液は抜けない', () => {
    for (const x of go('wet', 60, false).shots) {
      expect(x.inlet).toBe(1);
      expect(x.outlet).toBe(0);
      expect(x.tank).toBe(0);
      expect(x.flowOut).toBe(0);
    }
  });
  it('圧力が下がる間は減圧弁が、上がる間は保持弁が開いている', () => {
    const { shots } = go('wet', 60, true);
    let up = 0,
      down = 0;
    for (let i = 3; i < shots.length; i++) {
      const [a, b] = [shots[i - 1], shots[i]];
      /* 弁が動き終わるまでの間を除く */
      if (b.v < QUIT + 0.2 || [1, 2, 3].some((k) => shots[i - k].phase !== b.phase)) continue;
      if (b.p < a.p - 1e-6) {
        down++;
        expect(b.outlet).toBeGreaterThan(0.9);
        expect(b.inlet).toBeLessThan(0.1);
      } else if (b.p > a.p + 1e-6) {
        up++;
        expect(b.inlet).toBeGreaterThan(0.9);
        expect(b.outlet).toBeLessThan(0.1);
      }
    }
    expect(up).toBeGreaterThan(50);
    expect(down).toBeGreaterThan(10);
  });
  it('流れた量は減らず、リザーバーは 0〜1 に収まる', () => {
    const { shots } = go('dry', 80, true);
    for (let i = 1; i < shots.length; i++) {
      for (const k of ['flowIn', 'flowOut', 'flowPump'] as const)
        expect(shots[i][k]).toBeGreaterThanOrEqual(shots[i - 1][k]);
      expect(shots[i].tank).toBeGreaterThanOrEqual(0);
      expect(shots[i].tank).toBeLessThanOrEqual(1);
    }
    expect(shots.at(-1)?.flowPump).toBeGreaterThan(0);
  });
});

describe('時刻から記録を読む', () => {
  it('はさむ 2 つと間の位置を返し、端の外は端の値にする', () => {
    const list = [0, 1, 2, 4].map((t) => ({ t }));
    expect(at(list, 3)).toEqual({ a: { t: 2 }, b: { t: 4 }, f: 0.5, i: 2 });
    expect(at(list, -1).i).toBe(0);
    expect(at(list, 9)).toEqual({ a: { t: 4 }, b: { t: 4 }, f: 0, i: 3 });
  });
});
