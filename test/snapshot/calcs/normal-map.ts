/**
 * normal-map の計算の固定。heights（16 種の模様の高さ・法線マップへの変換）・materials（高さからの色と粗さ・画像の取り込み）・
 * render（カメラ・投影・光の位置の拾い出し）・view（拡大と方位）・steps（しくみの工程の文言）を通す。
 * 模様の画素数は 40、画像は 16 角に下げる。
 * 対象外: PlateRenderer（WebGL）・shader・how・client・pattern-worker・params・描画
 */
import {
  type Computed,
  encodeNormal,
  fbm,
  HR,
  heightMap,
  normalize,
  normalMap,
  PATS,
  RELIEF,
} from '../../../src/tools/normal-map/heights';
import { imagePattern, MATS, matAt, materialMap } from '../../../src/tools/normal-map/materials';
import { AZ, camera, fitCamera, LIGHT_Y, pickLight, project, type Vec3 } from '../../../src/tools/normal-map/render';
import { STEPS } from '../../../src/tools/normal-map/steps';
import { applyView, HOME, isHome, wrapAz, ZOOM_MAX, zoomAt } from '../../../src/tools/normal-map/view';
import type { Scenes } from '../support';

const scenes: Scenes = {};
const R = 40;
/** 丸め誤差で 1e-6 に届かない高さは 0 にする */
const calm = (h: Float32Array): Float32Array => h.map((v) => (v < 1e-6 ? 0 : v));
const COMPUTED = PATS.map(([id]) => id).filter((id): id is Computed => id !== 'text' && id !== 'image');

/* heights */
scenes['heights/定数と PATS'] = () => ({ HR, RELIEF, PATS });
scenes['heights/fbm'] = () => ({
  段数: [1, 2, 4, 6].map((o) => fbm(0.37, -1.2, o)),
  位置: [
    [0, 0],
    [1, 1],
    [-3.7, 2.2],
    [10.5, -4.4],
  ].map(([x, z]) => fbm(x, z, 3)),
});
scenes['heights/normalize'] = () => ({
  ふつう: normalize(new Float32Array([2, 4, 3, 8])),
  全部同じ: normalize(new Float32Array([5, 5, 5])),
  負: normalize(new Float32Array([-1, 0, -3])),
  空: normalize(new Float32Array(0)),
});
scenes['heights/encodeNormal'] = () =>
  [
    [0, 0],
    [1, 0],
    [0, -1],
    [3, 4],
    [-100, 100],
  ].map(([a, b]) => encodeNormal(a, b));
for (const id of COMPUTED) {
  scenes[`heights/heightMap と normalMap ${id}`] = () => {
    const h = heightMap(id, R);
    return { h: calm(h), 法線: normalMap(h, R), 浅い: normalMap(h, R, RELIEF / 4), 深い: normalMap(h, R, RELIEF * 4) };
  };
}
scenes['heights/heightMap 解像度の違い'] = () => ({
  r16: heightMap('brick', 16),
  r24: heightMap('wood', 24),
  r1: heightMap('rivet', 1),
});
scenes['heights/normalMap 平ら'] = () => normalMap(new Float32Array(16), 4);

/* materials */
scenes['materials/MATS'] = () =>
  Object.fromEntries(
    Object.entries(MATS).map(([id, m]) => [
      id,
      { vary: m.vary, stops: m.stops.map(([h, c, r]) => `${h} ${c.join(',')} ${r}`) },
    ]),
  );
scenes['materials/matAt'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['brick', 'wood', 'rock'] as const)
    out[id] = [-0.5, 0, 0.2, 0.5, 0.8, 1, 1.5].map((h) => matAt(MATS[id], h));
  return out;
};
for (const id of COMPUTED) scenes[`materials/materialMap ${id}`] = () => materialMap(id, heightMap(id, R), R);
scenes['materials/materialMap 文字'] = () => materialMap('text', heightMap('crater', 16), 16);
scenes['materials/imagePattern'] = () => {
  const px = new Uint8Array(16 * 16 * 4);
  for (let k = 0; k < 256; k++) {
    const x = k % 16,
      y = (k / 16) | 0;
    px[k * 4] = x * 16;
    px[k * 4 + 1] = y * 16;
    px[k * 4 + 2] = (x * y) % 256;
    px[k * 4 + 3] = 255;
  }
  const a = imagePattern(px, false, 16),
    b = imagePattern(px, true, 16),
    c = imagePattern(new Uint8ClampedArray(px), false, 16);
  return {
    明るいほど高い: a,
    暗いほど高い: b,
    型違い: { 同じ高さ: a.h.every((v, i) => v === c.h[i]) },
    全部黒: imagePattern(new Uint8Array(16 * 16 * 4), false, 16).h,
  };
};

/* render */
const vec = (v: Vec3): Vec3 => v;
scenes['render/camera'] = () => ({
  既定: camera(30, 4),
  方位: [-90, 0, AZ, 90, 180].map((az) => camera(25, 5, az)),
  仰角の上限: camera(120, 4),
  真上近く: camera(89.3, 4),
  定数: { AZ, LIGHT_Y },
});
scenes['render/project'] = () => {
  const c = camera(30, 4);
  return [
    [0, 0, 0],
    [1, 0, 1],
    [-1, 0.08, -1],
    [0, 1, 0],
  ].map((p) => project(c, vec(p as Vec3)));
};
scenes['render/fitCamera'] = () => ({
  横長: fitCamera(30, 1.6),
  縦長: fitCamera(30, 0.6),
  低い視点: fitCamera(8, 1.6, -40),
  余白: fitCamera(45, 1, 20, 0.7),
  真上: fitCamera(89, 1.2),
});
scenes['render/pickLight'] = () => {
  const c = fitCamera(35, 1.5);
  return {
    中央: pickLight(c, 0, 0, 1.5),
    隅: [
      [-1, -1],
      [1, 1],
      [0.5, -0.5],
      [-0.9, 0.3],
    ].map(([x, y]) => pickLight(c, x, y, 1.5)),
    空の方: pickLight(c, 0, 5, 1.5),
    水平: pickLight(camera(0, 4), 0, 0, 1),
  };
};

/* view */
scenes['view/定数と isHome'] = () => ({
  ZOOM_MAX,
  HOME,
  isHome: [HOME, { z: 2, cx: 0, cy: 0, az: AZ }, { z: 1, cx: 0.3, cy: 0, az: AZ }, { z: 1, cx: 0, cy: 0, az: 40 }].map(
    isHome,
  ),
});
scenes['view/zoomAt'] = () => {
  const v1 = zoomAt(HOME, 0.4, -0.2, 2, 1.5),
    v2 = zoomAt(v1, -0.8, 0.9, 2, 1.5),
    v3 = zoomAt(v2, 0, 0, 100, 1.5);
  const back = zoomAt(v3, 0.1, 0.1, 0.001, 1.5);
  return { v1, v2, 上限: v3, 戻す: back, 縦横比: zoomAt(HOME, 1.4, 0, 4, 2.2) };
};
scenes['view/applyView'] = () => {
  const base = fitCamera(30, 1.5),
    v = zoomAt(HOME, 0.4, -0.2, 3, 1.5);
  return { 拡大なし: applyView(base, HOME), 拡大: applyView(base, v), 方位だけ: applyView(base, { ...HOME, az: 90 }) };
};
scenes['view/wrapAz'] = () => [-540, -181, -180, -90, 0, 179, 180, 181, 360, 725].map(wrapAz);

/* steps */
scenes['steps/STEPS'] = () => STEPS;

export default scenes;
