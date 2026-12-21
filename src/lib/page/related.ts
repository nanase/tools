/** 関連ツールの枠が出力するカードの件数。ページの最大幅（.wrap の 1180px）で 1 行に収まる件数の上限と同じにする */
export const RELATED_MAX = 4;

/** 関連ツールを選ぶのに使う、ツールの項目（data/tools.ts の Tool の一部） */
interface RelatedItem {
  id: string;
  /** カテゴリ */
  c: string;
  /** 関連ツールの id（関連の強い順） */
  r: readonly string[];
}

/**
 * 関連ツールの枠に出すツール。r の順、足りなければ同じカテゴリ、ほかのカテゴリの順で埋め、RELATED_MAX 件まで。
 * components/RelatedTools.astro と、崩れの検査の範囲の計算（scripts/local-checks-scope.ts）が使う
 */
export function relatedOf<T extends RelatedItem>(tools: readonly T[], current: string): T[] {
  const self = tools.find((t) => t.id === current);
  if (!self) throw new Error(`ツールがない: ${current}`);
  const pub = tools.filter((t) => t.id !== current);
  return [
    ...self.r.map((id) => pub.find((t) => t.id === id)).filter((t) => t !== undefined),
    ...pub.filter((t) => t.c === self.c && !self.r.includes(t.id)),
    ...pub.filter((t) => t.c !== self.c && !self.r.includes(t.id)),
  ].slice(0, RELATED_MAX);
}
