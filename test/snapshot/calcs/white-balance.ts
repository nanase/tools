/**
 * white-balance の計算の固定。spectrum（光と物の分光・カメラの感度・色の変換・色温度）・wb（光と設定の選択肢・色温度のバー・色の名前）・
 * scene（場面の画素の表・光を当てて写す・現像・白の推定）・scenes（12 の場面）・steps（しくみの文言）。
 * 場面は 32×20 画素の小さな表にして、光は 1 つか 2 つを当てる。how・icons・params（描画と設定）・client は対象外
 */

import { readFileSync } from 'node:fs';
import { XYZ_TO_SRGB } from '../../../src/lib/gfx/color';
import {
  brightest,
  DW,
  develop,
  gainsFrom,
  grain,
  HV,
  hash,
  inEl,
  inQuad,
  LD,
  lift,
  matOf,
  meanRaw,
  type Out,
  rawAt,
  sceneData,
  shoot,
  sph,
  tintGain,
  whAt,
} from '../../../src/tools/white-balance/scene';
import { SCENES } from '../../../src/tools/white-balance/scenes/index';
import { setPhotoSource } from '../../../src/tools/white-balance/scenes/surface';
import {
  arr,
  CAM,
  CAMM,
  CHART,
  CHART_RGB,
  cctOf,
  cctSpec,
  D65,
  daylight,
  dot,
  dot3,
  enc,
  FLUOR,
  flat,
  inv,
  KX,
  LAM,
  LEDW,
  LEDWARM,
  lab,
  labOfLin,
  mm,
  mv,
  NM,
  normY,
  ONE,
  planck,
  rawOf,
  SRGB_TO_XYZ,
  smoothFit,
  type Vec3,
  WD65,
  XB,
  xyzOf,
  YB,
  ZB,
} from '../../../src/tools/white-balance/spectrum';
import { STEPS } from '../../../src/tools/white-balance/steps';
import {
  castName,
  fmtK,
  LIGHTS,
  lightName,
  lightSpec,
  nearestT,
  PRESET,
  posOf,
  TMAX,
  TMIN,
  tempAt,
  WB_MENU,
  wbName,
} from '../../../src/tools/white-balance/wb';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/* 写真から作る場面は、public の写真を読んでから使う */
setPhotoSource(
  async (id) => new Uint8Array(readFileSync(new URL(`../../../public/white-balance/${id}.jpg`, import.meta.url))),
);
await Promise.all(SCENES.map((s) => s.load?.()));

/* spectrum */
scenes['spectrum/波長と基本の関数'] = () => ({
  LAM: LAM,
  arr: arr((l, i) => l + i),
  flat: flat(0.5),
  ONE: ONE,
  dot: dot(
    arr((l) => l),
    flat(2),
  ),
  dot3: dot3(ONE, ONE, flat(3)),
});
scenes['spectrum/等色関数とカメラの感度'] = () => ({ XB, YB, ZB, CAM, KX });
scenes['spectrum/光'] = () => ({
  planck: [1900, 6500].map((T) => planck(T)),
  daylight: [4000, 7500].map((T) => daylight(T)),
  cctSpec: [3500, 4500, 9000].map((T) => cctSpec(T)),
  FLUOR,
  LEDW,
  LEDWARM,
  D65,
  normY: normY(flat(3)),
});
scenes['spectrum/行列と逆行列'] = () => ({
  mv: mv(
    [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 10],
    ],
    [1, 0, -1],
  ),
  mm: mm(
    [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 10],
    ],
    [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, 2],
    ],
  ),
  inv: inv([
    [2, 1, 0],
    [1, 3, 1],
    [0, 1, 4],
  ]),
  inv4: inv([
    [4, 1, 0, 2],
    [1, 3, 1, 0],
    [0, 1, 5, 1],
    [2, 0, 1, 6],
  ]),
  sRGB行列の積: mm(XYZ_TO_SRGB, SRGB_TO_XYZ),
});
scenes['spectrum/色見本と分光の推定'] = () => ({
  CHART_RGB,
  見本の分光: [0, 12, 18, 23].map((i) => CHART[i]),
  smoothFit: [
    [0, 0, 0],
    [255, 0, 0],
    [30, 200, 90],
  ].map((c) => smoothFit(c as Vec3)),
});
scenes['spectrum/カメラの行列'] = () => ({
  WD65,
  CAMM,
  NM,
  XYZ: xyzOf(ONE, D65),
  白のRAW: [D65, planck(2700), FLUOR, LEDW].map((E) => rawOf(ONE, E)),
});
scenes['spectrum/enc と Lab と色温度'] = () => ({
  enc: [-1, 0, 0.001, 0.0031308, 0.01, 0.18, 0.5, 0.9, 1, 2].map(enc),
  lab: [
    [0.95047, 1, 1.08883],
    [0, 0, 0],
    [0.4, 0.2, 0.05],
  ].map((x) => lab(x as Vec3)),
  labOfLin: [
    [1, 1, 1],
    [1, 0.1, 0.1],
    [-0.2, 0.5, 1.5],
    [0.2, 0.4, 0.1],
  ].map((x) => labOfLin(x as Vec3)),
  cctOf: [planck(2700), planck(1900), daylight(5500), daylight(6500), daylight(7500), FLUOR, LEDW, LEDWARM].map(cctOf),
});

/* wb */
scenes['wb/光と設定の表'] = () => ({
  LIGHTS: LIGHTS.map((l) => [l[0], l[1]]),
  WB_MENU,
  PRESET,
  lightName: ['candle', 'fl', 'x'].map(lightName),
  wbName: (['auto', 'pick', 'temp'] as const).map(wbName),
  TMIN,
  TMAX,
});
scenes['wb/lightSpec'] = () =>
  Object.fromEntries(
    LIGHTS.map((l) => [
      l[0],
      {
        白: rawOf(ONE, lightSpec(l[0])),
        同じ実体: Object.is(lightSpec(l[0]), lightSpec(l[0])),
        面積: dot(lightSpec(l[0]), ONE),
      },
    ]),
  );
scenes['wb/色温度の帯'] = () => ({
  posOf: [1800, 2700, 5000, 6500, 12000].map(posOf),
  tempAt: [0, 0.1, 0.25, 0.5, 0.75, 1].map(tempAt),
  往復: [2000, 4000, 8000].map((T) => tempAt(posOf(T))),
});
scenes['wb/nearestT と fmtK'] = () => ({
  nearestT: LIGHTS.map((l) => [l[0], nearestT(rawOf(ONE, lightSpec(l[0])))]),
  端: [nearestT([1, 1, 1000]), nearestT([1000, 1, 1]), nearestT([1, 1, 1])],
  fmtK: [1800, 2725, 2724, 5200, 6499, 12000, 1234567].map(fmtK),
});
scenes['wb/castName'] = () => ({
  白: castName([1, 1, 1]),
  黒に近い: castName([0, 0, 0]),
  色々: [
    [1, 0.5, 0.2],
    [1, 0.9, 0.4],
    [0.9, 1, 0.5],
    [0.5, 1, 0.5],
    [0.4, 0.8, 1],
    [0.5, 0.3, 1],
    [1, 0.3, 0.6],
    [0.2, 0.2, 1],
    [1, 0.95, 0.95],
    [1, 0, 0],
  ].map((c) => castName(c as Vec3)),
});
scenes['steps/しくみの文言'] = () => STEPS;

/* scene */
scenes['scene/形の補助'] = () => {
  const hit = (cx: number, cy: number): Out & { 中: boolean } => {
    const o: Out = { id: 0, sh: 0, sp: 0 };
    const 中 = sph(o, cx, cy, 50, 50, 30, 20, 3);
    return { ...o, 中 };
  };
  return {
    LD,
    HV,
    DW,
    sph: [
      [50, 50],
      [40, 40],
      [60, 45],
      [75, 50],
      [80, 50],
      [30, 40],
      [45, 55],
    ].map(([x, y]) => hit(x, y)),
    inEl: [
      [0, 0],
      [9, 0],
      [10, 0],
      [7, 7],
      [8, 8],
    ].map(([x, y]) => inEl(x, y, 0, 0, 10, 10)),
    inQuad: [
      [5, 5],
      [0, 0],
      [11, 5],
      [-1, 5],
      [5, 11],
    ].map(([x, y]) =>
      inQuad(x, y, [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ]),
    ),
    grain: [
      [0, 0],
      [100, 50],
      [400, 300],
    ].map(([x, y]) => grain(x, y)),
    hash: [
      [0, 0],
      [1, 2],
      [3.5, 7.25],
      [100, 100],
    ].map(([a, b]) => hash(a, b)),
  };
};
scenes['scene/matOf 材質の分光'] = () => ({
  数値: matOf(0.5),
  色: matOf([200, 120, 60]),
  関数: matOf((l) => (l - 380) / 400),
  関数の上下限: matOf((l) => (l < 500 ? -1 : 2)),
  配列: matOf(arr((l) => l / 1000)),
});
scenes['scene/tintGain と gainsFrom'] = () => ({
  tint: [-30, -10, 0, 10, 16, 30].map(tintGain),
  gains: [
    [1, 1, 1],
    [0.4, 1, 2],
    [2, 1.5, 0.5],
  ].map(gainsFrom),
});

const W = 32,
  H = 20;
const two = ['cloud', 'bulb'];
for (const S of SCENES) {
  scenes[`scenes/${S.id}`] = () => {
    const d = sceneData(S, W, H),
      both = !!S.w,
      lights = S.lights ?? two,
      E0 = lightSpec((lights[0] as 'cloud') ?? 'cloud'),
      E1 = lightSpec((lights[1] as 'bulb') ?? 'bulb'),
      shot = both ? shoot(d, E0, E1, 0.8) : shoot(d, lightSpec('bulb')),
      out = new Uint8ClampedArray(W * H * 4),
      g = gainsFrom(meanRaw(shot)),
      pk = S.pick;
    develop(out, shot, g, 0);
    const out2 = new Uint8ClampedArray(W * H * 4);
    develop(out2, shot, null, 8);
    return {
      id: S.id,
      name: S.name,
      pick: S.pick,
      refs: S.refs,
      ...(S.lights ? { lights: S.lights } : {}),
      材質: Object.keys(S.mats).join(' '),
      ...(S.emit ? { 光る: S.emit } : {}),
      二つの光: both,
      ID: d.ID,
      SH: d.SH,
      鏡面: d.SP.reduce((a, b) => a + b, 0),
      ...(both ? { W0: d.W0, W1: d.W1 } : {}),
      raw: shot.raw,
      ...(both ? { wh: shot.wh } : {}),
      expo: shot.expo,
      平均RAW: meanRaw(shot),
      最も明るい: brightest(shot, W),
      スポイト: rawAt(shot, W, H, (pk[0] * W) / DW, (pk[1] * H) / 500),
      スポイトの光: whAt(shot, W, (pk[0] * W) / DW, (pk[1] * H) / 500),
      現像: out,
      光に合わせた現像: out2,
    };
  };
}
scenes['scene/lift'] = () => {
  const S = SCENES[0],
    L = lift(S, 40);
  const o1: Out = { id: 0, sh: 0, sp: 0 },
    o2: Out = { id: 0, sh: 0, sp: 0 },
    M = Object.fromEntries(Object.keys(S.mats).map((m, i) => [m, i]));
  S.f(o1, 300, 440, M);
  L.f(o2, 300, 400, M);
  return { pick: L.pick, 元のpick: S.pick, refs: L.refs, 一致: o1.id === o2.id && o1.sh === o2.sh, o1, o2 };
};

export default scenes;
