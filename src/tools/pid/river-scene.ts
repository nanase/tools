/** 川の図の寸法・色と、描く物の受け渡し。立体の絵（river-gl.ts）と簡略な絵（river-flat.ts）が同じ値を使う */

/** Z = 0 の水面が映る縦の位置。向こう岸の水際にあたる */
export const SHORE_Y = 46;
/** 手前の護岸の高さ。目盛りを書く */
const QUAY_H = 30;
/** ボートの線から、ブイの水面の位置までの縦の差 */
export const BUOY_DY = 18;
/** ボートの位置（図の原点）から、船尾のプロペラまでの横の長さ */
export const STERN = 30;

/** 縦の位置: 水面の手前の端と、ボートの喫水線 */
export function rows(H: number): { y1: number; yc: number } {
  const y1 = H - QUAY_H;
  return { y1, yc: SHORE_Y + (y1 - SHORE_Y) * 0.66 };
}

const PALETTE_KEYS = [
  'grass',
  'bush',
  'sand',
  'stone',
  'deep',
  'shallow',
  'sky',
  'ambient',
  'sun',
  'quay',
  'foam',
] as const;
export type Palette = Readonly<Record<(typeof PALETTE_KEYS)[number], string>>;

/** 昼（明るい配色）と夕方（暗い配色） */
export const DAY: Palette = {
  grass: '#8aa35c',
  bush: '#5f7f41',
  sand: '#cdbb93',
  stone: '#a39f94',
  deep: '#4f8f95',
  shallow: '#8fc0b8',
  sky: '#dbe9ea',
  ambient: '#7d8790',
  sun: '#8c8670',
  quay: '#cbc6b8',
  foam: '#f4f9f7',
};
export const DUSK: Palette = {
  grass: '#5d7a4c',
  bush: '#3b5838',
  sand: '#8f8468',
  stone: '#7b7d7c',
  deep: '#12363f',
  shallow: '#2f6a6c',
  sky: '#6f8f9d',
  ambient: '#59656f',
  sun: '#75705f',
  quay: '#565b5c',
  foam: '#b9d3d4',
};
/** シェーダへ渡す色の名前。番号は PALETTE_KEYS の順 */
export const PALETTE_GLSL = `uniform vec3 pal[${PALETTE_KEYS.length}];
${PALETTE_KEYS.map((k, i) => `#define ${k.toUpperCase()} pal[${i}]`).join('\n')}`;

export type RGB = readonly [r: number, g: number, b: number];
/** #rrggbb を 0〜1 の 3 つの数にする */
export const rgb = (h: string): RGB => {
  const n = Number.parseInt(h.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const paletteRGB = (p: Palette): number[] => PALETTE_KEYS.flatMap((k) => [...rgb(p[k])]);

/** ボート・桟橋・ブイの色 */
export const PAINT = {
  hull: '#e6e0d0',
  stripe: '#3f6f8c',
  wood: '#b98a54',
  woodDark: '#8f6638',
  floor: '#a57a49',
  motor: '#3a4147',
  motorLight: '#555e66',
  buoy: '#cf3b30',
  buoyWhite: '#ece8de',
  buoyTop: '#5c646a',
} as const;

/** 図の大きさ [CSS px]・画素密度・配色 */
export interface View {
  W: number;
  H: number;
  dpr: number;
  dark: boolean;
}

/** 1 コマに描く物。位置と長さは CSS の px */
export interface Scene {
  /** 水の進んだ距離 */
  flow: number;
  /** 時刻 [s]（さざ波と揺れ） */
  t: number;
  /** 流れの筋の長さ（右へ流れるなら正、流れがなければ 0） */
  streak: number;
  /** ボート。v は水に対する速さ、th は推力（どちらも −1〜1）。図の外なら null */
  boat: { x: number; v: number; th: number } | null;
  buoy: { x: number; grow: number };
  /** 桟橋（出発の位置） */
  start: number;
  /** 船尾から出た泡。age は寿命に対する割合、k は濃さ、dy は上下のずれ */
  foam: readonly { x: number; age: number; k: number; dy: number }[];
}
