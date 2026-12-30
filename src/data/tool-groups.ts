/** カテゴリの大分類。トップの目次とメニューの見出しに使う（ビルド時だけ使い、ブラウザへは送らない） */

import type { Cat, Tool } from './tools';

/** 大分類の名前と、その中のカテゴリ。カテゴリの並びは data/tools.ts の CATS と同じにする（test/lib/tools.test.ts で確認） */
export const GROUPS: readonly { name: string; cats: readonly Cat[] }[] = [
  {
    name: '電気・情報',
    cats: ['電気', '電子回路', '論理回路', '通信・符号', 'ネットワーク', 'アルゴリズム', 'データ構造', '記録メディア'],
  },
  { name: '数学・信号', cats: ['制御', '信号処理', '数学'] },
  {
    name: '音・音楽',
    cats: ['音響機器', '電子音楽', '音響', '弦楽器・管楽器', '鍵盤楽器・打楽器', '調律・和声', '音声形式'],
  },
  { name: '画像・光', cats: ['画像・動画形式', '画像処理', 'カメラ・写真', '光学', 'CG'] },
  { name: '自然科学', cats: ['天文', '地球・気象', '物理', '化学'] },
  { name: '機械・交通', cats: ['機械', '交通'] },
];

/** カテゴリに並べるツール。主のページの後に、副のページを続ける */
export const toolsIn = (tools: readonly Tool[], c: Cat): Tool[] => [
  ...tools.filter((t) => t.c === c),
  ...tools.filter((t) => t.s?.includes(c)),
];

/** 大分類ごとの、カテゴリと、そこに並べるツール。大分類の中は cats の順に並べる */
export const grouped = (cats: readonly Cat[], tools: readonly Tool[]) =>
  GROUPS.map((g) => ({
    name: g.name,
    cats: cats.filter((c) => g.cats.includes(c)).map((c) => ({ name: c, tools: toolsIn(tools, c) })),
  }));
