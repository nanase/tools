/** FM ラジオで使う番組の組。番組の一覧は lib/radio/tracks.ts */
import type { TrackId } from '@lib/radio/tracks';

/** 混信を測るための 2 局の番組。選んだ番組によらず、いつも同じ断片で測る */
export const REF_TRACKS: readonly [TrackId, TrackId] = ['jazz', 'voice'];
/** B 局の番組。A 局と同じ番組にならないようにする */
export const intfTrack = (main: TrackId | 'file'): TrackId => (main === 'voice' ? 'jazz' : 'voice');
