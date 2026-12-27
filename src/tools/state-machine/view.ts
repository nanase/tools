/** ステートマシンのページの HTML の部品（ビルド時と、場面を選び直したときに使う） */
import { GROUPS, type Scene } from './kit';
import { SCENES } from './scenes';

const groupName = (sc: Scene): string => GROUPS.find((g) => g[0] === sc.g)?.[1] ?? '';
export const icon = (sc: Scene): string => `<svg class="sm-sic" viewBox="0 0 32 32" aria-hidden="true">${sc.ic}</svg>`;

/** 場面の選択のボタンの中身: 図柄・グループ名・場面名 */
export const pickerFace = (sc: Scene): string =>
  `${icon(sc)}<span class="sm-pkt"><small>${groupName(sc)}</small><b>${sc.name}</b></span><svg class="sm-pkv" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5L6 8l3.5-3.5"/></svg>`;

/** 場面のメニュー: グループの見出しごとに図柄付きのカード */
export const menuHtml = (cur: Scene): string =>
  GROUPS.map(
    ([g, nm]) =>
      `<div class="sm-mg"><div class="sm-mh">${nm}</div><div class="sm-mc">${SCENES.filter((s) => s.g === g)
        .map(
          (s) =>
            `<button type="button" class="sm-card" data-sc="${s.id}" aria-pressed="${s === cur}">${icon(s)}<span>${s.name}</span></button>`,
        )
        .join('')}</div></div>`,
  ).join('');

export const sceneSvg = (sc: Scene): string =>
  `<svg viewBox="0 0 480 300" role="img" aria-label="${sc.name}の場面">${sc.svg()}</svg>`;

export const evButtons = (sc: Scene): string =>
  sc.evs.map((e) => `<button type="button" class="tg" data-ev="${e.id}">${e.lb}</button>`).join('');

/** 表示の行の幅を取るための、最も長い状態名と入力のラベル */
const longest = (xs: string[]): string => xs.reduce((a, b) => (b.length > a.length ? b : a), '');
export const LONGEST_STATE = longest(SCENES.flatMap((s) => s.states.map((x) => x.nm.replace(/\n/g, ''))));
export const LONGEST_EVENT = longest(
  SCENES.flatMap((s) => [...s.evs.map((e) => e.lb), ...s.tr.map((t) => t[3].lb ?? '')]),
);
