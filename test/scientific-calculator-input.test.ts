import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeElement } from './helpers/fake-element';

const said = vi.hoisted((): string[] => []);
vi.mock('../src/lib/ui/toast', () => ({ toast: (s: string) => said.push(s) }));
vi.mock('../src/lib/ui/motion', () => ({ RM: { matches: true } }));
vi.stubGlobal('document', { createElement: () => fakeElement() });
vi.stubGlobal('addEventListener', () => {});
vi.stubGlobal('innerWidth', 1280);
afterAll(() => vi.unstubAllGlobals());

const { solve, view } = await import('../src/tools/scientific-calculator/answer');
const { Desk } = await import('../src/tools/scientific-calculator/desk');
const D = await import('../src/tools/scientific-calculator/edit');
const { percent } = await import('../src/tools/scientific-calculator/ratio');
const { fn, ref, row } = await import('../src/tools/scientific-calculator/rows');
const { fromText, toText } = await import('../src/tools/scientific-calculator/text');
const { heldOf, tile } = await import('../src/tools/scientific-calculator/tiles');
type Desk = InstanceType<typeof Desk>;
type Row = ReturnType<typeof row>;

/** 画面のない式の行。履歴は 1 つ前の答えだけを持つ */
function desk(): Desk {
  let last: ReturnType<typeof ref>[] = [];
  const d: Desk = new Desk(fakeElement() as unknown as HTMLElement, {
    change() {},
    preview() {},
    enter(l) {
      const a = solve(l.d.root, { deg: true });
      if (a.t !== 'ok') return;
      last = [ref(a.v, '')];
      d.fresh = true;
    },
    ans: () => last,
    ref: () => null,
    label: () => undefined,
    save: () => null,
    load() {},
    paste: (s) => fromText(s),
    words: () => [],
    percent() {
      const q = percent(d.line.d);
      if (q) d.set(q);
    },
    drawn() {},
  });
  d.add('main', Object.assign(fakeElement(), { offsetParent: null }) as unknown as HTMLElement);
  return d;
}
const answer = (d: Desk): string => {
  const a = solve(d.line.d.root, { deg: true });
  return a.t === 'ok' ? view(a.v, { digits: 12, mode: 'std' }).plain : a.t;
};
/** 「Enter」のような名前のあるキーは <Enter> と書く */
const type = (d: Desk, s: string): Desk => {
  for (const k of s.match(/<\w+>|./g) ?? []) d.key(k.length > 1 ? k.slice(1, -1) : k);
  return d;
};
/** 部品を空白で区切って押す。@ で始まるものは操作 */
const press = (d: Desk, s: string): Desk => {
  for (const k of s.split(' '))
    if (k[0] === '@') d.act(k.slice(1));
    else d.tap(tile(k));
  return d;
};
/** 部品 k を、列の番号 n のすき間へ落とす。列は、外の列から [部品の番号, 欄の番号] をたどって指す */
const drop = (d: Desk, k: string, n: number, ...path: [number, number][]): Desk => {
  let r: Row = d.line.d.root;
  for (const [i, a] of path) {
    const x = r.i[i];
    if (x.t !== 'fn') throw new Error('欄がない');
    r = x.a[a];
  }
  const h = heldOf(tile(k)),
    s = D.sites(d.line.d.root, h).find((q) => q.k === 'gap' && q.row === r.id && q.a === n);
  if (!s) throw new Error(`落とせる所がない: ${k}`);
  d.set(D.drop(d.line.d, h, s));
  return d;
};
beforeEach(() => {
  said.length = 0;
});

describe('キーボードの入力', () => {
  it.each([
    ['3+4*2', '11'],
    ['2^3+1', '9'],
    ['1/2+3', '3.5'],
    ['sqrt(2)*3', '4.24264068712'],
    ['-2^2', '-4'],
    ['2^3^2', '512'],
    ['2^-1+1', '1.5'],
    ['2*-3', '-6'],
    ['2--3', '5'],
    ['2+-3', '-1'],
    ['3x4', '12'],
    ['1,000+1', '1001'],
    ['1.5e3+1', '1501'],
    ['2e-3*2', '0.004'],
    ['6.02E23/1.5E3', '4.01333333333e20'],
    ['log10(100)', '2'],
    ['|-5|+1', '6'],
    ['1 / 2 + 3', '3.5'],
    ['17 mod 5+1', '3'],
    ['sin(30)+1', '1.5'],
    ['sin 30 + 1', '1.5'],
    ['2pi', '6.28318530718'],
    ['1/2pi', '0.159154943092'],
    ['(1+sqrt(5))/2', '1.61803398875'],
    ['2(3+4)', '14'],
    ['2+3)*4', '20'],
    ['5!/3!', '20'],
    ['ncr(5,2)', '10'],
    ['5C2', '10'],
    ['logb(2,8)', '3'],
    ['gcd(12,18)+1', '7'],
    ['mod(-7,3)', '2'],
    ['sqrt(3^2+4^2)', '5'],
    ['1/2/4', '0.125'],
    ['e^2+1', '8.38905609893'],
    ['cbrt(-8)', '-2'],
    ['2^(1/2)*3', '4.24264068712'],
    ['1/(1+1/(1+1/2))', '0.6'],
    ['2**3', '8'],
    ['100*10%', '10'],
    ['1000+10%', '1100'],
    ['100*0.000005%', '0.000005'],
    ['0.000001%', '1e-8'],
    ['exp(2)', '7.38905609893'],
    ['exp(1+1)', '7.38905609893'],
    ['sqrt(exp(2)+1)', '2.89638673159'],
    ['2/(1+exp(-1)*3)', '0.950733772837'],
    ['exp((1+1)/2)*2', '5.43656365692'],
    ['gcd(12/2,3)', '3'],
    ['logb(2^3,64)', '2'],
    ['|1/2|+1', '1.5'],
    ['|2^-1|+1', '1.5'],
    ['|1-|2-5||', '2'],
    ['log100', '2'],
    ['log15', '1.17609125906'],
    ['log1', '0'],
    ['log10', '1'],
    ['log20', '1.30102999566'],
    ['log10 100', '2'],
    ['log10 (100)', '2'],
    ['sqrt((1+1)/2)', '1'],
    ['1/(1+1)^2', '0.25'],
    ['1/(1+2)3', '0.111111111111'],
    ['2^(1+1)!', '4'],
    ['1/(2^(1+1))+1', '1.25'],
    ['log10(100)+log10(10)', '3'],
    ['3*E5', '300000'],
  ])('%s は %s', (s, w) => {
    /* 最後の空白で、打ちかけの名前を決める */
    expect(answer(type(desk(), `${s} `))).toBe(w);
    expect(said).toEqual([]);
  });

  it.each([
    ['log(2,8)', /logb/],
    ['sin^2', /sin\(30\)\^2/],
    ['2#', /使えません/],
    ['2z', /ありません/],
  ])('%s は入力のしかたを知らせる', (s, w) => {
    type(desk(), s);
    expect(said.join()).toMatch(w);
  });

  it('分母・指数・根号の全体を囲む括弧は、外へ出るときに外す', () => {
    const s = (q: string): string => toText(type(desk(), q).line.d.root);
    expect(s('1/(2+3)')).toBe('((1)/((2+3)))');
    expect(s('1/(2+3)+4')).toBe('((1)/(2+3))+4');
    expect(s('1/(2+3)<Enter>')).toBe('((1)/(2+3))');
    expect(s('sqrt((2+3))+4')).toBe('sqrt(2+3)+4');
  });

  it('消す・取り消し・やり直し', () => {
    const d = type(desk(), '12+3<Backspace>4');
    expect(answer(d)).toBe('16');
    d.undo();
    d.undo();
    expect(answer(d)).toBe('15');
    d.redo();
    d.redo();
    expect(answer(d)).toBe('16');
    type(d, '<Escape>');
    expect(d.line.d.root.i).toHaveLength(0);
    d.undo();
    expect(answer(d)).toBe('16');
  });

  it('「=」の後は、数字なら新しい式、演算なら前の答えの続きになる', () => {
    expect(answer(type(desk(), '2+3<Enter>4'))).toBe('4');
    expect(answer(type(desk(), '2+3<Enter>*4'))).toBe('20');
  });
});

describe('ボタンの入力', () => {
  it.each([
    ['6 . 0 2 x10 2 3 div 1 . 5 x10 3', '4.01333333333e20'],
    ['sin 3 0 @close + 1', '1.5'],
    ['2 pow 3 + 1', '9'],
    ['tenx 3 + 1', '1001'],
    ['sqrt 2 @close * 3', '4.24264068712'],
    ['sqrt 2 @right * 3', '4.24264068712'],
    ['5 ncr 2 + 1', '11'],
    ['5 npr 2', '20'],
    ['1 7 mod 5', '2'],
    ['3 sq + 4 sq', '25'],
    ['2 inv', '0.5'],
    ['5 fact div 3 fact', '20'],
    ['1 div 2 + 3', '3.5'],
    ['1 2 @back 3 @left 4', '143'],
    ['3 * x10 5', '300000'],
    ['3 + x10 5 + 1', '300001'],
    ['3 * - x10 5', '300000'],
    ['ex 1 + 1', '3.71828182846'],
  ])('%s は %s', (s, w) => {
    expect(answer(press(desk(), s))).toBe(w);
  });
});

describe('押す・打つ・落とすの、どれでも同じ式になる', () => {
  const text = (d: Desk): string => toText(d.line.d.root);

  it('分数と根号の和', () => {
    const a = press(desk(), '1 div 2 + sqrt 3'),
      b = type(desk(), '1/2+sqrt(3)'),
      c = desk();
    drop(c, 'frac', 0);
    drop(c, '1', 0, [0, 0]);
    drop(c, '2', 0, [0, 1]);
    drop(c, '+', 1);
    drop(c, 'sqrt', 2);
    drop(c, '3', 0, [2, 0]);
    expect(text(b)).toBe(text(a));
    expect(text(c)).toBe(text(a));
    expect(answer(c)).toBe('2.23205080757');
  });

  it('三角関数の累乗と階乗', () => {
    const a = press(desk(), 'sin 3 0 @close sq * 4 fact'),
      b = type(desk(), 'sin(30)^2*4!'),
      c = desk();
    drop(c, 'sin', 0);
    drop(c, '3', 0, [0, 0]);
    drop(c, '0', 1, [0, 0]);
    drop(c, 'sq', 1);
    drop(c, '*', 2);
    drop(c, '4', 3);
    drop(c, 'fact', 4);
    expect(text(b)).toBe(text(a));
    expect(text(c)).toBe(text(a));
    expect(answer(c)).toBe('6');
  });

  it('2 つの欄がある関数', () => {
    const a = press(desk(), '5 ncr 2 + logb 2 @right 8'),
      b = type(desk(), 'ncr(5,2)+logb(2,8)'),
      c = desk();
    drop(c, 'ncr', 0);
    drop(c, '5', 0, [0, 0]);
    drop(c, '2', 0, [0, 1]);
    drop(c, '+', 1);
    drop(c, 'logb', 2);
    drop(c, '2', 0, [2, 0]);
    drop(c, '8', 0, [2, 1]);
    expect(text(b)).toBe(text(a));
    expect(text(c)).toBe(text(a));
    expect(answer(c)).toBe('13');
  });
});

describe('式の中のドラッグ', () => {
  it('部品の上に関数を落とすと、その部品を包む', () => {
    const d = type(desk(), '9+7'),
      h = heldOf(tile('sqrt')),
      s = D.sites(d.line.d.root, h).find((q) => q.k === 'on');
    if (!s) throw new Error('包める所がない');
    d.set(D.drop(d.line.d, h, s));
    expect(answer(d)).toBe('10');
  });

  it('数を別の数の隣へ動かすと、つなげずに掛け算にする', () => {
    const d = type(desk(), '12+3'),
      from = D.grab(d.line.d.root, d.line.d.root.i[3].id);
    if (!from) throw new Error('つかめない');
    const h = { ...heldOf(tile('3')), from },
      s = D.sites(d.line.d.root, h).find((q) => q.k === 'gap' && q.a === 0);
    if (!s) throw new Error('落とせる所がない');
    expect(toText(D.drop(d.line.d, h, s).root)).toBe('3*12+');
  });

  it('外へ出した部品は消える', () => {
    const d = type(desk(), '1/2+3'),
      s = D.grab(d.line.d.root, d.line.d.root.i[0].id);
    if (!s) throw new Error('つかめない');
    d.set(D.removeRange(d.line.d, s));
    expect(toText(d.line.d.root)).not.toContain('2');
    expect(toText(row([fn('par', d.line.d.root)]))).toContain('3');
  });
});
