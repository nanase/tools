/**
 * state-machine の計算の固定。scenes（場面の定義と遷移の引き方）・diagram（状態遷移図の SVG と時間の輪）・view（HTML の部品）。
 * 場面の絵（svg()）は組み立てた SVG の文字を、小数を丸めて長さとハッシュで固定する。
 * lightDiagram（DOM）・client・audio（Web Audio）・場面の動き（enter・event・frame は DOM の要素を動かす）は対象外
 */
import { diagramSvg, R, ringPath } from '../../../src/tools/state-machine/diagram';
import { GROUPS } from '../../../src/tools/state-machine/kit';
import { DEF_ID, onInput, onTime, SCENE, SCENES, shownEdge, stateName } from '../../../src/tools/state-machine/scenes';
import {
  evButtons,
  icon,
  LONGEST_EVENT,
  LONGEST_STATE,
  menuHtml,
  pickerFace,
  sceneSvg,
} from '../../../src/tools/state-machine/view';
import { roundNums, type Scenes, str } from '../support';

const scenes: Scenes = {};

scenes['scenes/場面の一覧'] = () => ({
  DEF_ID,
  GROUPS,
  ids: SCENES.map((s) => s.id),
  辞書の鍵: Object.keys(SCENE),
});

/* 場面ごとの定義: 状態・遷移・入力・自動操作。1 行ずつの JSON にして大きさを抑える */
const line = (v: unknown): string => JSON.stringify(v);
for (const sc of SCENES) {
  scenes[`scenes/${sc.id} の定義`] = () => ({
    head: { g: sc.g, name: sc.name, vb: sc.vb, ic: str(sc.ic) },
    states: sc.states.map(line),
    tr: sc.tr.map(line),
    evs: line(sc.evs),
    auto: line(sc.auto),
    動き: [sc.enter, sc.event, sc.frame].map((f) => typeof f).join(' '),
    css: sc.css === undefined ? null : str(roundNums(sc.css)),
  });
}

/* 遷移の引き方: 全部の状態に、全部の入力を与えたときの番号 */
scenes['scenes/onInput 全部の組'] = () =>
  Object.fromEntries(
    SCENES.map((sc) => [
      sc.id,
      sc.states.map(
        (s) =>
          `${s.id} ${stateName(sc, s.id)}: 入力 [${sc.evs.map((e) => onInput(sc, s.id, e.id)).join(' ')}] 時間 ${onTime(sc, s.id)}`,
      ),
    ]),
  );
scenes['scenes/onInput 存在しない入力と状態'] = () => {
  const sc = SCENE[DEF_ID];
  return {
    入力: onInput(sc, sc.states[0].id, 'nothing'),
    状態: onInput(sc, 'zz', sc.evs[0].id),
    時間: onTime(sc, 'zz'),
    名前: stateName(sc, 'zz'),
  };
};
scenes['scenes/shownEdge'] = () =>
  Object.fromEntries(SCENES.map((sc) => [sc.id, sc.tr.map((_, k) => shownEdge(sc, k))]));

/* 場面の絵 */
scenes['scenes/svg 場面の絵'] = () => Object.fromEntries(SCENES.map((sc) => [sc.id, str(roundNums(sc.svg()))]));

/* diagram */
scenes['diagram/R'] = () => R;
scenes['diagram/diagramSvg 場面ごと'] = () => Object.fromEntries(SCENES.map((sc) => [sc.id, str(diagramSvg(sc))]));
scenes['diagram/diagramSvg 洗濯機の全文'] = () => diagramSvg(SCENE.wash).split(/(?=<)/);
scenes['diagram/diagramSvg 自分へ戻る矢印と描かない遷移'] = () => {
  const sc = SCENE[DEF_ID];
  const [a, b] = sc.states;
  return diagramSvg({
    ...sc,
    states: [a, b],
    tr: [
      [a.id, { ev: 'x' }, a.id, { lb: '戻る', la: 30, lx: 3, ly: -2 }],
      [a.id, { ev: 'y' }, a.id, {}],
      [a.id, { ev: 'z' }, b.id, { lb: '隠す', hide: 1, as: 0 }],
      [b.id, { after: 1000 }, a.id, { lb: '時間', side: 1 }],
      [b.id, { ev: 'w' }, a.id, { lb: '曲げ', b: -30 }],
    ],
  });
};
scenes['diagram/ringPath'] = () => [1, 0.75, 0.5, 0.25, 0.0001, 0].map((p) => ringPath(100, 80, p));

/* view */
const first = SCENES[0],
  last = SCENES[SCENES.length - 1];
scenes['view/部品 先頭と末尾の場面'] = () => ({
  icon: [icon(first), icon(last)],
  pickerFace: [pickerFace(first), pickerFace(last)],
  evButtons: [evButtons(first), evButtons(last)],
  sceneSvg: [str(roundNums(sceneSvg(first))), str(roundNums(sceneSvg(last)))],
});
scenes['view/menuHtml'] = () => ({ 先頭が選択: str(menuHtml(first)), 末尾が選択: str(menuHtml(last)) });
scenes['view/最長の名前'] = () => ({ LONGEST_STATE, LONGEST_EVENT });

export default scenes;
