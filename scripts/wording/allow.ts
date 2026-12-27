/**
 * 語の検査の例外。直さないと決めた使い方を、理由と一緒に書く。
 *
 * - path: ファイル。末尾が / ならフォルダの中のすべて
 * - word: design/wording.md の表の 1 列目
 * - text: この文字列のある行だけを除く。省くと、ファイルのその語をすべて除く
 *
 * どこにも当たらない項目が残っていると、テストが落ちる
 */
export interface Allow {
  path: string;
  word: string;
  text?: string;
  why: string;
}

export const ALLOW: Allow[] = [
  { path: 'src/tools/scientific-calculator/units.ts', word: '升・升目', why: '容積の単位' },
  { path: 'src/tools/block-program/', word: 'くり返す', why: '子どもも使うページの部品の名前' },
  { path: 'src/pages/block-program.astro', word: 'くり返す', why: '子どもも使うページの部品の名前' },
  { path: 'design/pages/block-program.md', word: 'くり返す', why: '子どもも使うページの部品の名前' },
  { path: 'src/tools/b-tree/', word: '枝', why: '木構造の枝' },
  { path: 'src/tools/red-black-tree/', word: '枝', why: '木構造の枝' },
  { path: 'src/tools/binary-heap/', word: '枝', why: '木構造の枝' },
  { path: 'src/tools/snow-crystal/', word: '枝', why: '雪の結晶の枝' },
  { path: 'design/pages/solar.md', word: '模型', text: '机の上の模型', why: '机に置く実物の模型を描いた案' },
];
