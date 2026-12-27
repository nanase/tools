/**
 * ステートマシンのページの場面の型と、場面の絵を組む補助。
 * 場面は状態・遷移・入力のボタン・絵（SVG）と、状態に入ったとき（enter）・入力のとき（event）・毎コマ（frame）の動きを持つ
 */
import type { Sfx } from './audio';

export type Group = 'town' | 'home' | 'ride';
export const GROUPS: readonly (readonly [Group, string])[] = [
  ['town', '街・駅'],
  ['home', '家'],
  ['ride', '乗り物・道具'],
];

/** 状態: id・名前（\n で改行）・状態遷移図の中の位置 */
export interface State {
  id: string;
  nm: string;
  x: number;
  y: number;
}
/** 遷移の条件: 入力（ev）か、状態に入ってからの時間（after [ms]） */
export type Cond = { ev: string; after?: undefined } | { after: number; ev?: undefined };
/**
 * 遷移の描き方。lb 矢印のラベル・b 曲げ（中点から法線の向きへ）・side ラベルを置く側（b が 0 のとき）・
 * la 自分へ戻る矢印の向き [°]・lx/ly ラベルのずらし・hide 矢印を描かない（as の矢印を光らせる）・change おつりを出す
 */
export interface Look {
  lb?: string;
  b?: number;
  side?: number;
  la?: number;
  lx?: number;
  ly?: number;
  hide?: 1;
  as?: number;
  change?: 1;
}
/** 遷移: [元, 条件, 先, 描き方] */
export type Tr = readonly [string, Cond, string, Look];
export interface Input {
  id: string;
  lb: string;
}

/** 場面の動きの値（場面を選び直すと空に戻す） */
export interface Anim {
  [k: string]: unknown;
}

/** 動きに渡すもの: 動きの値・今の状態に入った時刻 [ms]・前のコマからの時間 [ms]・音 */
export interface Kit {
  an: Anim;
  t0: number;
  dt: number;
  sfx: Sfx;
}

export interface Scene {
  id: string;
  g: Group;
  name: string;
  /** メニューの図柄（viewBox 0 0 32 32 の線） */
  ic: string;
  states: readonly State[];
  tr: readonly Tr[];
  /** 状態遷移図の viewBox */
  vb: string;
  evs: readonly Input[];
  /** 自動で押す入力と、その前に待つ時間 [ms]（輪にして繰り返す） */
  auto: readonly (readonly [string, number])[];
  /** 絵（viewBox 0 0 480 300） */
  svg: () => string;
  /** 絵だけの CSS（セレクタは .sc-<id> で始める）。場面を選ぶとページに入れる */
  css?: string;
  enter?: (s: string, t: Tr | null, k: Kit) => void;
  event?: (ev: string, t: Tr | null, k: Kit) => void;
  frame?: (svg: SVGSVGElement, s: string, now: number, k: Kit) => void;
}

/* ---------- 絵の補助 ---------- */
export const q = <T extends Element = SVGElement>(svg: ParentNode, s: string): T => {
  const el = svg.querySelector<T>(s);
  if (!el) throw new Error(`element not found: ${s}`);
  return el;
};
export const qa = <T extends Element = SVGElement>(svg: ParentNode, s: string): T[] => [...svg.querySelectorAll<T>(s)];
