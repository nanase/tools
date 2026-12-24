/** モンティ・ホール問題のページの計算: 勝率の式、扉を並べた勝負、数え上げ、せりふ、扉の並べ方、地図の軸と色、しくみの図 */
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import { axisValues, cellOf, shift, tickValues, withValue } from '../src/tools/monty-hall/axis';
import { arrange } from '../src/tools/monty-hall/doors';
import { type Game, outcome, play, quick, spoiled, Tally } from '../src/tools/monty-hall/game';
import { border, Grid, gap, strength } from '../src/tools/monty-hall/grid';
import { STEPS } from '../src/tools/monty-hall/how';
import { askSwap, auto, noOffer, openedCar, result } from '../src/tools/monty-hall/lines';
import { KEYS, PRESETS, presetAt, toRule } from '../src/tools/monty-hall/params';
import { better, exact, fraction, maxOpen, odds, percent, type Rule, valid } from '../src/tools/monty-hall/rule';

const RULE: Rule = { n: 3, k: 1, m: 1, q: 0, a: 1, b: 1, lose: false };
const rule = (o: Partial<Rule>): Rule => ({ ...RULE, ...o });
const preset = (id: string): Rule => {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(id);
  return toRule(p.v, false);
};
const rates = (r: Rule): number[] => [odds(r).stay, odds(r).swap];

/** 扉の組をすべて数え上げた勝率。扉 0 を選び、当たりの置き方・開ける扉・変える先を同じ重みで足す */
function counted(r: Rule): number[] {
  const picks = (list: number[], m: number): number[][] =>
    m ? list.flatMap((x, i) => picks(list.slice(i + 1), m - 1).map((y) => [x, ...y])) : [[]];
  const doors = Array.from({ length: r.n }, (_, i) => i),
    others = doors.slice(1);
  let all = 0,
    stay = 0,
    swap = 0;
  for (const cars of picks(doors, r.k)) {
    const hit = cars.includes(0),
      offer = hit ? r.a : r.b;
    for (const [share, from] of [
      [r.q, others],
      [1 - r.q, others.filter((i) => !cars.includes(i))],
    ] as const) {
      const ways = picks([...from], r.m);
      for (const open of ways) {
        const w = (offer * share) / ways.length;
        if (open.some((i) => cars.includes(i))) {
          if (r.lose) all += w;
          continue;
        }
        const left = others.filter((i) => !open.includes(i));
        all += w;
        if (hit) stay += w;
        swap += (w * left.filter((i) => cars.includes(i)).length) / left.length;
      }
    }
  }
  return [stay / all, swap / all];
}

describe('勝率の式', () => {
  it.each([
    ['std', 1 / 3, 2 / 3],
    ['many', 1 / 100, 99 / 100],
    ['one', 1 / 10, 9 / 80],
    ['blind', 1 / 2, 1 / 2],
    ['evil', 1, 0],
    ['kind', 0, 1],
    ['trick', 1 / 2, 1 / 2],
  ] as const)('%s は、変えない %d・変える %d', (id, stay, swap) => {
    const [s, w] = rates(preset(id));
    expect(s).toBeCloseTo(stay, 12);
    expect(w).toBeCloseTo(swap, 12);
  });
  it('すべての組を数え上げた勝率に合う', () => {
    for (let n = 3; n <= 6; n++)
      for (let k = 1; k <= n - 2; k++)
        for (let m = 1; m <= maxOpen(n, k); m++)
          for (const [q, a, b] of [
            [0, 1, 1],
            [1, 1, 1],
            [0.3, 0.8, 0.45],
          ])
            for (const lose of [false, true]) {
              const r = rule({ n, k, m, q, a, b, lose }),
                [stay, swap] = counted(r);
              expect(odds(r).stay, JSON.stringify(r)).toBeCloseTo(stay, 10);
              expect(odds(r).swap, JSON.stringify(r)).toBeCloseTo(swap, 10);
            }
  });
  it('知らずに開けた回を負けに数えると、どちらも 1/3 になる', () => {
    for (const v of rates(rule({ q: 1, lose: true }))) expect(v).toBeCloseTo(1 / 3, 12);
  });
  it('提案がまったくなければ、勝率は決まらない', () => {
    expect(rates(rule({ a: 0, b: 0 }))).toEqual([Number.NaN, Number.NaN]);
    expect(percent(Number.NaN)).toBe('—');
  });
  it('開ける扉の数は、選び直す扉が残る数まで', () => {
    expect(valid(rule({ n: 4, m: 2 }))).toBe(true);
    expect(valid(rule({ n: 4, m: 3 }))).toBe(false);
    expect(valid(rule({ n: 4, k: 2, m: 2 }))).toBe(false);
  });
  it('分数と有利な選び方を書く', () => {
    expect([2 / 3, 99 / 100, 9 / 80, 1, 0, 0.123456].map(fraction)).toEqual(['2/3', '99/100', '9/80', '', '', '']);
    expect(exact(2 / 3)).toBe('66.7%（2/3）');
    expect(['std', 'evil', 'blind'].map((id) => better(odds(preset(id))))).toEqual([
      '変える',
      '変えない',
      'どちらも同じ',
    ]);
  });
});

describe('勝負', () => {
  it('扉の組は条件どおりで、当たりを知る司会者は当たりを開けない', () => {
    const rnd = mulberry32(3);
    for (const r of [rule({}), rule({ n: 12, k: 3, m: 5 }), rule({ n: 100, m: 98 })])
      for (let i = 0; i < 200; i++) {
        const g = play(r, rnd);
        expect(g.cars.filter(Boolean)).toHaveLength(r.k);
        expect(new Set([g.first, g.other, ...g.opened]).size).toBe(r.m + 2);
        expect(spoiled(g)).toBe(false);
      }
  });
  it('選んだ扉をそのまま使う', () => {
    expect(play(rule({}), mulberry32(1), 2).first).toBe(2);
  });
  it.each(PRESETS.map((p) => p.id))('%s は、扉を並べても結果だけ引いても理論値に近い', (id) => {
    const r = { ...preset(id) },
      o = odds(r),
      rnd = mulberry32(11),
      N = 20000,
      [byDoors, byQuick] = [new Tally(), new Tally()];
    for (let i = 0; i < N; i++) {
      byDoors.add(outcome(play(r, rnd)), false);
      byQuick.add(quick(o, r, rnd), false);
    }
    for (const t of [byDoors, byQuick]) {
      expect(t.n + t.no + t.open).toBe(N);
      expect(Math.abs(t.stay / t.n - o.stay)).toBeLessThan(0.02);
      expect(Math.abs(t.swap / t.n - o.swap)).toBeLessThan(0.02);
    }
  });
  it('当たりを開けた回は、負けにするときだけ勝率に数える', () => {
    const t = new Tally();
    t.add('open', false);
    expect([t.n, t.open]).toEqual([0, 1]);
    t.add('open', true);
    expect([t.n, t.open, t.stay, t.swap]).toEqual([1, 2, 0, 0]);
  });
});

describe('せりふ', () => {
  const game = (cars: number[], n = 3, opened = [2]): Game => ({
    cars: Array.from({ length: n }, (_, i) => cars.includes(i)),
    first: 0,
    offer: true,
    opened,
    other: 1,
  });
  it('選んだ後の文は、当たりの場所と選び方で変わる', () => {
    expect(result(game([1]), 1)).toBe('当たりです。変えて正解でした。');
    expect(result(game([1]), 0)).toBe('はずれです。変えれば当たりでした。');
    expect(result(game([0]), 1)).toBe('はずれです。最初の扉が当たりでした。');
    expect(result(game([0]), 0)).toBe('当たりです。変えなくて正解でした。');
    expect(result(game([3], 4), 1)).toBe('はずれです。当たりは別の扉にありました。');
    expect(result(game([3], 4), 0)).toBe('はずれです。残りの 2 枚のうち、当たりは 1 枚でした。');
  });
  it('提案と、数えない回を伝える', () => {
    const plain = (s: string): string => s.replaceAll('\u2060', '').replaceAll('\u00a0', ' ');
    expect(plain(askSwap([2], [1]))).toBe('3 番の扉ははずれです。2 番に変えますか？');
    expect(plain(askSwap([0, 2, 3], [4]))).toBe('どれもはずれです。5 番に変えますか？');
    expect(plain(askSwap([2], [3, 4]))).toBe('3 番の扉ははずれです。変えるなら残りの 2 枚から選んでください。');
    expect(noOffer(true)).toContain('勝率に数えません');
    expect(openedCar(rule({ lose: true }))).toContain('負けに数えます');
    expect(openedCar(rule({}))).toContain('勝率に数えません');
    expect(auto({ ...game([1]), offer: false })).toBe('今回は交換なしです。');
    expect(auto(game([2]))).toBe('当たりの扉を開けてしまいました。');
  });
});

describe('扉の並べ方', () => {
  it.each([
    [580, 440],
    [300, 260],
  ])('3〜100 枚が %d×%d に収まる', (W, H) => {
    for (let n = 3; n <= 100; n++) {
      const { cols, w, gx, gy } = arrange(n, W, H),
        rows = Math.ceil(n / cols);
      expect(w).toBeGreaterThan(12);
      expect(cols * w + (cols - 1) * gx).toBeLessThanOrEqual(W + 1e-6);
      expect(rows * w * 1.9 + (rows - 1) * gy).toBeLessThanOrEqual(H + 1e-6);
    }
  });
});

describe('地図', () => {
  const v = PRESETS[0].v;
  it('軸の値は、割合が 2% きざみ、扉の数は 3 枚から', () => {
    const q = axisValues('q', v, ['q', 'n'], false),
      n = axisValues('n', v, ['q', 'n'], false);
    expect([q.length, q[0], q[1], q[50]]).toEqual([51, 0, 2, 100]);
    expect([n[0], n.at(-1)]).toEqual([3, 30]);
    expect(axisValues('n', v, ['q', 'n'], true).at(-1)).toBe(100);
    expect([cellOf('q', q, 50), cellOf('n', n, 5)]).toEqual([25, 2]);
    expect(tickValues('n', n)).toEqual([3, 5, 10, 15, 20, 25, 30]);
  });
  it('矢印キーの移動は、軸の端で止まる', () => {
    const q = axisValues('q', v, ['q', 'a'], false);
    expect([shift(q, 50, 1), shift(q, 51, 1), shift(q, 100, 1), shift(q, 0, -5)]).toEqual([52, 52, 100, 0]);
  });
  it('割合は 0〜1 に直して条件に入れる', () => {
    expect(withValue(RULE, 'a', 40).a).toBe(0.4);
    expect(withValue(RULE, 'n', 40).n).toBe(40);
  });
  it('提案の割合の地図では、b が a の半分の所が境目になる', () => {
    const grid = new Grid(mulberry32(1));
    grid.build(RULE, v, 'a', 'b', false);
    const lines = border(grid.cells, grid.xs.length, grid.ys.length);
    expect(lines.length).toBeGreaterThan(40);
    for (const [x, y] of lines.flat()) expect(y).toBeCloseTo(x / 2, 3);
  });
  it('成り立たない条件は数えず、数え終えると理論値に近づく', () => {
    const grid = new Grid(mulberry32(5));
    grid.build(RULE, v, 'k', 'm', false);
    grid.slice(RULE, v, 'k', 'm', false);
    while (grid.step());
    for (const c of grid.cells) {
      const d = gap(c, false);
      expect(d === null).toBe(!valid(c.r));
      if (d !== null) expect(Math.abs(d - (c.o.swap - c.o.stay))).toBeLessThan(0.12);
    }
  });
  it('ばらつきに埋もれる差は、色を薄くする', () => {
    const grid = new Grid(mulberry32(5));
    grid.build(rule({ q: 1 }), v, 'a', 'b', false);
    const c = grid.cells[grid.cells.length - 1];
    for (let i = 0; i < 4; i++) c.t.add(i % 2 ? 'swap' : 'stay', false);
    c.t.add('swap', false);
    expect(strength(c, 0.2, false)).toBeLessThan(strength(c, 0.2, true));
  });
});

describe('名前を付けた条件', () => {
  it('どれも成り立ち、値から名前に戻せる', () => {
    for (const p of PRESETS) {
      expect(valid(toRule(p.v, false)), p.id).toBe(true);
      expect(presetAt(p.v)).toBe(p);
    }
    expect(presetAt({ ...PRESETS[0].v, n: 4 })).toBeUndefined();
    expect(KEYS).toHaveLength(6);
  });
});

it('しくみの図は 6 段で、動く部品がある図にだけ周期を付ける', () => {
  expect(STEPS).toHaveLength(6);
  for (const s of STEPS) expect(Boolean(s.anim), s.h).toBe(/mh-m-/.test(s.fig ?? ''));
});
