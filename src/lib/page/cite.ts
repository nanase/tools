/**
 * 出典の番号: 本文から出典を指すリンク [n] と、出典の一覧の項目の id。
 * 一覧は components/Refs.astro と Ref.astro、本文の番号は components/Cite.astro（文字列の中では cite()）。見た目は site.css の .rf と .refs
 */

/** 「しくみ」パネルの出典の id の接頭辞 */
export const THY = 'thy-r';
/** 章立てのページ（z 変換・ラプラス変換）の出典の id の接頭辞。本文の番号は lib/page/chapter-html.ts の rf */
export const CHP = 'ref-';

/** 文字だけの出典（components/Refs.astro の items）。url があれば書誌をリンクにする */
export interface RefItem {
  /** 何に使ったか */
  for: string;
  /** 書誌 */
  src: string;
  url?: string;
}

/** 出典の一覧の n 番目（1 から）の項目の id */
export const refId = (n: number, pre = THY): string => `${pre}${n}`;

/** 本文の出典番号 [n] を返す関数を、id の接頭辞 pre ごとに作る */
export const citer =
  (pre: string) =>
  (...ns: number[]): string =>
    ns.map((n) => `<a class="rf" href="#${refId(n, pre)}">[${n}]</a>`).join('');

/** 本文の出典番号 [n]。押すと下の出典の一覧の同じ番号へ移る。文の句点の前に置く。いくつも渡すと並べる */
export const cite = citer(THY);
