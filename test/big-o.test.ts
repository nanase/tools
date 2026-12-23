import { describe, expect, it } from 'vitest';
import { ALGOS, algoOf } from '../src/tools/big-o/algorithms';
import { bump, entered, press } from '../src/tools/big-o/entry';
import {
  add,
  alpha,
  div,
  type E,
  fact,
  hole,
  log,
  logb,
  lstar,
  mul,
  N,
  num,
  pow,
  remove,
  same,
  sqrt,
} from '../src/tools/big-o/expr';
import { count, time, times } from '../src/tools/big-o/fmt';
import { maxN } from '../src/tools/big-o/limit';
import { placeNames } from '../src/tools/big-o/names';
import { order, plain } from '../src/tools/big-o/order';
import { pack, unpack } from '../src/tools/big-o/pack';
import { PRESETS, TILES } from '../src/tools/big-o/parts';
import { heldTile, type Kind, place, sites } from '../src/tools/big-o/place';
import { nAt, nice, tick, topFor, xOf, yOf } from '../src/tools/big-o/scale';
import { cmp, lval } from '../src/tools/big-o/value';

const n = N();
const two = num(2);
/** 式を短い文字列にする */
const s = (e: E): string => {
  switch (e.t) {
    case 'hole':
      return '□';
    case 'n':
      return 'n';
    case 'num':
      return String(e.v);
    case 'add':
      return `(${e.a.map(s).join(' + ')})`;
    case 'mul':
      return e.a.map(s).join('·');
    case 'pow':
      return `${s(e.b)}^{${s(e.e)}}`;
    case 'div':
      return `${s(e.p)}/[${s(e.q)}]`;
    case 'logb':
      return `log_${s(e.b)}(${s(e.x)})`;
    default:
      return `${e.t}(${s(e.x)})`;
  }
};
const L10 = Math.log10,
  l2 = Math.log2;

describe('オーダーへの整理', () => {
  it.each<[E, string]>([
    [add(mul(num(3), pow(n, two)), mul(num(5), n), num(7)), 'n^{2}'],
    [mul(n, n), 'n^{2}'],
    [log(pow(n, two)), 'log(n)'],
    [log(fact(n)), 'n·log(n)'],
    [pow(two, mul(two, n)), '4^{n}'],
    [pow(two, add(n, num(1))), '2^{n}'],
    [pow(two, log(n)), 'n'],
    [mul(n, sqrt(n)), 'n·sqrt(n)'],
    [sqrt(pow(n, num(4))), 'n^{2}'],
    [add(mul(n, log(n)), n), 'n·log(n)'],
    [pow(mul(two, n), two), 'n^{2}'],
    [num(100), '1'],
    [log(log(n)), 'log(log(n))'],
    [add(pow(two, n), pow(n, num(3))), '2^{n}'],
    [add(fact(n), pow(num(3), n)), 'fact(n)'],
    [mul(n, pow(log(n), two)), 'n·log(n)^{2}'],
    [add(sqrt(n), pow(log(n), two)), 'sqrt(n)'],
    [pow(n, n), 'n^{n}'],
    [add(mul(num(100000), log(n)), num(100000)), 'log(n)'],
    [log(mul(n, log(n))), 'log(n)'],
    [log(pow(two, n)), 'n'],
    [fact(mul(two, n)), 'fact(2·n)'],
    [mul(n, log(num(1))), '1'],
    [log(add(n, num(1))), 'log(n)'],
    [pow(two, pow(n, two)), '2^{n^{2}}'],
    [add(mul(n, pow(two, n)), pow(two, n)), 'n·2^{n}'],
    [logb(num(10), n), 'log(n)'],
  ])('%#: → %s', (e, want) => expect(s(order(e))).toBe(want));

  it.each<[E, string]>([
    [pow(n, num(2.371339)), 'n^{2.371339}'],
    [pow(n, log(num(3))), 'n^{1.585}'],
    [pow(n, log(num(7))), 'n^{2.807}'],
    [pow(n, logb(num(3), num(5))), 'n^{1.465}'],
    [pow(num(3), log(n)), 'n^{1.585}'],
    [pow(n, num(1.5)), 'n^{1.5}'],
    [pow(num(1.3), n), '1.3^{n}'],
    [mul(two, pow(n, num(1.5)), pow(n, num(1.3))), 'n^{2.8}'],
  ])('%#: 書かれた小数は残し、計算で出た指数は小数第 3 位で丸める → %s', (e, want) => expect(s(order(e))).toBe(want));

  it.each<[E, string]>([
    [pow(n, div(num(1), num(3))), 'n^{1/[3]}'],
    [pow(n, div(num(4), num(3))), 'n^{4/[3]}'],
    [div(pow(n, num(3)), log(n)), 'n^{3}/[log(n)]'],
    [div(n, n), '1'],
    [div(n, two), 'n'],
    [div(log(n), log(log(n))), 'log(n)/[log(log(n))]'],
    [pow(two, div(n, two)), '2^{n/[2]}'],
    [mul(n, lstar(n)), 'n·lstar(n)'],
    [mul(num(3), alpha(n)), 'alpha(n)'],
    [add(alpha(n), lstar(n)), 'lstar(n)'],
    [add(lstar(n), log(log(log(n)))), 'log(log(log(n)))'],
  ])('%#: 割り算・反復対数・逆アッカーマン関数 → %s', (e, want) => expect(s(order(e))).toBe(want));

  it('値を変えずに短く書ける形だけを plain で返す', () => {
    const p = plain(pow(n, log(num(3))));
    expect(p && s(p)).toBe('n^{1.585}');
    expect(plain(add(n, num(1)))).toBeNull();
    expect(plain(n)).toBeNull();
    expect(plain(add(pow(n, num(3)), n))).toBeNull();
    expect(plain(mul(two, pow(n, two)))).toBeNull();
    expect(plain(add(n, hole()))).toBeNull();
  });
});

describe('値', () => {
  it.each<[string, E, number, number]>([
    ['n!', fact(n), 10, 3628800],
    ['100!', fact(n), 100, 9.332621544e157],
    ['2^n', pow(two, n), 10, 1024],
    ['n log n', mul(n, log(n)), 1024, 10240],
    ['√n', sqrt(n), 49, 7],
    ['log* 2', lstar(n), 2, 1],
    ['log* 16', lstar(n), 16, 3],
    ['log* 65536', lstar(n), 65536, 4],
    ['log* 65537', lstar(n), 65537, 5],
    ['α(3)', alpha(n), 3, 1],
    ['α(7)', alpha(n), 7, 2],
    ['α(61)', alpha(n), 61, 3],
    ['α(10^6)', alpha(n), 1e6, 4],
    ['n / log n', div(n, log(n)), 1024, 102.4],
  ])('%s', (_, e, at, want) => expect(10 ** lval(e, L10(at)) / want).toBeCloseTo(1, 5));

  it('空きがあれば NaN、0 は −∞', () => {
    expect(lval(add(n, hole()), 1)).toBeNaN();
    expect(lval(log(num(1)), 1)).toBe(-Infinity);
  });

  it('増えていく分母だけを 1 に切り上げる', () => {
    expect(10 ** lval(div(n, div(num(1), n)), 1)).toBeCloseTo(100, 6);
    expect(10 ** lval(div(n, log(log(n))), L10(2))).toBeCloseTo(2, 6);
  });
  it('底や中身が 1 以下の log は定数とみなす', () => {
    expect(s(order(logb(num(0.5), n)))).toBe('1');
    expect(s(order(log(div(num(1), n))))).toBe('1');
  });

  it('よく見かける式は、増え方の遅い順に並ぶ', () => {
    for (let i = 1; i < PRESETS.length; i++) expect(cmp(PRESETS[i].make(), PRESETS[i - 1].make())).toBe(1);
  });
});

describe('アルゴリズムの例', () => {
  const star = (v: number): number => (v > 1 ? 1 + star(l2(v)) : 0);
  const lfac = (v: number): number => (v > 1 ? L10(v) + lfac(v - 1) : 0);
  /** 式を別に書いた、値の常用対数 */
  const WANT: Record<string, (v: number) => number> = {
    karatsuba: (v) => 1.5849625 * L10(v),
    toom3: (v) => 1.4649735 * L10(v),
    ss: (v) => L10(v * l2(v) * l2(l2(v))),
    harvey: (v) => L10(v * l2(v) * 4 ** star(v)),
    strassen: (v) => 2.8073549 * L10(v),
    laser: (v) => 2.371339 * L10(v),
    chain: (v) => v * L10(4) - 1.5 * L10(v),
    interp: (v) => L10(l2(l2(v))),
    hanthorup: (v) => L10(v * Math.sqrt(l2(l2(v)))),
    shell: (v) => (4 / 3) * L10(v),
    bitonic: (v) => 2 * L10(l2(v)),
    stooge: (v) => 2.7095113 * L10(v),
    slow: (v) => (l2(v) / 2) * L10(v),
    bogo: (v) => L10(v) + lfac(v),
    colevishkin: (v) => L10(star(v)),
    unionfind: (v) => L10(v * (v <= 61 ? 3 : 4)),
    seidel: (v) => L10(v * star(v)),
    williams: (v) => 3 * L10(v) - Math.sqrt(l2(v)) * L10(2),
    babai: (v) => l2(v) ** 3 * L10(2),
    mis: (v) => v * L10(1.1996),
    sieve: (v) => L10(v * l2(l2(v))),
    primepi: (v) => (2 / 3) * L10(v) - 2 * L10(l2(v)),
    aks: (v) => 6 * L10(l2(v)),
    rho: (v) => L10(v) / 4,
    gnfs: (v) => (1.923 * Math.log(v) ** (1 / 3) * Math.log(Math.log(v)) ** (2 / 3)) / Math.LN10,
    fib: (v) => v * L10(1.618),
    schoening: (v) => v * L10(4 / 3),
    mitm: (v) => (v / 2) * L10(2),
    heldkarp: (v) => 2 * L10(v) + v * L10(2),
    presburger: (v) => 2 ** v * L10(2),
    grover: (v) => L10(v) / 2,
    ambainis: (v) => (2 / 3) * L10(v),
  };
  const all = ALGOS.flatMap((g) => g.a);

  it('項目のキーは重ならず、検算がそろっている', () => {
    expect(all.map((a) => a.k).toSorted()).toEqual(Object.keys(WANT).toSorted());
  });
  it.each(all.map((a) => [a.k, a] as const))('%s', (k, a) => {
    const e = a.make();
    for (const v of [20, 1000]) {
      const got = lval(e, L10(v)),
        want = WANT[k](v);
      if (want === Infinity) expect(got).toBe(Infinity);
      else expect(Math.abs(got - want)).toBeLessThan(1e-5 * Math.max(1, Math.abs(want)));
    }
    /* 保存しても、書き換えていない例として読める */
    const back = unpack(JSON.parse(JSON.stringify(pack(e))));
    expect(back && algoOf(k, back)).toBe(a);
    expect(algoOf(k, num(1))).toBeUndefined();
  });
});

describe('はめる場所', () => {
  const tile = (k: string) => heldTile(TILES.flatMap((g) => g.t).find((t) => t.k === k) as (typeof TILES)[0]['t'][0]);
  const go = (root: E, k: string, at: Kind, id = root.id): string => s(place(root, tile(k), { k: at, id }));

  it('空き・重ねる・左右・右上', () => {
    expect(go(hole(), 'log', 'fill')).toBe('log(□)');
    expect(go(n, 'log', 'on')).toBe('log(n)');
    expect(go(n, '3', 'on')).toBe('3');
    expect(go(n, '2', 'L')).toBe('2·n');
    expect(go(n, 'log', 'R')).toBe('n·log(□)');
    expect(go(n, 'add', 'R')).toBe('(n + □)');
    expect(go(n, '2', '^')).toBe('n^{2}');
  });
  it('積の中の積は平らにする', () => {
    const e = mul(num(2), n);
    if (e.t !== 'mul') throw new Error('積でない');
    expect(go(e, 'n', 'R', e.a[1].id)).toBe('2·n·n');
  });
  it('累乗の底には、もう一度指数を付けられない', () => {
    const e = pow(N(), num(2));
    const up = sites(e, tile('3')).filter((q) => q.k === '^');
    expect(up.map((q) => q.id)).toEqual([e.t === 'pow' ? e.e.id : 0]);
  });
  it('式の中の部品は、自分の中へは動かせない', () => {
    const x = log(N()),
      e = mul(num(2), x),
      h = { e: x, w: false, plus: false, from: x.id },
      all = sites(e, h),
      at = all.filter((q) => q.k !== 'back');
    expect(at.length).toBeGreaterThan(0);
    expect(at.every((q) => q.id !== x.id && q.id !== (x.t === 'log' ? x.x.id : 0))).toBe(true);
    expect(s(place(e, h, at[0]))).not.toContain('2·log');
    /* 少しだけ動かして離したときに戻す場所 */
    const back = all.find((q) => q.k === 'back');
    expect(back && place(e, h, back)).toBe(e);
  });
  it('包めない部品は、中身のある関数に重ねられない', () => {
    const e = log(N()),
      on = (k: string) => sites(e, tile(k)).filter((q) => q.k === 'on').length;
    expect([on('3'), on('sqrt')]).toEqual([1, 2]);
  });
  it('底を選ぶ対数で包むと、底が空く', () => {
    expect(go(n, 'logb', 'on')).toBe('log_□(n)');
  });
  it('外すと、指数は指数ごと、項は項ごと消える', () => {
    const k = num(2),
      e = add(pow(n, k), num(5));
    expect(s(remove(e, k.id))).toBe('(n + 5)');
    expect(s(remove(k, k.id))).toBe('□');
    const x = N();
    expect(s(remove(log(x), x.id))).toBe('log(□)');
  });
});

describe('保存', () => {
  it('組み立て途中の式も戻す', () => {
    const e = add(mul(num(2.5), pow(n, hole())), div(logb(num(3), n), sqrt(fact(alpha(lstar(n))))));
    const back = unpack(JSON.parse(JSON.stringify(pack(e))));
    expect(back && same(back, e)).toBe(true);
  });
  it.each([
    [null],
    ['x'],
    [0],
    [-1],
    [['log']],
    [['log', 'n', 'n']],
    [['add', 'n']],
    [['toString', 'n']],
    [['pow', 'n', ['log', null]]],
    [['add', ...Array(3000).fill('n')]],
  ])('壊れた値 %j は読まない', (v) => expect(unpack(v)).toBeNull());
});

describe('数の入力', () => {
  const type = (from: string, keys: string): string =>
    [...keys].reduce((q, k) => press(q, k === '<' ? 'back' : k), { s: from, fresh: true }).s;
  it.each([
    ['2', '37', '37'],
    ['2', '.5', '0.5'],
    ['2', '1.5.2', '1.52'],
    ['2', '05', '5'],
    ['2', '12<3', '13'],
    ['2', '<', ''],
    ['2', '1234567890123', '123456789'],
  ])('%s のとき %s と打つと %s', (from, keys, want) => expect(type(from, keys)).toBe(want));
  it('空や 0 は 0、大きすぎる数は上限にする', () => {
    expect([entered(''), entered('0.'), entered('2.37'), entered('999999999')]).toEqual([0, 0, 2.37, 1e6]);
  });
  it('整数は決まった並び、小数は最後の桁を動かす', () => {
    expect([bump(2, 1, 0), bump(10, 1, 0), bump(1, -1, 0), bump(1e6, 1, 0)]).toEqual([3, 20, 1, 1e6]);
    expect([bump(1.5, 1, 1), bump(2.99, 1, 2), bump(3, 1, 2)]).toEqual([1.6, 3, 3.01]);
    expect(bump(Math.E, 1, 0)).toBe(4);
    /* 0 にはせず、1 つ下の桁を動かす */
    expect([bump(0.1, -1, 1), bump(0.01, -1, 2)]).toEqual([0.09, 0.009]);
  });
});

describe('表記', () => {
  it('ステップの数', () => {
    expect([count(L10(4.321928)), count(L10(86.4)), count(5), count(20), count(-Infinity)]).toEqual([
      '4.3',
      '86.4',
      '100,000',
      '1.0×10<sup>20</sup>',
      '0',
    ]);
  });
  it('繰り上がりと小さい値', () => {
    expect([count(17.9999), count(L10(0.25)), times(-5)]).toEqual(['1.0×10<sup>18</sup>', '0.3', '0.001 倍未満']);
  });
  it('時間', () => {
    expect([time(-6), time(0), time(L10(90)), time(L10(86400 * 3)), time(-10)]).toEqual([
      '1 µs',
      '1 秒',
      '1.5 分',
      '3 日',
      '1 ns 未満',
    ]);
  });
  it('倍率', () => expect([times(L10(4)), times(L10(2.31)), times(4)]).toEqual(['4 倍', '2.31 倍', '10,000 倍']));
  it('制限時間に終わる最大の n', () => {
    expect(maxN(n, 9)).toBe('10 億');
    expect(maxN(pow(n, two), 9)).toBe('3.16 万');
    expect(maxN(pow(two, n), 9)).toBe('29');
    expect(maxN(fact(n), 9)).toBe('12');
    expect(maxN(log(n), 9)).toBe('10<sup>18</sup> 超');
    expect(maxN(num(1000), 2)).toBe('なし');
  });
});

describe('グラフの軸と名前', () => {
  it('横の位置と n が行き来する', () => {
    for (const k of [0, 0.4, 1])
      for (const v of [3, 40, 100]) {
        const view = { span: 100, top: 3, log: k };
        expect(nAt(view, xOf(view, v))).toBeCloseTo(v, 2);
      }
  });
  it('0 は下端、上端の値は 1', () => {
    expect(yOf({ span: 100, top: 3, log: 0 }, -Infinity)).toBe(0);
    expect(yOf({ span: 100, top: 3, log: 0.5 }, 3)).toBeCloseTo(1);
  });
  it('空きのある式でも上端が決まる', () => {
    for (const lg of [false, true])
      for (const L of [NaN, -Infinity, Infinity]) expect(topFor(L, 100, lg)).toBeGreaterThan(0);
    expect(topFor(Infinity, 100, true)).toBe(24);
  });
  it('目盛り', () => {
    expect([nice(0.7), nice(23), nice(200)]).toEqual([1, 50, 200]);
    expect([tick(2000), tick(250000), tick(1e9), tick(2.5e9)]).toEqual(['2,000', '25万', '10^9', '2.5×10^9']);
  });
  it('途中で上へ抜けた線の名前は、n の縦線を避ける', () => {
    const a = { l: 58, r: 500, t: 16, b: 300, W: 592 },
      end = [{ id: 1, x: 200, y: 16, w: 40 }];
    expect(placeNames(end, a).get(1)?.[0]).toBe(206);
    expect(placeNames(end, a, 220).get(1)?.[0]).toBe(154);
  });
  it('右端の名前は縦に重ならない', () => {
    const at = placeNames(
      [300, 299, 298, 20].map((y, id) => ({ id, x: 500, y, w: 40 })),
      { l: 58, r: 500, t: 16, b: 300, W: 592 },
    );
    const ys = [...at.values()].map((p) => p[1]).toSorted((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(23);
  });
});
