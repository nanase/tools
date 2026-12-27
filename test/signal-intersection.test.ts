/** 信号つき交差点の計算: 道の寸法、信号の切り替わり、車と歩行者の流れ、設定を変えた後の見込み */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Palette } from '../src/lib/street/colors';
import { corners, front, SPEC, tail } from '../src/tools/signal-intersection/driving';
import { paintGround, roadOutline } from '../src/tools/signal-intersection/ground';
import { ARROW_MAX, TIME_DEFS } from '../src/tools/signal-intersection/params';
import {
  axisOf,
  type Bay,
  bayOf,
  demandOf,
  EXAMPLE_IDS,
  exampleOf,
  PRESETS,
} from '../src/tools/signal-intersection/presets';
import { CROSSWALK, type Cross, type Layout, Road, SIDEWALK, toArm } from '../src/tools/signal-intersection/road';
import { Scenario } from '../src/tools/signal-intersection/scenario';
import { Plan, type Timing } from '../src/tools/signal-intersection/signal';
import { heads, poles } from '../src/tools/signal-intersection/town';
import { type Flow, Traffic } from '../src/tools/signal-intersection/traffic';

const BAYS: readonly Bay[] = ['none', 'left', 'right', 'both'];
const CROSSES: readonly Cross[] = ['none', 'zebra', 'scramble'];
const layout = (ew: [number, Bay], ns: [number, Bay], cross: Cross = 'zebra'): Layout => ({
  axes: [axisOf(...ew), axisOf(...ns)],
  cross,
});
const timing = (o: Partial<Timing> = {}): Timing => ({
  green: [35, 35],
  arrow: [0, 0],
  yellow: 3,
  allRed: 2,
  walk: 40,
  ...o,
});
const flow = (cars: number, o: Partial<Flow> = {}): Flow => ({
  cars: [cars, cars, cars, cars],
  left: 0.2,
  right: 0.2,
  bus: 0.05,
  bike: 0.08,
  walkers: 100,
  ...o,
});
const run = (t: Traffic, seconds: number, each?: () => void): Traffic => {
  for (let k = 0; k < seconds * 10; k++) {
    t.step();
    each?.();
  }
  return t;
};
/** 暖機と見込みの計算を最後まで進める */
const settle = (s: Scenario): Scenario => {
  while (s.busy) s.work(50);
  return s;
};

type XY = { x: number; y: number };
/** 点が多角形の内側にあるか */
const inside = (p: XY, pts: readonly XY[]): boolean =>
  pts.reduce((odd, a, i) => {
    const b = pts[(i + 1) % pts.length];
    return a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y) ? !odd : odd;
  }, false);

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
function collisions({ cars, walkers, road }: Traffic, still: readonly { x: number; y: number; r: number }[]): number {
  let n = 0;
  const near = cars.filter((c) => Math.hypot(c.x, c.y) < 75),
    shapes = near.map((c) => corners(c, 0.08));
  for (let a = 0; a < near.length; a++)
    for (let b = a + 1; b < near.length; b++)
      if (Math.hypot(near[a].x - near[b].x, near[a].y - near[b].y) < 14 && overlap(shapes[a], shapes[b])) n++;
  const touch = (w: { x: number; y: number }, r = 0): number =>
    near.filter((c) => {
      const ahead = (w.x - c.x) * c.hx + (w.y - c.y) * c.hy,
        side = (w.y - c.y) * c.hx - (w.x - c.x) * c.hy;
      return ahead < SPEC[c.kind].nose + r && ahead > -tail(c) - r && Math.abs(side) < SPEC[c.kind].wid / 2 + r;
    }).length;
  for (const p of still) n += touch(p, p.r);
  for (const p of walkers) if (p.s >= p.route.k0 && p.s <= p.route.k1) n += touch(road.walkAt(p.route, p.s, p.off));
  return n;
}

describe('道の寸法', () => {
  it('どの車線の組でも、道すじが途切れず、停止線・右折を待つ所・出口の順が保たれる', () => {
    for (const through of [1, 2, 3])
      for (const bay of BAYS)
        for (const cross of CROSSES) {
          const road = new Road(layout([through, bay], [4 - through, 'right'], cross)),
            name = `${through} 車線・${bay}・${cross}`;
          for (const p of road.paths) {
            expect(p.stop, name).toBeLessThan(p.arc0 + 0.01 + (p.move === 'S' ? p.end : 0));
            expect(p.out[1], name).toBeLessThan(p.end);
            /* 曲がり始めの点の間隔は、ほかの所より 1 つぶんまで広い */
            let a = road.at(p, 0);
            for (let s = 0.5; s <= p.end; s += 0.5) {
              const b = road.at(p, s);
              expect(Math.hypot(b.x - a.x, b.y - a.y), `${name} の ${s} m`).toBeLessThan(0.76);
              a = b;
            }
            if (p.move !== 'R') continue;
            expect(road.waitAt(p), name).toBeGreaterThan(p.stop);
            expect(road.waitAt(p), name).toBeLessThan(p.out[0]);
            /* 待つ乗用車の後ろが、横断歩道に掛からない */
            if (cross === 'zebra') expect(road.waitAt(p) - SPEC.car.len, name).toBeGreaterThan(p.stop + 6);
          }
        }
  });
  it('専用レーンを足すと、右折は中央の車線から、左折は端の車線から曲がる', () => {
    const road = new Road(layout([2, 'both'], [1, 'none'])),
      lane = (arm: number, move: string) => road.paths.find((p) => p.arm === arm && p.move === move)?.lane;
    expect([lane(0, 'R'), lane(0, 'L')]).toEqual([-1, 2]);
    expect([lane(1, 'R'), lane(1, 'L')]).toEqual([0, 0]);
  });
});

describe('信号機の位置', () => {
  /** 描いている車道の輪郭を o だけ広げた多角形 */
  const outline = (road: Road, o: number): XY[] => {
    const pts: XY[] = [],
      g = { beginPath() {}, closePath() {}, lineTo: (x: number, y: number) => pts.push({ x, y }) };
    roadOutline(g as unknown as CanvasRenderingContext2D, road, o);
    return pts;
  };
  /** 点 p と線分 ab の距離 */
  const away = (p: XY, a: XY, b: XY): number => {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
  };
  const axes = [1, 2, 3].flatMap((through) => BAYS.map((bay): [number, Bay] => [through, bay]));

  /* 位置には使わない、道すじどうしの関係の計算を省いて速くする */
  beforeAll(() => {
    vi.spyOn(Road.prototype as unknown as { relate(): void }, 'relate').mockImplementation(() => {});
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });
  /** すべての車線の組で、外れたものを集める */
  const each = (cross: Cross, look: (road: Road, check: (ok: boolean, what: string) => void) => void): string[] => {
    const bad: string[] = [];
    for (const ew of axes)
      for (const ns of axes)
        look(new Road(layout(ew, ns, cross)), (ok, what) => {
          if (!ok) bad.push(`東西 ${ew.join('・')}、南北 ${ns.join('・')}: ${what}`);
        });
    return bad;
  };

  it.each(CROSSES)('横断歩道が %s のとき、どの車線の組でも、柱は縁石から 0.5 m 以上離れて歩道に立つ', (cross) => {
    expect(
      each(cross, (road, check) => {
        const all = poles(road),
          kerb = outline(road, 0.5),
          back = outline(road, SIDEWALK - 0.5);
        check(all.length === (cross === 'none' ? 8 : 16), '柱の数');
        for (const [i, p] of all.entries()) {
          check(!inside(p, kerb), `柱 ${i} が縁石に近い`);
          check(inside(p, back), `柱 ${i} が歩道の外`);
          check(
            all.slice(i + 1).every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 1),
            `柱 ${i} がほかの柱に近い`,
          );
        }
      }),
    ).toEqual([]);
  });
  it.each(CROSSES)('横断歩道が %s のとき、どの車線の組でも、灯器は来る車の車線の上にある', (cross) => {
    expect(
      each(cross, (road, check) => {
        for (const [i, { arm, at }] of heads(road).entries()) {
          const [x, y] = at(0, 0, 0),
            l = toArm(arm, x, y),
            sec = road.sec(arm);
          check(l.y > sec.mid && l.y < sec.in, `灯器 ${i} が車線の外`);
          /* 1 つは交差点の向こう側、もう 1 つは停止線の横 */
          check(i % 2 ? Math.abs(l.x - road.stopX[arm % 2]) < 1 : l.x < -road.other(arm).in, `灯器 ${i} の前後の位置`);
        }
      }),
    ).toEqual([]);
  });
  it.each(['zebra', 'scramble'] as const)(
    '横断歩道が %s のとき、どの車線の組でも、歩行者の体は柱に触れない',
    (cross) => {
      const steps = [0, 0.25, 0.5, 0.75, 1];
      expect(
        each(cross, (road, check) => {
          const all = poles(road);
          for (let arm = 0; arm < 4; arm++)
            for (const u of steps)
              for (const v of steps) {
                const routes = [road.walkAcross(arm, 1, u, v), road.walkAcross(arm, -1, u, v)];
                if (cross === 'scramble') routes.push(road.walkDiagonal(arm, u, v));
                for (const { pts } of routes)
                  for (const [i, p] of all.entries()) {
                    const gap = Math.min(...pts.slice(1).map((b, k) => away(p, pts[k], b))) - p.r;
                    /* 体の半分の幅は 0.24 m */
                    check(gap > 0.25, `柱 ${i} と道 ${arm} の歩行者（${u}・${v}）の間が ${gap.toFixed(2)} m`);
                  }
              }
        }),
      ).toEqual([]);
    },
  );
});

describe('道路の標示', () => {
  interface Mark {
    kind: 'fill' | 'stroke';
    pts: XY[];
    dash: boolean;
    /** 塗ったときに適用されていた切り抜きの輪郭 */
    clips: readonly XY[][];
  }
  /** 地面の絵の塗りと線を、点の並びと切り抜きの輪郭で集める */
  const marks = (road: Road): Mark[] => {
    const out: Mark[] = [];
    let pts: XY[] = [],
      dash = false,
      clips: XY[][] = [];
    const saved: XY[][][] = [];
    const g = {
      beginPath() {
        pts = [];
      },
      lineTo: (x: number, y: number) => pts.push({ x, y }),
      setLineDash(d: number[]) {
        dash = d.length > 0;
      },
      fill: () => out.push({ kind: 'fill', pts, dash, clips }),
      stroke: () => out.push({ kind: 'stroke', pts, dash, clips }),
      closePath() {},
      ellipse() {},
      fillRect() {},
      save: () => saved.push(clips),
      restore() {
        clips = saved.pop() ?? [];
      },
      clip() {
        clips = [...clips, pts];
      },
    };
    paintGround(g as unknown as CanvasRenderingContext2D, road, { css: {} } as unknown as Palette);
    return out;
  };
  const axes = [1, 2, 3].flatMap((through) => BAYS.map((bay): [number, Bay] => [through, bay]));
  const roads = (cross: Cross, list: readonly [number, Bay][]): [string, Road][] =>
    axes.flatMap((ew) =>
      list.map((ns): [string, Road] => [
        `東西 ${ew.join('・')}、南北 ${ns.join('・')}`,
        new Road(layout(ew, ns, cross)),
      ]),
    );
  /** すべての車線の組。縞の位置には使わない、道すじどうしの関係の計算を省いて速くする */
  const plain = (cross: Cross): [string, Road][] => {
    const spy = vi.spyOn(Road.prototype as unknown as { relate(): void }, 'relate').mockImplementation(() => {});
    try {
      return roads(cross, axes);
    } finally {
      spy.mockRestore();
    }
  };
  /** 交差点の中（横断歩道より内側）にある標示 */
  const within = (road: Road, list: readonly Mark[]): Mark[] =>
    list.filter(
      ({ pts }) => pts.length > 1 && pts.every((p) => Math.abs(p.x) < road.c0[0] && Math.abs(p.y) < road.c0[1]),
    );
  /** 斜めの横断歩道の縞 */
  const diagonals = (road: Road): Mark[] =>
    marks(road).filter(
      ({ kind, clips, pts: [a, b, c, d] }) =>
        kind === 'fill' &&
        d &&
        /* 切り抜きで隠れる縞は数えない */
        clips.every((o) => inside({ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, o)) &&
        Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 0.45) < 1e-6 &&
        Math.abs(Math.hypot(c.x - b.x, c.y - b.y) - CROSSWALK) < 1e-6 &&
        Math.abs((b.x - a.x) * (b.y - a.y)) > 1e-6,
    );

  it('スクランブルの斜めの縞は、どの車線の組でも、もう 1 本の横断歩道に掛からない', () => {
    for (const [name, road] of plain('scramble')) {
      const list = diagonals(road),
        ways = [road.cornerPoint(0), road.cornerPoint(1)].map((p) => {
          const l = Math.hypot(p.x, p.y);
          return { x: p.x / l, y: p.y / l };
        }),
        /* 道のりの中心線からの、点の離れ */
        off = (p: XY, u: XY): number => u.x * p.y - u.y * p.x,
        count = [0, 0, 0, 0],
        near = [1e9, 1e9, 1e9, 1e9];
      for (const { pts } of list) {
        const own = ways.findIndex((u) => pts.every((p) => Math.abs(off(p, u)) < CROSSWALK / 2 + 1e-6)),
          other = pts.map((p) => off(p, ways[1 - own]));
        expect(own, name).toBeGreaterThanOrEqual(0);
        /* 縞の全体が、もう 1 本の片側にある */
        expect(Math.min(...other) >= CROSSWALK / 2 - 1e-6 || Math.max(...other) <= -CROSSWALK / 2 + 1e-6, name).toBe(
          true,
        );
        const side = own * 2 + (other[0] > 0 ? 1 : 0);
        count[side]++;
        near[side] = Math.min(near[side], ...other.map((v) => Math.abs(v) - CROSSWALK / 2));
      }
      /* 四隅から同じ数ずつ残る */
      for (const own of [0, 2]) expect(count[own], name).toBe(count[own + 1]);
      expect(Math.min(...count), name).toBeGreaterThanOrEqual(3);
      /* 空けすぎない。重なる範囲の端から縞の 1 周期（0.9 m）以内に、次の縞がある */
      expect(Math.max(...near), name).toBeLessThan(0.9);
    }
  });
  it.each(['zebra', 'scramble'] as const)(
    '横断歩道が %s のとき、4 辺の横断歩道の縞は、途中で欠けずに等間隔に並ぶ',
    (cross) => {
      for (const [name, road] of plain(cross))
        for (let arm = 0; arm < 4; arm++) {
          const at = marks(road)
            .filter(({ kind, pts }) => kind === 'fill' && pts.length === 4)
            .map(({ pts }) => pts.map((p) => toArm(arm, p.x, p.y)))
            .filter((pts) => {
              const x = pts.map((p) => p.x);
              return (
                Math.abs(Math.min(...x) - road.c0[arm % 2]) < 1e-6 && Math.abs(Math.max(...x) - road.c1[arm % 2]) < 1e-6
              );
            })
            .map((pts) => Math.min(...pts.map((p) => p.y)))
            .sort((a, b) => a - b);
          expect(at.length, name).toBe(Math.floor((road.crossing(arm) - 0.45) / 0.9) + 1);
          for (const [i, y] of at.slice(1).entries()) expect(y - at[i], name).toBeCloseTo(0.9, 6);
        }
    },
  );
  /** 右折車の待つ所の破線。道すじに沿う破線は、点が 3 つ以上並ぶ */
  const dashes = (list: readonly Mark[]): Mark[] =>
    list.filter((m) => m.kind === 'stroke' && m.dash && m.pts.length > 2);
  it('スクランブルでは、交差点の中に右折車の待つ所の線を描かない', () => {
    for (const [name, road] of plain('scramble')) {
      const all = marks(road);
      expect(dashes(all), name).toEqual([]);
      expect(
        within(road, all).filter((m) => m.kind === 'stroke'),
        name,
      ).toEqual([]);
    }
  });
  it.each(['none', 'zebra'] as const)(
    '横断歩道が %s のとき、右折専用レーンの道ごとに、2 本の破線と、車の止まる位置の横線を描く',
    (cross) => {
      const ns: [number, Bay][] = [
        [1, 'none'],
        [2, 'right'],
        [3, 'both'],
      ];
      for (const [name, road] of roads(cross, ns)) {
        const all = marks(road),
          turns = road.paths.filter((p) => p.move === 'R' && p.lane < 0),
          bars = all.filter((m) => m.kind === 'stroke' && !m.dash && m.pts.length === 2);
        expect(dashes(all).length, name).toBe(turns.length * 2);
        for (const p of turns) {
          const at = road.at(p, road.waitAt(p));
          expect(
            bars.filter(({ pts: [a, b] }) => Math.hypot((a.x + b.x) / 2 - at.x, (a.y + b.y) / 2 - at.y) < 1e-6).length,
            name,
          ).toBe(1);
        }
      }
    },
  );
  it('横断歩道が「なし」なら、縞を描かない', () => {
    for (const [name, road] of plain('none'))
      expect(
        marks(road).filter(
          ({ kind, pts: [a, , c, d] }) =>
            kind === 'fill' && d && Math.abs(Math.hypot(c.x - a.x, c.y - a.y) - Math.hypot(CROSSWALK, 0.45)) < 1e-6,
        ),
        name,
      ).toEqual([]);
  });
});

describe('信号の切り替わり', () => {
  const road = new Road(PRESETS[0].layout);

  it('東西と南北の車が、同時に進める時刻はない', () => {
    for (const { layout: l, timing: t } of PRESETS) {
      const plan = new Plan(new Road(l), t);
      for (let s = 0; s < plan.cycle; s += 0.5) {
        const open = [0, 1].filter((a) => (['L', 'S', 'R'] as const).some((m) => plan.lamp(a, m, s) !== 'R'));
        expect(open.length, `${s} 秒`).toBeLessThan(2);
      }
    }
  });
  it('右折矢印は 60 秒まで延ばせ、その間は右折だけが進める', () => {
    expect(ARROW_MAX).toBe(60);
    expect(TIME_DEFS.filter((d) => d.k.startsWith('arrow')).map((d) => d.max)).toEqual([60, 60]);
    const plan = new Plan(road, timing({ arrow: [60, 0] })),
      arrow = plan.stages.find((s) => s.kind === 'arrow');
    if (!arrow) throw new Error('右折矢印がない');
    expect(arrow.t1 - arrow.t0).toBe(60);
    const t = arrow.t0 + 30;
    expect((['L', 'S', 'R'] as const).map((m) => plan.lamp(0, m, t))).toEqual(['R', 'R', 'G']);
    expect(plan.head(0, t)).toEqual({ main: 'R', arrow: true });
  });
  it('右折専用レーンのない道には、右折矢印を出さない', () => {
    const plan = new Plan(road, timing({ arrow: [0, 20] }));
    expect(plan.stages.some((s) => s.kind === 'arrow')).toBe(false);
  });
  it('青が短すぎるときは、歩行者が渡りきれる長さまで延ばす', () => {
    const plan = new Plan(new Road(layout([3, 'both'], [1, 'none'])), timing({ green: [8, 8] }));
    expect(plan.green).toEqual(plan.min);
    /* 南北の青で渡るのは、広い東西の道 */
    expect(plan.min[1]).toBeGreaterThan(plan.min[0]);
  });
  it('歩行者の信号は、車が黄になる前に赤になる', () => {
    const plan = new Plan(road, timing());
    for (let s = 0; s < plan.cycle; s += 0.1)
      for (const a of [0, 1]) if (plan.walker(a, s) !== 'R') expect(plan.head(a, s).main, `${s} 秒`).toBe('G');
  });
  it('長さを変えても、今の信号の続きから進む', () => {
    const old = new Plan(road, timing()),
      next = new Plan(road, timing({ green: [60, 20] }));
    for (const s of old.stages) {
      const t = (s.t0 + s.t1) / 2;
      expect(next.stage(next.follow(old, t)).id).toBe(s.id);
    }
  });
  it('今の信号を 0 秒にすると、次に来る信号へ移る', () => {
    const old = new Plan(road, timing({ arrow: [8, 0] })),
      moved = (id: string, o: Partial<Timing>): string => {
        const next = new Plan(road, timing({ arrow: [8, 0], ...o })),
          at = old.stages.find((s) => s.id === id);
        if (!at) throw new Error(`${id} がない`);
        return next.stage(next.follow(old, at.t0 + 0.5)).id;
      };
    /* 右折矢印を消したら全方向の赤へ、全方向の赤を消したらもう一方の青へ */
    expect(moved('arrow0', { arrow: [0, 0] })).toBe('red0');
    expect(moved('red0', { allRed: 0 })).toBe('green1');
    expect(moved('red1', { allRed: 0 })).toBe('green0');
  });
});

describe('車と歩行者の流れ', () => {
  const heavy = timing({ arrow: [8, 8] });
  const cases: [string, Layout, Timing, Flow][] = [
    ['1 車線どうし', layout([1, 'none'], [1, 'none']), timing(), flow(400)],
    ['右折矢印', layout([2, 'right'], [2, 'right']), heavy, flow(900, { right: 0.4, bus: 0.15, walkers: 200 })],
    ['すべて専用レーン', layout([3, 'both'], [2, 'both']), heavy, flow(1200, { walkers: 300 })],
    [
      'スクランブル',
      layout([2, 'right'], [1, 'none'], 'scramble'),
      timing({ arrow: [6, 0] }),
      flow(450, { walkers: 600 }),
    ],
    ['横断歩道なし', layout([2, 'right'], [1, 'none'], 'none'), heavy, flow(500, { left: 0.4, bus: 0.2 })],
  ];
  it.each(cases)('%s で、車が車・歩行者・信号機の柱に重ならず、流れが止まらない', (_, l, t, f) => {
    const s = new Traffic(new Road(l), t, f, 5),
      still = poles(s.road);
    let hits = 0,
      k = 0;
    run(s, 600, () => {
      if (k++ % 2) hits += collisions(s, still);
    });
    expect(hits).toBe(0);
    expect(s.done.filter((d) => d.t > 300).length).toBeGreaterThan(60);
  });
  it('赤の間は、停止線を越えて入る車がない', () => {
    const t = new Traffic(new Road(layout([2, 'right'], [1, 'none'])), timing({ arrow: [8, 0] }), flow(500), 3);
    const past = new Set<number>();
    let bad = 0;
    run(t, 400, () => {
      for (const c of t.cars) {
        if (past.has(c.id) || front(c) < c.path.stop + 0.3) continue;
        past.add(c.id);
        if (t.plan.lamp(c.path.arm % 2, c.path.move, t.clock) === 'R') bad++;
      }
    });
    expect(past.size).toBeGreaterThan(100);
    expect(bad).toBe(0);
  });
  it('対向車を待つ右折車は、中央の標示の線を越えて止まらない', () => {
    const t = new Traffic(new Road(layout([2, 'right'], [1, 'none'])), timing({ arrow: [8, 0] }), flow(700), 3);
    let waited = 0,
      over = 0;
    run(t, 400, () => {
      for (const c of t.inside) {
        if (c.path.move !== 'R' || c.go || c.v > 0.05 || c.why !== 'oncoming') continue;
        waited++;
        if (front(c) > t.road.waitAt(c.path) + 0.1) over++;
      }
    });
    expect(waited).toBeGreaterThan(50);
    expect(over).toBe(0);
  });
  it('右折が多いとき、右折矢印を出すと通り抜ける車が増える', () => {
    const passed = (arrow: number): number => {
      const t = new Traffic(
        new Road(layout([1, 'right'], [1, 'right'])),
        timing({ arrow: [arrow, arrow] }),
        flow(900, { right: 0.4, walkers: 0 }),
        4,
      );
      return run(t, 900).done.filter((d) => d.t > 600 && d.right).length;
    };
    expect(passed(15)).toBeGreaterThan(passed(0));
  });
  it('横断歩道がなければ、歩行者は現れない', () => {
    const t = new Traffic(new Road(layout([1, 'none'], [1, 'none'], 'none')), timing(), flow(300, { walkers: 600 }), 1);
    expect(run(t, 120).walkers).toHaveLength(0);
  });
});

describe('例と集計', () => {
  it('専用レーンと交通量の例は、値から元の例に戻せる', () => {
    for (const b of BAYS) expect(bayOf(axisOf(2, b))).toBe(b);
    for (const p of PRESETS) for (const id of EXAMPLE_IDS) expect(exampleOf(demandOf(id, p.layout), p.layout)).toBe(id);
    expect(exampleOf({ ...demandOf('normal', PRESETS[0].layout), right: 35 }, PRESETS[0].layout)).toBeUndefined();
  });
  it('信号を変えた後は、先まで計算した値を出す', async () => {
    const [p] = PRESETS,
      f = flow(500),
      s = new Scenario(p, f);
    s.build(p, f, null);
    settle(s);
    /* 1 周の途中で切らないよう、周の整数倍を集計する */
    expect(s.rounds * s.traffic.plan.cycle).toBeGreaterThanOrEqual(240);
    expect(s.traffic.t).toBeCloseTo(60 + s.rounds * s.traffic.plan.cycle, 3);
    expect(s.early).toBe(false);
    const before = s.stats('traffic');
    s.setTiming({ ...p.timing, green: [80, 26] });
    expect(s.early).toBe(true);
    expect(s.stats('traffic')).toBeNull();
    await new Promise((r) => setTimeout(r, 300));
    let told: ReturnType<Scenario['work']> = null;
    for (let k = 0; k < 400 && !told; k++) told = s.work(50);
    expect(told).toBe('stats');
    const after = s.stats('traffic');
    expect(after).not.toBeNull();
    expect(after).not.toEqual(before);
  });
  it('「標準」の交通量では、どの例でも列が伸び続けない', () => {
    for (const p of PRESETS) {
      const { cars, right, walkers } = demandOf('normal', p.layout),
        t = run(new Traffic(new Road(p.layout), p.timing, flow(0, { cars, right: right / 100, walkers }), 2), 1500);
      expect(Math.max(...t.samples.flatMap((s) => s.queue)), p.id).toBeLessThan(35);
    }
  });
  it('暖機の間に変えた信号と、外した「変更前」が、暖機の後に残らない', () => {
    const [p] = PRESETS,
      t = { ...p.timing, green: [80, 30] as const },
      s = new Scenario(p, flow(300)),
      fresh = new Scenario({ ...p, timing: t }, flow(300));
    s.build(p, flow(300), p);
    s.work(5);
    s.setTiming(t);
    s.drop();
    settle(s);
    fresh.build({ ...p, timing: t }, flow(300), p);
    settle(fresh);
    expect(s.base).toBeNull();
    expect(s.stats('traffic')).toEqual(fresh.stats('traffic'));
  });
  it('変更前の場面は、信号を変えても元のまま進む', () => {
    const [p] = PRESETS,
      s = new Scenario(p, flow(300));
    s.build(p, flow(300), p);
    settle(s);
    s.setTiming({ ...p.timing, green: [80, 26] });
    expect(s.base?.plan.green[0]).toBe(p.timing.green[0]);
    expect(s.traffic.plan.green[0]).toBe(80);
    s.drop();
    expect(s.base).toBeNull();
  });
});
