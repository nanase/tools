import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  type Ans,
  packRow,
  packVal,
  solve,
  unpackName,
  unpackRow,
  unpackVal,
  view,
} from '../src/tools/scientific-calculator/answer';
import { integrate } from '../src/tools/scientific-calculator/area';
import * as B from '../src/tools/scientific-calculator/big';
import { calc, literal, type Val } from '../src/tools/scientific-calculator/calc';
import { doc } from '../src/tools/scientific-calculator/edit';
import * as X from '../src/tools/scientific-calculator/exact';
import { compile, numOf } from '../src/tools/scientific-calculator/fast';
import { exactForm } from '../src/tools/scientific-calculator/format';
import { factor, formsOf } from '../src/tools/scientific-calculator/forms';
import { inline } from '../src/tools/scientific-calculator/names';
import { kids, parse } from '../src/tools/scientific-calculator/parse';
import { percent } from '../src/tools/scientific-calculator/ratio';
import { cst, fn, type Item, num, ref, row } from '../src/tools/scientific-calculator/rows';
import { readData, statsOf } from '../src/tools/scientific-calculator/stat';
import { fromText, toText } from '../src/tools/scientific-calculator/text';
import { convert, KINDS } from '../src/tools/scientific-calculator/units';
import { rowHtml } from '../src/tools/scientific-calculator/view';

const items = (s: string): Item[] => {
  const i = fromText(s);
  if (!i) throw new Error(`読めない式: ${s}`);
  return i;
};
const ans = (s: string, deg = true): Ans => solve(row(items(s)), { deg });
const val = (s: string, deg = true): Val => {
  const a = ans(s, deg);
  if (a.t !== 'ok') throw new Error(`答えがない: ${s}（${a.t === 'err' ? a.msg : '空き'}）`);
  return a.v;
};
/** 答えの文字。「=」か「≒」を先頭に付ける */
const out = (s: string, digits = 12, deg = true): string => {
  const v = view(val(s, deg), { digits, mode: 'std' });
  return v.sign + v.plain;
};
/** 「1.23e-4」を多倍長の数にする */
const read = (s: string): B.Big => {
  const m = /^(-?)(\d+)\.?(\d*)(?:e([+-]?\d+))?$/.exec(s);
  if (!m) throw new Error(`読めない数: ${s}`);
  return B.big(BigInt(m[1] + m[2] + m[3]), Number(m[4] ?? 0) - m[3].length);
};

/* 期待値は mpmath（320 桁）で求めた 40 桁の値。式は乱数で作り、どの関数も 30 件以上入れてある */
const CASES = readFileSync(new URL('./fixtures/scientific-calculator/values.tsv', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((l) => l.split('\t') as [string, string, string]);

describe('計算の照合', () => {
  it('別の計算で求めた値と 29 桁まで合う', () => {
    const wrong: string[] = [];
    for (const [s, unit, w] of CASES) {
      const v = val(s, unit === '度').b,
        x = read(w),
        d = B.sub(v, x, 60);
      /* 0 になるはずの式は、相手の側に小さな誤差が残る */
      const ok = B.isZero(d) || (B.isZero(v) ? B.lead(x) < -60 : B.lead(d) - B.lead(x) < -29);
      if (!ok) wrong.push(`${s}（${unit}） ${w}`);
    }
    expect(CASES.length).toBeGreaterThan(400);
    expect(wrong).toEqual([]);
  });

  it('グラフに使う倍精度の計算も、同じ値になる', () => {
    const wrong: string[] = [];
    for (const [s, unit, w] of CASES) {
      const x = Number(w),
        a = parse(row(items(s))),
        /* 途中で倍精度の範囲を超える式と、桁落ちの大きい式は比べない */
        v = compile(a, { deg: unit === '度', name: () => undefined })();
      if (!Number.isFinite(v) || !Number.isFinite(x) || Math.abs(x) > 1e12) continue;
      if (Math.abs(v - x) > 1e-6 * Math.max(1e-6, Math.abs(x)) && !(Math.abs(x) < 1e-9 && Math.abs(v) < 1e-9))
        wrong.push(`${s}（${unit}） ${w} ${v}`);
    }
    expect(wrong.length, wrong.slice(0, 5).join('\n')).toBeLessThan(CASES.length * 0.02);
  });

  it.each([
    ['0.1+0.2', '=0.3'],
    ['-2^2', '=-4'],
    ['2^3^2', '=512'],
    /* 記号を省いた掛け算は、割り算より先に計算する */
    ['6/2(1+2)', '=1'],
    ['10^20+1-10^20', '=1'],
    ['(sqrt(2)+sqrt(3))^2-5-2sqrt(6)', '=0'],
    ['(-8)^(1/3)', '=-2'],
    ['mod(-7,3)', '=2'],
    ['ncr(49,6)', '=13983816'],
    ['0!', '=1'],
    ['log(1000)', '=3'],
    ['logb(2,8)', '=3'],
    ['ln(e^5)', '=5'],
    ['sin(180)', '=0'],
    ['cos(90)', '=0'],
    ['tan(45)', '=1'],
    ['1/3', '≒0.333333333333'],
    ['sqrt(2)', '≒1.41421356237'],
    ['ln(1+1e-40)', '≒1e-40'],
    ['(1+1e-15)^(1e15)', '≒2.71828182846'],
  ])('%s は %s', (s, w) => {
    expect(out(s)).toBe(w);
  });

  it.each([
    ['1/0', /0 では割れません/],
    ['sqrt(-1)', /./],
    ['tan(90)', /./],
    ['ln(0)', /./],
    ['9^9^9^9', /./],
    ['3.5!', /./],
  ])('%s は計算できない理由を返す', (s, w) => {
    const a = ans(s);
    expect(a.t).toBe('err');
    if (a.t === 'err') expect(a.msg).toMatch(w);
  });

  it('打ち消し合って残った誤差は 0 とする', () => {
    expect(B.isZero(val('sin(1)^2+cos(1)^2-1').b)).toBe(true);
    /* もともと小さい値は残す */
    expect(out('sqrt(1+1e-30)-1')).toBe('≒5e-31');
  });

  it('空きがある式は、空きを除いた途中の答えを出す', () => {
    const a = solve(row([...items('2+3'), ...items('4+5').slice(1, 2)]), { deg: true });
    expect(a.t === 'ok' && a.part && B.cmp(a.v.b, B.big(5n)) === 0).toBe(true);
    expect(ans('sin()').t).toBe('none');
  });

  it('部分ごとの計算に使う位置が、どの部分にも付いている', () => {
    const r = row(items('1/2+sin(30)*sqrt(3)^2-5!'));
    const walk = (a: ReturnType<typeof parse>): void => {
      expect(a.sp).toBeDefined();
      if (a.sp) expect(a.sp[1]).toBeLessThan(a.sp[2]);
      kids(a).forEach(walk);
    };
    walk(parse(r));
  });
});

describe('答えの形', () => {
  const plain = (s: string): string | undefined => exactForm(val(s))?.replace(/<\/?m(ath|row|n|i|o)>/g, '');

  it('分数・根号・π のままの形を添える', () => {
    expect(plain('1/3+1/6')).toBe('<mfrac>12</mfrac>');
    expect(plain('sqrt(8)')).toBe('2<msqrt>2</msqrt>');
    expect(plain('sin(60)')).toBe('<mfrac><msqrt>3</msqrt>2</mfrac>');
    expect(plain('pi/2')).toBe('<mfrac>π2</mfrac>');
    expect(plain('2+3')).toBeUndefined();
  });

  it('式に入れた前の答えは 8 桁で切り捨て、続きがあれば「…」を付ける', () => {
    const face = (s: string): string => rowHtml(row([ref(val(s), '')])).replace(/<small>(.*?)<\/small>|<[^>]*>/g, '$1');
    /* 8 桁に丸めると 1.4142136 になり、「…」が付くと違う数に読める */
    expect(face('sqrt(2)')).toBe('1.4142135…');
    expect(face('2/3')).toBe('0.66666666…');
    expect(face('0-2/3')).toBe('−0.66666666…');
    expect(face('0.75')).toBe('0.75');
    expect(face('12345678')).toBe('12,345,678');
    expect(face('123456789')).toMatch(/^1\.2345678×10.*…$/);
  });

  it('切り詰めて見せても、計算には元の値を使う', () => {
    const v = solve(row([ref(val('sqrt(2)'), ''), ...items('1^2').slice(1)]), { deg: true });
    expect(
      v.t === 'ok' && view(v.v, { digits: 30, mode: 'std' }).sign + view(v.v, { digits: 30, mode: 'std' }).plain,
    ).toBe('=2');
  });

  it('数値の形式と有効桁数', () => {
    const f = (s: string, digits: number, mode: 'std' | 'sci' | 'eng') => view(val(s), { digits, mode }).plain;
    expect(f('12345.678', 12, 'sci')).toBe('1.2345678e4');
    expect(f('12345.678', 12, 'eng')).toBe('12.345678e3');
    expect(f('0.00012', 12, 'eng')).toBe('120e-6');
    expect(f('pi', 30, 'std')).toBe('3.14159265358979323846264338328');
    expect(f('pi', 3, 'std')).toBe('3.14');
    expect(view(val('30!'), { digits: 12, mode: 'std' }).whole).toBe('265,252,859,812,191,058,636,308,480,000,000');
  });

  it('分数・循環小数・進数・素因数', () => {
    const f = (s: string) => Object.fromEntries(formsOf(val(s), 12).map((x) => [x.nm, x.s]));
    expect(f('22/7')).toMatchObject({ 分数: '22/7', 帯分数: '3 1/7', 循環小数: '3.142857' });
    expect(Object.values(f('255'))).toEqual(expect.arrayContaining(['11111111', 'FF']));
    expect(factor(360n)).toEqual([
      [2n, 3],
      [3n, 2],
      [5n, 1],
    ]);
    /* 大きな素数の積。片方の素数が試し割りの範囲を超える */
    expect(factor(1000003n * 999983n)).toEqual([
      [999983n, 1],
      [1000003n, 1],
    ]);
    expect(factor(999999999989n)).toEqual([[999999999989n, 1]]);
  });
});

describe('文字との行き来', () => {
  it.each(['1/2+sqrt(3)', 'sin(30)^2', 'ncr(5,2)*3!', 'logb(2,8)+log(100)', '2pi', '|-3|', 'mod(17,5)', 'cbrt(27)'])(
    'コピーした %s を貼り付けると同じ答え',
    (s) => {
      expect(out(toText(row(items(s))))).toBe(out(s));
    },
  );

  it('全角と区切りのカンマも読む', () => {
    expect(out('５×２')).toBe('=10');
    expect(out('1,234,567*2')).toBe('=2469134');
    expect(fromText('2 @ 3')).toBeNull();
  });
});

describe('割合', () => {
  const p = (s: string): string => {
    const d = percent(doc(items(s)));
    return d ? out(toText(d.root)) : 'なし';
  };
  it.each([
    ['10', '=0.1'],
    ['200*15', '=30'],
    ['1000+10', '=1100'],
    ['1000-20', '=800'],
    ['500+500-20', '=800'],
    ['12.5', '=0.125'],
    ['2+', 'なし'],
  ])('%s に %% を付けると %s', (s, w) => {
    expect(p(s)).toBe(w);
  });
});

describe('単位換算', () => {
  /** 種類 k の単位 a での値 v を、単位 b の値にする */
  const conv = (k: string, a: string, b: string, v: number): number => {
    const one = (id: string) => {
      const u = KINDS.find((q) => q.k === k)?.u.find((z) => z.k === id);
      if (!u) throw new Error(`単位がない: ${k} ${id}`);
      return u;
    };
    const c = convert(one(a), one(b)),
      f = (x: X.Exact): number => numOf({ x, b: X.toBig(x, 40) });
    return v * f(c.k) + f(c.z);
  };
  it('決められている大きさと合う', () => {
    expect(conv('len', 'in', 'mm', 1)).toBeCloseTo(25.4, 12);
    expect(conv('len', 'mi', 'km', 1)).toBeCloseTo(1.609344, 12);
    expect(conv('len', 'shaku', 'cm', 1)).toBeCloseTo(30.303030303, 8);
    expect(conv('area', 'tsubo', 'm2', 1)).toBeCloseTo(3.305785, 6);
    expect(conv('area', 'ac', 'm2', 1)).toBeCloseTo(4046.8564224, 7);
    expect(conv('vol', 'sho', 'l', 1)).toBeCloseTo(1.8039068, 6);
    expect(conv('vol', 'gal', 'l', 1)).toBeCloseTo(3.785411784, 9);
    expect(conv('mass', 'lb', 'g', 1)).toBeCloseTo(453.59237, 9);
    expect(conv('mass', 'oz', 'g', 1)).toBeCloseTo(28.349523125, 9);
    expect(conv('temp', 'f', 'c', 212)).toBeCloseTo(100, 10);
    expect(conv('temp', 'c', 'f', -40)).toBeCloseTo(-40, 10);
    expect(conv('temp', 'c', 'k', 0)).toBeCloseTo(273.15, 10);
    expect(conv('speed', 'ms', 'kmh', 10)).toBeCloseTo(36, 10);
    expect(conv('angle', 'rad', 'deg', Math.PI)).toBeCloseTo(180, 10);
    expect(conv('angle', 'deg', 'rad', 180)).toBeCloseTo(Math.PI, 12);
    expect(conv('press', 'atm', 'torr', 1)).toBeCloseTo(760, 10);
    expect(conv('press', 'psi', 'pa', 1)).toBeCloseTo(6894.757293, 5);
    expect(conv('energy', 'kwh', 'kj', 1)).toBeCloseTo(3600, 9);
    expect(conv('energy', 'btu', 'j', 1)).toBeCloseTo(1055.05585262, 7);
    expect(conv('power', 'hp', 'w', 1)).toBeCloseTo(745.699872, 5);
    expect(conv('power', 'ps', 'w', 1)).toBeCloseTo(735.49875, 9);
    expect(conv('data', 'gib', 'mb', 1)).toBeCloseTo(1073.741824, 9);
  });
  it('単位のキーは種類の中で重ならず、大きさは正の分数', () => {
    for (const k of KINDS) {
      expect(new Set(k.u.map((q) => q.k)).size).toBe(k.u.length);
      for (const q of k.u) expect(q.f).toMatch(/^[1-9]\d*(\/[1-9]\d*)?$/);
    }
  });
});

describe('統計', () => {
  it('平均・中央値・標準偏差', () => {
    const { x, bad } = readData('2 4、4\n4,5 ５ 7 9 abc');
    expect(bad).toEqual(['abc']);
    const m = statsOf(x),
      f = (k: string) => numOf(m.get(k) as Val);
    expect([f('%n'), f('%sum'), f('%mean'), f('%med'), f('%sd')]).toEqual([8, 40, 5, 4.5, 2]);
    expect(f('%s')).toBeCloseTo(Math.sqrt(32 / 7), 12);
  });
});

describe('保存', () => {
  it('式と値は、桁を落とさずに JSON を通って戻る', () => {
    const r = row([...items('1/2+sin(30)^2*5!-pi'), ...items('1+1').slice(1, 2), ref(val('sqrt(2)/3'), '')]),
      back = unpackRow(JSON.parse(JSON.stringify(packRow(r))));
    expect(toText(back)).toBe(toText(r));
    const a = calc(parse(r), { deg: true }),
      b = calc(parse(back), { deg: true });
    expect(b.b).toEqual(a.b);
    const v = val('sqrt(3)/7+pi');
    expect(unpackVal(JSON.parse(JSON.stringify(packVal(v))))).toEqual(v);
    expect(X.same(literal('1.25e-3'), X.rat(1n, 800n))).toBe(true);
  });
  it('保存した式と名前に HTML や知らない部品があれば読まない', () => {
    const X1 = '<img src=x onerror=alert(1)>',
      v = packVal(val('sqrt(3)/7+pi'));
    for (const q of [
      ['d', X1],
      ['d', '12'],
      ['op', X1],
      ['op', 'toString'],
      ['k', X1],
      ['k', '#1"><b>'],
      ['k', 5],
      ['fn', X1, [[]]],
      ['fn', 'constructor', [[]]],
      ['fn', 'sin', [[['d', X1]]]],
      ['v', { b: [X1, 0] }],
      ['v', { b: ['1', X1] }],
      ['v', { ...v, x: [['1', '1', '1', X1, 0]] }],
      ['v', { ...v, x: [['1', '0', '1', 0, 0]] }],
      [X1, X1],
      X1,
      null,
    ])
      expect(() => unpackRow([q]), JSON.stringify(q)).toThrow();
    const one = [['d', '1']];
    for (const q of [
      [X1, 'a', one],
      ['#1"]', 'a', one],
      ['1', 'a', one],
      ['#1', X1, one],
      ['#1', 'a', [['k', X1]]],
      ['#1', 5, one],
      null,
    ])
      expect(() => unpackName(q), JSON.stringify(q)).toThrow();
    expect(unpackName(['#1700000000000', '半径', one])).toMatchObject({ key: '#1700000000000', nm: '半径' });
    for (const k of ['pi', 'eps0', '#1700000000000', '%mean', 'x']) expect(toText(unpackRow([['k', k]]))).not.toBe('');
  });
  it('部品の中の式が足りなければ空きにする', () => {
    expect(rowHtml(unpackRow([['fn', 'frac']]))).toBe(rowHtml(row([fn('frac')])));
  });
});

describe('グラフの面積', () => {
  const sq = (x: number): number => x * x;

  it.each([
    ['x²', sq, 0, 3, 9],
    ['0 をまたぐ x', (x: number) => x, -1, 3, 4],
    ['打ち消し合う x³', (x: number) => x ** 3, -2, 2, 0],
    ['細かい波', (x: number) => Math.sin(40 * x), 0, 10, (1 - Math.cos(400)) / 40],
    ['折れ線', (x: number) => Math.abs(x - 1 / 3), 0, 1, 5 / 18],
    ['端で傾きが無限の √x', Math.sqrt, 0, 1, 2 / 3],
    ['端で発散し、面積はある ln x', Math.log, 0, 1, -1],
    ['0', () => 0, -1, 1, 0],
  ])('%s', (_, f, a, b, w) => {
    expect(integrate(f, a, b)).toBeCloseTo(w, 9);
  });

  it.each([
    ['中央に発散のある 1/x', (x: number) => 1 / x, -1, 1],
    ['中央から外れた所に発散のある 1/x', (x: number) => 1 / x, -1, 2],
    ['1/x³', (x: number) => x ** -3, -1, 15],
    ['度の tan x', (x: number) => Math.tan((x * Math.PI) / 180), 0, 180],
    ['1/x²', (x: number) => x ** -2, -1, 1],
    ['計算できない所のある √x', Math.sqrt, -1, 1],
  ])('%s は求めない', (_, f, a, b) => {
    expect(integrate(f, a, b)).toBeNull();
  });
});

describe('変数の削除', () => {
  const five = val('5'),
    swap = (i: Item[]): string => {
      const a = solve(inline(row(i), '#1', five, num('5')), { deg: true });
      return a.t === 'ok' ? view(a.v, { digits: 12, mode: 'std' }).plain : a.t;
    };

  it('隣の数や、続けて書いた同じ変数とつながらない', () => {
    expect(swap([cst('#1')])).toBe('5');
    expect(swap([cst('#1'), cst('#1')])).toBe('25');
    expect(swap([...num('2'), cst('#1')])).toBe('10');
    expect(swap([cst('#1'), ...num('2')])).toBe('10');
  });
});
