/** コースの選択肢 [値, 表示, 代替テキストでの道の呼び方]。先頭が既定。ページの部品がコースの中身を読まずに済むよう、名前だけを分ける */
import type { CourseId } from './index';

export const COURSE_NAMES: readonly (readonly [CourseId, string, string])[] = [
  ['coast', '海沿い', '海沿いの道路'],
  ['hills', '山あい', '山あいの道路'],
  ['city', '都市高速', '夜の都市高速'],
  ['avenue', '並木道', '並木道'],
];

/** 映像の代替テキスト */
export const courseAlt = (id: CourseId): string =>
  `${COURSE_NAMES.find(([k]) => k === id)?.[2]}の左車線を走る映像。↑ でアクセル、↓ でブレーキ`;
