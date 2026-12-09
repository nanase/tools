/** 大きさの書き込み・文脈の呼び出しを順に記録する canvas の偽物。noContext は 2D の文脈を作れない環境 */
export function fakeCanvas(width = 300, height = 150, noContext = false) {
  const log: string[] = [];
  const g = {
    setTransform: (...a: number[]) => log.push(`setTransform ${a.join(' ')}`),
    clearRect: (...a: number[]) => log.push(`clearRect ${a.join(' ')}`),
    set textBaseline(v: string) {
      log.push(`textBaseline ${v}`);
    },
  };
  const cv = {
    get width() {
      return width;
    },
    set width(v: number) {
      width = v;
      log.push(`width ${v}`);
    },
    get height() {
      return height;
    },
    set height(v: number) {
      height = v;
      log.push(`height ${v}`);
    },
    style: {
      set height(v: string) {
        log.push(`style.height ${v}`);
      },
    },
    getContext: () => (noContext ? null : g),
  };
  return { cv: cv as unknown as HTMLCanvasElement, g: g as unknown as CanvasRenderingContext2D, log };
}
