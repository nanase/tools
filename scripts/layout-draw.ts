/** 描画を省いた回で、結果の読み返しや Worker の利用が見つかった */
export class DrawReadback extends Error {
  constructor(readonly reads: string[]) {
    super(reads.join(', '));
  }
}

/** 読み返しがあれば、そのページを最初から描画して調べ直す */
export async function withDrawFallback<T>(
  skip: boolean,
  run: (skip: boolean) => Promise<T>,
): Promise<{ result: T; reads: string[] }> {
  try {
    return { result: await run(skip), reads: [] };
  } catch (e) {
    if (!skip || !(e instanceof DrawReadback)) throw e;
    return { result: await run(false), reads: e.reads };
  }
}

/** 画像を撮る回と、一覧にないページは描画する */
export function shouldSkipDraw(page: string, pages: readonly string[], draw: boolean, shots: boolean): boolean {
  return !draw && !shots && pages.includes(page);
}

/** 崩れを調べ直す回は描画する */
export function recheckWithDraw<T>(visit: (skip: boolean) => Promise<T>): Promise<T> {
  return visit(false);
}

/** ページ側のエラーも、描画を省いた回の結果を採用しない */
export function drawReadReasons(reads: string[], errors: readonly string[]): string[] {
  return errors.length ? [...reads, 'ページのエラー'] : reads;
}
