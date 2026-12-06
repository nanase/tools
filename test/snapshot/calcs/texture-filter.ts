/**
 * texture-filter の計算の固定。drive（道の寸法・速さの変わり方・道の曲がり・木の並び・エンジンの回転数）・
 * filter（ミップマップの組・メモリの倍率・1 画素で読む数）・textures（道路と 2 種の木のテクスチャとそのミップマップ）を通す。
 * ミップマップの組は段ごとに要約し、段 0 は 256 角の全画素の違いをハッシュで見分ける。
 * 対象外: render・shader（WebGL）・client・params・steps・Theory・描画
 */
import {
  BIKE_RATIO,
  bend,
  CAM,
  curv,
  engineAt,
  LANE_X,
  ROAD_L,
  ROAD_W,
  speedStep,
  TREE_FAR,
  TREE_NEAR,
  TREE_PERIOD,
  TREES,
  treesAhead,
  V_MAX,
} from '../../../src/tools/texture-filter/drive';
import {
  type Filter,
  LEVEL_COLORS,
  maxReads,
  mipChain,
  mipMemory,
  NL,
  TS,
  usesMip,
} from '../../../src/tools/texture-filter/filter';
import { roadLevels, TREE_PX, treeLevels } from '../../../src/tools/texture-filter/textures';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/* drive */
scenes['drive/定数'] = () => ({ ROAD_W, ROAD_L, LANE_X, CAM, V_MAX, TREE_PERIOD, TREE_NEAR, TREE_FAR, BIKE_RATIO });
scenes['drive/speedStep'] = () => {
  const run = (v: number, acc: boolean, brk: boolean, n: number) => {
    for (let i = 0; i < n; i++) v = speedStep(v, acc, brk, 1 / 60);
    return v;
  };
  return {
    加速: [0, 10, 30, 55, 56].map((v) => run(v, true, false, 60)),
    ブレーキ: [0, 5, 30, 56].map((v) => run(v, false, true, 60)),
    離す: [0, 20].map((v) => run(v, false, false, 60)),
    両方: run(20, true, true, 60),
    長く加速: run(0, true, false, 6000),
    上限: speedStep(55.99, true, false, 100),
    下限: speedStep(0.01, false, true, 1),
    止まったまま: speedStep(0, false, true, 1),
  };
};
scenes['drive/curv と bend'] = () => ({
  curv: [0, 50, 100, 260, 500, 1000, 5000, -300].map(curv),
  bend: [
    [0.003, 0],
    [0.003, 50],
    [-0.003, 100],
    [0, 200],
    [0.0055, 260],
  ].map(([c, d]) => bend(c, d)),
});
scenes['drive/TREES'] = () => ({ 本数: TREES.length, 木: TREES });
scenes['drive/treesAhead'] = () => {
  const out: Record<string, unknown> = {};
  for (const [z, c] of [
    [0, 0],
    [0, 0.003],
    [137, -0.003],
    [299.9, 0.001],
    [300, 0],
    [1234.5, 0.002],
    [-50, 0],
  ] as [number, number][]) {
    const a = treesAhead(z, c);
    out[`z ${z} c ${c}`] = {
      本数: a.length,
      先頭: a.slice(0, 3),
      最後: a.slice(-2),
      遠い順: a.every((t, i) => i === 0 || a[i - 1].d >= t.d),
    };
  }
  return out;
};
scenes['drive/engineAt'] = () =>
  [0, 0.5, 2, 5, 8, 12, 16, 20, 25, 30, 35, 40, 45, 50, 56, 70].map((v) => [v, engineAt(v)]);

/* filter */
const f = (b: Filter['b'], m: Filter['m'], a: number): Filter => ({ b, m, a });
scenes['filter/設定の関数'] = () => {
  const fs: Filter[] = [
    f(0, 0, 1),
    f(0, 1, 1),
    f(1, 0, 1),
    f(1, 1, 1),
    f(2, 0, 1),
    f(2, 1, 1),
    f(3, 1, 4),
    f(3, 1, 16),
    f(3, 0, 2),
  ];
  return {
    TS,
    NL,
    LEVEL_COLORS,
    usesMip: fs.map(usesMip),
    maxReads: fs.map(maxReads),
    mipMemory: [0, 1, 2, 3, 9, 20].map((n) => mipMemory(n)),
    既定: mipMemory(),
  };
};
scenes['filter/mipChain 小さな絵'] = () => {
  const L0 = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) {
    L0[i * 4] = i * 16;
    L0[i * 4 + 1] = 255 - i * 16;
    L0[i * 4 + 2] = (i * 37) % 256;
    L0[i * 4 + 3] = i % 4 === 0 ? 0 : 255;
  }
  const a = mipChain(L0.slice(), 4, false),
    b = mipChain(L0.slice(), 4, true);
  return {
    段の数: [a.length, b.length],
    平均: a.map((l) => Array.from(l)),
    不透明度で重み付け: b.map((l) => Array.from(l)),
  };
};
scenes['filter/mipChain 境目'] = () => {
  const err = (fn: () => unknown) => {
    try {
      fn();
      return 'ok';
    } catch (e) {
      return (e as Error).message;
    }
  };
  const solid = new Uint8ClampedArray(2 * 2 * 4).fill(100);
  const clear = new Uint8ClampedArray(2 * 2 * 4);
  for (let i = 0; i < 4; i++) {
    clear[i * 4] = 200;
    clear[i * 4 + 1] = 100;
  }
  return {
    長さが違う: err(() => mipChain(new Uint8ClampedArray(10), 2)),
    二の累乗でない: err(() => mipChain(new Uint8ClampedArray(3 * 3 * 4), 3)),
    一画素: mipChain(new Uint8ClampedArray([1, 2, 3, 4]), 1).map((l) => Array.from(l)),
    すべて不透明: mipChain(solid, 2, true).map((l) => Array.from(l)),
    すべて透明: mipChain(clear, 2, true).map((l) => Array.from(l)),
    丸め: mipChain(new Uint8ClampedArray([0, 0, 0, 255, 1, 1, 1, 255, 1, 1, 1, 255, 1, 1, 1, 255]), 2).map((l) =>
      Array.from(l),
    ),
  };
};

/* textures */
const lv = (l: Uint8ClampedArray[]) => ({ 段の数: l.length, 大きさ: l.map((x) => x.length), 段: l });
scenes['textures/roadLevels'] = () => lv(roadLevels());
scenes['textures/roadLevels 先頭の段の画素'] = () => {
  const l = roadLevels()[0],
    px = (x: number, y: number) => Array.from(l.slice((y * TS + x) * 4, (y * TS + x) * 4 + 4));
  return {
    中央の線: px(128, 5),
    空き: px(128, 150),
    車線の外: px(40, 5),
    縁石赤: px(45, 3),
    縁石白: px(45, 40),
    草: px(2, 5),
    暗い草: px(2, 150),
    路面: px(100, 100),
  };
};
for (const k of [0, 1] as const)
  scenes[`textures/treeLevels ${k}`] = () => ({
    TREE_PX,
    ...lv(treeLevels(k)),
    角の画素: Array.from(treeLevels(k)[0].slice(0, 4)),
    中央: Array.from(treeLevels(k)[0].slice((26 * TREE_PX + 32) * 4, (26 * TREE_PX + 32) * 4 + 4)),
  });
scenes['textures/決まった乱数'] = () => {
  const a = roadLevels()[0],
    b = roadLevels()[0];
  return { 同じ: a.every((v, i) => v === b[i]) };
};

export default scenes;
