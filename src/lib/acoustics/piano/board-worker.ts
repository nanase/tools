/** 響板の厚さと木材を変えた表を求める Worker（board-vary.ts。1 回に数百 ms かかる） */
import type { BoardData } from './board-data';
import { parseVary, type Variation, varyBoard } from './board-vary';

/** 標準の響板、変えるための表（<種類>-vary.bin の中身）、変える値 */
export interface VaryIn {
  board: BoardData;
  table: ArrayBuffer;
  v: Variation;
}
/** 求めた響板。求められなければ null */
export type VaryOut = BoardData | null;

export const vary = async ({ board, table, v }: VaryIn): Promise<BoardData> =>
  varyBoard(board, await parseVary(table), v);

if (typeof document === 'undefined')
  self.onmessage = (e: MessageEvent<VaryIn>) => {
    vary(e.data).then(
      (b) => postMessage(b satisfies VaryOut),
      (err) => {
        console.error(err);
        postMessage(null satisfies VaryOut);
      },
    );
  };
