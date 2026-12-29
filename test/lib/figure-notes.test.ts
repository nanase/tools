import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Note, FigureNotes as Notes, Spot } from '../../src/lib/ui/figure-notes';

/** FigureNotes が使う属性と処理だけを持つ要素の代わり */
class El {
  hidden = false;
  textContent = '';
  className = '';
  type = '';
  offsetHeight = 120;
  style = { transform: '' };
  dataset: Record<string, string> = {};
  kids: El[] = [];
  gone = false;
  focus = vi.fn();
  private readonly attrs = new Map<string, string>();
  private readonly classes = new Set<string>();
  private readonly on: ((e: { target: El }) => void)[] = [];
  classList = {
    toggle: (c: string, on: boolean): void => {
      if (on) this.classes.add(c);
      else this.classes.delete(c);
    },
  };
  has = (c: string): boolean => this.classes.has(c);
  getAttribute = (k: string): string | null => this.attrs.get(k) ?? null;
  setAttribute = (k: string, v: string): Map<string, string> => this.attrs.set(k, v);
  addEventListener = (_: string, f: (e: { target: El }) => void): number => this.on.push(f);
  append = (e: El): number => this.kids.push(e);
  remove = (): void => {
    this.gone = true;
  };
  closest = (): El => this;
  fire(target: El = this): void {
    for (const f of this.on) f({ target });
  }
}

const NOTES: readonly Note[] = [
  { id: 'a', name: 'あ', text: '長さは 2 nm です。' },
  { id: 'b', name: 'いろは', text: 'b の文' },
  { id: 'c', name: 'c', text: 'c の文' },
];
const SQUARE = (x: number, y: number, r: number): [number, number][] => [
  [x - r, y - r],
  [x + r, y - r],
  [x + r, y + r],
  [x - r, y + r],
];

let part: Record<string, El>;
let notes: Notes;
const redraw = vi.fn();
/** 名前のボタン。入れ替える前のものは除く */
const marks = (): El[] => part['.fnote-marks'].kids.filter((k) => !k.gone);
const title = (): string => part.h3.textContent;
const press = (k: string): void => {
  const b = new El();
  b.dataset.k = k;
  part['.fnote-box'].fire(b);
};

beforeEach(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn() }));
  vi.stubGlobal('document', { createElement: () => new El() });
  vi.resetModules();
  const { FigureNotes } = await import('../../src/lib/ui/figure-notes');
  part = Object.fromEntries(['.fnote-box', '.fnote-btn', '.fnote-marks', 'h3', 'small', 'p'].map((k) => [k, new El()]));
  part['.fnote-box'].hidden = true;
  part['.fnote-btn'].setAttribute('aria-pressed', 'false');
  redraw.mockClear();
  notes = new FigureNotes({ querySelector: (q: string) => part[q] } as unknown as HTMLElement, redraw);
  notes.set(NOTES);
});
afterEach(() => vi.unstubAllGlobals());

describe('解説の表示', () => {
  it('ボタンで初めの要素の解説を開き、もう一度押すと閉じる', () => {
    expect(notes.on).toBe(false);
    part['.fnote-btn'].fire();
    expect([notes.on, notes.now, title(), part.small.textContent]).toEqual([true, 'a', 'あ', '1/3']);
    expect(part['.fnote-box'].hidden).toBe(false);
    part['.fnote-btn'].fire();
    expect([notes.on, notes.now, part['.fnote-box'].hidden]).toEqual([false, '', true]);
  });
  it('前後の送りは端で反対側へ続く', () => {
    notes.show('a');
    press('prev');
    expect([notes.now, part.small.textContent]).toEqual(['c', '3/3']);
    press('next');
    press('next');
    expect(notes.now).toBe('b');
  });
  it('×で閉じ、「解説」のボタンへフォーカスを戻す', () => {
    notes.show('b');
    press('shut');
    expect(notes.on).toBe(false);
    expect(part['.fnote-btn'].focus).toHaveBeenCalledOnce();
  });
  it('一覧にない id では何も変わらない', () => {
    notes.show('x');
    expect([notes.on, notes.now]).toEqual([false, '']);
  });
  it('数字と単位の間では改行しない', () => {
    notes.show('a');
    expect(part.p.textContent).toBe('長さは 2\u00a0nm です。');
  });
  it('一覧を入れ替えても、同じ id の解説は表示し続け、なくなったら初めの要素に替える', () => {
    notes.show('b');
    notes.set([NOTES[2], { ...NOTES[1], text: '別の文' }]);
    expect([notes.now, part.p.textContent]).toEqual(['b', '別の文']);
    notes.set([NOTES[2]]);
    expect([notes.now, title()]).toEqual(['c', 'c']);
    expect(marks()).toHaveLength(1);
  });
  it('消している間に一覧を入れ替えても、解説は開かない', () => {
    notes.set([NOTES[2]]);
    expect([notes.on, notes.now]).toEqual([false, '']);
  });
});

describe('名前と目印', () => {
  const spots: readonly Spot[] = [
    { id: 'a', at: [100, 50], to: [140, 90], shape: SQUARE(140, 90, 20) },
    { id: 'b', at: [200, 50], to: [240, 90], always: true },
    { id: 'b', shape: SQUARE(300, 90, 20) },
    { id: 'c', shape: SQUARE(140, 90, 60) },
  ];
  it('消している間は、名前の代わりに目印を指す先に置く', () => {
    notes.place(spots);
    const [a, b, c] = marks();
    expect([a.has('fnote-dot'), a.style.transform]).toEqual([true, 'translate(140.0px,90.0px) translate(-50%,-50%)']);
    expect([b.has('fnote-dot'), b.style.transform]).toEqual([false, 'translate(200.0px,50.0px) translate(-50%,-50%)']);
    expect(c.hidden).toBe(true);
  });
  it('目印の位置を別に指定できる', () => {
    notes.place([{ ...spots[0], dot: [10, 20] }]);
    expect(marks()[0].style.transform).toContain('translate(10.0px,20.0px)');
  });
  it('表示している間は名前を出す', () => {
    notes.show('a');
    notes.place(spots);
    const [a] = marks();
    expect([a.has('fnote-dot'), a.style.transform]).toEqual([false, 'translate(100.0px,50.0px) translate(-50%,-50%)']);
    expect(a.getAttribute('aria-pressed')).toBe('true');
  });
  it('名前は図の左右の端で切れない', () => {
    notes.area(400, 300);
    notes.show('b');
    notes.place([{ id: 'b', at: [398, 50] }]);
    const x = Number(marks()[1].style.transform.match(/translate\(([\d.]+)px/)?.[1]);
    expect(x + notes.width('b') / 2).toBeLessThanOrEqual(400);
    notes.place([{ id: 'b', at: [2, 50] }]);
    const left = Number(marks()[1].style.transform.match(/translate\(([\d.]+)px/)?.[1]);
    expect(left - notes.width('b') / 2).toBeGreaterThanOrEqual(0);
  });
  it('押した点の要素を、先に渡した順に選ぶ', () => {
    notes.place(spots);
    expect(notes.at([140, 90])).toBe('a');
    expect(notes.at([180, 90])).toBe('c');
    expect(notes.at([300, 90])).toBe('b');
    expect(notes.at([0, 0])).toBe('');
  });
});

describe('図に使える範囲', () => {
  const settle = (): void => {
    for (let i = 0; i < 200; i++) notes.step(0.05);
  };
  it('解説を開くと、広い図では左、狭い図では下をよける', () => {
    expect(notes.area(1200, 500)).toEqual({ x: 0, y: 0, w: 1200, h: 500 });
    notes.show('a');
    settle();
    expect(notes.area(1200, 500)).toEqual({ x: 356, y: 0, w: 844, h: 500 });
    expect(notes.area(400, 500)).toEqual({ x: 0, y: 0, w: 400, h: 372 });
  });
  it('狭い図で解説を閉じると、範囲は飛ばずに少しずつ広がる', () => {
    notes.show('a');
    settle();
    const { h } = notes.area(400, 500);
    /* 要素を隠すと、高さは 0 として読まれる */
    notes.shut();
    part['.fnote-box'].offsetHeight = 0;
    expect(notes.area(400, 500).h).toBe(h);
    settle();
    expect(notes.area(400, 500).h).toBe(500);
  });
});

describe('within', () => {
  it('へこんだ形でも、中と外を区別する', async () => {
    const { within } = await import('../../src/lib/ui/figure-notes');
    const L: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 4],
      [4, 4],
      [4, 10],
      [0, 10],
    ];
    expect(within([2, 8], L)).toBe(true);
    expect(within([8, 8], L)).toBe(false);
  });
});
