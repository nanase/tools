/** 読み取る 4 つの例。どれも、ファイルの一覧 → FAT → 中身の順に読む */
import { DATA, fatSectors, ROOT, SECTORS } from './disk-format';
import { type Plan, planOf } from './plan';

export type CaseId = 'memo' | 'run' | 'frag' | 'all';
const seq = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i);
const file = (body: readonly number[]): number[] => [ROOT, ...fatSectors(body), ...body];
/** ばらばらのファイルの置き場所: [最初のセクタ, 個数]。合わせて 120 セクタ（60 KB） */
const PIECES: readonly (readonly [number, number])[] = [
  [200, 8],
  [1420, 12],
  [520, 9],
  [2210, 11],
  [905, 10],
  [1730, 8],
  [330, 12],
  [2520, 9],
  [1130, 12],
  [2050, 8],
  [700, 10],
  [1575, 11],
];

export interface Case {
  /** 読む順のセクタ */
  sectors: readonly number[];
  /** 中身の大きさ [KB] */
  kb: number;
  plan: Plan;
}
const make = (sectors: readonly number[], body: number): Case => ({ sectors, kb: body / 2, plan: planOf(sectors) });
export const CASES: Readonly<Record<CaseId, Case>> = {
  memo: make(file(seq(400, 4)), 4),
  run: make(file(seq(DATA + 800, 120)), 120),
  frag: make(file(PIECES.flatMap(([at, n]) => seq(at, n))), 120),
  all: make(seq(0, SECTORS), SECTORS),
};
