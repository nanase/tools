import { describe, expect, it } from 'vitest';
import { amp, blank, type Law, num, warning } from '../src/tools/circuit-laws/format';
import { type Loop, loops } from '../src/tools/circuit-laws/loops';
import {
  between,
  CELL,
  COLS,
  degree,
  FINE,
  flows,
  HOT,
  type Kind,
  node,
  type Part,
  ROWS,
  type Sol,
  solve,
} from '../src/tools/circuit-laws/net';
import { PRESETS } from '../src/tools/circuit-laws/presets';

const N = COLS * ROWS,
  NODES = Array.from({ length: N }, (_, n) => n);
/** 格子の辺。隣り合う端子の組 */
const EDGES = NODES.flatMap((n) => [
  ...(n % COLS < COLS - 1 ? [[n, n + 1] as const] : []),
  ...(n + COLS < N ? [[n, n + COLS] as const] : []),
]);
const VOLTS = [1.5, 3, 4.5, 6, 7.5, 9],
  OHMS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
type Def = readonly [id: string, k: Kind, a: readonly [number, number], b: readonly [number, number], v?: number];
const make = (...defs: readonly Def[]): Part[] =>
  defs.map(([id, k, a, b, v = 0]) => ({ id, k, a: node(...a), b: node(...b), v }));
const preset = (v: string): readonly Part[] => PRESETS.find((p) => p.v === v)?.parts ?? [];
const cur = (s: Sol, id: string): number => s.i.get(id) ?? Number.NaN;
const volt = (s: Sol, a: readonly [number, number], b: readonly [number, number]): number =>
  s.v[node(...a)] - s.v[node(...b)];

/* ---------- 別の解き方（検算） ---------- */

/**
 * 修正節点法。導線と電池の電流も未知数にし、導線は 0 Ω のまま解く。
 * 導線だけの輪は電流が決まらないので、輪にならない導線だけを入れる。そのため導線の電流は比べない
 */
function reference(parts: readonly Part[], inner: (p: Part) => number): { v: number[]; i: Map<string, number> } {
  const tree = NODES.map((n) => n),
    top = (x: number, up: number[]): number => (up[x] === x ? x : top(up[x], up)),
    all = [...tree];
  const use = parts.filter((p) => {
    all[top(p.a, all)] = top(p.b, all);
    if (p.k !== 'wire') return true;
    const [a, b] = [top(p.a, tree), top(p.b, tree)];
    tree[a] = b;
    return a !== b;
  });
  const size = N + use.length,
    m = Array.from({ length: size }, () => new Array<number>(size + 1).fill(0));
  for (const n of NODES) {
    if (top(n, all) === n) m[n][n] = 1;
    else for (const [j, p] of use.entries()) m[n][N + j] = p.a === n ? 1 : p.b === n ? -1 : 0;
  }
  for (const [j, p] of use.entries()) {
    const q = m[N + j];
    q[p.a] = 1;
    q[p.b] = -1;
    q[N + j] = p.k === 'wire' ? 0 : p.k === 'res' ? -p.v : -inner(p);
    q[size] = p.k === 'bat' ? -p.v : 0;
  }
  for (let c = 0; c < size; c++) {
    let q = c;
    for (let r = c; r < size; r++) if (Math.abs(m[r][c]) > Math.abs(m[q][c])) q = r;
    if (Math.abs(m[q][c]) < 1e-12) throw new Error('検算の方程式が解けない');
    [m[c], m[q]] = [m[q], m[c]];
    for (let r = 0; r < size; r++) {
      const f = r === c ? 0 : m[r][c] / m[c][c];
      if (f) for (let k = c; k <= size; k++) m[r][k] -= f * m[c][k];
    }
  }
  const x = m.map((q, k) => q[size] / q[k]);
  return { v: x.slice(0, N), i: new Map(use.map((p, j) => [p.id, x[N + j]])) };
}
/** シードから決まる 0〜1 の乱数 */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
/** 電池 1〜3・抵抗器 1〜4・導線 2〜7 を、格子の辺へでたらめに置く */
function anyCircuit(R: () => number): Part[] {
  const int = (n: number) => Math.floor(R() * n),
    bats = 1 + int(3),
    ress = 1 + int(4),
    kinds: Kind[] = [
      ...new Array<Kind>(bats).fill('bat'),
      ...new Array<Kind>(ress).fill('res'),
      ...new Array<Kind>(2 + int(6)).fill('wire'),
    ],
    rest = [...EDGES];
  return kinds.slice(0, EDGES.length).map((k, i) => {
    const [a, b] = rest.splice(int(rest.length), 1)[0],
      flip = R() < 0.5;
    return {
      id: `${k}${i}`,
      k,
      a: flip ? b : a,
      b: flip ? a : b,
      v: k === 'bat' ? VOLTS[int(VOLTS.length)] : k === 'res' ? OHMS[int(OHMS.length)] : 0,
    };
  });
}
/** どんな回路でも成り立つこと。成り立たないものの名前を返す */
function broken(parts: readonly Part[]): string[] {
  const s = solve(parts),
    out: string[] = [],
    near = (a: number, b: number) => Math.abs(a - b) <= 2e-4 + 2e-6 * Math.max(Math.abs(a), Math.abs(b));
  const inner = (real: (p: Part) => boolean) => (p: Part) => (p.v / 1.5) * (real(p) ? CELL : FINE);
  const ideal = reference(
      parts,
      inner(() => false),
    ),
    real = new Set(
      parts.filter((p) => p.k === 'bat' && Math.abs(ideal.i.get(p.id) ?? 0) > HOT).map((p) => s.comp[p.a]),
    ),
    ref = reference(
      parts,
      inner((p) => real.has(s.comp[p.a])),
    );
  for (const p of parts) {
    const i = cur(s, p.id),
      d = s.v[p.b] - s.v[p.a];
    if (!Number.isFinite(i) || !Number.isFinite(d)) out.push('有限の値');
    if (p.k === 'wire') {
      if (Math.abs(d) > 1e-9) out.push('導線の両端が同じ電圧');
      continue;
    }
    if (!near(i, ref.i.get(p.id) ?? Number.NaN)) out.push('検算と同じ電流');
    if (!near(d, ref.v[p.b] - ref.v[p.a])) out.push('検算と同じ電圧');
    if (p.k === 'res' && Math.abs(d + i * p.v) > 1.2e-3) out.push('オームの法則');
    if (p.k === 'bat' && !real.has(s.comp[p.a]) && Math.abs(d - p.v) > 0.01) out.push('電池の両端が表示の電圧');
  }
  for (const n of NODES)
    if (Math.abs(flows(parts, s, n).reduce((a, f) => a + f.i, 0)) > 1e-3) out.push('電流則（端子の電流の和が 0）');
  if (Math.min(...s.v) < -1e-9) out.push('最も低い電圧が 0 V');
  for (const l of loops(parts)) {
    if (Math.abs(l.steps.reduce((a, q) => a + s.v[q.to] - s.v[q.from], 0)) > 1e-9) out.push('電圧則（1 周の和が 0）');
    if (l.steps.some((q, k) => q.to !== l.steps[(k + 1) % l.steps.length].from)) out.push('閉回路がつながっている');
  }
  return out;
}

describe('回路の計算', () => {
  it.each([1, 2, 3, 4])(
    'でたらめに組んだ 1500 回路で、3 つの法則が成り立ち、別の解き方と一致する（シード %i）',
    (seed) => {
      const R = random(seed);
      for (let n = 0; n < 1500; n++) {
        const p = anyCircuit(R);
        expect(broken(p), p.map((q) => `${q.k} ${q.v} ${q.a}-${q.b}`).join(', ')).toEqual([]);
      }
    },
  );
  it.each(PRESETS.map((p) => [p.name, p.parts] as const))('「%s」でも成り立ち、電流は大きすぎない', (_, parts) => {
    expect(broken(parts)).toEqual([]);
    expect(solve(parts).hot.size).toBe(0);
    expect(warning(parts, solve(parts))).toBeNull();
  });
  it('直列の抵抗は足し算になり、電圧は抵抗に比例して分かれる', () => {
    const s = solve(preset('series'));
    expect(cur(s, 'R1')).toBeCloseTo(2, 3);
    expect(cur(s, 'R2')).toBeCloseTo(2, 3);
    expect(volt(s, [0, 0], [1, 0])).toBeCloseTo(2, 3);
    expect(volt(s, [1, 0], [1, 1])).toBeCloseTo(4, 3);
  });
  it('並列の電流は、抵抗に反比例して分かれる', () => {
    const s = solve(preset('par'));
    expect(cur(s, 'R1')).toBeCloseTo(2, 3);
    expect(cur(s, 'R2')).toBeCloseTo(3, 3);
    expect(cur(s, 'E1')).toBeCloseTo(5, 3);
  });
  it('ブリッジの中央の電流は、つり合うと 0 になる', () => {
    const parts = preset('bridge').map((p) => ({ ...p }));
    expect(Math.abs(cur(solve(parts), 'R5'))).toBeGreaterThan(0.5);
    for (const p of parts) if (p.id === 'R4') p.v = 4;
    expect(num(cur(solve(parts), 'R5'))).toBe('0.00');
  });
  it('一方の電池の電圧を下げると、その電池の電流の向きが変わる', () => {
    const at = (v: number) => cur(solve(preset('two').map((p) => (p.id === 'E2' ? { ...p, v } : p))), 'E2');
    expect(at(4.5)).toBeGreaterThan(0.5);
    expect(at(1.5)).toBeLessThan(-0.5);
    expect(num(at(3))).toBe('0.00');
  });
});

describe('答えが決まらない回路', () => {
  const values = (parts: readonly Part[]): number[] => {
    const s = solve(parts);
    return [...s.v, ...s.i.values()];
  };
  const load: Def = ['R1', 'res', [1, 0], [1, 1], 2];
  it.each<[string, readonly Part[]]>([
    ['部品なし', []],
    ['電池 1 本だけ', make(['E1', 'bat', [0, 1], [0, 0], 6])],
    [
      '導線の輪だけ',
      make(
        ['w1', 'wire', [0, 0], [1, 0]],
        ['w2', 'wire', [1, 0], [1, 1]],
        ['w3', 'wire', [1, 1], [0, 1]],
        ['w4', 'wire', [0, 1], [0, 0]],
      ),
    ],
    ['途中で切れた回路', make(['E1', 'bat', [0, 1], [0, 0], 6], ['w1', 'wire', [0, 0], [1, 0]], load)],
  ])('%s: 電流は 0 で、値はすべて有限', (_, parts) => {
    for (const x of values(parts)) expect(Number.isFinite(x)).toBe(true);
    for (const i of solve(parts).i.values()) expect(i).toBe(0);
    expect(warning(parts, solve(parts))).toBeNull();
  });
  it('同じ電圧の電池を並べてつなぐと、電流を等しく分ける', () => {
    const parts = make(
        ['E1', 'bat', [0, 1], [0, 0], 6],
        ['w1', 'wire', [0, 0], [1, 0]],
        ['E2', 'bat', [1, 1], [1, 0], 6],
        ['w2', 'wire', [1, 0], [2, 0]],
        ['R1', 'res', [2, 0], [2, 1], 2],
        ['w3', 'wire', [2, 1], [1, 1]],
        ['w4', 'wire', [1, 1], [0, 1]],
      ),
      s = solve(parts);
    expect(amp(cur(s, 'E1'))).toBe('1.50 mA');
    expect(amp(cur(s, 'E2'))).toBe('1.50 mA');
    expect(warning(parts, s)).toBeNull();
  });
  it('電圧の違う電池どうしを直接つなぐと、内部抵抗で決まる電流と原因を出す', () => {
    const parts = make(
        ['E1', 'bat', [0, 1], [0, 0], 6],
        ['w1', 'wire', [0, 0], [1, 0]],
        ['E2', 'bat', [1, 1], [1, 0], 4.5],
        ['w2', 'wire', [1, 1], [0, 1]],
      ),
      s = solve(parts);
    /* 1.5 V の差を、0.8 Ω と 0.6 Ω の内部抵抗で割る */
    expect(cur(s, 'E1')).toBeCloseTo(1500 / 1.4, 3);
    expect(cur(s, 'E2')).toBeCloseTo(-1500 / 1.4, 3);
    expect(volt(s, [0, 0], [0, 1])).toBeCloseTo(6 - (0.8 * 1.5) / 1.4, 6);
    expect([...s.hot].sort()).toEqual(['E1', 'E2', 'w1', 'w2']);
    expect(warning(parts, s)).toEqual({
      what: '電圧の違う電池どうしがつながっています。',
      why: '1.07 A が流れ、発熱して危険です。電池の電圧も変わります。',
    });
  });
  it('電池を導線だけでつなぐと、ショートと出す', () => {
    const parts = make(
        ['E1', 'bat', [0, 1], [0, 0], 6],
        ['w1', 'wire', [0, 0], [1, 0]],
        ['w2', 'wire', [1, 0], [1, 1]],
        ['w3', 'wire', [1, 1], [0, 1]],
        ['R1', 'res', [2, 0], [2, 1], 2],
        ['w4', 'wire', [1, 0], [2, 0]],
        ['w5', 'wire', [2, 1], [1, 1]],
      ),
      s = solve(parts);
    /* 1.5 V あたり 0.2 Ω なので、電圧によらず 7.5 A */
    expect(cur(s, 'E1')).toBeCloseTo(7500, 1);
    expect(cur(s, 'R1')).toBe(0);
    expect(s.hot.has('R1')).toBe(false);
    expect(warning(parts, s)?.what).toBe('電池がショートしています。');
    expect(warning(parts, s)?.why).toMatch(/^7\.50 A /);
  });
  it('直列にした電池をショートさせても、電池どうしの電圧の差とは出さない', () => {
    const parts = make(
      ['E1', 'bat', [0, 1], [0, 0], 6],
      ['E2', 'bat', [0, 0], [1, 0], 1.5],
      ['w1', 'wire', [1, 0], [1, 1]],
      ['w2', 'wire', [1, 1], [0, 1]],
    );
    expect(warning(parts, solve(parts))?.what).toBe('電池がショートしています。');
  });
  it('離れた回路の 1 つがショートしても、もう 1 つの値は変わらない', () => {
    const calm = make(['E1', 'bat', [0, 0], [1, 0], 3], ['R1', 'res', [1, 0], [2, 0], 2]),
      short = make(
        ['E2', 'bat', [0, 1], [0, 2], 6],
        ['w1', 'wire', [0, 2], [1, 2]],
        ['w2', 'wire', [1, 2], [1, 1]],
        ['w3', 'wire', [1, 1], [0, 1]],
      ),
      s = solve([...calm, ...short]);
    expect(volt(s, [1, 0], [0, 0])).toBeCloseTo(3, 6);
    expect(s.hot.has('E1')).toBe(false);
    expect(s.hot.has('E2')).toBe(true);
  });
  it('つながっていない 2 点の電圧は決めない', () => {
    const s = solve(make(['E1', 'bat', [0, 1], [0, 0], 6], ['E2', 'bat', [2, 1], [2, 0], 3]));
    expect(between(s, node(0, 0), node(0, 1))).toBeCloseTo(6, 6);
    expect(between(s, node(2, 0), node(2, 1))).toBeCloseTo(3, 6);
    expect(between(s, node(0, 0), node(2, 0))).toBeNull();
  });
});

describe('法則の図を描けない回路', () => {
  const say = (law: Law, parts: readonly Part[]) => blank(law, parts, loops(parts).length);
  it('用意した回路は、どの法則の図も描ける（分岐のない回路の電流則を除く）', () => {
    for (const p of PRESETS)
      for (const law of ['ohm', 'kcl', 'kvl'] as const)
        expect(say(law, p.parts), `${p.name} ${law}`).toBe(
          law === 'kcl' && (p.v === 'one' || p.v === 'series') ? '分岐点なし' : null,
        );
  });
  it('足りないものを 1 つだけ書く', () => {
    const bat: Def = ['E1', 'bat', [0, 1], [0, 0], 6];
    expect(say('ohm', make(['R1', 'res', [0, 0], [1, 0], 2]))).toBe('電池なし');
    expect(say('ohm', make(bat))).toBe('抵抗器なし');
    expect(say('kcl', make(bat))).toBe('分岐点なし');
    expect(say('kvl', make(bat))).toBe('閉回路なし');
  });
});

describe('閉回路', () => {
  const ids = (l: Loop) => l.steps.map((s) => s.p.id).join(' ');
  it('小さい閉回路だけを、電池を − から ＋ へ通る向きで返す', () => {
    expect(loops(preset('mix')).map(ids)).toEqual(['E1 R1 R2 w4', 'w2 R3 w3 R2']);
    expect(loops(preset('two')).map(ids)).toEqual(['E1 R1 R2 w4', 'E2 R3 R2 w3']);
    expect(loops(preset('bridge'))).toHaveLength(3);
  });
  it('電池を裏返すと、1 周の向きも逆になる', () => {
    const turn = preset('one').map((p) => (p.id === 'E1' ? { ...p, a: p.b, b: p.a } : p));
    expect(ids(loops(turn)[0])).toBe('E1 w2 R1 w1');
  });
  it('内側に突き出た部品は、1 周に含めない', () => {
    const ring = [
        [0, 0],
        [1, 0],
        [2, 0],
        [2, 1],
        [2, 2],
        [1, 2],
        [0, 2],
        [0, 1],
      ] as const,
      parts = make(...ring.map((p, i): Def => [`w${i}`, 'wire', p, ring[(i + 1) % ring.length]]), [
        'R1',
        'res',
        [1, 0],
        [1, 1],
        1,
      ]),
      [l, ...rest] = loops(parts);
    expect(rest).toEqual([]);
    expect(l.steps).toHaveLength(8);
    expect(l.cells).toHaveLength(4);
    expect(ids(l)).not.toContain('R1');
  });
});

describe('用意した回路', () => {
  it('部品は隣り合う端子の間に置き、同じ所に重ねない', () => {
    const edges = new Set(EDGES.map(([a, b]) => `${a}-${b}`));
    for (const p of PRESETS) {
      const used = p.parts.map((q) => `${Math.min(q.a, q.b)}-${Math.max(q.a, q.b)}`);
      expect(new Set(used).size, p.name).toBe(used.length);
      for (const e of used) expect(edges.has(e), `${p.name} ${e}`).toBe(true);
      expect(new Set(p.parts.map((q) => q.id)).size, p.name).toBe(p.parts.length);
      /* 途切れた端がない */
      for (const n of p.parts.flatMap((q) => [q.a, q.b])) expect(degree(p.parts, n), p.name).toBeGreaterThan(1);
    }
  });
});

describe('値の表記', () => {
  it('負の数は − で書き、0 に丸まる値に符号を付けない', () => {
    expect(num(-1.5)).toBe('−1.50');
    expect(num(-0.001)).toBe('0.00');
  });
  it('1 A からは A で書く', () => {
    expect(amp(2)).toBe('2.00 mA');
    expect(amp(250.04)).toBe('250.0 mA');
    expect(amp(-7500)).toBe('−7.50 A');
  });
});
