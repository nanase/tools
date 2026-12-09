/**
 * shading の計算の固定。models（4 つの反射モデルの BRDF・半球の積分・表・反射率・ローブ）、
 * lobe（目盛りと断面の SVG の文字列）、material（色の変換とプリセット）、mesh（球と床の頂点・床の上の光の向き）。
 * 表は小さい標本数で作り、大きい表は 1 回だけ作る。
 * 対象外は render・shader・params・client（WebGL とシェーダと画面）
 */
import { METALS } from '../../../src/lib/gfx/brdf';
import { hexToLinear } from '../../../src/lib/gfx/color';
import { polarSvg, scaleOf } from '../../../src/tools/shading/lobe';
import { DEFAULT_HEX, linearToHex, PRESETS } from '../../../src/tools/shading/material';
import {
  FLOOR_CAM,
  FLOOR_TOP,
  FLOOR_Y,
  floorAt,
  floorIncidence,
  floorMesh,
  floorMirror,
  floorScreen,
  lightForFloor,
  SPHERE_CAM,
  STRIDE,
  sphereMesh,
} from '../../../src/tools/shading/mesh';
import {
  blinnExp,
  blinnSpec,
  brdf,
  buildLut,
  buildLuts,
  CLASSIC_KS,
  diffuseAlbedo,
  fmsAngular,
  fresnelAvg,
  fresnelMs,
  furnaceAvg,
  type LobeCfg,
  LUT_N,
  type LutSet,
  lobeIntegral,
  lobeValue,
  lobeValueAt,
  lutAt,
  lutRough,
  MIN_NOL,
  MIN_ROUGH,
  MODEL_NO,
  MODELS,
  type ModelId,
  makeShade,
  phongSpec,
  reflectance,
  type Shade,
  type ShadeInput,
  specular,
} from '../../../src/tools/shading/models';
import { type Scenes, str } from '../support';

const row = (...v: (number | string | boolean)[]) =>
  v.map((x) => (typeof x === 'number' ? Number(x.toPrecision(6)) : String(x))).join(' ');
const IDS: ModelId[] = ['lambert', 'phong', 'blinn', 'ggx'];

/** 小さい標本数の表（計算が軽い。読むだけなので組ごとに 1 回だけ作る） */
const smallMemo = new Map<string, LutSet>();
const smallLuts = (quarter: boolean, norm: boolean): LutSet => {
  const key = `${quarter}${norm}`;
  let L = smallMemo.get(key);
  if (!L) {
    L = {
      phong: buildLut('phong', quarter, norm, 12),
      blinn: buildLut('blinn', quarter, norm, 12),
      ggx: buildLut('ggx', quarter, norm, 12),
    };
    smallMemo.set(key, L);
  }
  return L;
};
/** 既定の標本数で作る表（読むだけ。重いので 1 回だけ作る） */
let big: LutSet | null = null;
const bigLuts = (): LutSet => {
  big ??= buildLuts(false, true);
  return big;
};
const INPUT: ShadeInput = {
  base: [0.77, 0.04, 0.03],
  metal: 0,
  f0: 0.04,
  rough: 0.35,
  norm: true,
  quarter: false,
  ms: false,
};
const shade = (o: Partial<ShadeInput> = {}): Shade => {
  const s = { ...INPUT, ...o };
  return makeShade(s, smallLuts(s.quarter, s.norm));
};
/** 表を除いた中身 */
const plain = (s: Shade) => {
  const { lut, ...r } = s;
  return { ...r, lutSize: lut.ggx.length };
};

const scenes: Scenes = {};

/* models */
scenes['models/定数'] = () => ({ MODELS, MODEL_NO, MIN_ROUGH, CLASSIC_KS, MIN_NOL, LUT_N });
scenes['models/粗さと指数'] = () => ({
  exp: [0.0025, 0.01, 0.05, 0.25, 0.5, 1, 1.5, 2].map(blinnExp),
  lutRough: [0, 1, 15, 31].map(lutRough),
});
scenes['models/makeShade'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, o] of Object.entries({
    正規化: {},
    正規化なし: { norm: false },
    '指数 1/4': { quarter: true },
    金属: { metal: 1, base: [1, 0.77, 0.34] as const },
    '粗さ 0': { rough: 0 },
    '粗さ 1': { rough: 1 },
  }))
    out[name] = plain(shade(o as Partial<ShadeInput>));
  return out;
};
scenes['models/拡散の色'] = () =>
  Object.fromEntries(
    IDS.map((id) => [id, [0, 0.5, 1].map((metal) => diffuseAlbedo(id, { base: [0.8, 0.4, 0.2], metal }))]),
  );
scenes['models/鏡面の式'] = () => ({
  phong: [
    [1, 1],
    [0.5, 0.8],
    [0, 0.5],
    [-0.2, 0.5],
    [0.9, 0],
  ].flatMap(([rov, nol]) => [
    phongSpec({ nP: 30, norm: true }, rov, nol),
    phongSpec({ nP: 30, norm: false }, rov, nol),
  ]),
  blinn: [
    [1, 1],
    [0.9, 0.8],
    [0.2, 0.5],
    [-0.3, 0.5],
    [0.9, 0],
  ].flatMap(([noh, nol]) => [
    blinnSpec({ nB: 120, norm: true }, noh, nol),
    blinnSpec({ nB: 120, norm: false }, noh, nol),
  ]),
});
scenes['models/多重散乱の式'] = () => ({
  avg: [0, 0.04, 0.5, 1].map(fresnelAvg),
  ms: [0.04, 0.5, 1].flatMap((f) => [0.3, 0.8, 0.999].map((e) => fresnelMs(f, e))),
  ang: [
    [0.5, 0.5, 0.8],
    [1, 0.3, 0.8],
    [0.2, 0.9, 1],
    [0.4, 0.4, 0.5],
  ].map(([a, b, c]) => fmsAngular(a, b, c)),
});
const DIRS: [string, [number, number, number], [number, number, number]][] = [
  ['垂直', [0, 0, 1], [0, 0, 1]],
  ['正反射', [0.5, 0, 0.866], [-0.5, 0, 0.866]],
  ['ずれ', [0.4, 0.1, 0.9165], [-0.2, 0.3, 0.9327]],
  ['低い光', [0.2, 0, 0.98], [-0.95, 0, 0.312]],
  ['低い視線', [0.97, 0, 0.243], [-0.5, 0.2, 0.84]],
  ['裏', [0.3, 0, 0.95], [0.2, 0, -0.98]],
];
scenes['models/BRDF'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, o] of Object.entries({
    正規化: {},
    正規化なし: { norm: false },
    '指数 1/4': { quarter: true },
    金属: { metal: 1, base: [1, 0.77, 0.34] as const, rough: 0.2 },
    多重散乱: { ms: true, rough: 0.8 },
  })) {
    const s = shade(o as Partial<ShadeInput>);
    out[name] = Object.fromEntries(
      IDS.map((id) => [
        id,
        DIRS.map(
          ([, V, L]) =>
            `${brdf(id, s, V, L)
              .map((x) => Number(x.toPrecision(5)))
              .join(',')}`,
        ),
      ]),
    );
  }
  out.dirs = DIRS.map(([n]) => n);
  return out;
};
scenes['models/鏡面だけ'] = () => {
  const s = shade({ ms: true, rough: 0.6 });
  return Object.fromEntries(IDS.map((id) => [id, DIRS.map(([, V, L]) => specular(id, s, V, L))]));
};
const CFGS: LobeCfg[] = [
  { a: 0.1225, nP: 12, nB: 50, norm: true },
  { a: 0.1225, nP: 12, nB: 50, norm: false },
  { a: 0.5, nP: 2, nB: 6, norm: true },
];
scenes['models/半球の積分'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['phong', 'blinn', 'ggx'] as const)
    CFGS.forEach((c, k) => {
      out[`${id} ${k}`] = [0, 0.2, 0.7, 1].map((mu) => lobeIntegral(id, c, mu, 64));
      out[`${id} ${k} 光を固定`] = [0.05, 0.7].map((mu) => lobeIntegral(id, c, mu, 64, true));
    });
  return out;
};
scenes['models/表を作る'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['phong', 'blinn', 'ggx'] as const) {
    out[id] = buildLut(id, false, true, 16);
    out[`${id} 1/4`] = buildLut(id, true, false, 16);
  }
  const L = bigLuts();
  out.size = [L.phong.length, L.blinn.length, L.ggx.length];
  out.big = [lutAt(L.ggx, 0.5, 0.5), lutAt(L.phong, 0.5, 0.5), lutAt(L.blinn, 0.5, 0.5)];
  const again = buildLuts(false, true, L);
  out.reuse = [again.ggx === L.ggx, again.phong === L.phong, again.phong.length];
  return out;
};
scenes['models/表を読む'] = () => {
  const t = bigLuts().ggx;
  return [
    [0.5, 0.5],
    [0, 0.05],
    [1, 1],
    [-0.5, 2],
    [0.016, 0.07],
    [0.99, 0.99],
    [0.3, 0.3],
  ].map(([mu, r]) => lutAt(t, mu, r));
};
scenes['models/反射率'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, o] of Object.entries({
    正規化: {},
    正規化なし: { norm: false },
    金属: { metal: 1, base: [1, 0.77, 0.34] as const, rough: 0.5 },
    多重散乱: { ms: true, rough: 0.9 },
  })) {
    const s = makeShade({ ...INPUT, ...(o as Partial<ShadeInput>) }, bigLuts());
    out[name] = Object.fromEntries(IDS.map((id) => [id, [0.05, 0.3, 0.7, 1].map((mu) => reflectance(id, s, mu))]));
  }
  return out;
};
scenes['models/炉のテスト'] = () => {
  const L = bigLuts();
  return Object.fromEntries(
    IDS.map((id) => [
      id,
      [0.05, 0.3, 0.7, 1].flatMap((r) => [furnaceAvg(id, L, r, false), furnaceAvg(id, L, r, true)]),
    ]),
  );
};
scenes['models/ローブ'] = () => {
  const s = shade({ rough: 0.3 });
  const psis = [-1.4, -0.7, -0.3, 0, 0.3, 0.52, 0.7, 1.4];
  return {
    value: Object.fromEntries(
      IDS.map((id) => [id, [0.2, 0.52, 1.2].map((ti) => psis.map((p) => lobeValue(id, s, ti, p)))]),
    ),
    at: IDS.map((id) => DIRS.map(([, V, L]) => lobeValueAt(id, s, L, V))),
  };
};

/* lobe */
scenes['lobe/目盛り'] = () => ({
  linear: [scaleOf(2, false).rings, scaleOf(0.37, false).rings],
  log: [scaleOf(50, true).rings, scaleOf(0.37, true).rings, scaleOf(1e-5, true).rings],
  map: [0, 0.5, 1, 2].map((f) => [scaleOf(2, false).map(f), scaleOf(50, true).map(f)]),
});
scenes['lobe/断面の図'] = () => {
  const s = shade({ rough: 0.4 });
  const one = (ids: ModelId[], t: number, log: boolean) => {
    const o = polarSvg(ids, s, t, log);
    return row(o.length, str(o));
  };
  return {
    all: one(IDS, 0.6, false),
    allLog: one(IDS, 0.6, true),
    ggx: one(['ggx'], 0.1, false),
    low: one(['phong', 'blinn'], 1.4, true),
    none: one([], 0.5, false),
  };
};

/* material */
scenes['material/色の変換'] = () => ({
  toLinear: ['#000000', '#ffffff', '#808080', '#c4372e', '#0a0b0c', '#ff0000', '#040404', '#0b0b0b'].map(hexToLinear),
  toHex: [
    [0, 0, 0],
    [1, 1, 1],
    [0.5, 0.5, 0.5],
    [0.001, 0.002, 0.003],
    [-0.5, 2, 0.2],
    [0.77, 0.04, 0.03],
  ].map((v) => linearToHex(v as [number, number, number])),
  back: PRESETS.map((p) => linearToHex(hexToLinear(p.hex)) === p.hex),
});
scenes['material/プリセット'] = () => ({ DEFAULT_HEX, PRESETS, METALS });

/* mesh */
scenes['mesh/球と床'] = () => ({
  STRIDE,
  SPHERE_CAM,
  FLOOR_CAM,
  FLOOR_Y,
  FLOOR_TOP,
  sphere: [1, 3, 8].map((d) => sphereMesh(d)),
  floor: [1, 4, 12].map((d) => floorMesh(d)),
});
scenes['mesh/頂点の中身'] = () => {
  const s = sphereMesh(3),
    f = floorMesh(2);
  return {
    n: [s.length / STRIDE, f.length / STRIDE],
    sphere0: Array.from(s.subarray(0, STRIDE)),
    sphereLast: Array.from(s.subarray(s.length - STRIDE)),
    floor0: Array.from(f.subarray(0, STRIDE)),
    floorLast: Array.from(f.subarray(f.length - STRIDE)),
  };
};
scenes['mesh/床の上の点'] = () => ({
  at: [
    [0, 0],
    [0, -0.9],
    [0.5, 0.2],
    [-1, -1],
    [0, 0.66],
    [0, 0.99],
    [0.3, 5],
  ].map(([u, v]) => floorAt(u, v)),
  screen: [
    [0, -1, -4],
    [1, -1, 0],
    [-2, -1, -10],
    [0, -1, 3],
  ].map((p) => floorScreen(p as [number, number, number])),
});
scenes['mesh/光の向きとハイライト'] = () => {
  const P: [number, number, number][] = [
    [0, -1, 0],
    [0.5, -1, -3],
    [-1, -1, -6],
  ];
  const out: Record<string, unknown> = {};
  for (const point of [false, true])
    for (const dist of [3, 8]) {
      const key = `${point ? '点' : '平行'} ${dist}`;
      const Ls = P.map((p) => lightForFloor(p, point, dist));
      out[key] = {
        L: Ls,
        mirror: Ls.map((l) => floorMirror(l, point, dist)),
        incidence: Ls.map((l) => floorIncidence(l, point, dist)),
      };
    }
  out.edge = [
    floorMirror([0, -0.5, 0.8], false, 5),
    floorMirror([0, 1, 0], true, 5),
    floorMirror([0, 0.5, 0.86], true, 0.5),
    floorIncidence([0, 1, 0], false, 5),
    floorIncidence([1, 0.001, 0], false, 5),
    floorIncidence([0, 0.2, -0.97], true, 5),
  ];
  return out;
};

export default scenes;
