/** 音源・壊し方・音量の選択肢 */
import { volParam } from '@lib/audio/listen-params';
import { type TrackId, trackOf } from '@lib/radio/tracks';

export type SoundId = TrackId | 'drums' | 'pluck' | 'sine';
const track = (id: TrackId): readonly [SoundId, string, string] => {
  const { name, title, by } = trackOf(id);
  return [id, name, `${title}（${by}）`];
};
export const SOUNDS: readonly (readonly [SoundId, string, string])[] = [
  track('jazz'),
  track('techno'),
  track('piano'),
  track('voice'),
  ['drums', '打楽器', 'この端末で作る打楽器の音'],
  ['pluck', '弦の音', 'この端末で作る弦の旋律'],
  ['sine', '正弦波', '440 Hz の澄んだ音。小さな破損も目立つ'],
];
/** 音源の長さ [s] */
export const DUR = 4;
export const VOL = volParam(-8);

/** 決まった傷の付け方 */
export const EXAMPLES = [
  ['one', '1 ビットの反転'],
  ['byte', '1 バイトの欠落'],
  ['lost', '0.1 秒分の欠落'],
  ['line', '斜めに 24 か所'],
  ['dust', '散らばった 30 か所'],
  ['head', '先頭のヘッダ'],
] as const;
export type Example = (typeof EXAMPLES)[number][0];
/** 図をなぞったときの傷 */
export const TOOLS = [
  ['flip', 'ビット反転', '1 ビットの 0 と 1 を入れ替える'],
  ['set', '書き換え', '4 バイトを別の値にする'],
  ['del', '1 バイトの欠落', '1 バイト抜いて後ろを詰める'],
  ['gap', '0.1 秒分の欠落', '0.1 秒分のデータを抜いて後ろを詰める'],
] as const;
