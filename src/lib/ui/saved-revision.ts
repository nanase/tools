/** 設定の一括操作を、通常のページ間の保存と区別する。 */
export const REVISION_PREFIX = 'saved-data:revision:';
export const revisionKey = (path: string): string => `${REVISION_PREFIX}${path}`;
