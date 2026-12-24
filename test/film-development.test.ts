/** フィルムの現像のページの計算: メーカーの資料との一致、工程ごとのフィルムの状態、判定、見る位置 */
import { describe, expect, it } from 'vitest';
import { Camera, LEVELS, layoutOf, levelOf, WIDE } from '../src/tools/film-development/camera';
import {
  at20,
  BASE,
  density,
  densityAt,
  FULL,
  fogOf,
  gradient,
  paper,
  standard,
  T_STD,
} from '../src/tools/film-development/curve';
import { COURSES, PARAMS } from '../src/tools/film-development/params';
import {
  type Course,
  DEVELOP,
  filmAt,
  type Setup,
  STAGES,
  stageAt,
  startOf,
  TOTAL,
} from '../src/tools/film-development/process';
import { caption, LONGEST_TEXT, LONGEST_WHY, minutes, verdict } from '../src/tools/film-development/words';

/* 値の出どころは SOURCES.md の「特性曲線」。露光量の対数 −3.4 から 0.2 おきの濃度 */
const MEASURED: Readonly<Record<number, readonly number[]>> = {
  6: [
    0.271, 0.273, 0.283, 0.305, 0.342, 0.393, 0.462, 0.542, 0.632, 0.725, 0.831, 0.944, 1.057, 1.167, 1.273, 1.379,
    1.482, 1.581, 1.671,
  ],
  8: [
    0.29, 0.299, 0.315, 0.348, 0.409, 0.496, 0.602, 0.713, 0.829, 0.948, 1.075, 1.206, 1.336, 1.465, 1.589, 1.71, 1.824,
    1.929, 2.024,
  ],
  10: [
    0.307, 0.32, 0.344, 0.392, 0.479, 0.599, 0.735, 0.874, 1.018, 1.16, 1.304, 1.451, 1.599, 1.742, 1.887, 2.022, 2.142,
    2.249, 2.352,
  ],
  12: [
    0.328, 0.346, 0.378, 0.446, 0.564, 0.72, 0.892, 1.067, 1.237, 1.401, 1.565, 1.73, 1.891, 2.044, 2.197, 2.343, 2.466,
    2.577, 2.678,
  ],
};
/** 仕上がりが同じになる温度と時間 [°C, 分]。大型タンクの表 */
const TIMES = [
  [18, 9.25],
  [20, 7.75],
  [21, 7],
  [22, 6.5],
  [24, 5.5],
] as const;

const setup = (o: Partial<Setup> = {}): Setup => ({ ev: 0, c: 20, min: T_STD, course: 'none', ...o });
const every = COURSES.map(([v]) => v);

describe('特性曲線', () => {
  it('資料の 4 本の曲線との差が、濃度で 0.05 以内に収まる', () => {
    for (const [t, ds] of Object.entries(MEASURED))
      ds.forEach((d, i) => {
        expect(Math.abs(density(-3.4 + 0.2 * i, Number(t)) - d)).toBeLessThan(0.05);
      });
  });
  it('温度ごとの標準の時間が、資料の表と 0.25 分以内で合う', () => {
    for (const [c, min] of TIMES) expect(Math.abs(standard(c) - min)).toBeLessThanOrEqual(0.25);
  });
  it('標準の時間の明暗の差は、資料の目標の 0.56 になる', () => {
    expect(gradient(T_STD)).toBeCloseTo(0.56, 2);
    for (const [c] of TIMES) expect(gradient(at20(standard(c), c))).toBeCloseTo(0.56, 2);
  });
  it('光が多いほど、時間が長いほど濃くなる', () => {
    for (let t = 1; t <= 57; t += 4)
      for (let x = -5; x < 2; x += 0.5) {
        expect(density(x + 0.5, t)).toBeGreaterThan(density(x, t));
        expect(density(x, t + 1)).toBeGreaterThan(density(x, t));
      }
  });
  it('資料にある時間では、すべての粒が銀になった濃さに届かない', () => {
    expect(density(1, 12)).toBeLessThan(BASE + FULL);
  });
  it('印画紙は、薄いネガほど黒くなる', () => {
    expect(paper(0.27)).toBeGreaterThan(1.9);
    expect(paper(2)).toBeLessThan(0.1);
  });
});

describe('工程', () => {
  it('秒から求めた工程が、始まりの時刻と合う', () => {
    STAGES.forEach((_, i) => {
      expect(stageAt(startOf(i) + 0.001)[0]).toBe(i);
    });
    expect(stageAt(-1)).toEqual([0, 0]);
    expect(stageAt(TOTAL)[0]).toBe(STAGES.length - 1);
    expect(stageAt(TOTAL)[1]).toBeCloseTo(1, 9);
  });
  it('手順どおりなら、現像で像ができ、定着で結晶がなくなる', () => {
    const q = setup();
    expect(filmAt(q, 0, 1)).toMatchObject({ shot: 1, dev: 0, halide: 1, print: 0 });
    expect(filmAt(q, 1, DEVELOP).dev).toBeCloseTo(T_STD, 6);
    expect(filmAt(q, 2, 1).halide).toBe(1);
    expect(filmAt(q, 3, 1).halide).toBe(0);
    expect(filmAt(q, 5, 1)).toMatchObject({ halide: 0, print: 1, leak: 0, stain: 0 });
  });
  it('先に定着すると、現像が進まず結晶もなくなる', () => {
    const f = filmAt(setup({ course: 'fixfirst' }), 1, 1);
    expect(f).toMatchObject({ dev: 0, halide: 0 });
  });
  it('定着を忘れると、結晶が残って黒ずむ', () => {
    expect(filmAt(setup({ course: 'nofix' }), 5, 1)).toMatchObject({ halide: 1, stain: 1 });
  });
  it('光が入るのは現像の途中で、その前には影響しない', () => {
    const q = setup({ course: 'light' });
    expect(filmAt(q, 1, 0.2).leak).toBe(0);
    expect(filmAt(q, 1, 1).leak).toBeGreaterThan(0);
  });
  it('どの手順でも、工程の境で状態が飛ばない', () => {
    for (const course of every)
      for (let i = 1; i < STAGES.length; i++) {
        const q = setup({ course }),
          a = filmAt(q, i - 1, 1),
          b = filmAt(q, i, 0);
        for (const k of Object.keys(a) as (keyof typeof a)[]) expect(b[k], `${course} ${i} ${k}`).toBeCloseTo(a[k], 6);
      }
  });
});

describe('仕上がりの判定', () => {
  const name = (o: Partial<Setup>): string => verdict(setup(o))[0];
  it('標準と、温度に合わせた時間では良好になる', () => {
    expect(name({})).toBe('良好');
    for (const c of [18, 24, 28]) expect(name({ c, min: standard(c) })).toBe('良好');
  });
  it('条件の外し方に合った名前になる', () => {
    expect(name({ ev: -3 })).toBe('露出不足');
    expect(name({ ev: 3 })).toBe('露出過多');
    expect(name({ min: 3 })).toBe('現像不足');
    expect(name({ min: 20 })).toBe('現像しすぎ');
    expect(name({ c: 28 })).toBe('現像しすぎ');
    expect(name({ ev: -3, min: 3 })).toBe('露出不足と現像不足');
    expect(name({ ev: 3, min: 20 })).toBe('露出過多と現像しすぎ');
  });
  it('判定の文が、ネガとプリントの濃さと食い違わない', () => {
    const usual = paper(densityAt(0, T_STD));
    for (let ev = -4; ev <= 4; ev += 0.5)
      for (let min = 1; min <= 24; min += 0.25) {
        const [n, why] = verdict(setup({ ev, min })),
          at = `${ev} EV ${min} 分 ${n}`,
          print = paper(densityAt(ev, min)),
          shade = densityAt(-3 + ev, min) - fogOf(min);
        if (why.includes('白')) expect(print, at).toBeLessThan(usual);
        if (why.includes('プリントが暗く')) expect(print, at).toBeGreaterThan(usual);
        if (n === '良好') {
          expect(shade, at).toBeGreaterThanOrEqual(0.05);
          expect(print, at).toBeGreaterThan(0.25);
          expect(print, at).toBeLessThan(1.5);
        }
      }
  });
  it('足りない露出は長い現像で、多すぎる露出は短い現像で、ある程度まで補える', () => {
    expect(name({ ev: -1, min: 10 })).toBe('良好');
    expect(name({ ev: 2, min: 6 })).toBe('良好');
    expect(name({ ev: -1 })).toBe('やや露出不足');
    expect(name({ min: 5.5 })).toBe('やや現像不足');
    expect(name({ min: 12 })).toBe('やや現像しすぎ');
  });
  it('露出が足りないと、暗い所の像が消える', () => {
    const seen = (ev: number): number => densityAt(-3 + ev, T_STD) - fogOf(T_STD);
    expect(seen(0)).toBeGreaterThan(0.05);
    expect(seen(-3)).toBeLessThan(0.05);
  });
  it('高さを取る文が、入りうる文のうち最も長い', () => {
    const whys: string[] = [],
      texts: string[] = [];
    for (const course of every)
      for (let ev = -4; ev <= 4; ev++)
        for (let min = 1; min <= 24; min++) whys.push(verdict(setup({ course, ev, min }))[1]);
    for (const course of every)
      for (let i = 0; i < STAGES.length; i++)
        for (let f = 0; f <= 1; f += 0.1) texts.push(caption(i, f, setup({ course })).text);
    expect(Math.max(...whys.map((s) => s.length))).toBe(LONGEST_WHY.length);
    expect(Math.max(...texts.map((s) => s.length))).toBe(LONGEST_TEXT.length);
  });
  it('時間は、入力の刻みと同じ 0.25 分で書く', () => {
    expect(minutes(6.13)).toBe('6.25 分');
    expect(minutes(5)).toBe('5 分');
    expect(PARAMS.find((d) => d.k === 'min')?.lin?.step).toBe(0.25);
  });
  it('既定値は標準の条件', () => {
    const v = Object.fromEntries(PARAMS.map((d) => [d.k, d.v])) as unknown as Setup;
    expect(verdict({ ...v, course: COURSES[0][0] as Course })[0]).toBe('良好');
  });
});

describe('見る位置', () => {
  const pc = layoutOf(766, 528),
    sp = layoutOf(380, 560);
  it('画面とフィルムの位置を行き来できる', () => {
    for (const l of [pc, sp]) {
      const cam = new Camera();
      cam.zoom(l, 0.1, 200, 150);
      const [x, y] = cam.toFilm(l, 120, 90),
        [px, py] = cam.toPx(l, x, y);
      expect(px).toBeCloseTo(120, 6);
      expect(py).toBeCloseTo(90, 6);
    }
  });
  it('拡大しても、指した点が動かない', () => {
    const cam = new Camera(),
      before = cam.toFilm(pc, 200, 260);
    cam.zoom(pc, 0.05, 200, 260);
    const after = cam.toFilm(pc, 200, 260);
    expect(after[0]).toBeCloseTo(before[0], 6);
    expect(after[1]).toBeCloseTo(before[1], 6);
  });
  it('縮小しきると、写真全体に戻る', () => {
    const cam = new Camera();
    cam.zoom(pc, 0.01, 300, 200);
    expect(cam.whole).toBe(false);
    cam.zoom(pc, 1e6, 10, 10);
    expect(cam.look).toEqual({ x: 0, y: 0, w: WIDE });
    expect(cam.whole).toBe(true);
  });
  it('段を選ぶと、そこへ着いて止まる。動きを減らす設定では一度に着く', () => {
    for (const jump of [false, true]) {
      const cam = new Camera();
      cam.go(1000, -2000, LEVELS.one);
      let n = 1;
      while (cam.step(1 / 60, jump) && n < 999) n++;
      expect(cam.look).toEqual({ x: 1000, y: -2000, w: LEVELS.one });
      expect(n).toBeLessThan(jump ? 2 : 180);
    }
  });
  it('寄る速さは、画面の更新の速さで変わらない', () => {
    const widthAt = (hz: number): number => {
      const cam = new Camera();
      cam.go(1000, -2000, LEVELS.many);
      for (let i = 0; i < hz / 2; i++) cam.step(1 / hz, false);
      return Math.log(cam.look.w);
    };
    expect(widthAt(120)).toBeCloseTo(widthAt(60), 1);
    expect(widthAt(30)).toBeCloseTo(widthAt(60), 0);
  });
  it('段の幅の近くだけを、その段とみなす', () => {
    for (const [k, w] of Object.entries(LEVELS)) expect(levelOf(w * 1.05)).toBe(k);
    expect(levelOf(40)).toBe('');
    expect(levelOf(WIDE * 0.6)).toBe('');
  });
  it('寄っている途中は、行き先の段を示す', () => {
    const cam = new Camera();
    cam.go(0, 0, LEVELS.one);
    cam.step(1 / 60, false);
    expect(cam.level).toBe('one');
  });
  it('丸い窓は、図の中に収まる', () => {
    for (const l of [pc, sp])
      for (const [x, y] of l.loupes) {
        expect(x - l.r).toBeGreaterThanOrEqual(0);
        expect(x + l.r).toBeLessThanOrEqual(l.w);
        expect(y - l.r).toBeGreaterThanOrEqual(0);
        expect(y + l.r).toBeLessThanOrEqual(l.h);
      }
  });
});
