import type { ToolId } from './tools';

/** 検索結果用の説明。文の承認後、全ツールの分をまとめて登録する。 */
export const SEARCH_DESCRIPTIONS_READY = false;
export const SEARCH_DESCRIPTIONS: Readonly<Partial<Record<ToolId, string>>> = {};
