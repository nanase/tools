/**
 * handwriting の計算の固定。data（初期データの文字列）・model（縮小・平均・重み・近傍の 3 方式の学習と認識・主成分）。
 * 初期データ（数字 300 件）は読み込んで 3 方式を学習し、描いた絵に見立てた 16×16 の濃さで認識させる。
 * 対象外: how（説明の文言）・client（描画と入力）
 */
import { PRESET, PRESET_LABELS } from '../../../src/tools/handwriting/data';
import {
  BOX,
  D,
  decode,
  dist,
  dot,
  encode,
  K,
  Learner,
  MARGIN,
  type Method,
  N,
  normalize,
  pca2,
  project,
  rng,
  type Sample,
  unit,
  type Vec,
} from '../../../src/tools/handwriting/model';
import type { Scenes } from '../support';

const scenes: Scenes = {};
const METHODS: Method[] = ['mean', 'weight', 'knn'];

/** 太さのある斜めの線と円で描いた 24×24 の絵 */
function drawing(kind: 'line' | 'ring' | 'dot' | 'empty', w = 24, h = 24): Float32Array {
  const a = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (kind === 'line') a[y * w + x] = Math.abs(x - y * 0.5 - 4) < 1.5 ? 1 : 0;
      if (kind === 'ring') a[y * w + x] = Math.abs(Math.hypot(x - 11.5, y - 11.5) - 8) < 1.2 ? 0.8 : 0;
      if (kind === 'dot') a[y * w + x] = x === 5 && y === 7 ? 1 : 0;
    }
  return a;
}
const samples = (): Sample[] => decode(PRESET, PRESET_LABELS);
const loaded = (): Learner => {
  const L = new Learner();
  L.load('0123456789', samples());
  return L;
};
/** 初期データの k 番目の絵に小さな変形を加えたもの */
const probe = (k: number): Vec => {
  const v = samples()[k].v.slice(),
    r = rng(k);
  for (let i = 0; i < D; i++) v[i] = Math.max(0, v[i] + (r() - 0.5) * 0.1);
  return unit(v);
};

scenes['data/初期データ'] = () => ({
  labels: PRESET_LABELS.length,
  先頭: PRESET_LABELS.slice(0, 40),
  base64: PRESET.length,
  samples: samples().length,
  ラベル別: Object.fromEntries([...new Set(PRESET_LABELS)].map((l) => [l, samples().filter((s) => s.l === l).length])),
  先頭の絵: samples()[0].v,
  最後の絵: samples()[samples().length - 1].v,
});
scenes['model/定数'] = () => ({ N, D, BOX, K, MARGIN });
scenes['model/normalize'] = () => ({
  線: normalize(drawing('line'), 24, 24),
  円: normalize(drawing('ring'), 24, 24),
  点: normalize(drawing('dot'), 24, 24),
  空: normalize(drawing('empty'), 24, 24),
  しきい値を上げる: normalize(drawing('ring'), 24, 24, 0.9),
  横長: normalize(drawing('line', 40, 12), 40, 12),
});
scenes['model/unit・dot・dist'] = () => ({
  unit: [unit([3, 4]), unit([0, 0, 0]), unit(Float32Array.from([1, 1, 1, 1]))],
  dot: dot([1, 2, 3], [4, 5, 6]),
  dist: [dist([0, 0], [3, 4]), dist([1, 1], [1, 1])],
});
scenes['model/decode と encode'] = () => {
  const s = samples().slice(0, 3),
    b = encode(s.map((x) => x.v));
  return { encoded: b.length, 往復: decode(b, '012').map((x) => x.v) };
};
scenes['model/Learner 読み込み'] = () => {
  const L = loaded();
  return {
    labels: L.labels,
    n: [...L.n],
    dirty: L.dirty,
    S: L.S.length,
    W0: L.W.get('0'),
    W7: L.W.get('7'),
    sum0: L.sum.get('0'),
    mean3: L.mean('3'),
    'mean なし': L.mean('x'),
  };
};
scenes['model/Learner 認識'] = () => {
  const L = loaded(),
    out: Record<string, unknown> = {};
  for (const k of [0, 45, 100, 187, 250, 299]) {
    const x = probe(k);
    for (const m of METHODS) out[`${k} ${m}`] = L.scores(m, x).slice(0, 4);
  }
  out.near = L.near(probe(10)).map((o) => ({ l: o.s.l, d: o.d }));
  out.near3 = L.near(probe(10), 3).length;
  return out;
};
scenes['model/Learner 空と null'] = () => {
  const L = new Learner();
  const out: Record<string, unknown> = {};
  for (const m of METHODS) out[`空 ${m}`] = L.scores(m, probe(1));
  L.clear(['a', 'b']);
  for (const m of METHODS) out[`ラベルだけ ${m}`] = L.scores(m, probe(1));
  const full = loaded();
  for (const m of METHODS) out[`null ${m}`] = full.scores(m, null);
  out.addLabel = [L.addLabel('c'), L.addLabel('c'), L.addLabel('')];
  out.labels = L.labels;
  return out;
};
scenes['model/Learner 追加の学習'] = () => {
  const L = loaded(),
    x = unit(normalize(drawing('ring'), 24, 24) as Vec),
    before = L.scores('weight', x).slice(0, 3);
  L.teach(x, '〇');
  L.teach(x, '〇');
  const changed = L.perceptron(x, '0');
  return {
    before,
    labels: L.labels,
    dirty: L.dirty,
    perceptron: changed,
    knn: L.scores('knn', x),
    mean: L.scores('mean', x).slice(0, 3),
    weight: L.scores('weight', x).slice(0, 3),
    S: L.S.length,
    n: L.n.get('〇'),
  };
};
scenes['model/Learner スナップショット'] = () => {
  const L = loaded(),
    s = L.snapshot();
  L.teach(probe(3), '9');
  L.teach(probe(4), 'x');
  const after = { S: L.S.length, labels: L.labels.length, dirty: L.dirty };
  L.restore(s);
  return { after, restored: { S: L.S.length, labels: L.labels, dirty: L.dirty, n9: L.n.get('9') } };
};
scenes['model/pca2'] = () => {
  const vs = samples()
    .filter((_, i) => i % 6 === 0)
    .map((s) => s.v);
  const p = pca2(vs);
  return {
    mu: p?.mu,
    axis0: p?.axes[0],
    axis1: p?.axes[1],
    P: p?.P.slice(0, 12),
    project: p && [project(p, vs[0]), project(p, vs[7]), project(p, new Float32Array(D))],
    少ない: pca2(vs.slice(0, 2)),
  };
};
export default scenes;
