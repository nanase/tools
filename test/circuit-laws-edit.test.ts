import { describe, expect, it } from 'vitest';
import { hue } from '../src/tools/circuit-laws/draw';
import { EDGES, edgeName, nudge, OHMS, pack, partAt, placed, unpack, VOLTS } from '../src/tools/circuit-laws/edit';
import { at, half, NODES, pads, plan, vert } from '../src/tools/circuit-laws/geo';
import { loops } from '../src/tools/circuit-laws/loops';
import { across, COLS, node, type Part, ROWS } from '../src/tools/circuit-laws/net';
import { PRESETS } from '../src/tools/circuit-laws/presets';

const bat = (a: number, b: number, v = 6): Part => ({ id: 'E1', k: 'bat', a, b, v });

describe('部品を置く場所', () => {
  it('3 列 3 行の端子の間に 12 か所あり、名前が重ならない', () => {
    expect(EDGES).toHaveLength(12);
    expect(new Set(EDGES.map(edgeName)).size).toBe(12);
    expect(edgeName([node(0, 1), node(0, 2)])).toBe('左の列の下');
    expect(edgeName([node(2, 0), node(1, 0)])).toBe('上の行の右');
  });
  it('部品は、端子の順によらず見つかる', () => {
    const p = bat(node(0, 1), node(0, 0));
    expect(partAt([p], [node(0, 0), node(0, 1)])).toBe(p);
    expect(partAt([p], [node(0, 1), node(0, 2)])).toBeUndefined();
  });
});

describe('部品の配置', () => {
  it('新しい電池の ＋ は、縦なら上、横なら右になる', () => {
    expect(placed([], 'bat', [node(0, 0), node(0, 1)])).toMatchObject({ a: node(0, 1), b: node(0, 0), v: 6 });
    expect(placed([], 'bat', [node(1, 0), node(0, 0)])).toMatchObject({ a: node(0, 0), b: node(1, 0) });
  });
  it('空いている最も小さい番号を付ける', () => {
    const r = placed([], 'res', EDGES[0]);
    expect(r.id).toBe('R1');
    expect(placed([r, { ...r, id: 'R3' }], 'res', EDGES[1]).id).toBe('R2');
  });
  it('移しても向きと値が変わらない', () => {
    const down = bat(node(0, 0), node(0, 1), 4.5),
      moved = placed([down], 'bat', [node(1, 1), node(1, 2)], down);
    expect(moved).toEqual({ ...down, a: node(1, 1), b: node(1, 2) });
    /* 縦の下向きは横の左向きになり、縦に戻すと元の向きになる */
    const flat = placed([down], 'bat', [node(0, 0), node(1, 0)], down);
    expect(flat).toMatchObject({ a: node(1, 0), b: node(0, 0) });
    expect(placed([flat], 'bat', [node(0, 0), node(0, 1)], flat)).toEqual(down);
  });
});

describe('値の段階', () => {
  it('1 段ずつ変わり、端で止まる', () => {
    const r: Part = { id: 'R1', k: 'res', a: 0, b: 1, v: 2 };
    expect(nudge(r, 2, 1)).toBe(2.5);
    expect(nudge(r, 2, -1)).toBe(1.5);
    expect(nudge(r, OHMS[0], -1)).toBe(OHMS[0]);
    expect(nudge(bat(3, 0), VOLTS[VOLTS.length - 1], 1)).toBe(VOLTS[VOLTS.length - 1]);
  });
  it('用意した回路の値は、すべて段階の中にある', () => {
    for (const { parts } of PRESETS)
      for (const p of parts) if (p.k !== 'wire') expect(p.k === 'res' ? OHMS : VOLTS).toContain(p.v);
  });
});

describe('回路の保存', () => {
  it('用意した回路は、保存して戻すと同じになる', () => {
    for (const { parts } of PRESETS) expect(unpack(JSON.parse(JSON.stringify(pack(parts))))).toEqual(parts);
  });
  it('部品をすべて取り外した回路も戻せる', () => {
    expect(unpack([])).toEqual([]);
  });
  it('形の違う値は読まない', () => {
    const ok = ['R1', 'res', 0, 1, 2];
    expect(unpack([ok])).toHaveLength(1);
    for (const bad of [
      undefined,
      {},
      ['R1'],
      [['R1', 'res', 0, 1]],
      [['<b>', 'res', 0, 1, 2]],
      [['E1', 'res', 0, 1, 2]],
      [['R1', 'cap', 0, 1, 2]],
      [['R1', 'res', 0, 1, 2.2]],
      [['R1', 'res', 0, 1, '2']],
      [['w1', 'wire', 0, 1, 3]],
      /* 隣どうしでない端子、範囲の外、同じ番号、同じ場所 */
      [['R1', 'res', 0, 2, 2]],
      [['R1', 'res', 2, 3, 2]],
      [['R1', 'res', 8, 9, 2]],
      [ok, ['R1', 'res', 1, 2, 2]],
      [ok, ['R2', 'res', 1, 0, 2]],
    ])
      expect(unpack(bad)).toBeNull();
  });
});

describe('図に入れる範囲', () => {
  const rooms = [
    { w: 380, h: 296, slim: true },
    { w: 712, h: 588, slim: false },
  ];
  it('部品と端子が図に収まり、部品どうしが重ならない', () => {
    for (const room of rooms)
      for (const build of [false, true])
        for (const warned of [false, true])
          for (const { parts } of PRESETS) {
            const { geo, frame: f } = plan(parts, { ...room, build, warned });
            const used = build ? NODES : parts.flatMap((p) => [p.a, p.b]);
            for (const [x, y] of used.map((n) => at(geo, n))) {
              expect(Math.abs(x - f.cx)).toBeLessThan(f.hw - 20);
              expect(Math.abs(y - f.cy)).toBeLessThan(f.hh - 20);
            }
            for (const p of parts) {
              if (p.k === 'wire') continue;
              const room2 = (vert(p) ? geo.dy : geo.dx) / 2;
              expect(half(p, geo)).toBeGreaterThan(10);
              const [a] = pads(p, geo),
                [x, y] = at(geo, p.a);
              expect(Math.hypot(a[0] - x, a[1] - y)).toBeGreaterThan(0);
              expect(half(p, geo)).toBeLessThan(room2 - 10);
            }
          }
  });
  it('いちばん下の行に横の部品があれば、値とボタンの分だけ余白を広げる', () => {
    const room = { w: 712, h: 440, slim: false, build: false, warned: false },
      loop = (k: 'res' | 'wire'): Part[] => [
        { id: 'E1', k: 'bat', a: 3, b: 0, v: 6 },
        { id: 'w1', k: 'wire', a: 0, b: 1, v: 0 },
        { id: 'w2', k: 'wire', a: 1, b: 4, v: 0 },
        { id: 'R1', k, a: 4, b: 3, v: 2 },
      ],
      below = (parts: Part[]): number => {
        const { geo, frame } = plan(parts, room);
        return frame.cy + frame.hh - at(geo, 3)[1];
      };
    expect(below(loop('res'))).toBeGreaterThan(below(loop('wire')) + 20);
  });
  it('部品が 1 つもなくても、すべての端子が入る', () => {
    const { geo, frame } = plan([], { ...rooms[0], build: false, warned: false });
    expect(at(geo, node(COLS - 1, ROWS - 1))[0]).toBeLessThan(frame.cx + frame.hw);
    expect(loops([])).toEqual([]);
  });
});

describe('測る 2 点に当たる抵抗器', () => {
  const par = PRESETS.find((p) => p.v === 'par')?.parts ?? [],
    ids = par.filter((p) => p.k === 'res').map((p) => p.id),
    end = (id: string): [number, number] => {
      const p = par.find((q) => q.id === id);
      return [p?.a ?? -1, p?.b ?? -1];
    };
  it('並列では、点を置いた方を選ぶ', () => {
    expect(ids).toHaveLength(2);
    for (const id of ids)
      for (const cur of ids)
        for (const loose of [true, false]) expect(across(par, ...end(id), cur, loose)?.id).toBe(id);
  });
  it('導線の先に置いたときは、今まで見ていた方を選ぶ', () => {
    const bat = par.find((p) => p.k === 'bat');
    for (const cur of ids) expect(across(par, bat?.a ?? -1, bat?.b ?? -1, cur, true)?.id).toBe(cur);
    expect(across(par, bat?.a ?? -1, bat?.b ?? -1, ids[0], false)).toBeUndefined();
  });
});

describe('部品の色', () => {
  it('番号が大きい部品にも、導線と違う色を付ける', () => {
    for (let i = 1; i <= 12; i++) for (const h of ['R', 'E']) expect(hue(`${h}${i}`)).not.toBe(hue('w1'));
    expect(new Set(['R1', 'R2', 'R3', 'R4', 'R5', 'E1', 'E2'].map(hue)).size).toBe(7);
  });
});
