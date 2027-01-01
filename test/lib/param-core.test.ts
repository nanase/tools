import { describe, expect, it } from 'vitest';
import { eList, pow2List } from '../../src/lib/num/eseries';
import { plain } from '../../src/lib/num/format';
import {
  accept,
  badText,
  DRAG_START,
  dragIndex,
  dragPx,
  fillOf,
  followsGroup,
  formatter,
  keyOf,
  kindOf,
  nearest,
  posOf,
  presetPos,
  previewText,
  resolve,
  shiftIsBig,
  signOf,
  stepLabel,
  stepValue,
  titleText,
  valueList,
} from '../../src/lib/ui/param-core';
import { linDef, type ParamDef } from '../../src/lib/ui/param-def';
import { PARAMS } from '../../src/tools/timer555/params';

const byK = (k: string) => {
  const d = PARAMS.find((p) => p.k === k);
  if (!d) throw new Error(k);
  return d;
};
const R1 = byK('r1'),
  VCC = byK('vcc');

describe('555 の行（E 系列はグループに従う・一様な刻み）', () => {
  it('種類と並び', () => {
    expect(kindOf(R1)).toBe('e');
    expect(followsGroup(R1)).toBe(true);
    expect(valueList(R1, 6)).toEqual(eList(6, 100, 1e6));
    expect(kindOf(VCC)).toBe('lin');
    expect(followsGroup(VCC)).toBe(false);
    const L = valueList(VCC, 12);
    expect(L).toHaveLength(171);
    expect(L.at(-1)).toBe(18);
  });

  it('表記: E 系列は接頭辞つき、一様な刻みは有効 4 桁', () => {
    const f = formatter(R1);
    expect(f.input(4700)).toBe('4.7 k');
    expect(f.input(100)).toBe('100');
    expect(f.step(12_000)).toBe('12k');
    expect(f.text(4700)).toBe('4.7 kΩ');
    expect(f.preview(12_345.6)).toBe('12.346 kΩ');
    const g = formatter(VCC);
    expect(g.input(3.3)).toBe('3.3');
    expect(g.step(5.1)).toBe('5.1');
    expect(g.text(5)).toBe('5 V');
  });

  it('欄の地: 並びの番号に比例した位置、並びの間の値は対数で比例、外は端', () => {
    const L = valueList(R1, 12),
      key = keyOf(R1, L),
      at = (v: number) => posOf(L, key, v);
    expect(at(100)).toBe(0);
    expect(at(1e6)).toBe(1);
    expect(at(1e4)).toBeCloseTo(L.indexOf(1e4) / (L.length - 1), 12);
    /* 10k と 12k の間（対数で中ほど） */
    const mid = Math.sqrt(1e4 * 1.2e4);
    expect(at(mid)).toBeCloseTo((L.indexOf(1e4) + 0.5) / (L.length - 1), 12);
    expect(at(10)).toBe(0);
    expect(at(1e7)).toBe(1);
    /* 正の量は左端から塗る */
    expect(fillOf(R1, L, 1e4)).toEqual({ from: 0, to: at(1e4), at: at(1e4) });
  });

  it('欄の下端の刻み: プリセットの位置', () => {
    const L = valueList(VCC, 12),
      p = presetPos(VCC, L);
    expect(p).toHaveLength(5);
    expect(p[0]).toBeCloseTo((1.8 - 1) / 17, 12);
    expect(p[4]).toBe(1);
    expect(presetPos({ ...VCC, max: 10 }, valueList({ ...VCC, max: 10 }, 12))).toHaveLength(4);
  });

  it('title と ‹ › の読み上げ', () => {
    expect(titleText(R1, 12, formatter(R1))).toBe(
      '100 Ω – 1 MΩ　↑↓: E12 の隣の値　PgUp/PgDn: 10 倍・1/10　Enter: 確定　Esc: 取り消し',
    );
    expect(titleText(VCC, 12, formatter(VCC))).toBe(
      '1 V – 18 V　↑↓: ±0.1 V（Shift で ±1 V）　Enter: 確定　Esc: 取り消し',
    );
    expect(stepLabel(R1, 24)).toBe('E24 で');
    expect(stepLabel(VCC, 12)).toBe('0.1 V');
  });

  it('確定: 範囲外は端に丸めて理由を返す', () => {
    const f = formatter(VCC),
      L = valueList(VCC, 12);
    expect(resolve(VCC, L, f, 5)).toEqual({ w: 5, why: '' });
    const r = resolve(VCC, L, f, 20);
    expect(r).toEqual({ w: 18, why: '20 V は範囲外のため上限 18 V にしました。', bound: 'max' });
    expect(previewText(r, 20, f)).toBe('→ 20 V（上限 18 V に丸めます）。');
    expect(previewText(resolve(VCC, L, f, 3.3), 3.3, f)).toBe('→ 3.3 V');
    expect(accept(R1, 0)).toBe(false);
    expect(badText(R1)).toBe('数値を入力してください（例: 4.7k・4k7・100n・1e3）。');
  });

  it('‹ ›・矢印キー: 隣の値、PgUp/PgDn は 10 倍か big ずつ、端で止まる', () => {
    const L = valueList(R1, 12);
    expect(stepValue(R1, L, 10_000, 1, false)).toBe(12_000);
    expect(stepValue(R1, L, 10_000, -1, true)).toBe(1000);
    expect(stepValue(R1, L, 200_000, 1, true)).toBe(1e6);
    expect(stepValue(R1, L, 1e6, 1, false)).toBeUndefined();
    const V = valueList(VCC, 12);
    expect(stepValue(VCC, V, 5, 1, false)).toBe(5.1);
    expect(stepValue(VCC, V, 5, -1, true)).toBe(4);
    expect(stepValue(VCC, V, 17.5, 1, true)).toBe(18);
    expect(shiftIsBig(R1)).toBe(false);
    expect(shiftIsBig(VCC)).toBe(true);
  });
});

/* PID のゲイン: 0 から 20、0 の次は 1e-4、E12 刻みで 20 まで届く。接頭辞なし */
const GAIN: ParamDef = {
  k: 'kp',
  nm: 'Kp',
  sym: '',
  name: '比例ゲイン',
  sub: '',
  unit: '',
  min: 0,
  max: 20,
  v: 0.0047,
  ph: '',
  pre: [],
  series: 12,
  floor: 1e-4,
  ends: true,
  sign: 'nonneg',
  notation: 'plain',
};

describe('0 を含む E 系列の行（PID のゲイン）', () => {
  const L = valueList(GAIN, 24);

  it('並びは 0・1e-4 から始まり、固定の E12 で max で終わる', () => {
    expect(followsGroup(GAIN)).toBe(false);
    expect(L.slice(0, 3)).toEqual([0, 1e-4, 1.2e-4]);
    expect(L.slice(-3)).toEqual([15, 18, 20]);
  });

  it('0 は欄の地で正の最小値の左に置く', () => {
    const key = keyOf(GAIN, L);
    expect(key(0)).toBeLessThan(key(1e-4));
    expect(nearest(L, key, 0)).toBe(0);
    expect(nearest(L, key, 1e-6)).toBe(0);
  });

  it('10 倍・1/10 は 0 をまたぐ', () => {
    expect(stepValue(GAIN, L, 0, 1, true)).toBe(1e-4);
    expect(stepValue(GAIN, L, 0, -1, true)).toBeUndefined();
    expect(stepValue(GAIN, L, 5e-4, -1, true)).toBe(0);
    expect(stepValue(GAIN, L, 0.0047, 1, true)).toBe(0.047);
    expect(stepValue(GAIN, L, 18, 1, false)).toBe(20);
  });

  it('接頭辞なしの表記と 0 以上の条件', () => {
    const f = formatter(GAIN);
    expect(f.input(0.0047)).toBe('0.0047');
    expect(f.step(0.00012)).toBe('0.00012');
    expect(f.text(12.5)).toBe('12.5');
    expect(accept(GAIN, 0)).toBe(true);
    expect(accept(GAIN, -1)).toBe(false);
  });
});

describe('負の値を含む一様な刻み（PID の流速）', () => {
  const W: ParamDef = {
    ...GAIN,
    k: 'w',
    unit: 'm/s',
    min: -100,
    max: 100,
    v: -1,
    lin: { step: 0.1, big: 1 },
    sign: 'any',
    series: undefined,
    floor: undefined,
  };
  const L = valueList(W, 12);

  it('刻みと、± の量は 0 から塗る', () => {
    expect(L).toHaveLength(2001);
    const near = (v: number, e: { from: number; to: number; at: number }) => {
      const f = fillOf(W, L, v);
      expect(f.from).toBeCloseTo(e.from, 9);
      expect(f.to).toBeCloseTo(e.to, 9);
      expect(f.at).toBeCloseTo(e.at, 9);
    };
    near(50, { from: 0.5, to: 0.75, at: 0.75 });
    near(-100, { from: 0, to: 0.5, at: 0 });
    near(-25.05, { from: 0.374_75, to: 0.5, at: 0.374_75 });
    near(0, { from: 0.5, to: 0.5, at: 0.5 });
  });

  it('表記と範囲', () => {
    const f = formatter(W);
    expect(f.input(-1)).toBe('−1');
    expect(f.text(-12.5)).toBe('−12.5 m/s');
    expect(titleText(W, 12, f)).toBe('−100 m/s – 100 m/s　↑↓: ±0.1 m/s（Shift で ±1 m/s）　Enter: 確定　Esc: 取り消し');
    expect(resolve(W, L, f, -150).why).toBe('−150 m/s は範囲外のため下限 −100 m/s にしました。');
    expect(stepValue(W, L, -1, -1, false)).toBe(-1.1);
    expect(stepValue(W, L, -99.5, -1, true)).toBe(-100);
  });
});

describe('sign を省略した行が受け付ける符号', () => {
  const at = (min: number, sign?: ParamDef['sign']): ParamDef => ({ ...VCC, min, sign });

  it('min が正なら 0 と負を断る', () => {
    expect(signOf(at(3))).toBe('pos');
    expect([3, 1e-9, 0, -1].map((v) => accept(at(3), v))).toEqual([true, true, false, false]);
  });
  it('min が 0 なら 0 を受け付け、負は断る', () => {
    const base = { k: 'e', nm: '電圧', sym: '', name: '電圧', sub: '', unit: 'V', v: 5, ph: '' } as const,
      d = linDef({ ...base, min: 0, max: 10, step: 0.5, big: 1 }),
      f = formatter(d),
      r = resolve(d, valueList(d, 12), f, 0);
    expect([1, 0, -1, NaN].map((v) => accept(d, v))).toEqual([true, true, false, false]);
    expect(r).toEqual({ w: 0, why: '' });
    expect(previewText(r, 0, f)).toBe('→ 0 V');
  });
  it('min が負なら、負も受け付ける', () => {
    expect([1, 0, -20, -Infinity].map((v) => accept(at(-40), v))).toEqual([true, true, true, false]);
  });
  it('sign があれば、min によらずそれに従う', () => {
    expect([1, 0].map((v) => accept(at(0, 'pos'), v))).toEqual([true, false]);
    expect([0, -1].map((v) => accept(at(-40, 'nonneg'), v))).toEqual([true, false]);
    expect([0, -1].map((v) => accept(at(3, 'any'), v))).toEqual([true, true]);
  });
});

describe('並びを与える行（双2次フィルタ）', () => {
  const N: ParamDef = {
    k: 'n',
    nm: 'N',
    sym: '',
    name: 'インパルス長',
    sub: '',
    unit: '',
    min: 256,
    max: 32768,
    v: 1024,
    ph: '',
    pre: [
      [256, '256'],
      [4096, '4096'],
      [65536, '65536'],
    ],
    list: () => pow2List(8, 15),
    log: true,
    jump: 2,
    snap: true,
    format: { input: String, step: String, text: String },
  };
  const L = valueList(N, 12);

  it('関数の並び、snap、jump', () => {
    expect(L[0]).toBe(256);
    expect(L.at(-1)).toBe(32768);
    const f = formatter(N);
    expect(resolve(N, L, f, 3000)).toEqual({ w: 4096, why: '3000 は選べないため 4096 にしました。' });
    expect(resolve(N, L, f, 1e6).w).toBe(32768);
    expect(previewText(resolve(N, L, f, 3000), 3000, f)).toBe('→ 4096（3000 は選べないため 4096 にします）。');
    expect(stepValue(N, L, 1024, 1, false)).toBe(2048);
    expect(stepValue(N, L, 1024, 1, true)).toBe(4096);
    expect(stepValue(N, L, 16384, 1, true)).toBe(32768);
    expect(shiftIsBig(N)).toBe(true);
  });

  it('min〜max の外の並びは使わない（範囲を変えたとき）', () => {
    expect(valueList({ ...N, max: 3000 }, 12)).toEqual([256, 512, 1024, 2048]);
  });

  it('範囲外のプリセットは刻みを置かない。刻みは並びの番号の位置', () => {
    expect(presetPos(N, L)).toEqual([0, 4 / 7]);
  });

  it('fix で確定する値を差し替える（fc < fs/2）', () => {
    const FC: ParamDef = {
      ...N,
      k: 'fc',
      unit: 'Hz',
      min: 1,
      max: 24_000,
      list: [10, 100, 1000, 10_000, 20_000],
      snap: false,
      format: undefined,
      fix: (v) => (v >= 24_000 ? [20_000, 'fs/2 = 24 kHz 未満にするため 20 kHz にしました。'] : null),
    };
    const f = formatter(FC),
      LL = valueList(FC, 12);
    expect(resolve(FC, LL, f, 30_000)).toEqual({ w: 20_000, why: 'fs/2 = 24 kHz 未満にするため 20 kHz にしました。' });
    expect(previewText(resolve(FC, LL, f, 30_000), 30_000, f)).toBe(
      '→ 20 kHz（fs/2 = 24 kHz 未満にするため 20 kHz にします）。',
    );
    expect(resolve(FC, LL, f, 1500)).toEqual({ w: 1500, why: '' });
    expect(f.input(1500)).toBe('1.5 k');
    expect(f.text(1500)).toBe('1.5 kHz');
  });
});

describe('受動素子の行（固定の E192・E1）', () => {
  const T: ParamDef = { ...R1, k: 't', min: 1e-3, max: 1e9, v: 1234, series: 192, sig: 6 };
  const MN: ParamDef = { ...R1, k: 'min', min: 1e-3, max: 1e9, v: 10, series: 1 };

  it('E192 の隣の値、E1 は 10 倍ずつ', () => {
    const L = valueList(T, 12);
    expect(followsGroup(T)).toBe(false);
    expect(stepValue(T, L, 1234, 1, false)).toBe(1240);
    expect(formatter(T).input(1234)).toBe('1.234 k');
    expect(formatter(T).preview(1234.56)).toBe('1.23456 kΩ');
    const M = valueList(MN, 12);
    expect(M).toHaveLength(13);
    expect(stepValue(MN, M, 10, 1, false)).toBe(100);
  });
});

it('plain は有効桁を落として末尾の 0 を付けない', () => {
  expect(plain(0.1 + 0.2)).toBe('0.3');
});

describe('ドラッグの刻み', () => {
  it('1 つ動かす距離は並びの長さで決め、2〜14 px に収める', () => {
    expect(dragPx(8)).toBe(14);
    expect(dragPx(24)).toBe(10);
    expect(dragPx(60)).toBe(4);
    expect(dragPx(2001)).toBe(2);
    expect(dragPx(0)).toBe(14);
  });

  it('動かした距離で番号を進め、並びの端で止める', () => {
    expect(dragIndex(5, 0, 24)).toBe(5);
    expect(dragIndex(5, 10, 24)).toBe(6);
    expect(dragIndex(5, 14, 24)).toBe(6);
    expect(dragIndex(5, 15, 24)).toBe(7);
    expect(dragIndex(5, -26, 24)).toBe(2);
    expect(dragIndex(5, -1000, 24)).toBe(0);
    expect(dragIndex(5, 1000, 24)).toBe(23);
    /* 長い並び（2001 個）は 2 px で 1 つ */
    expect(dragIndex(1000, 100, 2001)).toBe(1050);
  });

  it('ドラッグとみなすのは 4 px を超えてから', () => {
    expect(DRAG_START).toBe(4);
  });
});
