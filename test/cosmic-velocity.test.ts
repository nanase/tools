/** 宇宙速度: 弾の道のつながりと行き先、必要な速さ、図の名前の置き場所、数値の書式 */
import { describe, expect, it } from 'vitest';
import { climb, heading, needs, type Way } from '../src/tools/cosmic-velocity/climb';
import { distance, duration, need, speed } from '../src/tools/cosmic-velocity/format';
import { HOW } from '../src/tools/cosmic-velocity/how';
import { crosses } from '../src/tools/cosmic-velocity/labels';
import { PRESETS, presetOf } from '../src/tools/cosmic-velocity/presets';
import { KPC, LAT, LON, mapAxes, R_E, V1, V2, V3 } from '../src/tools/cosmic-velocity/space';
import { marks, reach, snap, step, toKnob, toSpeed, V_MAX, V_MIN } from '../src/tools/cosmic-velocity/speed';
import { type Aim, Stage } from '../src/tools/cosmic-velocity/stage';
import { STEPS } from '../src/tools/cosmic-velocity/steps';
import { siteFor, Track } from '../src/tools/cosmic-velocity/track';
import { add, dot, len, unit, type V } from '../src/tools/cosmic-velocity/vec';

const shoot = (v: number, angle = 45, way: Way = 'with', alt = 0): Track =>
  new Track(siteFor(heading(way, v), angle, v, alt), angle, v, alt);
const aim = (v: number, angle = 45, way: Way = 'with', alt = 0): Aim => ({ v, angle, way, alt });

describe('必要な速さ', () => {
  it('地球・太陽系・銀河系の脱出に必要な速さ', () => {
    const [a, b, c] = needs(climb('with')),
      [d, e, f] = needs(climb('against'));
    expect([V1, V2, V3].map((v) => v.toFixed(1))).toEqual(['7.9', '11.2', '16.6']);
    expect(a).toBeCloseTo(V2, 1);
    expect(b).toBeCloseTo(16.65, 1);
    expect(c).toBeGreaterThan(285);
    expect(c).toBeLessThan(297);
    expect(d).toBeCloseTo(V2, 1);
    expect(e).toBeCloseTo(72.8, 1);
    expect(f).toBeGreaterThan(800);
    expect(f).toBeLessThan(825);
  });
});

describe('弾の道', () => {
  it.each([
    [7, 30, 'with', 'fall'],
    [7.9, 0, 'with', 'orbit'],
    [11.1, 45, 'with', 'fall'],
    [11.3, 45, 'with', 'sun'],
    [16.6, 45, 'with', 'sun'],
    [16.7, 45, 'with', 'galaxy'],
    [16.7, 45, 'against', 'sun'],
    [31.8, 45, 'against', 'sunfall'],
    [72, 45, 'against', 'sun'],
    [73, 45, 'against', 'galaxy'],
    [285, 45, 'with', 'galaxy'],
    [300, 45, 'with', 'free'],
  ] as const)('%s km/s・%s°・%s の行き先は %s', (v, angle, way, end) => {
    expect(shoot(v, angle, way).end).toBe(end);
  });

  /** 時刻 a から b まで、比で n 等分した時刻 */
  const spread = (a: number, b: number, n: number): number[] =>
    Array.from({ length: n + 1 }, (_, i) => a * (b / a) ** (i / n));

  it.each([
    [300, 'with'],
    [40, 'with'],
    [900, 'against'],
  ] as const)('%s km/s・%s の道は、発射から銀河系まで途切れない', (v, way) => {
    const tr = shoot(v, 45, way);
    expect(tr.t[0]).toBe(0);
    expect(tr.t.every((t, i) => !i || t > tr.t[i - 1])).toBe(true);
    expect(tr.p.flat().every(Number.isFinite)).toBe(true);
    /* 始まりは砲耳の高さ、終わりは銀河系の中 */
    expect(len(add(tr.at(0), tr.earth(0), -1))).toBeCloseTo(R_E, 1);
    expect(len(tr.at(tr.finish))).toBeGreaterThan(KPC);
    /* どの短い間でも、その間の速さで進める距離しか動かない */
    const joints = [tr.leaveEarth, tr.leaveSun].flatMap((t) => spread(t * (1 - 1e-6), t * (1 + 1e-6), 20)),
      times = [...spread(1, tr.finish, 4000), ...joints].sort((a, b) => a - b);
    for (const [i, t] of times.entries()) {
      if (!i) continue;
      const s = times[i - 1],
        /* 地球・太陽・銀河系の中心から見た速さに、地球と太陽の公転の速さを足した値を超えない */
        limit = Math.max(tr.measure(s).v, tr.measure(t).v) + 300,
        moved = len(add(tr.at(t), tr.at(s), -1));
      expect(moved, `${s} 秒から ${t} 秒`).toBeLessThanOrEqual(limit * (t - s) + 0.1);
    }
  });

  it('重力が替わる所で、進む向きが急に変わらない', () => {
    for (const v of [12, 40, 300, 900]) {
      const tr = shoot(v);
      for (const t of [tr.leaveEarth, tr.leaveSun]) {
        if (t === Infinity) continue;
        const h = t * 1e-4,
          /* 図と同じく、太陽から見た位置で比べる */
          from = (u: number): V => add(tr.at(u), tr.sun(u), -1),
          a = add(from(t), from(t - h), -1),
          b = add(from(t + h), from(t), -1);
        expect(dot(a, b) / (len(a) * len(b)), `${v} km/s`).toBeGreaterThan(0.9999);
      }
    }
  });

  it('水平に遅く打っても、地球の中を通らずに落ちる', () => {
    for (const v of [2, 4, 7, 7.8]) {
      const tr = shoot(v, 0),
        r = tr.p.map((p, i) => len(add(p, tr.earth(tr.t[i]), -1)));
      expect(tr.end).toBe('fall');
      expect(Math.min(...r)).toBeGreaterThan(R_E - 1e-3);
      expect(tr.range).toBeGreaterThan(0.5);
      expect(tr.range).toBeLessThan(30);
    }
  });

  it('半周より長く飛んだときも、飛んだ道に沿って距離を測る', () => {
    const tr = shoot(9, 10);
    expect(tr.end).toBe('fall');
    expect(tr.range).toBeGreaterThan(Math.PI * R_E);
    expect(tr.range).toBeLessThan(2 * Math.PI * R_E);
  });

  it('太陽系をちょうど離れるあたりの速さでも、位置が決まる', () => {
    for (let alt = 0; alt <= 6400; alt += 200)
      for (const v of [72, 72.2, 72.4, 72.6, 72.8]) {
        const tr = shoot(v, 0, 'against', alt);
        expect(tr.p.flat().every(Number.isFinite), `${v} km/s・${alt} km`).toBe(true);
      }
  });

  it('真上に 11.1 km/s で打つと月の距離まで届き、戻ってくる', () => {
    const tr = shoot(11.1, 90);
    expect(tr.end).toBe('fall');
    expect(tr.far).toBeGreaterThan(384400);
  });
});

describe('大砲の場所', () => {
  const DEG = Math.PI / 180;
  /** 弾の真下の緯度と経度 [度] */
  const under = (tr: Track, t: number): [number, number] => {
    const { zero, east, pole } = mapAxes(tr.site.up, tr.site.side),
      n = unit(add(tr.at(t), tr.earth(t), -1));
    return [Math.asin(dot(n, pole)) / DEG, Math.atan2(dot(n, east), dot(n, zero)) / DEG];
  };

  it('どの打ち方でも、日本の地面の上から東へ打つ', () => {
    for (const way of ['with', 'against'] as const)
      for (const v of [2, 7.9, 11.2, 16.7, 300])
        for (const angle of [0, 45]) {
          const tr = shoot(v, angle, way),
            [lat, lon] = under(tr, 0),
            [lat1, lon1] = under(tr, Math.min(1, tr.finish / 2));
          expect(lat).toBeCloseTo(LAT / DEG, 6);
          expect(lon).toBeCloseTo(LON / DEG, 6);
          expect(lon1).toBeGreaterThan(lon);
          expect(Math.abs(lat1 - lat)).toBeLessThan((lon1 - lon) * 0.02);
        }
  });

  it('地球を回る弾は、地球の中心を通る面の上を進み、元の場所へ戻る', () => {
    const tr = shoot(7.9, 0),
      at = (k: number): [number, number] => under(tr, tr.period * k);
    /* 4 分の 1 周で赤道を南へ越え、半周で地球の反対側に来る */
    expect(at(0.25)[0]).toBeCloseTo(0, 1);
    expect(at(0.25)[1]).toBeCloseTo(LON / DEG + 90 - 360, 1);
    expect(at(0.5)[0]).toBeCloseTo(-LAT / DEG, 1);
    expect(at(0.5)[1]).toBeCloseTo(LON / DEG - 180, 1);
    expect(at(1)[0]).toBeCloseTo(LAT / DEG, 1);
    expect(at(1)[1]).toBeCloseTo(LON / DEG, 1);
  });

  it('地球を離れた弾は、選んだ向きへ進む', () => {
    for (const way of ['with', 'against'] as const)
      for (const [v, angle] of [
        [12, 0],
        [16.7, 45],
        [30, 90],
        [300, 20],
      ]) {
        const tr = shoot(v, angle, way),
          t = tr.leaveEarth * 0.999,
          from = (u: number): V => add(tr.at(u), tr.earth(u), -1),
          go = unit(add(from(t), from(t * 0.99), -1));
        expect(dot(go, heading(way, v)), `${way}・${v} km/s・${angle} 度`).toBeGreaterThan(0.999);
      }
  });
});

/** 文字の幅だけを返す、描かないキャンバス */
function blank(w: number, h: number): CanvasRenderingContext2D {
  const nothing = (): unknown => fake,
    fake: unknown = new Proxy(
      {
        canvas: { width: w, height: h, getContext: nothing },
        measureText: (s: string) => ({ width: s.length * 12.5 }),
      },
      {
        get: (o, k) => (k in o ? o[k as keyof typeof o] : nothing),
        set: () => true,
      },
    );
  return fake as CanvasRenderingContext2D;
}

describe('図の名前', () => {
  /* 幅 412 と 1440 の画面での、図の大きさ */
  const SIZES = [
      [378, 308],
      [743, 470],
    ] as const,
    SHOTS = [aim(40), aim(300, 30), aim(300, 75), aim(900, 45, 'against')],
    CASES = SIZES.flatMap(([w, h]) => SHOTS.map((a) => [w, a.v, a.angle, a.way, h, a] as const));

  it.each(CASES)('幅 %s・%s km/s・%s°・%s で、動いている間も線やほかの名前に重ならない', (w, _v, _a, _way, h, a) => {
    const s = new Stage(blank(w, h), a, false),
      dt = 1 / 30,
      seen = new Set<string>();
    let most = 0;
    s.resize(w, h);
    s.launch();
    for (let i = 0; i < 40 / dt && !s.sim.done; i++) {
      s.advance(dt);
      s.draw(dt, 1);
      const { placed, labels } = s.overlay,
        { path } = labels;
      if (s.sim.cam.scale < 2 * R_E) most = Math.max(most, s.muzzleGap());
      for (const [n, p] of placed.entries()) {
        const at = `${p.text}・${(i * dt).toFixed(1)} 秒`;
        seen.add(p.text);
        for (let j = 0; j < path.length; j += 4)
          if (crosses(p.box, path[j], path[j + 1], path[j + 2], path[j + 3])) expect.fail(`${at} が弾の道と重なる`);
        for (const q of placed.slice(n + 1)) {
          const over = p.box[0] < q.box[2] && p.box[2] > q.box[0] && p.box[1] < q.box[3] && p.box[3] > q.box[1];
          if (over) expect.fail(`${at} が ${q.text} と重なる`);
        }
      }
    }
    expect(s.sim.done || s.sim.t > (s.sim.track?.leaveSun ?? Infinity)).toBe(true);
    expect([...seen]).toEqual(expect.arrayContaining(['弾', '太陽']));
    /* 線は砲口の先から始まる */
    expect(most).toBeLessThan(1.5);
  });
});

describe('操作と文字', () => {
  it('つまみの位置と速さは互いに戻せる', () => {
    for (let x = 0; x <= 1; x += 0.05) expect(toKnob(toSpeed(x))).toBeCloseTo(x, 9);
    expect(toSpeed(0)).toBeCloseTo(V_MIN, 9);
    expect(toSpeed(1)).toBeCloseTo(V_MAX, 9);
  });
  it('＋と − は、選べる速さだけを順に通る', () => {
    let v = V_MIN;
    for (let i = 0; v < V_MAX; i++) {
      const next = snap(step(v, 1));
      expect(next).toBeGreaterThan(v);
      expect(snap(step(next, -1))).toBeCloseTo(v, 9);
      v = next;
      expect(i).toBeLessThan(1000);
    }
  });
  it('目盛りを押すと、その速さで目的の所へ届く', () => {
    for (const way of ['with', 'against'] as const) {
      const table = climb(way);
      for (const alt of [0, 5, 100, 400, 500, 3000, 6400]) {
        const [one, two, three, four] = marks(table, 'one', way, alt, 45).map((m) => reach(m.v)),
          at = `${way}・${alt} km`;
        expect(shoot(one, 0, way, alt).end, at).toBe('orbit');
        expect(shoot(two, 45, way, alt).end, at).toMatch(/^sun/);
        expect(shoot(three, 45, way, alt).end, at).toBe('galaxy');
        expect(shoot(four, 45, way, alt).end, at).toBe('free');
      }
    }
  });
  it('例は、選んだ後も同じ例と分かる', () => {
    expect(new Set(PRESETS.map((p) => p.v)).size).toBe(PRESETS.length);
    for (const p of PRESETS)
      expect(presetOf(p.mode, { v: p.speed, ...(p.aim ?? { angle: 30, alt: 0, way: 'with' }) })).toBe(p.v);
  });
  it('例の名前のとおりの結果になる', () => {
    const end = (id: string): string | undefined => {
      const p = PRESETS.find((q) => q.v === id);
      return p?.aim && shoot(p.speed, p.aim.angle, p.aim.way, p.aim.alt).end;
    };
    expect(['drop', 'orbit', 'moon', 'leave', 'stay', 'sun', 'free'].map(end)).toEqual([
      'fall',
      'orbit',
      'fall',
      'galaxy',
      'sun',
      'sunfall',
      'free',
    ]);
  });
  it('数値の書式', () => {
    expect([0.05, 1.06, 494, 384400, 4.5e9, 2.4e11].map(distance)).toEqual([
      '50 m',
      '1.1 km',
      '494 km',
      '38 万 km',
      '45 億 km',
      '2,400 億 km',
    ]);
    expect([distance(9.4607e13), distance(8.2 * KPC)]).toEqual(['10 光年', '2.7 万光年']);
    expect([3, 60, 600, 7200, 864000, 3.2e9, 7e15].map(duration)).toEqual([
      '3.0 秒',
      '60 秒',
      '10 分',
      '2.0 時間',
      '10 日',
      '101 年',
      '2.2 億年',
    ]);
    expect([speed(7.9), speed(99.96), need(16.649), need(291.8)]).toEqual(['7.9', '100', '16.7', '約 290']);
  });
  it('しくみの図は段と同じ数だけある', () => {
    expect(Object.keys(HOW)).toHaveLength(STEPS.length);
  });
});
