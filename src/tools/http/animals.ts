/** 写真のページに並ぶ 12 の生き物 */
import { ART } from './animal-art';

export interface Animal {
  k: string;
  nm: string;
  en: string;
  /** 時間のグラフで、このファイルを表す色 */
  c: string;
}
export const ANIMALS: readonly Animal[] = [
  { k: 'clownfish', nm: 'カクレクマノミ', en: 'Clownfish', c: '#ee6c22' },
  { k: 'penguin', nm: 'キングペンギン', en: 'Penguin', c: '#3b5275' },
  { k: 'jellyfish', nm: 'ミズクラゲ', en: 'Jellyfish', c: '#a878c8' },
  { k: 'turtle', nm: 'アオウミガメ', en: 'Sea turtle', c: '#4b9455' },
  { k: 'octopus', nm: 'マダコ', en: 'Octopus', c: '#cf4f50' },
  { k: 'manta', nm: 'ナンヨウマンタ', en: 'Manta ray', c: '#456f93' },
  { k: 'seahorse', nm: 'クロウミウマ', en: 'Seahorse', c: '#e3a91f' },
  { k: 'puffer', nm: 'トラフグ', en: 'Pufferfish', c: '#b19a35' },
  { k: 'dolphin', nm: 'ハンドウイルカ', en: 'Dolphin', c: '#4a8db5' },
  { k: 'crab', nm: 'ズワイガニ', en: 'Crab', c: '#d9603a' },
  { k: 'squid', nm: 'アオリイカ', en: 'Squid', c: '#e9918f' },
  { k: 'seal', nm: 'ゴマフアザラシ', en: 'Seal', c: '#8f9ca3' },
];
/** HTML・CSS・JS の色 */
export const DOC: Record<'html' | 'css' | 'js', string> = {
  html: '#2f6cc0',
  css: '#2f9a95',
  js: '#97714a',
};
/** 絵の背景色 */
export const animalBg = (k: string): string => /fill="([^"]+)"/.exec(ART[k])?.[1] ?? '#fff';
export const animalSvg = (k: string): string => `<svg viewBox="0 0 120 88" aria-hidden="true">${ART[k]}</svg>`;
