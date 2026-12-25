/** 電卓のページの計算: 特許のプログラムとの一致、加算器、エラー、実際の速さの電卓、ゆっくり再生 */
import { describe, expect, it } from 'vitest';
import { Desk, LONGEST } from '../src/tools/calculator/desk';
import { copySnap, Flow, isAdd } from '../src/tools/calculator/flow';
import { STEPS } from '../src/tools/calculator/how';
import { FACE, fromKeyboard, SAMPLES, WIRE } from '../src/tools/calculator/keys';
import { addDigit, type Key, Machine } from '../src/tools/calculator/machine';
import { caption, howNo, placeName, pressLine, tally } from '../src/tools/calculator/words';
import patent from './fixtures/calculator/us-3934233.json' with { type: 'json' };

const typed = (keys: string): Machine => {
  const m = new Machine();
  for (const k of keys) m.press(k as Key);
  return m;
};
/** 表示。点滅は末尾の ! で表す */
const shown = (keys: string): string => {
  const m = typed(keys);
  return m.text() + (m.error ? '!' : '');
};
const desked = (keys: string): Desk => {
  const d = new Desk();
  for (const k of keys) d.press(k as Key);
  return d;
};
const flowOf = (keys: string): Flow => {
  const { take } = desked(keys);
  if (!take) throw new Error('計算がない');
  return new Flow(take);
};
/** 種を決めた乱数 */
const dice = (seed: number): ((n: number) => number) => {
  let s = seed;
  return (n) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((s / 0x80000000) * n);
  };
};

describe('電卓の計算', () => {
  it('特許のプログラムと同じ表示になる', () => {
    const wrong = Object.entries(patent).filter(([keys, out]) => shown(keys) !== out);
    expect(wrong).toEqual([]);
    expect(Object.keys(patent).length).toBeGreaterThan(300);
  });
  it('整数の四則の答えが BigInt の計算と一致する', () => {
    const d = dice(7),
      num = (): bigint => BigInt(d(10 ** (1 + d(8))));
    for (let i = 0; i < 1500; i++) {
      const a = num(),
        b = num();
      const put = (v: bigint): string | null => (v > 99999999n || v < -99999999n ? null : `${v}.`);
      const cases: [string, string | null][] = [
        ['+', put(a + b)],
        ['-', put(a - b)],
        ['*', put(a * b)],
      ];
      for (const [op, want] of cases) {
        const got = shown(`${a}${op}${b}=`);
        if (want) expect(got, `${a} ${op} ${b}`).toBe(want);
        else expect(got, `${a} ${op} ${b}`).toMatch(/!$/);
      }
      if (b) {
        /* 8 けたに入る所で切り捨てる。1 より小さい答えは、先頭の 0 も 1 けたに数える */
        const whole = String(a / b).length,
          k = 10n ** BigInt(8 - whole),
          q = (a * k) / b,
          text = String(q).padStart(8, '0'),
          want = `${text.slice(0, whole)}.${text.slice(whole)}`.replace(/0+$/, '');
        expect(shown(`${a}/${b}=`), `${a} ÷ ${b}`).toBe(want);
      }
    }
  });
  it('加算器の 1 けたは 10 進の足し算と引き算になる', () => {
    for (let x = 0; x < 10; x++)
      for (let y = 0; y < 10; y++)
        for (const c of [0, 1] as const) {
          const a = addDigit(0, x, y, c, false),
            s = addDigit(0, x, y, c, true);
          expect(a.out + 10 * a.carry).toBe(x + y + c);
          expect(s.out - 10 * s.carry).toBe(x - y - c);
        }
  });
  it.each([
    ['1/3*3=', '0.9999999'],
    ['.1+.2=', '0.3'],
    ['2+3*4=', '20.'],
    ['2+===', '8.'],
    ['5-8=', '-3.'],
    ['0-0=', '0.'],
    ['12E34+1=', '35.'],
  ])('%s は %s', (keys, out) => expect(shown(keys)).toBe(out));
  it('0 で割るか 8 けたを超えると止まり、C だけで戻る', () => {
    expect(shown('5/0=')).toBe('0.!');
    expect(shown('0/0=')).toBe('0.!');
    expect(shown('99999999+1=')).toBe('1.0000000!');
    expect(shown('99999999*99999999=')).toMatch(/!$/);
    expect(shown('0-99999999-1=')).toMatch(/^-.*!$/);
    for (const stuck of ['5/0=', '99999999+1=']) {
      expect(shown(`${stuck}7+E.=`)).toBe(shown(stuck));
      expect(shown(`${stuck}C`)).toBe('0.');
      expect(shown(`${stuck}C7+1=`)).toBe('8.');
    }
  });
  it('9 けた目からの数字は入らない', () => expect(shown('1234567890')).toBe('12345678.'));
  it('答えの後の B は、小数点の位置のけたにだけ 2 が入る', () => {
    for (const keys of ['123*45=', '10/4=', '.125', '7']) {
      const { A, B, mark } = typed(keys).snap();
      expect(mark).toBe(true);
      expect(B.m).toEqual(A.m.map((_, i) => (i === 8 - A.e ? 2 : 0)));
    }
  });
});

describe('演算の記号', () => {
  /** キーを 1 つ押すごとの記号。無いときは . で表す */
  const ops = (keys: string): string => {
    const m = new Machine();
    return [...keys]
      .map((k) => {
        m.press(k as Key);
        return m.snap().op ?? '.';
      })
      .join('');
  };
  it.each([
    ['2+3*4=', '.++**.', '続けた計算では、次の演算に替わる'],
    ['7+-*/2=', '.+-*//.', '押し直すと、最後の演算になる'],
    ['2+===', '.+...', '「=」のくり返しの間は出さない'],
    ['2+3=4', '.++..', '答えの後に打った数字では出さない'],
    ['6*7=/2=', '.**.//.', '答えに続けて計算できる'],
    ['8/4E2=', './///.', 'CE では残る'],
    ['8/4C', './/.', 'C では消える'],
    ['5*-3=', '.***.', '負の符号を入れても、かけ算のまま'],
    ['5/0=', './/.', '0 で割ると消える'],
    ['99999999+1+', '........++.', 'あふれると、次の演算も覚えない'],
  ])('%s は %s（%s）', (keys, want) => expect(ops(keys)).toBe(want));
  it('「=」の後に、覚えている演算で続けて計算する', () => expect(shown('2+3=4=')).toBe('7.'));
  it('ゆっくり再生では、表示の数と同時に変わる', () => {
    for (const { keys } of [...SAMPLES, { keys: '7+-*/2=' }, { keys: '8/4E2=' }]) {
      const f = flowOf(keys),
        m = new Machine();
      let last = f.view.shown,
        i = 0;
      while (f.busy) {
        const light = f.beat?.kind === 'light';
        f.tick(f.beat?.dur ?? 0);
        const { shown: now, op } = f.view;
        if (light) {
          m.press(keys[i++] as Key);
          last = now;
        }
        expect(now).toEqual(last);
        expect(op, `${keys} の ${i} 個目`).toBe(m.snap().op);
      }
    }
  });
});

describe('実際の速さの電卓', () => {
  it('直前の計算を初めから控え、次の計算で入れ替える', () => {
    expect(desked('25+38=').take?.keys.join('')).toBe('25+38=');
    expect(desked('25+38=4*2=').take?.keys.join('')).toBe('4*2=');
    expect(desked('25+38=C').take).toBeNull();
    expect(desked(`${'1+'.repeat(40)}`).take?.keys).toHaveLength(LONGEST);
  });
  it('答えの続きの計算も、前の答えから見直せる', () => {
    const f = flowOf('6*7=/2=');
    while (f.busy) f.stepOne();
    expect(f.view.shown).toEqual(typed('6*7=/2=').snap().A);
  });
  it('エラーで止まっている間は C だけを受け付ける', () => {
    const d = desked('5/0=');
    expect(d.press('7')).toBeNull();
    expect(d.take?.keys.join('')).toBe('5/0=');
    expect(d.press('C')).not.toBeNull();
    expect(d.error).toBe(false);
  });
  it('計算は押してすぐ終わる', () => {
    for (const { keys } of SAMPLES) {
      const d = new Desk();
      for (const k of keys) expect(d.press(k as Key)?.secs ?? 0, keys).toBeLessThan(0.25);
    }
  });
});

describe('ゆっくり再生', () => {
  it.each(SAMPLES.map((s) => s.keys))('%s の終わりは、実際の速さの答えと同じ', (keys) => {
    const m = typed(keys);
    for (const run of [(f: Flow) => f.tick(0.05), (f: Flow) => f.stepOne()]) {
      const f = flowOf(keys);
      let n = 0;
      while (f.busy && n++ < 20000) run(f);
      expect(f.busy).toBe(false);
      expect(f.view.regs).toEqual(m.snap());
      expect(f.view.shown).toEqual(m.snap().A);
      expect(f.view.error).toBe(m.error);
    }
  });
  it('エラーになる計算は、最後の表示の動きからエラーになり、記号を出さない', () => {
    for (const keys of ['5/0=', '99999999+1=', '99999999+1+']) {
      const { beats } = flowOf(keys);
      expect(beats.at(-1)).toMatchObject({ kind: 'light', error: true, op: null });
      expect(beats.filter((b) => b.kind === 'light' && b.error)).toHaveLength(1);
    }
  });
  it('例は 1 分以内に終わる', () => {
    for (const { keys } of SAMPLES)
      expect(
        flowOf(keys).beats.reduce((t, b) => t + b.dur, 0),
        keys,
      ).toBeLessThan(60);
  });
  it('1 けた送りは、999 + 1 の足し算を下のけたから順に止める', () => {
    const f = flowOf('999+1='),
      at: string[] = [];
    while (f.busy) {
      f.stepOne();
      const b = f.beat;
      if (isAdd(b)) at.push(caption(b));
    }
    expect(at).toEqual([
      '一の位: 9 + 1 = 10',
      '十の位: 9 + 0 + 桁上がり 1 = 10',
      '百の位: 9 + 0 + 桁上がり 1 = 10',
      '千の位: 0 + 0 + 桁上がり 1 = 1',
    ]);
  });
  it('どの動きにも文があり、番号はしくみの工程にある', () => {
    for (const { keys } of SAMPLES)
      for (const b of flowOf(keys).beats) {
        expect(caption(b), `${keys} ${b.kind}`).not.toMatch(/^$|undefined|NaN/);
        expect(howNo(b)).toBeLessThanOrEqual(STEPS.length);
      }
  });
  it('かけ算と割り算の文は、どの位の何回目かを示す', () => {
    const heads = (keys: string): string[] => [
      ...new Set(
        flowOf(keys)
          .beats.map(caption)
          .filter((s) => s.includes('回目'))
          .map((s) => s.replace(/:.*/, '')),
      ),
    ];
    expect(heads('123*45=')).toEqual([
      '一の位の 1 回目の足し算',
      '一の位の 2 回目の足し算',
      '一の位の 3 回目の足し算',
      '十の位の 1 回目の足し算',
      '十の位の 2 回目の足し算',
      '百の位の 1 回目の足し算',
    ]);
    expect(heads('84/7=')).toEqual([
      '答えの十の位の 1 回目の引き算',
      '答えの一の位の 1 回目の引き算',
      '答えの一の位の 2 回目の引き算',
    ]);
    expect(heads('1/4=')).toEqual([
      '答えの小数第 1 位の 1 回目の引き算',
      '答えの小数第 1 位の 2 回目の引き算',
      ...[1, 2, 3, 4, 5].map((n) => `答えの小数第 2 位の ${n} 回目の引き算`),
    ]);
  });
  it('控えを写しても元のレジスタは変わらない', () => {
    const s = typed('12').snap(),
      c = copySnap(s);
    c.A.m[8] = 9;
    expect(s.A.m[8]).toBe(2);
  });
});

describe('キーと文', () => {
  it('キーの線の組はすべて違う', () => {
    const wires = Object.values(WIRE).map((w) => `${w.d}${w.k}`);
    expect(new Set(wires).size).toBe(Object.keys(FACE).length);
  });
  it('キーボードの文字を電卓のキーに直す', () => {
    expect(['7', 'Enter', '/', 'x', 'Backspace', 'Escape', ','].map(fromKeyboard)).toEqual([
      '7',
      '=',
      '/',
      '*',
      'E',
      'C',
      '.',
    ]);
    expect(['a', 'Tab', 'F1', ' ', '%'].map(fromKeyboard)).toEqual(Array(5).fill(undefined));
  });
  it('位の名前', () => {
    expect(placeName(8, 0)).toBe('一の位');
    expect(placeName(4, 0)).toBe('一万の位');
    expect(placeName(8, 2)).toBe('小数第 2 位');
    expect(placeName(6, 2)).toBe('一の位');
  });
  it('123 × 45 は足し算 6 回', () => {
    const p = new Machine();
    for (const k of '123*45') p.press(k as Key);
    expect(tally(p.press('='))).toEqual({ add: 6, sub: 0 });
  });
  it('答えの後の文', () => {
    const d = desked('123*45'),
      p = d.press('=');
    expect(pressLine(p, null)).toMatch(/^足し算 6 回・約 0\.\d+ 秒$/);
    expect(pressLine(desked('12345678').press('9'), null)).toBe('入るのは 8 けたまで');
    expect(pressLine(desked('1234567').press('8'), null)).toBe('8 → 1000');
    expect(pressLine(null, null)).toBe('キーを押すと計算できます');
  });
});
