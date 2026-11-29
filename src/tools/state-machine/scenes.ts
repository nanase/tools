/** ステートマシンのページの場面（13）。並びはメニューの並び */
import type { Scene, Tr } from './kit';
import { HOME } from './scenes-home';
import { RIDE } from './scenes-ride';
import { TOWN } from './scenes-town';

export { GROUPS } from './kit';
export const SCENES: readonly Scene[] = [...TOWN, ...HOME, ...RIDE];
export const SCENE: Readonly<Record<string, Scene>> = Object.fromEntries(SCENES.map((s) => [s.id, s]));
export const DEF_ID = 'xwalk';

/** 今の状態 s で入力 ev を受けたときの遷移の番号（受け付けない入力は −1） */
export const onInput = (sc: Scene, s: string, ev: string): number =>
  sc.tr.findIndex((t) => t[0] === s && t[1].ev === ev);
/** 今の状態 s から時間で移る遷移の番号（なければ −1） */
export const onTime = (sc: Scene, s: string): number => sc.tr.findIndex((t) => t[0] === s && t[1].after != null);
/** 状態遷移図で光らせる矢印の番号（描かない遷移は代わりの矢印） */
export const shownEdge = (sc: Scene, k: number): number => {
  const t: Tr = sc.tr[k];
  return t[3].as ?? k;
};
export const stateName = (sc: Scene, s: string): string =>
  (sc.states.find((x) => x.id === s)?.nm ?? '').replace(/\n/g, '');
