/** マクスウェルの悪魔の変種: 部屋の形・扉の数・通路・判断のかたより */
import { describe, expect, it } from 'vitest';
import { Gas, type Mode, type Rule } from '../src/tools/maxwell-demon/gas';
import { buildRooms, gapMax, inRoom, type Layout, lenMax, type RoomSpec } from '../src/tools/maxwell-demon/rooms';

const energy = (g: Gas): number => {
  let e = 0;
  for (let i = 0; i < g.n; i++) e += 0.5 * g.speed(i) ** 2;
  return e;
};
/** 気体・記録・消去の熱の合計 [k] */
const total = (g: Gas): number => g.entropy() + g.memory() + g.heat();

/** 部屋の形を決めて置き直した気体 */
const gasIn = (spec: Partial<RoomSpec>, n: number, o: { mode?: Mode; hot?: number; rule?: Rule } = {}): Gas => {
  const g = new Gas(n);
  g.setRooms({ layout: 'half', doors: 1, gap: 0.12, len: 0, ...spec });
  g.hot = o.hot ?? 1;
  g.mode = o.mode ?? 'temp';
  if (o.rule) g.rule = o.rule;
  g.cap = 64;
  g.reset(n);
  return g;
};
const SPECS: Partial<RoomSpec>[] = [
  { doors: 4 },
  { doors: 2, len: 0.2 },
  { len: 0.4 },
  { layout: 'core' },
  { layout: 'core', doors: 4, len: 0.2 },
];

describe('マクスウェルの悪魔の部屋の形', () => {
  it('扉は仕切りに収まり、重ならない', () => {
    for (const layout of ['half', 'core'] as Layout[])
      for (const doors of [1, 2, 3, 4]) {
        const R = buildRooms({ layout, doors, gap: 0.6, len: 0.9 });
        expect(R.list).toHaveLength(doors);
        expect(R.gap).toBeLessThanOrEqual(gapMax(layout, doors));
        expect(R.len).toBe(lenMax(layout));
        expect(R.vol[0] + R.vol[1]).toBeCloseTo(1, 12);
        for (const d of R.list) expect(d.tail).toBeGreaterThan(0);
        for (const q of R.solids) {
          expect(q.x1 - q.x0).toBeGreaterThan(0);
          expect(q.y1 - q.y0).toBeGreaterThan(0);
        }
        if (layout === 'half')
          for (let j = 1; j < doors; j++) expect(R.list[j].y - R.list[j - 1].y).toBeGreaterThan(R.gap);
      }
  });

  it('分子は壁を抜けず、運動エネルギーも変わらない', () => {
    for (const spec of SPECS) {
      const g = gasIn(spec, 150, { hot: spec.layout === 'core' ? 2 : 1 }),
        e0 = energy(g);
      for (let k = 0; k < 10; k++) {
        g.run(0.5);
        for (let i = 0; i < g.n; i++)
          if (!g.pass[i]) expect(inRoom(g.rooms, g.side[i] ? 0 : 1, g.x[i], g.y[i], 0), `${i}`).toBe(false);
      }
      expect(g.meas).toBeGreaterThan(0);
      expect(energy(g) / e0).toBeCloseTo(1, 9);
    }
  });

  it('通路の途中で扉の幅を狭めても、分子は壁に埋まらない', () => {
    for (const spec of [
      { len: 0.4, gap: 0.6 },
      { layout: 'core', doors: 4, len: 0.2, gap: 0.27 },
    ] as const) {
      const g = gasIn(spec, 300);
      g.run(2);
      g.gap = 0.05;
      for (const q of g.rooms.solids)
        for (let i = 0; i < g.n; i++)
          expect(g.x[i] > q.x0 && g.x[i] < q.x1 && g.y[i] > q.y0 && g.y[i] < q.y1).toBe(false);
    }
  });

  it('分子が多ければ、どの部屋の形でも記録まで含めた合計は負にならない', () => {
    for (const spec of SPECS)
      for (const mode of ['temp', 'press', 'slow', 'fast'] as Mode[]) {
        const g = gasIn(spec, 150, { mode, hot: spec.layout === 'core' ? 2 : 1 });
        expect(total(g)).toBeCloseTo(0, 9);
        for (let k = 0; k < 10; k++) {
          g.run(0.5);
          expect(total(g), `${JSON.stringify(spec)} ${mode} ${k}`).toBeGreaterThanOrEqual(-1e-9);
        }
      }
  });

  it('真ん中の部屋は、外と同じ密度で置いて中だけ熱くする', () => {
    const g = gasIn({ layout: 'core', doors: 4 }, 200, { hot: 2 }),
      { N, T } = g.stats();
    expect(T[0]).toBeCloseTo(1, 10);
    expect(T[1]).toBeCloseTo(2, 10);
    expect(N[1] / 200).toBeCloseTo(g.rooms.vol[1], 2);
  });
});

describe('初めから温度差があるときのエントロピー', () => {
  it('扉を開けたままで温度差がならされると、増えた分を数える', () => {
    const g = gasIn({ layout: 'core', doors: 4, gap: 0.22 }, 200, { mode: 'none', hot: 2 });
    expect(g.entropy()).toBeCloseTo(0, 9);
    g.run(12);
    const s = g.entropy();
    expect(s).toBeGreaterThan(5);
    /* 扉を閉じても、増えた分は残る */
    g.mode = 'temp';
    expect(g.entropy()).toBeCloseTo(s, 9);
  });

  it('同じ温度から始めたら、開けている間は 0', () => {
    const g = gasIn({ doors: 2 }, 100, { mode: 'none' });
    g.run(3);
    expect(g.entropy()).toBeCloseTo(0, 9);
  });
});

describe('マクスウェルの悪魔が 2 匹以上のとき', () => {
  it('悪魔ごとに記憶を持ち、満杯になった悪魔だけが消す', () => {
    const g = gasIn({ doors: 3, gap: 0.2 }, 200);
    g.cap = 16;
    g.run(10);
    expect(g.demons).toHaveLength(3);
    for (const d of g.demons) {
      expect(d.tape.length).toBeLessThanOrEqual(16);
      expect(d.erased % 16).toBe(0);
    }
    expect(new Set(g.demons.map((d) => d.erasedAt)).size).toBe(3);
    expect(g.demons.reduce((s, d) => s + d.tape.length + d.erased, 0)).toBe(g.meas);
  });

  it('扉が多いほど判断が増える', () => {
    const meas = (doors: number) => {
      const g = gasIn({ doors }, 200);
      g.run(8);
      return g.meas;
    };
    expect(meas(4)).toBeGreaterThan(2.5 * meas(1));
  });

  it('混んだ通路では、同じ分子を続けて判断することが増える', () => {
    /** 0.6 秒以内に同じ分子をもう一度判断した割合 */
    const again = (len: number) => {
      const g = gasIn({ len }, 200),
        at = new Map<number, number>();
      let m = 0,
        c = 0;
      while (g.t < 12) {
        g.step(1 / 600);
        if (g.meas === m || !g.last) continue;
        m = g.meas;
        if (g.t - (at.get(g.last.i) ?? -9) < 0.6) c++;
        at.set(g.last.i, g.t);
      }
      return c / m;
    };
    expect(again(0.4)).toBeGreaterThan(1.5 * again(0));
  });

  it('手で開けると全部の扉が開き、扉ごとに記録する', () => {
    const g = gasIn({ layout: 'core', doors: 4 }, 20, { mode: 'hand' });
    g.setHand(true);
    expect([0, 1, 2, 3].every((j) => g.open(j))).toBe(true);
    g.setHand(false);
    expect(g.meas).toBe(8);
    /* 開けたまま置き直したら、閉じた状態から始める */
    g.setHand(true);
    g.reset();
    g.setHand(false);
    expect(g.meas).toBe(0);
    g.setHand(true);
    g.setHand(false);
    expect(g.demons.map((d) => d.tape.join(''))).toEqual(['10', '10', '10', '10']);
  });
});

describe('判断のかたよった悪魔', () => {
  it('遅い分子だけを両側から通すと、同じ温度の部屋に大きな温度差はできない', () => {
    const run = (mode: Mode) => {
      const g = gasIn({ doors: 2, gap: 0.22 }, 200, { mode });
      g.run(12);
      const { T } = g.stats();
      return Math.abs(T[1] - T[0]) * 300;
    };
    expect(run('slow')).toBeLessThan(80);
    expect(run('temp')).toBeGreaterThan(250);
  });

  it('熱い部屋は、遅い分子だけを通すと開けたままより冷めにくい', () => {
    const diff = (mode: Mode) => {
      const g = gasIn({ layout: 'core', doors: 4, gap: 0.22 }, 200, { mode, hot: 2 });
      let s = 0;
      for (let k = 0; k < 10; k++) {
        g.run(1);
        const { T } = g.stats();
        s += (T[1] - T[0]) / 10;
      }
      return s;
    };
    expect(diff('slow')).toBeGreaterThan(2 * diff('none'));
  });

  it('右からの遅い分子だけを通すと、左は増えて冷たくなる', () => {
    const g = gasIn({ doors: 2, gap: 0.22 }, 200, {
      mode: 'rule',
      rule: [
        [false, false],
        [false, true],
      ],
    });
    g.run(20);
    const { N, T } = g.stats();
    expect(N[0]).toBeGreaterThan(120);
    expect(T[0]).toBeLessThan(0.9);
    expect(T[1]).toBeGreaterThan(1.1);
  });
});
