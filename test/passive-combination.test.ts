import { describe, expect, it } from 'vitest';
import type { Pt } from '../src/lib/gfx/iso';
import { COLORS } from '../src/lib/num/colorcode';
import { eList } from '../src/lib/num/eseries';
import { BOX_H, BOX_W, circuitSvg } from '../src/tools/passive-combination/circuit';
import { kindOf, type Plan, planOf } from '../src/tools/passive-combination/layout';
import {
  bands,
  cand,
  codeOf,
  errTxt,
  expr,
  flat,
  GOLD,
  nval,
  SILVER,
  usable,
} from '../src/tools/passive-combination/model';
import { numDef, type Ty } from '../src/tools/passive-combination/params';
import {
  apply,
  begin,
  busy,
  choose,
  halt,
  LATE,
  late,
  type Results,
  type Run,
  settling,
} from '../src/tools/passive-combination/results';
import { createSearch, type Found, type Tree } from '../src/tools/passive-combination/search';

const P = (a: number, b: number) => (a * b) / (a + b);
const treeValue = (t: Tree): number =>
  typeof t === 'number' ? t : t[0] === 'S' ? treeValue(t[1]) + treeValue(t[2]) : P(treeValue(t[1]), treeValue(t[2]));

/** 全探索（旧ロジックと同じく、n 本のつなぎ方と値をすべて試す）で得られる合成値 */
function brute(V: readonly number[], n: number): number[] {
  const memo: number[][] = [[], [...V]];
  for (let j = 2; j <= n; j++) {
    const out = new Set<number>();
    for (let k = 1; k < j; k++)
      for (const a of memo[k])
        for (const b of memo[j - k]) {
          out.add(a + b);
          out.add(P(a, b));
        }
    memo[j] = [...out];
  }
  return memo[n];
}
const bestErr = (vals: number[], t: number) => Math.min(...vals.map((v) => Math.abs(v - t) / t));
const full = (t: number, v: readonly number[]) => createSearch({ t, v, stop: null, K: 10 });

describe('探索', () => {
  it('画面案と同じ候補（抵抗器 1234 Ω、E12、10 Ω〜1 MΩ、全探索）', () => {
    const s = full(1234, usable(12, { t: 1234, min: 10, max: 1e6, ex: [] }));
    const [r2, l2] = s.run(2);
    expect(r2).toBe('all');
    expect(l2.slice(0, 3)).toEqual([
      { v: 1233, t: ['S', 1200, 33] },
      { v: 1231.578947368421, t: ['P', 1800, 3900] },
      { v: 1239, t: ['S', 1200, 39] },
    ]);
    const [r3, l3] = s.run(3);
    expect(r3).toBe('all');
    expect(l3.slice(0, 3)).toEqual([
      { v: 1234, t: ['S', 1200, ['S', 12, 22]] },
      { v: 1234.0586896913833, t: ['P', 33000, ['S', 82, 1200]] },
      { v: 1234.174866182256, t: ['P', 120000, ['S', 47, 1200]] },
    ]);
  });

  it('画面案と同じ候補（コンデンサ 1.234 μF、E6、全範囲、全探索）', () => {
    const s = full(1.234e-6, usable(6, { t: 1.234e-6, min: 1e-12, max: 1, ex: [] }));
    expect(s.run(2)[1][0]).toEqual({ v: 0.0000012289156626506025, t: ['P', 0.0000015, 0.0000068] });
    expect(s.run(3)[1][0]).toEqual({ v: 0.0000012337278106508877, t: ['P', 0.0000015, ['S', 1.5e-7, 0.0000068]] });
  });

  it('最良の誤差は全探索と一致する（2〜5 本）', () => {
    const cases: [number, number[], number][] = [
      [1234, [10, 22, 47, 100, 220, 470, 1000], 2],
      [1234, [10, 22, 47, 100, 220, 470, 1000], 3],
      [777, [15, 33, 68, 150, 330], 4],
      [3.3, [1, 2.2, 4.7, 10], 5],
      [0.05, [1, 2.2, 4.7], 4],
      [5000, [1, 2.2, 4.7], 5],
    ];
    for (const [t, V, n] of cases) {
      const [, list] = full(t, V).run(n);
      expect(Math.abs(list[0].v - t) / t).toBeCloseTo(bestErr(brute(V, n), t), 12);
    }
  });

  it('候補は誤差の小さい順で、組の値は合成値に一致し、本数は n', () => {
    const [, list] = full(1234, eList(24, 10, 1e5)).run(4);
    expect(list).toHaveLength(10);
    const errs = list.map((f) => Math.abs(f.v - 1234) / 1234);
    expect(errs).toEqual([...errs].sort((a, b) => a - b));
    const count = (t: Tree): number => (typeof t === 'number' ? 1 : count(t[1]) + count(t[2]));
    for (const f of list) {
      expect(treeValue(f.t)).toBeCloseTo(f.v, 9);
      expect(count(f.t)).toBe(4);
    }
  });

  it('誤差の条件に届いたら、少し続けてから終える', () => {
    let clock = 0;
    const s = createSearch({ t: 1234, v: eList(12, 10, 1e6), stop: 1e-5, K: 10 }, () => (clock += 100));
    const [r, list] = s.run(3);
    expect(r).toBe('reach');
    expect(list[0].v).toBe(1234);
  });

  it('途中経過を知らせる', () => {
    let clock = 0;
    const ps: number[] = [];
    const s = createSearch({ t: 1234, v: eList(24, 1, 1e6), stop: null, K: 10 }, () => (clock += 200));
    s.run(3, (p) => ps.push(p));
    expect(ps.length).toBeGreaterThan(0);
    for (const p of ps) expect(p).toBeGreaterThan(0);
    expect(ps.at(-1)).toBeLessThanOrEqual(1);
  });
});

describe('使う値', () => {
  it('範囲の E 系列から、目標と同じ値と除外した値を除く', () => {
    const s = { t: 1000, min: 100, max: 10e3, ex: [2200] };
    expect(usable(6, s)).toEqual([100, 150, 220, 330, 470, 680, 1500, 3300, 4700, 6800, 10000]);
    expect(usable(1, { t: 1234, min: 100, max: 100, ex: [100] })).toEqual([]);
  });
});

describe('結果の組み立て', () => {
  it('同じつなぎ方の入れ子を平らにし、素子を大きい順、組を後ろに並べる', () => {
    const tr = flat(['S', 12, ['S', ['P', 4700, 2200], 1200]]);
    expect(tr).toEqual({ o: 'S', c: [1200, 12, { o: 'P', c: [4700, 2200] }] });
    expect(expr(tr, 'R')).toBe('1.2k + 12 + (4.7k ∥ 2.2k)');
    /* コンデンサでは和が並列 */
    expect(expr(flat(['S', 1e-6, ['P', 2.2e-6, 4.7e-6]]), 'C')).toBe('1μ ∥ (4.7μ + 2.2μ)');
  });

  it('候補: 誤差・種類数・本数', () => {
    const c = cand({ v: 1234, t: ['S', 1200, ['S', 12, 22]] } satisfies Found, 'R', 1234);
    expect(c).toMatchObject({ v: 1234, e: 0, x: '1.2k + 22 + 12', k: 3, n: 3 });
    expect(cand({ v: 20, t: ['S', 10, 10] }, 'R', 25)).toMatchObject({ e: -0.2, k: 1, n: 2 });
  });

  it('誤差の表記', () => {
    expect(errTxt(0)).toBe('0 %');
    expect(errTxt(1e-13)).toBe('0 %');
    expect(errTxt((1233 - 1234) / 1234)).toBe('−0.081 %');
    expect(errTxt(0.012346)).toBe('+1.235 %');
    expect(errTxt(1.2345e-7)).toBe('+0.000012 %');
    expect(errTxt(-4.75e-8)).toBe('−0.0000048 %');
  });
});

describe('探索と結果の入れ替え', () => {
  const A: Run = { ty: 'R', t: 1234 },
    B: Run = { ty: 'C', t: 1e-6 },
    fa: Found[] = [
      { v: 1233, t: ['S', 1200, 33] },
      { v: 1239, t: ['S', 1200, 39] },
    ],
    fb: Found[] = [{ v: 1.1e-6, t: ['S', 1e-6, 1e-7] }];
  const done = (): Results => {
    const rs = begin(null, A, true, 0);
    for (const n of [2, 3, 4, 5]) apply(rs, { k: 'e', n, r: 'all', list: fa }, A);
    return rs;
  };

  it('新しい候補が届くまで、前の候補を前の目標・種類のまま残す', () => {
    const prev = done();
    prev[3].sel = 1;
    const rs = begin(prev, B, true, 1000);
    expect(busy(rs)).toBe(true);
    apply(rs, { k: 's', n: 3 }, B);
    apply(rs, { k: 'p', n: 3, p: 0.1, list: null }, B);
    expect(rs[3]).toMatchObject({ st: 'run', p: 0.1, run: A, old: 1000, sel: 1 });
    expect(rs[3].list).toEqual(prev[3].list);
    apply(rs, { k: 'p', n: 3, p: 0.2, list: fb }, B);
    expect(rs[3]).toMatchObject({ run: B, old: null, sel: 0 });
    expect(rs[3].list.map((c) => c.x)).toEqual(['1μ ∥ 100n']);
    expect(rs[3].list[0].e).toBeCloseTo(0.1, 9);
    /* ほかの本数は、まだ前の候補のまま */
    expect(rs[4]).toMatchObject({ st: 'wait', run: A, old: 1000 });
  });

  it('続けて探索を始めても、前の結果になった時刻は最初のまま。過ぎたら古いと知らせる', () => {
    let rs = begin(done(), B, true, 1000);
    expect([settling(rs[5], 1000), late(rs[5], 1000)]).toEqual([true, false]);
    rs = begin(rs, A, true, 1000 + LATE / 2);
    expect([settling(rs[5], 1000 + LATE), late(rs[5], 1000 + LATE)]).toEqual([false, true]);
    apply(rs, { k: 'e', n: 5, r: 'all', list: fa }, A);
    expect([settling(rs[5], 9999), late(rs[5], 9999)]).toEqual([false, false]);
  });

  it('使える値がないときは、前の結果を残さない', () => {
    const rs = begin(done(), B, false, 0);
    expect(rs[3]).toMatchObject({ st: 'none', list: [], run: B, old: null });
    expect(busy(rs)).toBe(false);
  });

  it('中止とエラーでは、候補の届いた本数だけを残す', () => {
    for (const st of ['abort', 'err'] as const) {
      const rs = begin(done(), B, true, 0);
      apply(rs, { k: 'e', n: 2, r: 'all', list: fb }, B);
      apply(rs, { k: 'p', n: 3, p: 0.5, list: fb }, B);
      if (st === 'err') apply(rs, { k: 'x', msg: '' }, B);
      else halt(rs, st, B);
      expect(rs[2]).toMatchObject({ st: 'all', run: B });
      expect(rs[3]).toMatchObject({ st, run: B });
      expect(rs[3].list).toHaveLength(1);
      expect(rs[4]).toMatchObject({ st, list: [], run: B, old: null });
    }
  });

  it('自分で選んでいなければ、途中で良い候補が見つかるたびに一番良い候補を出す', () => {
    const rs = begin(null, A, true, 0),
      best: Found = { v: 1234, t: ['S', 1200, ['S', 12, 22]] };
    apply(rs, { k: 'p', n: 3, p: 0.1, list: fa }, A);
    apply(rs, { k: 'p', n: 3, p: 0.2, list: [best, ...fa] }, A);
    expect(rs[3].sel).toBe(0);
    apply(rs, { k: 'e', n: 3, r: 'all', list: [best, ...fa] }, A);
    expect(rs[3].sel).toBe(0);
    /* 前の探索で選んだことは、新しい探索に持ち越さない */
    choose(rs[3], rs[3].list[2]);
    const next = begin(rs, B, true, 0);
    expect(next[3].sel).toBe(2);
    apply(next, { k: 'p', n: 3, p: 0.1, list: fb }, B);
    apply(next, { k: 'p', n: 3, p: 0.2, list: [{ v: 1e-6, t: ['S', 5e-7, 5e-7] }, ...fb] }, B);
    expect(next[3].sel).toBe(0);
  });

  it('同じ探索の途中経過では、自分で選んだ候補を値で選び直す', () => {
    const rs = begin(null, A, true, 0);
    apply(rs, { k: 'p', n: 3, p: 0.1, list: fa }, A);
    const shown = rs[3].list;
    choose(rs[3], shown[1]);
    expect(rs[3].sel).toBe(1);
    apply(rs, { k: 'p', n: 3, p: 0.2, list: [{ v: 1234, t: ['S', 1234, 0] }, ...fa] }, A);
    expect(rs[3].sel).toBe(2);
    /* 描き直す前の一覧で押しても、押した候補を選ぶ。もうない候補なら変えない */
    choose(rs[3], shown[0]);
    expect(rs[3].sel).toBe(1);
    apply(rs, { k: 'e', n: 3, r: 'all', list: fa.slice(0, 1) }, A);
    choose(rs[3], shown[1]);
    expect(rs[3].sel).toBe(0);
  });

  it('値がごく近い候補が並んでいても、選んだ候補を取り違えない', () => {
    const near = [0, 1e-11, 2e-11].map((d): Found => ({ v: 1234 * (1 + d), t: ['S', 1200, 34] })),
      rs = begin(null, A, true, 0);
    apply(rs, { k: 'p', n: 4, p: 0.1, list: near.slice(1) }, A);
    choose(rs[4], rs[4].list[1]);
    apply(rs, { k: 'e', n: 4, r: 'all', list: near }, A);
    expect(rs[4].sel).toBe(2);
  });
});

describe('カラーコード', () => {
  const names = (b: ReturnType<typeof bands>) => b?.map((x) => x[0]).join('');
  it('2 桁で表せる値は 4 本帯', () => {
    expect(names(bands(1200, GOLD))).toBe('茶赤赤金');
    expect(names(bands(47, GOLD))).toBe('黄紫黒金');
    expect(names(bands(2.2, GOLD))).toBe('赤赤金金');
    expect(names(bands(0.33, GOLD))).toBe('橙橙銀金');
  });
  it('3 桁が要る値（E48 以上）は 5 本帯で許容差 1 %', () => {
    expect(names(bands(1240, GOLD))).toBe('茶赤黄茶茶');
    expect(names(bands(49.9, GOLD))).toBe('黄白白金茶');
  });
  it('インダクタは μH で読み、許容差は銀', () => {
    expect(names(codeOf(10e-6, 'L'))).toBe('茶黒黒銀');
    expect(names(bands(1.24, SILVER))).toBe('茶赤黄銀銀');
    expect(codeOf(1e-6, 'C')).toBeNull();
  });
  it('乗数で表せない値は null', () => {
    expect(bands(0.001, GOLD)).toBeNull();
    expect(bands(1e12, GOLD)).toBeNull();
  });
});

describe('部品の種類', () => {
  it('境の値で形が変わる。境の値は大きい側に入る', () => {
    const at = (ty: Ty, vs: number[]) => vs.map((v) => kindOf(v, ty));
    expect(at('R', [0.091, 0.1])).toEqual(['cement', 'res']);
    expect(at('C', [9.1e-9, 1e-8, 9.1e-7, 1e-6, 0.091, 0.1])).toEqual(['disc', 'film', 'film', 'can', 'can', 'coin']);
    expect(at('L', [9.1e-8, 1e-7, 0.091, 0.1])).toEqual(['air', 'choke', 'choke', 'toroid']);
  });
  it('E 系列の表から作った境の値も、計算の誤差で小さい側へずれない', () => {
    for (const [ty, b] of [
      ['R', 0.1],
      ['C', 1e-8],
      ['C', 1e-6],
      ['C', 0.1],
      ['L', 1e-7],
      ['L', 0.1],
    ] as const)
      for (const v of eList(12, b * 0.99, b * 1.01)) expect(kindOf(v, ty)).toBe(kindOf(b * 1.1, ty));
  });
  it('1 Ω・1 µH 未満で色の並びに表せない値は、色の線のない部品にする', () => {
    expect([0.12, 0.121, 1.21].map((v) => kindOf(v, 'R'))).toEqual(['res', 'cement', 'res']);
    expect([1.2e-7, 1.21e-7, 1.21e-6].map((v) => kindOf(v, 'L'))).toEqual(['choke', 'air', 'choke']);
  });
});

describe('回路の配置', () => {
  /** 配線だけをたどって節に分け、両端の間の合成値を節点の電位から求める */
  const solve = (p: Plan, g: (v: number) => number): number => {
    const segs = p.wires,
      net = segs.map((_, i) => i),
      root = (i: number): number => (net[i] === i ? i : root(net[i])),
      on = (q: Pt, [a, b]: Pt[]) =>
        q[0] >= Math.min(a[0], b[0]) - 1e-6 &&
        q[0] <= Math.max(a[0], b[0]) + 1e-6 &&
        q[1] >= Math.min(a[1], b[1]) - 1e-6 &&
        q[1] <= Math.max(a[1], b[1]) + 1e-6;
    segs.forEach((s, i) => {
      segs.forEach((t, j) => {
        if (i !== j && s.some((q) => on(q, t))) net[root(i)] = root(j);
      });
    });
    const at = (q: Pt) => {
        const i = segs.findIndex((s) => on(q, s));
        expect(i).toBeGreaterThanOrEqual(0);
        return root(i);
      },
      ids = [...new Set(segs.map((_, i) => root(i)))],
      n = ids.length,
      A = ids.map(() => Array.from({ length: n + 1 }, () => 0));
    for (const it of p.items) {
      const a = ids.indexOf(at([it.x - it.pad, it.y])),
        b = ids.indexOf(at([it.x + it.pad, it.y]));
      expect(a).not.toBe(b);
      const y = g(it.v);
      A[a][a] += y;
      A[b][b] += y;
      A[a][b] -= y;
      A[b][a] -= y;
    }
    const s = ids.indexOf(at([0, p.y])),
      e = ids.indexOf(at([p.w, p.y]));
    A[s][n] = 1;
    A[e] = A[e].map((_, i) => (i === e ? 1 : 0));
    for (let i = 0; i < n; i++) {
      const k = A.findIndex((r, j) => j >= i && Math.abs(r[i]) === Math.max(...A.slice(i).map((q) => Math.abs(q[i]))));
      [A[i], A[k]] = [A[k], A[i]];
      for (let j = 0; j < n; j++)
        if (j !== i) {
          const f = A[j][i] / A[i][i];
          A[j] = A[j].map((v, c) => v - f * A[i][c]);
        }
    }
    return A[s][n] / A[s][s];
  };
  /** 1〜n 本の、直列・並列の入れ子の形をすべて作る */
  const shapes = (vs: number[]): Tree[] => {
    if (vs.length === 1) return [vs[0]];
    const r: Tree[] = [];
    for (let k = 1; k < vs.length; k++)
      for (const a of shapes(vs.slice(0, k)))
        for (const b of shapes(vs.slice(k))) r.push(['S', a, b] as const, ['P', a, b] as const);
    return r;
  };
  it('2〜5 本のすべてのつなぎ方で、足が配線につながり、配線をたどった合成値が候補の値に合う', () => {
    for (const [ty, vs, g] of [
      ['R', [2, 3, 5, 7, 11], (v: number) => 1 / v],
      ['C', [2, 3, 5, 7, 11].map((v) => v * 1e-7), (v: number) => v * 1e7],
      ['L', [2, 3, 5, 7, 11].map((v) => v * 1e-2), (v: number) => 1 / v],
    ] as const)
      for (const n of [2, 3, 4, 5])
        for (const t of shapes(vs.slice(0, n))) {
          const c = cand({ v: 1, t }, ty, 1),
            z = solve(planOf(c, ty), g),
            want = nval(c.tr);
          expect(z / (ty === 'C' ? 1 / (want * 1e7) : want)).toBeCloseTo(1, 6);
        }
  });
});

describe('回路の図', () => {
  it('部品の数だけ値と本体を描き、色の並びを説明に添える', () => {
    const s = circuitSvg(cand({ v: 1234, t: ['S', 1200, ['P', 22, 22]] }, 'R', 1234), 'R');
    expect(s.match(/class="s-v"/g)).toHaveLength(3);
    expect(s).toContain('カラーコード: 1.2 kΩ 茶赤赤金、22 Ω 赤赤黒金');
    for (const k of ['br', 'r', 'k'] as const) expect(s).toContain(`fill="${COLORS[k].fill}"`);
  });
  it('コンデンサにはカラーコードを出さない（逆数の和は直列）', () => {
    const s = circuitSvg(cand({ v: 2e-6, t: ['P', 1e-6, 1e-6] }, 'C', 2e-6), 'C');
    expect(s).not.toContain('カラーコード');
    expect(s).toContain('1μ + 1μ');
  });
  it('色の線のない部品は、説明でも色の並びを出さない', () => {
    const s = circuitSvg(cand({ v: 0.3, t: ['S', 0.2, 0.0047] }, 'L', 0.3), 'L');
    expect(s).toContain('カラーコード: 200 mH なし、4.7 mH 黄紫赤銀');
  });
  it('枠の縦横比は本数・つなぎ方によらず同じ', () => {
    for (const t of [
      ['S', 100, 220],
      ['P', ['P', 1, 2], ['P', ['P', 3, 4], 5]],
    ] as Tree[]) {
      const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(circuitSvg(cand({ v: 1, t }, 'R', 1), 'R')) ?? [];
      expect(Number(w) / Number(h)).toBeCloseTo(BOX_W / BOX_H, 2);
    }
  });
});

describe('入力の行', () => {
  it('種類ごとの範囲と単位', () => {
    expect(numDef('t', 'C')).toMatchObject({ unit: 'F', min: 1e-12, max: 1, v: 1.234e-6, series: 192 });
    expect(numDef('max', 'L')).toMatchObject({ unit: 'H', min: 1e-9, max: 1, v: 1, series: 1 });
    expect(numDef('min', 'R').name).toBe('使う最小の抵抗値');
  });
});
