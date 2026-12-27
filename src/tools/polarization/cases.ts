/** 例の一覧。景色のある 4 つと、偏光板を並べた 5 つ */
import type { PickItem } from '@lib/ui/pick-menu';
import { BEST_PITCH } from './optics';

export type SceneId = 'pond' | 'shop' | 'sky' | 'screen';
export type BenchId = 'two' | 'three' | 'lcd' | 'tape' | 'glass';
export type CaseId = SceneId | BenchId;

export interface El {
  /** 偏光板・1/4 波長板・テープ・液晶 */
  k: 'pol' | 'qwp' | 'tape' | 'lcd';
  /** 台の上の場所。光が入る面 */
  x: number;
  /** 透過軸・遅い軸の向き [度] */
  a: number;
  name: string;
}
/** 景色の円の場所。図の中心から右と上へのずれと半径で、図の高さを 1 とする */
export interface Lens {
  x: number;
  y: number;
  r: number;
}
export interface Case {
  name: string;
  /** 図の上の 1 文 */
  say: string;
  els: readonly El[];
  /** 角度のつまみで回す物の番号。いくつかを一緒に回す */
  turn: readonly number[];
  knob: string;
  range: readonly [number, number];
  /** 自動で往復する角度 [度]。後ろが見どころ */
  sweep: readonly [number, number];
  extra?: 'pitch' | 'volt' | 'layers' | 'eye';
}
export interface Scene extends Case {
  /** 消したい光（黄）と残る光（緑）の名前 */
  one: string;
  two: string;
  lens: Lens;
}

const P = (x: number, a: number, name = '偏光板'): El => ({ k: 'pol', x, a, name });
const HALF = [0, 180] as const;
const one = { els: [P(0, 0)], turn: [0], knob: '透過軸', range: HALF };

export const SCENES: Readonly<Record<SceneId, Scene>> = {
  pond: {
    ...one,
    name: '池の水面',
    say: '水面で反射した光は主に横に振動するので、透過軸を縦にすると消えます。',
    one: '反射した光',
    two: '水の中の光',
    sweep: [0, 90],
    extra: 'pitch',
    lens: { x: -0.035, y: -0.02, r: 0.335 },
  },
  shop: {
    ...one,
    name: 'ショーウィンドウ',
    say: '垂直なガラスで反射した光は主に縦に振動するので、透過軸を横にすると消えます。',
    one: '反射した光',
    two: '店の中の光',
    sweep: [90, 0],
    lens: { x: 0.115, y: 0.01, r: 0.35 },
  },
  sky: {
    ...one,
    name: '青空と雲',
    say: '透過軸を縦にすると青空だけが暗くなります。',
    one: '青空の光',
    two: '雲の光',
    sweep: [0, 90],
    lens: { x: -0.035, y: 0.03, r: 0.36 },
  },
  screen: {
    ...one,
    name: '液晶の画面',
    say: '透過軸が画面の光の振動と直角になると真っ黒に見えます。',
    one: '画面の光',
    two: 'キーボードの光',
    sweep: [45, 135],
    lens: { x: -0.16, y: 0.03, r: 0.31 },
  },
};
export const CASES: Readonly<Record<CaseId, Case>> = {
  ...SCENES,
  two: {
    name: '2 枚の偏光板',
    say: '2 枚の透過軸の角度の差で明るさが変わります。',
    els: [P(-1.7, 0), P(1.7, 90)],
    turn: [1],
    knob: '2 枚目の透過軸',
    range: HALF,
    sweep: [0, 90],
  },
  three: {
    name: '間に 3 枚目を入れる',
    say: '直交した 2 枚の間に斜めの 1 枚を入れると光が通ります。',
    els: [P(-2.6, 0), P(0, 45), P(2.6, 90)],
    turn: [1],
    knob: '間の透過軸',
    range: HALF,
    sweep: [0, 45],
  },
  lcd: {
    name: '液晶の 1 画素',
    say: '電圧で分子の向きを変え、光を通すか遮るかを決めます。',
    els: [P(-3, 0), { k: 'lcd', x: -1.3, a: 0, name: '液晶' }, P(2.9, 90)],
    turn: [2],
    knob: '2 枚目の透過軸',
    range: HALF,
    sweep: [90, 90],
    extra: 'volt',
  },
  tape: {
    name: '透明なテープ',
    say: 'テープを出た光は色ごとに振動のしかたが違い、2 枚目を通ると色が付きます。',
    els: [P(-2.8, 0), { k: 'tape', x: -0.2, a: 45, name: '透明なテープ' }, P(2.7, 90)],
    turn: [2],
    knob: '2 枚目の透過軸',
    range: HALF,
    sweep: [0, 90],
    extra: 'layers',
  },
  glass: {
    name: '3D 映画のめがね',
    say: '右目用の光は左目用のレンズで遮られ、めがねを傾けても変わりません。',
    els: [
      P(-3.35, 0, '映写機の偏光板'),
      { k: 'qwp', x: -1.75, a: 45, name: '映写機の 1/4 波長板' },
      { k: 'qwp', x: 1.25, a: 135, name: 'めがねの 1/4 波長板' },
      P(2.9, 0, 'めがねの偏光板'),
    ],
    turn: [2, 3],
    knob: 'めがねの傾き',
    range: [-45, 45],
    sweep: [-30, 30],
    extra: 'eye',
  },
};
export const IDS = Object.keys(CASES) as CaseId[];
export const ITEMS: readonly PickItem<CaseId>[] = IDS.map((v) => ({ v, name: CASES[v].name, note: '' }));
export const isScene = (id: CaseId): id is SceneId => id in SCENES;

/** 立体図と景色で共有する値 */
export interface State {
  id: CaseId;
  /** 回している偏光板の透過軸 [度] */
  ang: number;
  /** 水面を見下ろす角度 [度] */
  pitch: number;
  /** 液晶の電圧の強さ 0〜1 */
  lift: number;
  /** テープの枚数 */
  layers: number;
  /** めがねのレンズ。1 は右目用、-1 は左目用 */
  eye: number;
  /** 円の中で偏光板を通る割合。[消したい光, 残る光]。光がなければ null */
  pass: [number | null, number | null];
}
export const initial = (): State => ({
  id: 'pond',
  ang: 0,
  pitch: BEST_PITCH,
  lift: 0,
  layers: 3,
  eye: 1,
  pass: [null, null],
});
/** 図の上の 1 文。見下ろす角度が大きく外れると、反射は消えきらない */
export const sayOf = (s: State): string =>
  s.id === 'pond' && Math.abs(s.pitch - BEST_PITCH) > 9
    ? `見下ろす角度が ${BEST_PITCH}° から離れると、反射は消えきりません。`
    : CASES[s.id].say;
/** 割合の表示 */
export const pct = (v: number): string => `${Math.round(v * 100)} %`;
