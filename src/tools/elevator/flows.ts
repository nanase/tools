/** 人の流れの例。割合の出どころは SOURCES.md */
import type { PickItem } from '@lib/ui/pick-menu';
import type { Flow, Wave } from './crowd';

export type FlowId = 'am' | 'train' | 'noon' | 'top' | 'meeting' | 'pm' | 'inter' | 'quiet';

export interface Example extends PickItem<FlowId> {
  mix: Flow['mix'];
  /** 例を選んだときの、1 時間に来る人 */
  people: number;
  top?: boolean;
  wave?: Wave;
  /** 空いた箱を 1 階へ戻す */
  home?: boolean;
}

export const EXAMPLES: readonly Example[] = [
  {
    v: 'am',
    name: '朝の混雑',
    note: '1 階から上へ行く人が 85 %',
    mix: [0.85, 0.1, 0.05],
    people: 1200,
    home: true,
  },
  {
    v: 'train',
    name: '電車が着くたび',
    note: '5 分ごとに 1 階へ人がまとまって来る',
    mix: [0.4, 0.4, 0.2],
    people: 960,
    wave: { share: 0.8, every: 300, within: 60, from: null },
    home: true,
  },
  { v: 'noon', name: '昼休み', note: '1 階へ下りる人と上へ戻る人が 45 % ずつ', mix: [0.45, 0.45, 0.1], people: 1080 },
  {
    v: 'top',
    name: '最上階の食堂',
    note: '最上階と行き来する人が 80 %',
    mix: [0.1, 0.1, 0.8],
    people: 840,
    top: true,
  },
  {
    v: 'meeting',
    name: '会議のあと',
    note: '10 分ごとに中ほどの階から各階へ戻る',
    mix: [0.4, 0.4, 0.2],
    people: 600,
    wave: { share: 0.6, every: 600, within: 60, from: 0.5 },
  },
  { v: 'pm', name: '夕方の帰り', note: '1 階へ下りる人が 60 %', mix: [0.2, 0.6, 0.2], people: 1200 },
  { v: 'inter', name: '階どうしの行き来', note: '1 階を使わない人が 80 %', mix: [0.1, 0.1, 0.8], people: 720 },
  { v: 'quiet', name: '空いている時間', note: 'どの向きの人も少しずつ来る', mix: [0.3, 0.3, 0.4], people: 240 },
];
export const exampleOf = (id: FlowId): Example => EXAMPLES.find((e) => e.v === id) ?? EXAMPLES[0];
