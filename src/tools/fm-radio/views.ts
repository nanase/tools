/** 電波の強さの表し方。[名前, 表示] */
export const VIEWS = [
  ['wave', '波紋'],
  ['shade', '濃淡'],
  ['contour', '等高線'],
  ['dots', '粒子'],
] as const;
export type View = (typeof VIEWS)[number][0];
