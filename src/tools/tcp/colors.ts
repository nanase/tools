/** 送り手ごとの色。上・+X・+Y の面の 3 色で、明るいテーマと暗いテーマ。+X の面の色は style.css の --tcp-f0〜3 と同じ */
export const FLOW: readonly (readonly [light: string, dark: string])[] = [
  ['#7fb0ea #4a80c2 #35649f', '#7aa9e0 #4f82bd #3a6494'],
  ['#f5b06c #dc8434 #b3651f', '#e8a262 #c47a37 #98592a'],
  ['#82cc98 #45995f #327a4a', '#79c08e #478f5d #356d47'],
  ['#e39fd2 #ba5ca4 #934481', '#d690c4 #aa5897 #824173'],
];
export const ROOFS: Record<string, readonly [string, string]> = Object.fromEntries(FLOW.map((c, i) => [`c${i}`, c]));
export type Faces = readonly [top: string, x: string, y: string];
const split = (s: string): Faces => s.split(' ') as unknown as Faces;
export const facesOf = (dark: boolean): Faces[] => FLOW.map((c) => split(c[dark ? 1 : 0]));
/** やめた送り手の、残りのパケットの色 */
export const GREY = (dark: boolean): Faces => split(dark ? '#7b8288 #5d646a #474d52' : '#c9cdd0 #a5abb0 #858c92');
