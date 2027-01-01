import { describe, expect, it } from 'vitest';
import type { V3 } from '../src/lib/gfx/rods';
import { Cell } from '../src/tools/oled/cell';
import { BUILT_IN, device, drive, solve } from '../src/tools/oled/device';
import { lengthOf, roundLength } from '../src/tools/oled/draw';
import { Hop } from '../src/tools/oled/hop';
import { measure } from '../src/tools/oled/measure';
import {
  brightest,
  current,
  cut,
  GRID,
  type Kind,
  type Lamp,
  lattice,
  type Sample,
  SUBS,
  snap,
  split,
} from '../src/tools/oled/pixel';
import { type Lens, Space } from '../src/tools/oled/space';
import { STEPS } from '../src/tools/oled/steps';
import TABLE from '../src/tools/oled/table.json';
import { notesFor, SUB_NOTE } from '../src/tools/oled/words';

const KINDS = ['phone', 'tv'] as const;
const flat =
  (...c: [number, number, number]): Sample =>
  () =>
    c;

describe('電流から求める電圧と、発光層で光った割合', () => {
  /* 種類・正孔輸送層・電子輸送層の順。値は電流が 25%・50%・100% のときの [V, %] */
  const CASES: [Kind, boolean, boolean, [number, number][]][] = [
    [
      'phone',
      true,
      true,
      [
        [3.06, 87],
        [3.75, 88],
        [5.56, 83],
      ],
    ],
    [
      'phone',
      false,
      true,
      [
        [3.04, 3],
        [3.76, 6],
        [6.95, 13],
      ],
    ],
    [
      'phone',
      true,
      false,
      [
        [2.52, 43],
        [2.77, 46],
        [3.36, 51],
      ],
    ],
    [
      'phone',
      false,
      false,
      [
        [2.52, 2],
        [2.52, 2],
        [2.59, 2],
      ],
    ],
    [
      'tv',
      true,
      true,
      [
        [3.06, 93],
        [3.75, 95],
        [5.56, 91],
      ],
    ],
    [
      'tv',
      false,
      true,
      [
        [3.04, 9],
        [3.76, 10],
        [6.95, 24],
      ],
    ],
    [
      'tv',
      true,
      false,
      [
        [2.52, 45],
        [2.77, 49],
        [3.36, 54],
      ],
    ],
    [
      'tv',
      false,
      false,
      [
        [2.52, 4],
        [2.52, 4],
        [2.59, 4],
      ],
    ],
  ];
  it.each(CASES)('%s・正孔輸送層 %s・電子輸送層 %s', (kind, htl, etl, want) => {
    for (const [i, a] of [0.25, 0.5, 1].entries()) {
      const { v, share } = solve(kind, htl, etl, a);
      expect(Math.abs(v - want[i][0])).toBeLessThan(0.006);
      expect(Math.abs(share * 100 - want[i][1])).toBeLessThan(1);
    }
  });
  it('電流が多いほど高い電圧が要り、電流がなければ 0 V になる', () => {
    expect(solve('phone', true, true, 0).v).toBe(0);
    let last = 0;
    for (let a = 0.01; a <= 1; a += 0.01) {
      const { v } = solve('phone', true, true, a);
      expect(v).toBeGreaterThanOrEqual(last);
      expect(v).toBeGreaterThan(BUILT_IN);
      last = v;
    }
  });
  it('表は、電子と正孔の動きを計算した結果と合う', () => {
    /* 環境によって乱数の使い方がずれることがあるので、幅を持たせて比べる */
    for (const [key, kind, htl, etl] of [
      ['p11', 'phone', true, true],
      ['t01', 'tv', false, true],
    ] as const) {
      const [rate, share] = measure(kind, htl, etl, 4, 2);
      const [r, s] = TABLE[key][4];
      expect(Math.abs(rate / r - 1)).toBeLessThan(0.25);
      expect(Math.abs(share - s)).toBeLessThan(0.1);
    }
  });
});

describe('電子と正孔の動き', () => {
  const run = (v: number, seconds = 40): { h: Hop; n: Record<string, number> } => {
    const h = new Hop(device('phone', true, true));
    drive(h, v);
    const n: Record<string, number> = { light: 0, loss: 0, leak: 0 };
    for (let i = 0; i < 60 * seconds; i++) for (const e of h.step(1 / 60)) n[e.k]++;
    return { h, n };
  };
  it('電圧が低いと電子も正孔も入らない', () => {
    const { h, n } = run(BUILT_IN);
    expect(h.cs).toHaveLength(0);
    expect(n.light).toBe(0);
  });
  it('層がそろっていれば、ほとんどが発光層で光る', () => {
    const { n } = run(5);
    expect(n.light).toBeGreaterThan(10);
    expect(n.light / (n.light + n.loss + n.leak)).toBeGreaterThan(0.7);
  });
});

describe('副画素に流す電流', () => {
  it('スマートフォンは 3 色をそのまま分け、テレビは共通する分を白に回す', () => {
    const c = [0.8, 0.5, 0.2] as const;
    const all = (kind: Kind, ks: readonly Lamp[]): number[] => ks.map((k) => +split(c, k, kind).toFixed(6));
    expect(all('phone', ['r', 'g', 'b'])).toEqual([0.8, 0.5, 0.2]);
    expect(all('tv', ['r', 'w', 'b', 'g'])).toEqual([0.6, 0.2, 0, 0.3]);
  });
  it('画面の明るさを掛け、ごく小さい電流は 0 にする', () => {
    const at = flat(0.5, 0.5, 0.5);
    expect(current('phone', 'g', [0.5, 0.5], at, 0.4)).toBeCloseTo(0.2);
    expect(current('phone', 'g', [0.5, 0.5], at, 0.005)).toBe(0);
    for (const s of SUBS.tv) expect(current('tv', s.k, [0.5, 0.5], flat(0, 0, 0), 1)).toBe(0);
  });
  it('選んだ位置には副画素が 1 つずつ並び、いちばん明るいものが選ばれる', () => {
    for (const kind of KINDS) {
      const pick = snap(kind, 0.37, 0.62);
      const lamps = lattice(kind, pick, flat(0.1, 0.2, 0.7), 2);
      for (const s of SUBS[kind])
        expect(
          lamps.filter((q) => q.k === s.k && Math.hypot(q.at[0] - s.at[0], q.at[1] - s.at[1]) < 0.01),
          `${kind} ${s.k}`,
        ).toHaveLength(1);
      expect(brightest(kind, lamps)).toBe('b');
      expect(Math.abs(pick[0] - 0.37) * GRID[kind][0]).toBeLessThanOrEqual(1.5);
    }
  });
  it('スマートフォンの緑は、赤や青の約 2 倍の数がある', () => {
    const lamps = lattice('phone', snap('phone', 0.5, 0.5), flat(1, 1, 1), 8);
    const n = (k: Lamp): number => lamps.filter((s) => s.k === k).length;
    expect(n('g') / n('r')).toBeCloseTo(2, 1);
    expect(n('g') / n('b')).toBeCloseTo(2, 1);
  });
  it('多角形を直線で切る', () => {
    const square: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const half = cut(square, (p) => p[0]);
    expect(half).toHaveLength(4);
    for (const p of half) expect(p[0]).toBeGreaterThanOrEqual(0);
  });
});

describe('層の図', () => {
  /** WebGL を使わずに、行列だけで点を写す */
  const lens = (): Lens => ({
    vp: new Float32Array(16) as unknown as Lens['vp'],
    eye: [0, 0, 1],
    w: 1,
    h: 1,
    px([x, y, z]: V3) {
      const m = this.vp;
      const [a, b, , d] = [0, 1, 2, 3].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12]);
      return [((a / d + 1) / 2) * this.w, ((1 - b / d) / 2) * this.h, d];
    },
  });
  it('電子と正孔は、見る向きを変えても 2 つの電極の間に収まる', () => {
    for (const kind of KINDS)
      for (const tall of [false, true])
        for (const turn of [-2, 0, 2]) {
          const cell = new Cell();
          cell.kind = kind;
          const sp = new Space(cell, lens());
          sp.tall = tall;
          sp.z = 2;
          sp.turn(turn, turn);
          const [w, h] = tall ? [380, 460] : [1100, 560];
          sp.camera(w, h, { x: 0, y: 0, w, h }, [w / 2, h / 2], 200);
          const gate = sp.gate();
          const a = sp.axis;
          /* 陽極と陰極の側の端にある分子と、その外側の点 */
          for (const q of [-3, 0, 20, 38, 42]) {
            const p = gate.keep(sp.at(sp.deep(q), 0, 0), 6);
            const ends = [sp.deep(-0.45), sp.deep(38)].sort((x, y) => x - y);
            expect(p[a]).toBeGreaterThan(ends[0] - 0.01);
            expect(p[a]).toBeLessThan(ends[1] + 0.01);
            const on = gate.inside(sp.px(p), 6);
            expect(on.every(Number.isFinite)).toBe(true);
            expect(on[a]).toBeGreaterThan(0);
            expect(on[a]).toBeLessThan(tall ? h : w);
          }
        }
  });
  it('層を外しても、残った分子の番号は変わらない', () => {
    const cell = new Cell();
    const eml = Cell.EDGE.e0 * cell.full.o.nx * cell.full.o.ny;
    expect(cell.layerOf(cell.toFull(eml))).toBe('eml');
    cell.have.htl = false;
    cell.build(0, false);
    expect(cell.layerOf(cell.toFull(0))).toBe('eml');
  });
  it('テレビは発光層の半分が青、残りが黄色に光る', () => {
    const cell = new Cell();
    cell.kind = 'tv';
    const floor = cell.full.o.nx * cell.full.o.ny;
    expect(cell.dyeOf(Cell.EDGE.e0 * floor)).toBe('b');
    expect(cell.dyeOf((Cell.EDGE.e1 - 1) * floor)).toBe('y');
  });
});

describe('解説と目盛り', () => {
  it('段ごとに中身が変わり、同じ段では同じ配列を返す', () => {
    for (const kind of KINDS) {
      const at = (z: number): readonly string[] => notesFor(kind, z, false, 'r').map((n) => n.id);
      expect(at(0)).toEqual(['screen', 'black']);
      expect([...at(1)].sort()).toEqual(SUBS[kind].map((s) => SUB_NOTE[s.k]).sort());
      expect(at(2)).toContain('eml');
      expect(at(3)).toContain('pair');
      expect(notesFor(kind, 2, false, 'r')).toBe(notesFor(kind, 2.2, false, 'r'));
    }
  });
  it('カラーフィルターの解説は、テレビの白以外の副画素だけにある', () => {
    const has = (kind: Kind, k: Lamp): boolean => notesFor(kind, 2, false, k).some((n) => n.id === 'filter');
    expect([has('phone', 'r'), has('tv', 'r'), has('tv', 'w')]).toEqual([false, true, false]);
  });
  it('長さを読みやすい単位で書く', () => {
    expect([12, 1.5, 0.05, 2e-5].map(lengthOf)).toEqual(['1.2 cm', '1.5 mm', '50 µm', '20 nm']);
    expect(roundLength(0.1, 120)).toBe(10);
  });
  it('しくみの見出しは重ならない', () => {
    expect(new Set(STEPS.map((s) => s.h)).size).toBe(STEPS.length);
  });
});
