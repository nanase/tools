/**
 * 録音素材の一覧。立体音響のページが場面に置く音源と、バイクワッドのページの試聴の入力が、同じ録音を読む。
 * 録音は public/spatial-audio/<id>.mp3 にあり、出典は sound-credits.ts
 */

export type SoundKind = 'nature' | 'voice';
export interface Sound {
  id: string;
  name: string;
  kind: SoundKind;
  /** 図に出す短い名前 */
  short: string;
  /** 1 m 先の大きさ [dB]（録音の大きさをそろえたうえでの相対の値。このツールで決めた概数） */
  db: number;
}
/** 音源の録音（public/spatial-audio/<id>.mp3。出どころは src/tools/spatial-audio/SOURCES.md と sound-credits.ts） */
export const SOUNDS: readonly Sound[] = [
  { id: 'brook', name: '小川', short: '小川', kind: 'nature', db: 4 },
  { id: 'rain', name: '小雨', short: '小雨', kind: 'nature', db: 0 },
  { id: 'waves', name: '波打ち際', short: '波', kind: 'nature', db: 10 },
  { id: 'leaves', name: '木の葉', short: '木の葉', kind: 'nature', db: 0 },
  { id: 'fire', name: 'たき火', short: 'たき火', kind: 'nature', db: 0 },
  { id: 'bees', name: 'ミツバチ', short: 'ミツバチ', kind: 'nature', db: -6 },
  { id: 'blackbird', name: 'クロウタドリ', short: 'クロウタドリ', kind: 'nature', db: 10 },
  { id: 'uguisu', name: 'ウグイス', short: 'ウグイス', kind: 'nature', db: 12 },
  { id: 'frogs', name: 'カエル', short: 'カエル', kind: 'nature', db: 14 },
  { id: 'crickets', name: 'コオロギ', short: 'コオロギ', kind: 'nature', db: -4 },
  { id: 'chime', name: 'ウィンドチャイム', short: 'チャイム', kind: 'nature', db: 0 },
  { id: 'bell', name: '寺の鐘', short: '鐘', kind: 'nature', db: 18 },
  { id: 'voice-ja-f', name: '朗読（女性）', short: '朗読（女性）', kind: 'voice', db: 0 },
  { id: 'voice-ja-m', name: '朗読（男性）', short: '朗読（男性）', kind: 'voice', db: 0 },
  { id: 'voice-en-m', name: '朗読（英語）', short: '朗読（英語）', kind: 'voice', db: 0 },
];
export const soundOf = (id: string): Sound => SOUNDS.find((s) => s.id === id) ?? SOUNDS[0];

/** 録音のファイルの URL。base はサイトの base（import.meta.env.BASE_URL） */
export const soundUrl = (base: string, id: string): string => `${base}spatial-audio/${id}.mp3`;
