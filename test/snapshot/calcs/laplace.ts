/**
 * laplace の計算の固定。math（s 平面の点が表す波・伝達関数・インパルス応答・面積・吸着）と chapters（章の目次と HTML）。
 * 章の HTML は長さとハッシュと節の並びで固定する。client・style（描画）は対象外
 */
import { chaptersHtml, REFS, TOC } from '../../../src/tools/laplace/chapters';
import { areaAll, areaCum, C, type Cx, gain, H, h, RANGE, reWave, snap } from '../../../src/tools/laplace/math';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};

/** 代表の点 s: 減衰・持続・増大・実軸の上・原点・負の虚部 */
const POINTS: [string, Cx][] = [
  ['減衰振動', [-0.4, 6.28]],
  ['持続振動', [0, 6.28]],
  ['増大振動', [0.3, 6.28]],
  ['実軸の上', [-0.8, 0]],
  ['原点', [0, 0]],
  ['負の虚部', [-0.3, -3]],
];

scenes['C/複素数の演算'] = () => ({
  sub: C.sub([3, 4], [1, -2]),
  mul: C.mul([1, 2], [3, -1]),
  div: C.div([1, 2], [3, -1]),
  abs: [C.abs([3, 4]), C.abs([0, 0]), C.abs([-1, 0])],
});
scenes['math/定数と gain'] = () => ({ RANGE, gain: POINTS.map(([n, s]) => [n, gain(s)]) });
scenes['math/reWave'] = () =>
  Object.fromEntries(POINTS.map(([n, s]) => [n, Array.from({ length: 12 }, (_, i) => reWave(s, i * 0.1))]));
scenes['math/H 伝達関数'] = () => {
  const xs: Cx[] = [
    [0, 0.5],
    [0, 3],
    [0, 6.3],
    [0, 10],
    [-1, 6],
    [1, -4],
  ];
  const out: Record<string, unknown> = {};
  for (const [n, s] of POINTS) out[n] = xs.map((x) => H(s, x));
  out['極の実部を 差し替え'] = xs.map((x) => H([-0.4, 6.28], x, -1.5));
  return out;
};
scenes['math/h インパルス応答'] = () =>
  Object.fromEntries(POINTS.map(([n, s]) => [n, [0, 0.1, 0.3, 0.7, 1, 2, 4, 10].map((t) => h(s, t))]));
scenes['math/areaCum 面積の累積'] = () => ({
  減衰: areaCum([-0.3, 6.28], 10, 100),
  持続: areaCum([0, 6.28], 10, 100),
  増大: areaCum([0.2, 6.28], 10, 100),
  重根: areaCum([-0.8, 0], 5, 20),
  n1: areaCum([-1, 3], 2, 1),
});
scenes['math/areaAll 全体の面積'] = () => Object.fromEntries(POINTS.map(([n, s]) => [n, areaAll(s)]));
scenes['math/snap 吸着と範囲'] = () =>
  [
    [0.03, 0.2],
    [0.07, 0.3],
    [-0.4, 6.283],
    [5, 50],
    [-5, -50],
    [-1.994, -9.81],
    [1.2345, 3.456],
    [-0.04, -0.1],
  ].map(([a, b]) => snap(a, b));

scenes['chapters/目次'] = () => TOC;
scenes['chapters/章の HTML'] = () => {
  const html = chaptersHtml();
  return {
    本体: str(html),
    章の番号: [...html.matchAll(/<section class="ch" id="(q\d)"/g)].map((m) => m[1]),
    見出しの数: (html.match(/<h[23]/g) ?? []).length,
    /* 出典の一覧はページが Panel と Refs で描くので、REFS から数える */
    参考文献: REFS.filter(([, s]) => s.includes('Oppenheim')).length,
    出典: str(REFS.map(([f, s]) => `${f} ${s}`).join('\n')),
    二回目も同じ: chaptersHtml() === html,
  };
};

export default scenes;
