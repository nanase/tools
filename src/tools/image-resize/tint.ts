/** 図の面の明るさを変えるための色の計算 */
export type Rgb = readonly [number, number, number];

const memo = new Map<string, Rgb>();
/** CSS の色を 0〜255 の 3 つの値にする */
export function rgbOf(css: string): Rgb {
  let v = memo.get(css);
  if (!v) {
    const c = document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    c.fillStyle = css;
    c.fillRect(0, 0, 1, 1);
    const d = c.getImageData(0, 0, 1, 1).data;
    v = [d[0], d[1], d[2]];
    memo.set(css, v);
  }
  return v;
}
export const css = (c: Rgb, a = 1): string => `rgba(${c.map(Math.round).join()},${a})`;
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
