/**
 * アンチエイリアスのページの場面。景色は 320 × 180 の座標で決める。
 * どの場面も top（一番手前の物の番号）・shade（その色）・prev（前のフレームでの位置）を持ち、
 * 手法（methods.ts）は点ごとにこれを呼んで画像を作る。場面の一覧と名前は data.ts
 */
import type { SceneKey } from './data';
import type { Scene } from './methods';
import { ball } from './scenes/ball';
import { city } from './scenes/city';
import { garden } from './scenes/garden';
import { kitchen } from './scenes/kitchen';
import { topo } from './scenes/topo';
import { tulips } from './scenes/tulips';
import { workshop } from './scenes/workshop';

const MAKE: Record<SceneKey, () => Scene<unknown>> = {
  hill: garden,
  tulips,
  map: city,
  topo,
  metal: kitchen,
  workshop,
  ball,
} as Record<SceneKey, () => Scene<unknown>>;
const made: Partial<Record<SceneKey, Scene<unknown>>> = {};
/** 場面。初めて使うときに 1 つずつ作る（絵の準備は init） */
export const scene = (k: SceneKey): Scene<unknown> => {
  made[k] ??= MAKE[k]();
  return made[k];
};
