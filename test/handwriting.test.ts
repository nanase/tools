import { describe, expect, it } from 'vitest';
import { PRESET, PRESET_LABELS } from '../src/tools/handwriting/data';
import {
  BOX,
  D,
  decode,
  dot,
  encode,
  K,
  Learner,
  N,
  normalize,
  pca2,
  project,
  unit,
} from '../src/tools/handwriting/model';

/** w × h の格子に長方形の墨を置く */
function rect(w: number, h: number, x0: number, y0: number, x1: number, y1: number): Float32Array {
  const a = new Float32Array(w * h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a[y * w + x] = 1;
  return a;
}
const S = decode(PRESET, PRESET_LABELS);
/** 初期データを半分に分け、前半で学習して後半を当てた正答率 */
function accuracy(m: 'mean' | 'weight' | 'knn'): number {
  /* 初期データは 0〜9 の順の繰り返しなので、10 件ずつの組で分ける */
  const train = S.filter((_, i) => Math.floor(i / 10) % 2 === 0),
    test = S.filter((_, i) => Math.floor(i / 10) % 2 === 1),
    L = new Learner();
  L.load('0123456789', train);
  return test.filter((s) => L.scores(m, s.v)[0]?.l === s.l).length / test.length;
}

describe('normalize', () => {
  it('墨がなければ null', () => {
    expect(normalize(new Float32Array(64 * 64), 64, 64)).toBeNull();
  });
  it('大きさと位置によらず同じ絵になる', () => {
    const a = normalize(rect(64, 64, 4, 4, 20, 36), 64, 64) as Float32Array,
      b = normalize(rect(128, 128, 70, 30, 102, 94), 128, 128) as Float32Array;
    /* 画素を配る位置の端数だけ違う */
    expect(dot(unit(a), unit(b))).toBeGreaterThan(0.99);
  });
  it('長い辺を BOX マスに合わせて中央に置く', () => {
    const v = normalize(rect(100, 100, 10, 10, 90, 90), 100, 100) as Float32Array,
      on = (x: number, y: number) => v[y * N + x] > 0.5;
    const lo = (N - BOX) / 2;
    expect(on(lo, lo) && on(lo + BOX - 1, lo + BOX - 1)).toBe(true);
    expect(on(lo - 1, N / 2) || on(N / 2, lo + BOX)).toBe(false);
  });
});

describe('初期データ', () => {
  it('数字ごとに 30 件', () => {
    expect(S).toHaveLength(300);
    for (const d of '0123456789') expect(S.filter((s) => s.l === d)).toHaveLength(30);
  });
  it('encode と decode で 4 ビットの精度で戻る', () => {
    const v = Float32Array.from({ length: D }, (_, i) => (i % 16) / 15),
      [back] = decode(encode([v]), '0');
    const u = unit(v);
    for (let i = 0; i < D; i++) expect(back.v[i]).toBeCloseTo(u[i], 5);
  });
  it('3 方式とも半分で学習して残りを当てられる', () => {
    expect(accuracy('mean')).toBeGreaterThan(0.75);
    expect(accuracy('weight')).toBeGreaterThan(0.85);
    expect(accuracy('knn')).toBeGreaterThan(0.85);
  });
});

describe('Learner', () => {
  it('空なら答えを出さない', () => {
    const L = new Learner();
    L.clear(['0', '1']);
    const x = S[0].v;
    expect(L.scores('mean', x)).toEqual([]);
    expect(L.scores('weight', x)).toEqual([]);
    expect(L.scores('knn', x)).toEqual([]);
  });
  it('1 件教えると 3 方式ともその文字を答える', () => {
    const L = new Learner();
    L.clear(['0', '1']);
    L.addLabel('あ');
    L.teach(S[3].v, 'あ');
    for (const m of ['mean', 'weight', 'knn'] as const) expect(L.scores(m, S[3].v)[0].l).toBe('あ');
    expect(L.dirty).toBe(true);
  });
  it('近傍は K 件の票で、同じ票なら近いほうが上', () => {
    const L = new Learner();
    L.load('0123456789', S);
    const sc = L.scores('knn', S[7].v);
    expect(sc.reduce((a, o) => a + o.s, 0)).toBe(K);
    expect(sc[0].l).toBe(S[7].l);
  });
  it('取り消しで学習の前に戻る', () => {
    const L = new Learner();
    L.load('0123456789', S);
    const snap = L.snapshot(),
      w = (L.W.get('3') as Float32Array).slice();
    L.teach(S[0].v, '3');
    L.addLabel('★');
    L.restore(snap);
    expect(L.labels).toHaveLength(10);
    expect(L.n.get('3')).toBe(30);
    expect(L.S).toHaveLength(300);
    expect(L.dirty).toBe(false);
    expect([...(L.W.get('3') as Float32Array)]).toEqual([...w]);
  });
});

describe('pca2', () => {
  it('3 件未満は null', () => {
    expect(pca2(S.slice(0, 2).map((s) => s.v))).toBeNull();
  });
  it('軸は長さ 1 で直交し、学習データの座標を返す', () => {
    const p = pca2(S.map((s) => s.v));
    if (!p) throw new Error('null');
    let a = 0,
      b = 0,
      ab = 0;
    for (let i = 0; i < D; i++) {
      a += p.axes[0][i] ** 2;
      b += p.axes[1][i] ** 2;
      ab += p.axes[0][i] * p.axes[1][i];
    }
    expect(a).toBeCloseTo(1, 5);
    expect(b).toBeCloseTo(1, 5);
    expect(ab).toBeCloseTo(0, 4);
    expect(project(p, S[5].v)[0]).toBeCloseTo(p.P[5][0], 5);
    /* 第 1 主成分のばらつきは第 2 以上 */
    const v1 = p.P.reduce((s, q) => s + q[0] ** 2, 0),
      v2 = p.P.reduce((s, q) => s + q[1] ** 2, 0);
    expect(v1).toBeGreaterThanOrEqual(v2);
  });
});
