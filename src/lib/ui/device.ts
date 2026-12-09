/**
 * 端末の種類と、画面が隠れたときの状態
 */

/**
 * スマートフォンとタブレットか（おもな入力が指であることで見分ける）。画面が隠れるとブラウザごとすぐ止められ、
 * PC より計算も遅い。PC は、隠れたタブでも音が鳴り続け、タイマが間引かれるだけなので当たらない
 */
export const handheld = (): boolean => matchMedia('(pointer: coarse)').matches;

/** 画面が隠れていて、演奏を一時停止しておくときか（スマートフォンとタブレット） */
export const asleep = (): boolean => document.hidden && handheld();
