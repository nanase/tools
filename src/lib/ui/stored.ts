/**
 * 保存した値（store.ts の stored）を、型を確かめて読み出す補助。
 * 保存した値は人が書き換えられ、古いバージョンの形のこともあるので、型が違う値は無かったことにして undefined を返す。
 * 呼び出し側は「undefined なら既定値のまま」と書ける。範囲や選択肢の中かどうかは、判定を渡すか、読んだ後に呼び出し側が確かめる
 */
import { stored } from './store';

/** 文字列（空文字列も文字列） */
export function storedString(k: string): string | undefined {
  const v = stored(k);
  return typeof v === 'string' ? v : undefined;
}

/** 数（NaN と無限大を含む）。範囲を確かめるなら ok に判定を渡す。前から有限かどうかを見ていなかった箇所用で、新しく読むなら storedFinite */
export function storedNumber(k: string, ok?: (v: number) => boolean): number | undefined {
  const v = stored(k);
  return typeof v === 'number' && (!ok || ok(v)) ? v : undefined;
}

/** 有限の数（NaN と無限大を除く）。範囲を確かめるなら ok に判定を渡す */
export function storedFinite(k: string, ok?: (v: number) => boolean): number | undefined {
  const v = stored(k);
  return typeof v === 'number' && Number.isFinite(v) && (!ok || ok(v)) ? v : undefined;
}

/** 真偽（true か false。保存が無ければ undefined なので、既定が true のときも `?? true` と書ける） */
export function storedBoolean(k: string): boolean | undefined {
  const v = stored(k);
  return typeof v === 'boolean' ? v : undefined;
}

/** 選択肢の中の値（文字列でも数でも、型を含めて `===` で同じものを探す） */
export function storedOneOf<T extends string | number | boolean>(k: string, list: readonly T[]): T | undefined {
  const v = stored(k);
  return (list as readonly unknown[]).includes(v) ? (v as T) : undefined;
}

/** 配列（中身は確かめない） */
export function storedArray(k: string): unknown[] | undefined {
  const v = stored(k);
  return Array.isArray(v) ? v : undefined;
}

/** 有限の数だけの配列。length を渡せば、その長さのときだけ */
export function storedNumbers(k: string, length?: number): number[] | undefined {
  const v = stored(k);
  return Array.isArray(v) && (length === undefined || v.length === length) && v.every(Number.isFinite)
    ? (v as number[])
    : undefined;
}

/** 文字列だけの配列 */
export function storedStrings(k: string): string[] | undefined {
  const v = stored(k);
  return Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined;
}

/** オブジェクト（配列と null を除く。中身は確かめない） */
export function storedRecord(k: string): Record<string, unknown> | undefined {
  const v = stored(k);
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}
