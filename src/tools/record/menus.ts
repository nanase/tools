/** 映像の上の選択メニューの項目。ページ（record.astro）と入口（client.ts）で使う */
import { TRACKS } from '@lib/radio/tracks';
import type { PickItem } from '@lib/ui/pick-menu';
import { PANS, type PanId, TIPS, type TipId } from './params';
import { type SourceId, TONES } from './source';
import type { RpmId } from './table';

/** 「音」のメニューの最後の項目。選ぶとファイルを選ぶ画面が開く */
export const OPEN = 'open';

export const SOURCES: readonly PickItem<SourceId>[] = [
  ...TRACKS.map((t) => ({ v: t.id, name: t.name, note: t.title })),
  ...TONES.map(([v, name, note]) => ({ v, name, note })),
  { v: 'file', name: '選んだ曲', note: '' },
];
export const SOURCE_ITEMS: readonly PickItem[] = [
  ...SOURCES,
  { v: OPEN, name: '音楽ファイルを選択…', tag: '先頭の 10 分まで', note: 'WAV・MP3・FLAC など。図へのドロップも可' },
];
export const RPMS: readonly PickItem<RpmId>[] = [
  { v: '33', name: '33 1/3', note: '盤を刻んだときの回転数' },
  { v: '45', name: '45', note: '音が約 5 半音高くなる' },
  { v: '78', name: '78', note: '音が約 15 半音高くなる' },
];
const itemsOf = <V extends string>(o: Record<V, { name: string; note: string }>): PickItem<V>[] =>
  (Object.keys(o) as V[]).map((v) => ({ v, name: o[v].name, note: o[v].note }));
export const TIP_ITEMS = itemsOf<TipId>(TIPS);
export const PAN_ITEMS = itemsOf<PanId>(PANS);
