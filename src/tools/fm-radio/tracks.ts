/** 同梱の番組。ファイルは public/fm-radio/<id>.m4a（音楽）と <id>-clip.mp3（停止中の図と測定のための 0.6 秒の断片） */
export type TrackId = 'jazz' | 'techno' | 'piano' | 'voice';

export interface Track {
  id: TrackId;
  /** 選ぶボタンの名前 */
  name: string;
  title: string;
  by: string;
  /** 送信機へ入れる倍率。番組の大きさをそろえる */
  gain: number;
  /** 長さ [s]。音楽を読み込む前から出す */
  sec: number;
}

export const TRACKS: readonly Track[] = [
  {
    id: 'jazz',
    name: 'ビッグバンド',
    title: 'さくら',
    by: '米国空軍バンド エアメン・オブ・ノート',
    gain: 1.15,
    sec: 353.86,
  },
  {
    id: 'techno',
    name: '電子音楽',
    title: 'High Technologic Beat Explosion',
    by: 'Loyalty Freak Music',
    gain: 1,
    sec: 221.44,
  },
  {
    id: 'piano',
    name: 'ピアノ',
    title: 'ゴルトベルク変奏曲 第 1 変奏',
    by: 'Kimiko Ishizaka',
    gain: 1.25,
    sec: 115.47,
  },
  { id: 'voice', name: '朗読', title: 'ごん狐', by: 'ekzemplaro（LibriVox）', gain: 1.5, sec: 282.46 },
];

export const trackOf = (id: TrackId): Track => TRACKS.find((t) => t.id === id) ?? TRACKS[0];
export const musicUrl = (base: string, id: TrackId): string => `${base}fm-radio/${id}.m4a`;
export const clipUrl = (base: string, id: TrackId): string => `${base}fm-radio/${id}-clip.mp3`;

/** 混信を測るための 2 局の番組。選んだ番組によらず、いつも同じ断片で測る */
export const REF_TRACKS: readonly [TrackId, TrackId] = ['jazz', 'voice'];
/** B 局の番組。A 局と同じ番組にならないようにする */
export const intfTrack = (main: TrackId | 'file'): TrackId => (main === 'voice' ? 'jazz' : 'voice');
