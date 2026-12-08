/** 楽譜のデータの数値の約束。ヴァイオリンとトランペットの楽譜と、データを作るスクリプトで共有する */

/** 強弱の記号の並び（データでは 1 から始まる番号で表す） */
export const DYNS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fz', 'sf', 'sfz'] as const;
/** 松葉の並び（データでは 1 から始まる番号で表す） */
export const HAIRS = ['<', '>', '!'] as const;

/** 1 拍を分ける数（データの時刻と長さの単位） */
export const TICKS = 960;
