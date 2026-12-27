/** 555 の回路の立体（board/ と scenes.ts）: 平面の回路図と同じ内容であること、文字の配置、視点、文脈の喪失からの復帰 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lines } from '../src/lib/gfx/mesh';
import { type Block, type Spot, settle } from '../src/tools/timer555/board/labels';
import { Scene } from '../src/tools/timer555/board/scene';
import { segments } from '../src/tools/timer555/board/segments';
import { View, W } from '../src/tools/timer555/board/view';
import { CIR, CIRCUITS, type CirId, type Vals } from '../src/tools/timer555/circuits';
import { PARAMS } from '../src/tools/timer555/params';
import { FRAME, sceneOf } from '../src/tools/timer555/scenes';
import { drawCircuit } from '../src/tools/timer555/schematic';
import { type Fake, fakeElement } from './helpers/fake-element';

const base = Object.fromEntries(PARAMS.map((d) => [d.k, d.v])) as Vals;
const valsOf = (id: CirId, over: Partial<Vals> = {}): Vals => ({ ...base, ...CIR[id].def, ...over });
const IDS = CIRCUITS.map((c) => c.id);
const sorted = (x: Iterable<string>) => [...new Set(x)].sort();

describe('立体の図の中身', () => {
  it.each(IDS)('%s: 電圧の色を付ける線と、押す所・つまみが、平面の回路図と同じ', (id) => {
    const v = valsOf(id),
      flat = drawCircuit(id, v),
      s = sceneOf(id, v);
    expect(sorted(s.nets)).toEqual(sorted([...flat.svg.matchAll(/data-n="([^"]+)"/g)].map((m) => m[1] as string)));
    expect(sorted(s.hits.flatMap((h) => h.btn ?? []))).toEqual(
      sorted([...flat.svg.matchAll(/data-btn="([^"]+)"/g)].map((m) => m[1] as string)),
    );
    expect(s.hits.filter((h) => !h.btn)).toHaveLength(flat.pot ? 1 : 0);
    expect(!!s.pot).toBe(!!flat.pot);
    expect(s.branches.map((b) => b.k)).toEqual(flat.branches.map((b) => b.k));
  });

  it.each(IDS)('%s: 値を書き換える文字が、平面の回路図にあるものをすべて含む', (id) => {
    const v = valsOf(id),
      ids = [...drawCircuit(id, v).svg.matchAll(/ id="(s-[^"]+)"/g)].map((m) => m[1] as string);
    expect(sceneOf(id, v).labels.flatMap((l) => [l.id, l.val])).toEqual(expect.arrayContaining(ids));
  });

  /** 線と、電流の通る部品の中心線を、作るときの引数から集める */
  function tracks(id: CirId, v: Vals) {
    type Line = readonly [ax: number, ay: number, bx: number, by: number];
    const got: Line[] = [],
      to: Partial<Record<keyof Scene, (...a: never[]) => Line[]>> = {
        wire: (_: string, d: string) =>
          lines(d).flatMap((l) => l.slice(1).map(([x, y], i): Line => [...(l[i] as readonly [number, number]), x, y])),
        res: (x: number, y1: number, y2: number) => [[x, y1, x, y2]],
        diode: (x: number, y: number) => [[x, y - 13, x, y + 13]],
        led: (_: string, x: number, y: number) => [[x, y - 5, x, y + 5]],
        photo: (x: number, y: number) => [[x, y - 14, x, y + 14]],
        btn: (_: string, x: number, y: number) => [[x, y - 15, x, y + 15]],
        gnd: (x: number, y: number) => [[x, y, x, y + 8]],
        knife: (_: string, x0: number, x1: number, y: number) => [[x0 - 1, y, x1 + 2, y]],
        slide: (dir: string, p: number, q: number, a: number, b: number, w: number) =>
          dir === 'h'
            ? [
                [a, p, b, p],
                [a, q, b, q],
                [w, p, w, q],
              ]
            : [
                [p, a, p, b],
                [q, a, q, b],
                [p, w, q, w],
              ],
      },
      spies = Object.entries(to).map(([k, f]) => {
        const old = Scene.prototype[k as 'wire'];
        return vi.spyOn(Scene.prototype, k as 'wire').mockImplementation(function (this: Scene, ...a) {
          got.push(...(f as (...a: unknown[]) => Line[])(...a));
          return old.apply(this, a);
        });
      }),
      scene = sceneOf(id, v);
    for (const s of spies) s.mockRestore();
    return { scene, got };
  }
  it.each(IDS)('%s: 電流の粒は、線か部品の上だけを通る', (id) => {
    for (const pos of id === 'pwm' ? [1, 20, 50, 80, 99] : [50]) {
      const { scene, got } = tracks(id, valsOf(id, { pos }));
      for (const { a, b } of segments(scene.branches))
        for (let i = 0; i <= 10; i++) {
          const x = a[0] + ((b[0] - a[0]) * i) / 10,
            y = a[1] + ((b[1] - a[1]) * i) / 10,
            on = got.some(([ax, ay, bx, by]) => {
              const l = Math.hypot(bx - ax, by - ay) || 1,
                t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l,
                d = Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / l;
              return d < 0.3 && t > -0.3 && t < l + 0.3;
            });
          expect(on, `${pos} ${a} → ${b} の (${x}, ${y})`).toBe(true);
        }
    }
  });
  it('デューティ比可変の充電は、DIS の線からレールを通ってつまみへ向かう', () => {
    const p = sceneOf('pwm', valsOf('pwm', { pos: 50 })).branches.find((b) => b.k === 'ch')?.p[0] ?? [],
      i = p.findIndex(([x, y]) => x === 100 && y === 116);
    expect(p.slice(i, i + 4)).toEqual([
      [100, 116],
      [100, 130],
      [110, 130],
      [110, 150],
    ]);
  });

  it('keep では形を作らず、つまみの位置・文字・電流の通り道は作り直したときと同じになる', () => {
    for (const [id, over] of [
      ['pwm', { pos: 80 }],
      ['vco', { cv: 1.5 }],
      ['schmitt', { vin: 4 }],
    ] as const) {
      const v = valsOf(id, over),
        full = sceneOf(id, v),
        light = sceneOf(id, v, true);
      expect(full.solid.count).toBeGreaterThan(0);
      expect(light.solid.count).toBe(0);
      for (const k of ['knob', 'labels', 'branches', 'pot', 'hits', 'blocks'] as const)
        expect(light[k], `${id} ${k}`).toEqual(full[k]);
    }
  });

  it('つまみは、値の小さい側の端から大きい側の端へ動く', () => {
    for (const [id, k, hi] of [
      ['pwm', 'pos', 100],
      ['vco', 'cv', 5],
      ['schmitt', 'vin', 5],
    ] as const) {
      const at = (x: number) => sceneOf(id, valsOf(id, { [k]: x }), true),
        [a, b] = at(0).pot as NonNullable<Scene['pot']>,
        d = at(hi).knob.map((x, i) => x - (at(0).knob[i] as number));
      for (const i of [0, 1, 2]) expect(d[i], `${id} ${i}`).toBeCloseTo((b[i] as number) - (a[i] as number), 6);
    }
  });
});

describe('視点', () => {
  it('最初の向きでは、回路図の縦の間隔が画面の縦の間隔と同じになり、図の中心が画面の中心に来る', () => {
    const v = new View(FRAME),
      [, y0] = v.at(...W(200, 40)),
      [, y1] = v.at(...W(200, 240)),
      [cx, cy] = v.at(...v.c);
    expect(y1 - y0).toBeCloseTo(200, 6);
    expect([cx, cy]).toEqual([FRAME.hw, FRAME.hh]);
    expect(v.moved).toBe(false);
  });
  it('どの向きに回しても、収める範囲が図の外に出ない', () => {
    const v = new View(FRAME),
      [x0, y0, x1, y1] = FRAME.fit;
    const over = () => {
      let m = 0;
      for (const x of [x0, x1])
        for (const y of [y0, y1]) {
          const [X, Y] = v.at(...W(x, y));
          m = Math.max(m, -X, X - 2 * FRAME.hw, -Y, Y - 2 * FRAME.hh);
        }
      return m;
    };
    const first = over();
    for (let i = 0; i < 72; i++) {
      v.turn((5 * Math.PI) / 180, i % 2 ? 0.3 : -0.3);
      expect(over()).toBeLessThanOrEqual(first + 1e-6);
    }
  });
  it('home で、向き・大きさ・位置が最初に戻る', () => {
    const v = new View(FRAME),
      p = v.at(...W(30, 200));
    v.turn(1, 0.2);
    v.scale(2);
    v.move(30, -20);
    expect(v.moved).toBe(true);
    v.home();
    expect(v.moved).toBe(false);
    v.at(...W(30, 200)).forEach((x, i) => {
      expect(x).toBeCloseTo(p[i] as number, 9);
    });
  });
});

describe('文字の置き場', () => {
  const spot = (x: number, y: number, o: Partial<Spot> = {}): Spot => ({
    x,
    y,
    w: 14,
    h: 5,
    gap: 6,
    on: false,
    dx: 0,
    dy: 0,
    ...o,
  });
  const over = (a: Spot, b: readonly [number, number, number, number]) =>
    Math.min(a.w + b[2] - Math.abs(a.x + a.dx - b[0]), a.h + b[3] - Math.abs(a.y + a.dy - b[1]));
  const place = (ls: Spot[], blocks: Block[] = [], edge = 20) => settle(ls, blocks, 400, 300, edge, true);

  it('重ならない文字は動かさない', () => {
    const ls = [spot(100, 100), spot(100, 130)];
    place(ls, [[200, 100, 10, 10]]);
    expect(ls.map((l) => [l.dx, l.dy])).toEqual([
      [0, 0],
      [0, 0],
    ]);
  });
  it('文字どうし・文字と部品の重なりを解く', () => {
    const ls = [spot(100, 100), spot(105, 103), spot(112, 98)],
      b: Block = [108, 108, 9, 9];
    place(ls, [b]);
    ls.forEach((l, i) => {
      expect(over(l, [b[0], b[1], b[2], b[3]])).toBeLessThan(2);
      for (const m of ls.slice(i + 1)) expect(over(l, [m.x + m.dx, m.y + m.dy, m.w, m.h])).toBeLessThan(0);
    });
  });
  it('部品に囲まれた文字は、部品の反対側の空いた所へ移す', () => {
    const l = spot(100, 100, { alt: [160, 100] }),
      wall: Block[] = [-40, -20, 0, 20, 40].flatMap((y) => [-20, 0, 20].map((x): Block => [100 + x, 100 + y, 12, 12]));
    place([l], wall);
    for (const b of wall) expect(over(l, [b[0], b[1], b[2], b[3]])).toBeLessThan(2);
    expect(l.x + l.dx).toBeGreaterThan(130);
  });
  it('IC の上に置く文字は、IC の本体をよけない。ほかの文字はよける', () => {
    const body: Block = [100, 100, 30, 30, true],
      on = spot(95, 95, { on: true }),
      off = spot(115, 115);
    place([on, off], [body]);
    expect([on.dx, on.dy]).toEqual([0, 0]);
    expect(over(off, [100, 100, 30, 30])).toBeLessThan(2);
  });
  it('図の端の文字は中に収める。拡大しているときは、端で切れるままにする', () => {
    const a = spot(3, 100),
      b = spot(3, 100);
    place([a]);
    place([b], [], 0);
    expect(a.x + a.dx - a.w).toBeGreaterThanOrEqual(0);
    expect(b.dx).toBe(0);
  });
  it('一度に置かないときは少しずつ動き、止まると同じ所に落ち着く', () => {
    const mk = () => [spot(100, 100), spot(104, 102)],
      jump = mk(),
      ease = mk();
    place(jump);
    let n = 0;
    while (settle(ease, [], 400, 300, 20, false)) if (++n > 100) break;
    expect(n).toBeGreaterThan(3);
    expect(n).toBeLessThan(60);
    ease.forEach((l, i) => {
      expect(l.dx).toBeCloseTo((jump[i] as Spot).dx, 0);
      expect(l.dy).toBeCloseTo((jump[i] as Spot).dy, 0);
    });
  });

  it('どの回路も、どの向きでも、文字どうしが重ならない（文字の幅は 1 字 0.6 em と見積もる）', () => {
    const v = new View(FRAME);
    for (const id of IDS) {
      const s = sceneOf(id, valsOf(id));
      for (const el of [35, 52, 70, 85])
        for (let az = -180; az < 180; az += 20) {
          v.turn((az * Math.PI) / 180 - v.az, (el * Math.PI) / 180 - v.el);
          const ls = s.labels.map((l) => {
            const n = Math.max((l.id ? 5 : l.s.length) + l.sub.length, l.val ? 6 : 0),
              w = (l.cls === 'ic5' ? 32 : n * 6.6) / 2,
              x = l.an === 'start' ? l.x + w : l.an === 'end' ? l.x - w : l.x,
              [X, Y] = v.at(...W(x, l.y - 4 + (l.val ? 8.5 : 0), l.z)),
              o = l.of && v.at(...W(l.of[0], l.of[1], l.z));
            return spot(X, Y, {
              w,
              h: l.val ? 13.5 : l.cls === 'ic5' ? 7 : 4.6,
              gap: l.val ? 16 : 6,
              on: l.cls.startsWith('ic'),
              alt: o && [2 * o[0] - X, 2 * o[1] - Y],
            });
          });
          place(
            ls,
            s.blocks.map(([p, w, h, body]): Block => [...v.at(...p), w * v.k, h * v.k, body]),
          );
          ls.forEach((a, i) => {
            for (const b of ls.slice(i + 1))
              expect(over(a, [b.x + b.dx, b.y + b.dy, b.w, b.h]), `${id} ${az} ${el}`).toBeLessThan(2);
          });
        }
    }
  });
});

describe('文脈の喪失と復帰', () => {
  const stages: { calls: string[]; next: () => Promise<boolean> }[] = [];
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock('../src/lib/ui/dom');
    vi.doUnmock('../src/tools/timer555/board/stage');
    vi.resetModules();
  });
  async function open(next: () => Promise<boolean>) {
    vi.resetModules();
    stages.length = 0;
    const els = new Map<string, Fake>();
    const $ = (s: string) => {
      const e = els.get(s) ?? fakeElement();
      els.set(s, e);
      return e;
    };
    vi.doMock('../src/lib/ui/dom', () => ({ $, svgEl: () => fakeElement() }));
    vi.doMock('../src/tools/timer555/board/stage', () => ({
      Stage: class {
        calls: string[] = [];
        next = next;
        constructor() {
          stages.push(this);
        }
        init() {
          this.calls.push('init');
          return this.next();
        }
        drop() {
          this.calls.push('drop');
        }
      },
    }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
      },
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    const { Rig } = await import('../src/tools/timer555/board/rig');
    const got: string[] = [];
    new Rig(fakeElement() as unknown as HTMLElement, FRAME, {
      ready: () => got.push('ready'),
      lost: () => got.push('lost'),
      fail: (e) => got.push(`fail ${(e as Error).message}`),
      yield: () => {},
      speed: () => 0,
    });
    await Promise.resolve();
    await Promise.resolve();
    return { got, cv: $('.t5-gl'), stage: stages[0] as (typeof stages)[number] };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('失ったら preventDefault して描くのをやめ、戻ったら作り直して知らせる。2 度目も同じ', async () => {
    const { got, cv, stage } = await open(async () => true);
    expect(got).toEqual(['ready']);
    for (let i = 0; i < 2; i++) {
      let prevented = false;
      cv.fire('webglcontextlost', { preventDefault: () => (prevented = true) });
      expect(prevented).toBe(true);
      expect(got.at(-1)).toBe('lost');
      expect(stage.calls.at(-1)).toBe('drop');
      cv.fire('webglcontextrestored');
      await flush();
      expect(got.at(-1)).toBe('ready');
      expect(stage.calls.at(-1)).toBe('init');
    }
  });
  it('準備の途中に失ったら、描けるとは知らせない', async () => {
    const { got } = await open(async () => false);
    expect(got).toEqual([]);
  });
  it('WebGL2 が使えなければ、失敗を知らせる', async () => {
    const { got } = await open(async () => {
      throw new Error('no');
    });
    await flush();
    expect(got).toEqual(['fail no']);
  });
});
