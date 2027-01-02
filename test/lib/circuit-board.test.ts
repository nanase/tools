/** 立体の回路図の共通の部品（lib/circuit/board/）: 部品の図で使う kit.ts と、図・線の電圧・粒の扱い */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Kit, TAIL } from '../../src/lib/circuit/board/kit';
import { chase, pxOf } from '../../src/lib/circuit/board/overlay';
import { Scene } from '../../src/lib/circuit/board/scene';
import { GAP, segments, snap } from '../../src/lib/circuit/board/segments';
import { Stage } from '../../src/lib/circuit/board/stage';
import { type Frame, KY, View, W } from '../../src/lib/circuit/board/view';
import { type Mesh, rgb, STRIDE, type V3 } from '../../src/lib/gfx/mesh';

const FRAME: Frame = { cx: 100, cy: 100, hw: 100, hh: 100, fit: [0, 0, 200, 200], board: [-50, -50, 250, 250] };
const kit = () => new Kit(FRAME);
const verts = (m: Mesh | undefined): V3[] => {
  const d = m?.data ?? [];
  return Array.from(
    { length: d.length / STRIDE },
    (_, i): V3 => [d[i * STRIDE] as number, d[i * STRIDE + 1] as number, d[i * STRIDE + 2] as number],
  );
};
const DIRS = ['v', 'h'] as const;

describe('部品', () => {
  it.each([15, 30])('長さ %d の縦の抵抗器は、Scene の res と同じ形になる', (half) => {
    const a = kit().resistor('v', 100, 90, half, 'p', 'n', 4700),
      b = new Scene(FRAME).res(100, 90 - half, 90 + half, 'p', 'n', 4700);
    for (const k of ['under', 'silk', 'solid'] as const) expect(a[k].data).toEqual(b[k].data);
    expect(a.path([100, 50], [100, 130])).toEqual(b.path([100, 50], [100, 130]));
    expect(a.blocks).toEqual(b.blocks);
  });
  it.each(DIRS)('%s: 抵抗器の本体は盤面の長さで決められ、太くしても基板に沈まない', (dir) => {
    const ps = verts(kit().resistor(dir, 100, 100, 40, 'p', 'n', 220, { body: 24, R: 9.2 }).solid),
      k = dir === 'v' ? KY : 1,
      c = W(100, 100),
      end = Math.max(...ps.filter((p) => p[2] > 12).map((p) => Math.abs(dir === 'v' ? p[1] - c[1] : p[0] - c[0])));
    /* 端の丸みは、本体の端から 2 だけ外へ出る */
    expect(end).toBeCloseTo(24 * k + 2, 3);
    expect(Math.min(...ps.map((p) => p[2]))).toBeGreaterThan(-2);
  });
  it.each(DIRS)('%s: 電池の ＋ と − のマークには文字がよけ、省くとマークもよける場所もなくなる', (dir) => {
    const a = kit().battery(dir, 100, 100, 40, 1),
      b = kit().battery(dir, 100, 100, 40, 1, { marks: false }),
      marks = a.blocks.filter(([p]) => p[2] === 0);
    expect(marks).toHaveLength(2);
    /* マークの頂点は、2 つのよける場所のどちらかに入る */
    for (const [x, y, z] of verts(a.solid))
      if (z > 0.19 && z < 0.21)
        expect(marks.some(([p]) => Math.abs(p[0] - x) < 8 && Math.abs(p[1] - y) < 8)).toBe(true);
    expect(b.solid.count).toBeLessThan(a.solid.count);
    expect(b.blocks).toHaveLength(a.blocks.length - 2);
  });
  it.each(DIRS)('%s: 抵抗器は、bare なら下の色の面だけがなくなり、face で後から同じ面を描ける', (dir) => {
    const a = kit().resistor(dir, 100, 100, 30, 'p', 'n', 220),
      b = kit().resistor(dir, 100, 100, 30, 'p', 'n', 220, { bare: true });
    expect(b.under.count).toBeLessThan(a.under.count);
    expect(b.solid.data).toEqual(a.solid.data);
    expect(b.face(dir, 100, 100, 30, 9.5, 'p', 'n').under.data).toEqual(a.under.data);
  });
  it.each([-1, 1] as const)(
    '横向きの電解コンデンサは、＋ の側が %d なら、その向きへ回す角度を turned に入れる',
    (plus) => {
      const b = kit().can(100, 90, 'p', 'n', 10e-6, plus);
      expect(Object.keys(b.turned)).toEqual([...b.movers.keys()]);
      expect(Object.values(b.turned)).toEqual([(plus * Math.PI) / 2]);
      expect(b.looks.get(Object.keys(b.turned)[0])).toMatchObject({ axis: 'z', at: [100, 90 * KY, 0] });
    },
  );
  it.each(DIRS)('%s: 電池と電源装置の足は half + TAIL の穴へ下り、粒は穴の外では基板の上を通る', (dir) => {
    const half = 40,
      end = half + TAIL,
      k = dir === 'v' ? KY : 1,
      reach = (m: Mesh | undefined) => {
        const c = W(100, 100);
        return Math.max(...verts(m).map((p) => (dir === 'v' ? p[1] - c[1] : p[0] - c[0])));
      },
      b = kit().battery(dir, 100, 100, half, 1).supply('psu', dir, 100, 100, half, 1);
    expect(reach(b.solid)).toBeGreaterThanOrEqual(end * k);
    expect(reach(b.solid)).toBeLessThan(end * k + 2);
    expect(reach(b.movers.get('psu'))).toBeCloseTo(end * k, 3);
    const at = (d: number): [number, number] => (dir === 'v' ? [100, 100 + d] : [100 + d, 100]),
      path = b.path(at(-end - 10), at(end + 10)),
      off = (p: V3) => Math.abs(dir === 'v' ? p[1] - 100 : p[0] - 100);
    for (const p of path) if (off(p) >= end) expect(p[2]).toBe(0);
    for (const p of path) if (off(p) < half) expect(p[2]).toBeGreaterThan(10);
  });
  it.each(DIRS)('%s: 電池は、半回転させると ＋ と − を入れ替えたものと重なる', (dir) => {
    const [cx, cy] = W(100, 100),
      set = (ps: V3[]) => new Set(ps.map((p) => p.map((v) => (Math.round(v * 20) / 20 + 0).toFixed(2)).join())),
      a = verts(kit().battery(dir, 100, 100, 40, 1, { n: 3, name: 'x' }).movers.get('x')),
      b = verts(kit().battery(dir, 100, 100, 40, -1, { n: 3, name: 'x' }).movers.get('x')),
      z = (ps: V3[], s: number) =>
        /* ＋ の端の突起は細いので、端の近くの半径で向きが分かる */
        Math.max(
          ...ps
            .filter(
              (p) =>
                p[2] > 6 && Math.abs((dir === 'v' ? p[1] - cy : p[0] - cx) * s - 40 * (dir === 'v' ? KY : 1) + 2) < 0.2,
            )
            .map((p) => p[2]),
        );
    const turned = set(a.map(([x, y, h]): V3 => [2 * cx - x, 2 * cy - y, h]));
    expect([...set(b)].filter((p) => !turned.has(p)).length / b.length).toBeLessThan(0.05);
    expect(z(a, 1)).toBeLessThan(z(a, -1));
    expect(z(b, 1)).toBeGreaterThan(z(b, -1));
  });
  it('回せる部品は、部品の中央を通る縦の軸で回る', () => {
    const b = kit()
      .battery('v', 60, 100, 40, 1, { name: 'bat' })
      .supply('psu', 'h', 120, 40, 45, 1, true)
      .turnDiode('d', 'zd', 'v', 160, 120, 'p', 'n', 1);
    expect(b.looks.get('bat')).toMatchObject({ axis: 'z', at: W(60, 100) });
    expect(b.looks.get('psu')).toMatchObject({ axis: 'z', at: W(120, 40) });
    expect(b.looks.get('d')).toMatchObject({ axis: 'z', at: W(160, 120) });
    expect(b.looks.get('d-s')).toMatchObject({ axis: 'z', at: W(135, 120) });
    expect(b.hits.map((h) => h.btn)).toEqual(['d']);
    expect(kit().battery('v', 60, 100, 40, 1).movers.size).toBe(0);
  });
  it('1 つの図に、別の名前の豆電球を 2 つ置ける', () => {
    const b = kit().bulb('a', 60, 100, 'p', 'n').bulb('b', 120, 100, 'p', 'n');
    expect([...b.movers.keys()]).toEqual(['a-glass', 'a', 'b-glass', 'b']);
    expect(b.looks.get('a-glass')?.glass).toBe(true);
    expect([...b.glows.keys()]).toEqual(['a', 'b']);
  });
  it('値の文字に、線の電圧の色か、決まった色を付けられる', () => {
    const b = kit().read(10, 10, '電圧', 'v').hue('p').read(10, 40, '電流', 'i').tint('#ffd84a');
    expect(b.labels).toMatchObject([
      { val: 'v', net: 'p' },
      { val: 'i', tint: '#ffd84a' },
    ]);
  });
});

describe('図に入れる範囲', () => {
  it('範囲を替えても、図の縦横比と向きを保つ', () => {
    const v = new View(FRAME);
    v.aspect(300, 100);
    v.turn(0.5, 0);
    const { az } = v;
    v.reframe({ ...FRAME, cx: 50, hw: 1, hh: 60 });
    expect(v.f.hw).toBeCloseTo(180, 9);
    expect(v.az).toBe(az);
  });
  it('least を決めると、向きを変えてもそれより小さくならない', () => {
    const wide: Frame = { ...FRAME, hw: 300, hh: 60, cx: 300, cy: 50, fit: [0, 0, 600, 100] },
      free = new View(wide),
      held = new View({ ...wide, least: 0.7 });
    for (const v of [free, held]) v.turn(Math.PI / 2, 0);
    expect(free.k).toBeLessThan(0.5);
    expect(held.k).toBe(0.7);
  });
});

describe('線の電圧の色と粒', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    vi.stubGlobal('document', { fonts: { ready: Promise.resolve(), addEventListener() {} } });
  });
  afterEach(() => vi.unstubAllGlobals());
  const open = () => {
    const cv = { getContext: () => ({}) } as unknown as HTMLCanvasElement;
    return new Stage(cv, cv, new View(FRAME), {} as HTMLElement, (i) => 10 * i);
  };
  const now = { I: { a: 1 }, vmax: 5, dt: 0.1, down: {}, lit: {}, off: [] };
  const line = () =>
    kit()
      .wire('p', 'M0 0H100')
      .wire('n', 'M0 50H100')
      .wire('g', 'M0 90H100')
      .resistor('h', 50, 0, 30, 'p', 'n', 100)
      .flow([
        {
          k: 'a',
          p: [
            [
              [0, 0],
              [100, 0],
            ],
          ],
        },
      ]);

  it('0 V は灰色、正は黄緑、負は紫で、vmax より外は同じ色になる', () => {
    const s = open(),
      color = (n: Record<string, number>, i: number) => {
        s.update({ ...now, n });
        return [...s['net'].slice(i * 3, i * 3 + 3)].map((x) => Math.fround(x));
      },
      hex = (c: string) => rgb(c).map((x) => Math.fround(x));
    s.set(line());
    expect(color({ p: 5, n: -5, g: 0 }, 0)).toEqual(hex('#b2e84c'));
    expect(color({ p: 5, n: -5, g: 0 }, 1)).toEqual(hex('#cf8dff'));
    expect(color({ p: 5, n: -5, g: 0 }, 2)).toEqual(hex('#8796a6'));
    expect(color({ p: 9, n: -9, g: 0 }, 1)).toEqual(hex('#cf8dff'));
  });
  it('線の色にそろえた文字は、値が同じでも、線の色が変われば描き直す', () => {
    const s = open(),
      scene = line();
    scene.read(0, 0, '電圧', '6 V').hue('p');
    s.set(scene);
    s.update({ ...now, n: { p: 5 } });
    /* 描いた後の状態にする */
    s['stamp'] = 0;
    s['toned'] = s['tones'](scene);
    s.update({ ...now, n: { p: 5 } });
    expect(s['stamp']).toBe(0);
    s.update({ ...now, n: { p: 0 } });
    expect(s['stamp']).toBe(-1);
  });
  it('引き継ぐ指定でも、通り道の線分の数が変われば始点から流す', () => {
    const s = open(),
      two = line();
    s.set(line());
    s.update({ ...now, n: {} });
    two.branches.push({
      k: 'b',
      p: [
        [
          [0, 50],
          [100, 50],
        ],
      ],
    });
    s.set(two, true);
    expect(s['runs'].map((r) => r.ph)).toEqual([0, 0]);
  });
  it('形を作り直した図では粒を始点から流し、引き継ぐよう指定すると位置を保つ', () => {
    const s = open();
    s.set(line());
    for (let i = 0; i < 3; i++) s.update({ ...now, n: {} });
    const at = s['runs'][0]?.ph;
    expect(at).toBeGreaterThan(0);
    s.set(line(), true);
    expect(s['runs'][0]?.ph).toBe(at);
    s.set(line());
    expect(s['runs'][0]?.ph).toBe(0);
  });
  /** a は右へ、b は a の後半を逆向きに通る */
  const two = () => {
    const b = line();
    b.branches.push({
      k: 'b',
      p: [
        [
          [98, 0],
          [42, 0],
        ],
      ],
    });
    return b;
  };
  const still = { ...now, n: {}, dt: 0 };
  it('電荷を渡すと、粒の位置は電荷だけで決まり、逆向きの経路は引き算になる', () => {
    const s = open(),
      ph = () => s['runs'].map((r) => r.ph / r.gap);
    s.set(two());
    const k = s['runs'].findIndex((r) => r.of.length === 2),
      gap = s['runs'][k]?.gap ?? 0,
      turn = s['runs'][k]?.of[0]?.[1] ?? 1;
    s.update({ ...still, q: { a: 0.25, b: 0 }, gain: gap });
    expect(ph()[k]).toBeCloseTo(turn > 0 ? 0.25 : 0.75, 9);
    /* 経過時間と電流は位置を変えない */
    s.update({ ...now, n: {}, dt: 9, q: { a: 0.25, b: 0 }, gain: gap });
    expect(ph()[k]).toBeCloseTo(turn > 0 ? 0.25 : 0.75, 9);
    /* 1 周ぶん多く流れた位置は同じ。b は逆向きなので、その分だけ減る */
    s.update({ ...still, q: { a: 3.5, b: 0.25 }, gain: gap });
    expect(ph()[k]).toBeCloseTo(turn > 0 ? 0.25 : 0.75, 9);
    s.update({ ...still, q: { a: -0.25, b: 0 }, gain: gap });
    expect(ph()[k]).toBeCloseTo(turn > 0 ? 0.75 : 0.25, 9);
  });
  it('電荷が null の経路だけが通る線では粒を出さず、0 なら止めたまま残す', () => {
    const s = open(),
      dots = (q: Record<string, number | null>) => {
        s.update({ ...still, q, gain: 1 });
        return s['nDots'];
      };
    s.set(two());
    const all = s['runs'].reduce((m, r) => m + r.n, 0),
      shared = s['runs'].filter((r) => r.of.length === 2).reduce((m, r) => m + r.n, 0);
    expect(dots({ a: 0, b: null })).toBe(all);
    expect(dots({ a: null, b: 0 })).toBe(shared);
    expect(dots({ a: null })).toBe(0);
  });
  it('粒の速さの式を省いた図では、電荷を渡すまで粒を出さない', () => {
    const cv = { getContext: () => ({}) } as unknown as HTMLCanvasElement,
      s = new Stage(cv, cv, new View(FRAME), null);
    s.set(line());
    s.update({ ...now, n: {} });
    expect(s['nDots']).toBe(0);
    s.update({ ...now, n: {}, q: { a: 1 }, gain: 1 });
    expect(s['nDots']).toBeGreaterThan(0);
  });
  it('snap でそろえた長さの線では、粒の間隔が GAP のままになる', () => {
    expect(snap(10, 97)).toBe(94);
    expect(snap(10, -33)).toBe(-32);
    const [seg] = segments([
      {
        k: 'a',
        p: [
          [
            [10, 0],
            [snap(10, 97), 0],
          ],
        ],
      },
    ]);
    expect((seg?.len ?? 1) % GAP).toBe(0);
  });
});

describe('図に重ねる絵', () => {
  it('回路図の座標を、図の幅に合わせた px に変える', () => {
    const v = new View(FRAME),
      [x, y] = pxOf(v, 400, [100, 100, 0]),
      [X, Y] = pxOf(v, 800, [100, 100, 0]);
    expect(x).toBeCloseTo((400 * v.at(100, 100 * KY, 0)[0]) / (2 * v.f.hw), 9);
    expect([X, Y]).toEqual([2 * x, 2 * y]);
  });
  it('目標の値へ、行きすぎずに近づいて止まる', () => {
    expect(chase(undefined, 3, 0.1, 5)).toBe(3);
    expect(chase(0, 1, 0.1, 5)).toBeCloseTo(0.5, 9);
    expect(chase(0, 1, 1, 50)).toBe(1);
    expect(chase(0.998, 1, 0, 5)).toBe(1);
  });
});
